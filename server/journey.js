/* A whole product, from an empty folder or from what is there already, to the end: the team makes a plan in phases, the owner agrees once (or said at the start "do it all, to the end", and then nobody is asked), and then each phase is an ordinary task, one after the other.
   Each phase has a copy of its own, the usual review and tests, and must say itself that it is complete. BotMates looks whether the review and the test of the last change are really there; if not, the phase goes on. Only then it is added to the project, by the owner or, when the owner chose that, by BotMates.
   Everything is read again from the tasks each time (look). So a restart, a stop, a question or a used-up plan needs no way of its own: the journey waits, and goes on when the task does. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { UserError } from './store.js';
import { SHELF } from './skills.js';
import { builds as builder, settled, stageOf, triedOf } from './progress.js';
import { role, titled } from '../web/role.js';
import { ROLES, fingerprint, instructionsFor } from './library.js';
import { HALVES, halfAgain, halfAt, halfOf, looksAgain, looksAt, modulesOf, openIn, partOf, touches, touchesAgain } from './looks.js';
import { expertsFor } from './parts.js';
import { mustTrust } from './access.js';
import { explains } from './explain.js';

const ASKED = 150, MOST = 12, MORE = 3, TRIES = 2, FILE = 'docs/product/phases.json';
const line = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/* files that steer the agents or run by themselves elsewhere: the owner looks at these before they reach the project */
const STEERS = /(^|\/)((CLAUDE|AGENTS|GEMINI|CONVENTIONS)(\.\w+)?\.md|lefthook(-local)?\.(ya?ml|toml|json)|bunfig\.toml|mise(\.\w+)?\.toml|Jenkinsfile|[^/]+\.gypi?|(azure|bitbucket)-pipelines\.yml)(\/|$)/i;
/* a name with a dot in front is mostly a setting that some tool follows by itself: only these are known to do no harm */
const CALM = /^\.(gitignore|gitkeep|keep|dockerignore|npmignore|easignore|editorconfig|prettierignore|eslintignore|nvmrc|node-version|env\.example|env\.sample|well-known|last-run\.json)$/i;
const steering = f => STEERS.test(f) || f.split('/').some(n => n.startsWith('.') && !CALM.test(n));
/* scripts that npm starts without being asked */
export const SELF = ['preinstall', 'install', 'postinstall', 'prepublish', 'postpublish', 'preprepare', 'prepare', 'postprepare', 'predependencies', 'dependencies', 'postdependencies', 'pnpm:devPreinstall'];
/* npm reads a file with a mark at its start too. A file that is there and cannot be read here is never taken for harmless. */
const selfRun = (t, side) => { if (t === null) t = '{}'; try { const s = JSON.parse(t.replace(/^\uFEFF/, ''))?.scripts || {}; return JSON.stringify(SELF.map(k => s[k] || '')); } catch { return side; } };
/* whether two texts of a package.json start the same by themselves; null: there is no such file */
export const sameRuns = (a, b) => selfRun(a, 'a') === selfRun(b, 'b');
const plain = f => { try { return fs.lstatSync(f).isFile() ? fs.readFileSync(f, 'utf8') : ''; } catch (e) { return e.code === 'ENOENT' ? null : ''; } };
/* The files of a step that npm would run without being asked. Which files such a script reaches in the end cannot be said for certain by reading it (it may call others, build a name, start a tool with a setting of its own).
   So nothing is guessed: where a package.json has a script like that, each step waits for the owner with all its files. No name of a command is trusted either: a package can bring its own husky. read: gives a file as it was checked, or null. packages: every package.json that is there. */
export async function hooks(files, read, project, packages = []) {
  const { changed, runs } = await ownRuns(files, read, project, packages); return runs.length ? [...new Set([...changed, ...files.map(nameOf)])] : changed;
}
/* the same in two parts, so that the owner hears which it is. changed: the files that change such a script. runs: where one stands, with its name */
export async function ownRuns(files, read, project, packages = []) {
  const packs = files.map(nameOf).filter(f => /(^|\/)package\.json$/i.test(f)), changed = [], runs = [];
  for (const f of packs) if (selfRun(await read(f), 'copy') !== selfRun(plain(path.join(project, f)), 'project')) changed.push(f);
  for (const f of new Set(['package.json', ...packages, ...packs])) { const s = selfIn(await read(f)); if (s) runs.push(`${f} (${s})`); }
  return { changed, runs };
}
const nameOf = f => String(f?.file ?? f).replaceAll('\\', '/');
const selfIn = t => { if (t === null) return ''; try { const s = JSON.parse(t.replace(/^\uFEFF/, ''))?.scripts || {}; return SELF.filter(n => s[n]).join(', '); } catch { return 'cannot be read'; } };
/* What the start says before anything is begun: a quick look at the usual places, never at installed packages. Each step looks at all of them again. */
export function scriptsIn(dir) {
  const out = []; let left = 2000; const go = (at, deep) => { let all; try { all = fs.readdirSync(path.join(dir, at), { withFileTypes: true }); } catch { return; }
    if (all.some(e => e.name === 'package.json')) { const f = path.posix.join(at, 'package.json'), s = selfIn(plain(path.join(dir, f))); if (s) out.push(`${f} (${s})`); }
    if (deep) for (const e of all) if (e.isDirectory() && !/^\.|^node_modules$/.test(e.name) && left-- > 0) go(path.posix.join(at, e.name), deep - 1); };
  go('', 2); return names(out);
}
const code = f => !/^docs\/|\.md$|phases\.json$/i.test(f), test = f => /(^|\/)(tests?|__tests__|e2e|specs?)\/|(^|\/)__snapshots__\/.+\.(snap|ambr|png|txt|html|json)$|\.(test|spec)\.\w+$|_test\.(go|py|rb|dart|exs|cc|cpp|[jt]sx?)$|(^|\/)test_[\w-]+\.py$|\.snap$/i.test(f);
/* What a test run only leaves behind: reports in their usual place, and a database. Not program text in there, and not in src/coverage, which may be a part of the product. The caller also asks that the project does not have the file yet: in doubt it is a change. */
const LEFT = /^(?:(?:apps|packages)\/[^/]+\/)?(?:coverage\/(?:lcov-report\/(?:.+\.(?:html|css|png|svg|json|xml|info|txt|md|zip|webm|dat)|prettify\.js|sorter\.js|block-navigation\.js)|[^/]+\.(?:info|json|xml|html))|test-results\/.+\.(?:json|xml|html|txt|md|png|webm|zip)|playwright-report\/(?:index\.html|(?:data|trace)\/.+\.(?:html|css|png|svg|json|xml|info|txt|md|zip|webm|dat)))$|\.(?:db|sqlite3?)(?:-(?:wal|shm|journal))?$/i;
/* a long list is never cut without a word */
const names = list => { const few = list.slice(0, 8).map(f => line(f, 60)); return few.join(', ') + (list.length > few.length ? `, +${list.length - few.length}` : ''); };
/* What a command starts, as text for the owner: the package scripts it runs (with pre and post) and the files they name, read now. A file of a team is only data. With another folder in it (cd, --prefix) it is not known here which script that is. */
const AWAY = /(^|[\s;&|(])(cd|pushd)\s|\s(--prefix|-C|--dir|--cwd|-w|--workspace|-F|--filter)\b/, RUNS = /(?:^|[\s;&|('"])(?:npm\s+(?:run(?:-script)?\s+|(?=(?:start|test|stop|restart)\b))|(?:pnpm|yarn|bun)\s+(?:run\s+)?)([\w:.-]+)/g, ENDS = ['', '.js', '.mjs', '.cjs', '.ts', '/index.js'];
const sum = s => createHash('sha256').update(s).digest('hex').slice(0, 16), seen = (t, n = 600) => { const s = String(t).replace(/\p{C}|[^\S ]/gu, c => `\\u{${c.codePointAt(0).toString(16)}}`); return s.length > n ? `${s.slice(0, n)} \u2026 (+${s.length - n})` : s; };
const scriptsOf = dir => { const t = plain(path.join(dir, 'package.json')); if (t === null) return {}; try { const s = JSON.parse(t.replace(/^\uFEFF/, '')).scripts || {}; return Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === 'string')); } catch { return null; } };
/* The files a line names, and what is in them: null when that cannot be compared (a link, too large, outside of the folder). An agent wrote these words, and on Windows only looking at \\host\share signs in to that computer. So the text alone says first whether a word stays in the folder, and no link on the way is followed. */
function filesIn(text, dir) {
  const out = {}; for (const w of text.split(/[\s"'`;&|()<>=,]+/)) { if (!w || w.startsWith('-')) continue;
    const rel = f => path.relative(dir, path.resolve(dir, f)).replaceAll('\\', '/'), r = rel(w); if (/^[\\/]{2}/.test(w) || /^[a-z]:/i.test(w) && (process.platform !== 'win32' || path.isAbsolute(r)) || path.isAbsolute(r) || /^\.\.(\/|$)/.test(r)) { out[w] = null; continue; }
    for (const end of ENDS) { const name = rel(w + end); let s, at = dir; try { for (const p of name.split('/')) { s = fs.lstatSync(at = path.join(at, p)); if (s.isSymbolicLink()) break; } } catch { continue; } if (s.isDirectory()) continue;
      try { out[name] = s.isFile() && s.size < 2e6 ? sum(fs.readFileSync(at)) : null; } catch { out[name] = null; } break; }
  } return out;
}
/* how the scripts were before any agent began: kept with the plan, because the copies go away */
export function scriptsNow(dir) { const s = scriptsOf(dir); return s && { scripts: Object.fromEntries(Object.entries(s).map(([n, t]) => [n, sum(t)])), files: Object.assign({}, ...Object.values(s).map(t => filesIn(t, dir))) }; }
/* since: 'changed' when a difference is seen, otherwise 'unknown'. Never "the same": PATH, settings and modules can start something else than the text says. */
export function startsOf(command, dir, began, project = dir, own = null) {
  const all = own || scriptsOf(dir) || {}, starts = [], names = new Set(), files = {}, then = began?.files || {}; let changed = false;
  const from = text => { if (!AWAY.test(text)) for (const [, n] of text.matchAll(RUNS)) for (const k of [`pre${n}`, n, `post${n}`]) if (Object.hasOwn(all, k) && !names.has(k) && names.size < 20) { names.add(k); starts.push({ name: seen(k, 80), text: seen(all[k]) }); Object.assign(files, filesIn(all[k], dir)); if (began && began.scripts[k] !== sum(all[k])) changed = true; from(all[k]); } };
  from(command); if (began && Object.entries(files).some(([f, h]) => then[f] !== h)) changed = true;
  /* a file that the command names itself was not noted at the start. In a copy it can be compared with the project */
  for (const [f, h] of Object.entries(filesIn(command, dir))) if (!Object.hasOwn(files, f)) { files[f] = h; if (Object.hasOwn(then, f) ? then[f] !== h : dir !== project && filesIn(f, project)[f] !== h) changed = true; }
  const list = Object.keys(files); return { starts, files: [...list.slice(0, 12).map(f => seen(f, 300)), ...(list.length > 12 ? [`\u2026 (+${list.length - 12})`] : [])], copy: dir !== project, since: changed ? 'changed' : 'unknown' };
}
export const steers = files => files.map(f => String(f?.file ?? f).replaceAll('\\', '/')).filter(steering);

/* The phases, as the team wrote them. A file of a team is only data: short texts, a sane number, and never a link that leads out of the copy. */
export function phasesIn(dir, file = FILE) {
  const f = path.join(dir, file); let raw;
  try { if (path.relative(fs.realpathSync(dir), fs.realpathSync(f)) !== path.normalize(file) || fs.statSync(f).size > 200000) throw new Error('not here'); raw = fs.readFileSync(f, 'utf8'); } catch { raw = null; }
  return phasesOf(raw, file);
}
/* The experts that the plan asks for. Only names of the ready ones in BotMates count: what such an agent is told comes from server/library.js, never from a file of the project. */
const teamOf = raw => [...new Set((Array.isArray(raw?.team) ? raw.team : []).filter(n => ROLES.some(r => r.name === n)))].slice(0, 8);
/* What the owner asked for, one thing after the other, and which phase answers for which. A list of a team is only data: short texts and sane numbers. */
const numbers = (x, most) => [...new Set((Array.isArray(x) ? x : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= most))].sort((a, b) => a - b);
/* A long request loses its parts on the way to a plan, so there the list must be given. Plans from before have none and stay good. */
const LONG = 600;
function complete(plan, text) {
  const { asked, phases, there } = plan; if (!asked.length) { if (String(text).length > LONG) throw new UserError(`The plan does not list what the owner asked for ("asked" in ${FILE}).`); return plan; }
  const lost = asked.map((t, i) => i + 1).filter(n => !there.includes(n) && !phases.some(p => p.covers?.includes(n)));
  if (lost.length) throw new UserError(`No phase covers what the owner asked for here: ${lost.slice(0, 10).map(n => `${n}. ${asked[n - 1]}`).join('; ')}${lost.length > 10 ? ` (+${lost.length - 10})` : ''}.`); return plan;
}
export function phasesOf(text, file = FILE) {
  let raw; try { if (text === null || text.length > 200000) throw new Error('not here'); raw = JSON.parse(text); } catch { throw new UserError(`The plan has no list of phases that can be read (${file}).`); }
  const asked = (Array.isArray(raw?.asked) ? raw.asked : []).map(t => line(t, 300)).filter(Boolean); if (asked.length > ASKED) throw new UserError(`The plan lists ${asked.length} things that the owner asked for. ${ASKED} are the most: put together what belongs together.`);
  const list = (Array.isArray(raw?.phases) ? raw.phases : []).map(p => ({ title: line(p?.title, 90), goal: line(p?.goal, 600), checks: (Array.isArray(p?.checks) ? p.checks : []).map(c => line(c, 300)).filter(Boolean).slice(0, 20), ...(numbers(p?.covers, asked.length).length ? { covers: numbers(p.covers, asked.length) } : {}) })).filter(p => p.title && p.goal);
  if (!list.length) throw new UserError(`The plan names no phase with a title and a goal (${file}).`); if (list.length > MOST) throw new UserError(`The plan has ${list.length} phases. ${MOST} are the most.`);
  const thin = list.find(p => !p.checks.length); if (thin) throw new UserError(`The phase "${thin.title}" does not say how it is checked (${file}).`);
  /* What a phase stands on, by title, because the owner may change the order. Said only when the plan is clear about it: without a word a phase needs all that comes before it. */
  const own = new Set(list.map(p => p.title)).size === list.length && list.length === raw.phases.length; if (own) raw.phases.forEach((p, i) => { if (Array.isArray(p.needs) && p.needs.every(n => Number.isInteger(n) && n >= 1 && n <= i)) list[i].needs = [...new Set(p.needs)].map(n => list[n - 1].title); });
  return { name: line(raw.name, 60), about: line(raw.about, 400), phases: list, team: teamOf(raw), asked, there: numbers(raw.there, asked.length) };
}
/* Whether a phase is really finished: its own last word, and the review and the test after the last change, looked for in the whole task. '' means yes. */
/* the last word of a report, on a line of its own beginning. "Types: PASS" and "PASS tests/a.test.js" are about one thing only, not the verdict. */
const MARK = '[\\s>*_`#\\p{Extended_Pictographic}\\u2713\\uFE0F-]*', NAMED = `^(${MARK})(?:([\\w -]{1,40}?)[*_\`]*(?:\\s*:|\\s+[\\u2013\\u2014-]\\s)${MARK})?`;
const VERDICT = new RegExp(`${NAMED}(CHANGES NEEDED|FAIL|APPROVED|PASS)\\b(.*)$`, 'u'), ALONE_IN_LINE = new RegExp(`${NAMED}(changes needed|fail|approved|pass)[\\s*_\`.!]*$`, 'iu'), SAYS = /verdict|result|decision|conclusion|status|overall|review|^qa/i, NO = /^(CH|FAIL)/;
/* The form is free, the meaning is not. A count of nothing ("FAIL: 0") and the proof that a test fails without the change are no verdict; "PASS 14/14" is one, "PASS 13/14" and "PASS tests/a.test.js" are not. */
const OLD = /^\W*(without|before) (the|this) (fix|change|repair)\W*(as expected)?\W*$/i, NONE = /^[\s*_`:=(]*(0|none|nothing)[\s*_`.)]*$/i;
function says(l, who) {
  const own = n => SAYS.test(n) || role(n) === role(who), a = ALONE_IN_LINE.exec(l), m = VERDICT.exec(l) || a && (a[2] ? own(a[2]) : /^[A-Z]/.test(a[3])) && a; if (!m) return ''; const [, mark, name, word, rest = ''] = m, w = word.toUpperCase();
  if (NONE.test(rest)) return ''; if (NO.test(w)) return w === 'FAIL' && (OLD.test(rest) || name && OLD.test(name.replace(/^\s*(without|before)\s*$/i, '$1 the change'))) ? '' : w;
  return name && !own(name) || /[\u274C\u26A0\u{1F534}\u{1F6D1}]/u.test(mark) || /^[\s*_`:=\u2013\u2014-]*(no|not|not yet)[\s*_`.]*$/i.test(rest) || /^\s+[\w@.-]*[/.]\w/.test(rest) && !/^\s+(\d+)\s*\/\s*\1(?!\.?\w|\/)/.test(rest) ? '' : w;
}
const verdict = i => String(i.result || '').split(/\r?\n/).map(l => says(l, i.who)).findLast(Boolean) || '';
/* The last line of the team. Only what was said since the last message counts. */
const lastWord = (items, asked = items.findLastIndex(i => i.kind === 'user' && !/^To [\w-]+: /.test(i.text))) => items.slice(asked + 1).filter(i => i.kind === 'text' && !i.who).flatMap(i => [...String(i.text || '').matchAll(/^[\s>*_`#-]*PHASE[*_`]*\s*:[\s*_`]*(complete|open|waits)\b(.*)$/gim)]).at(-1);
/* A turn without any work is left out of the looks (settled), but when the team was only asked for its last line, that line is the whole answer. What it says about "Explain the changes" is none. */
function finalWord(all, items = settled(all), asked) {
  let calm = false; const rest = all.slice(all.indexOf(items.at(-1)) + 1).filter(i => { if (i.kind === 'user') calm = explains(i.text); return !calm; }); return lastWord(rest, -1) || lastWord(items, asked);
}
/* "PHASE: waits: the project's database, `npm run db`": the sandbox does not let the team start it, so only the owner can. The command is the word of an agent: it is shown and never run, and one that is cut short, or hides a sign that nobody sees, is none. */
export function waitsFor(all) {
  const said = finalWord(all), m = said?.[1].toLowerCase() === 'waits' && /^([^`]*)`([^`]+)`[^`]*$/.exec(said[2]), command = m && m[2].trim();
  return command && command.length <= 200 && !/\p{C}|[^\S ]/u.test(command) ? { what: line(m[1].replace(/^[\s*_:.,\u2013-]+|[\s*_:,(\u2013-]+$/g, ''), 200), command } : null;
}
/* What a tester could not try, in its own words: "TESTED: partly (two real phones)". '' when it names nothing. */
const PART = 'Only a part of it was tested.', untried = i => line([...String(i.result || '').matchAll(/^[\s>*_`#-]*TESTED[*_`]*\s*:[\s*_`]*partly\b(.*)$/gim)].at(-1)?.[1].replace(/^[\s*_`:.,;(\u2013\u2014-]+|[\s*_`.)]+$/g, ''), 300);
/* With "do it all" the team is asked for that part once more. When the test passed again and the tester still names what cannot be tried on this computer, another round changes nothing: the step is finished, and the owner reads what is left to try. */
const askedAgain = items => { const k = items.findIndex(i => i.kind === 'user' && String(i.text || '').startsWith('This phase is not finished yet: ') && i.text.includes(PART)); return i => k >= 0 && items.indexOf(i) > k && stageOf(i.who) === 4 && saidBy(i) === 'part' && verdict(i) === 'PASS' && /\p{L}{3}/u.test(untried(i)); };
export function leftToTry(all) { const items = settled(all), late = askedAgain(items); return [...new Set(items.filter((i, k) => i.who && late(i) && !items.slice(k + 1).some(x => x.who === i.who && x.agentId === i.agentId && stageOf(x.who) === 4)).map(untried))]; }
/* The builders and the looks of a phase in the order they began, each look with what it is about */
function looksOf(items, alone = false) {
  /* work that changes files. Code that a writer of papers changes is still seen, because the files are compared with what the reviewer saw */
  const builds = i => i.who ? builder(i) : /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(i.name || '') && code(String(i.summary || ''));
  const first = i => i.agentId && items.find(x => x.who && x.agentId === i.agentId) || i, looked = i => [3, 4].includes(stageOf(i.who)) && (i.status === 'done' || i.status === 'failed' && i.agentId);
  /* a look that never began (refused, no agent) is none */
  const late = alone ? askedAgain(items) : () => false, list = items.flatMap(i => builds(i) ? [{ build: true, of: i, amid: i.amid }] : i.who && looked(i) ? [{ of: i, at: stageOf(i.who), who: i.who, name: named(i), id: i.id, agent: i.agentId, said: late(i) ? 'yes' : saidBy(i), fine: /^(APPROVED|PASS)$/.test(verdict(i)), early: i.early, beside: i.beside }] : []);
  const m = modulesOf(list.map(x => x.build ? { build: true, ...x.of.who ? first(x.of) : { job: '' } } : x));
  for (const x of list) { const i = x.of, f = i.who && first(i); x.scope = !f ? null : f === i ? (x.build ? touches : looksAt)(i, m) : (x.build ? touchesAgain : looksAgain)(f, messageOf(i, !x.build), m); }
  /* two share one look: one of them has the fixed name of a half, or two at the same time begin with one each. Then such a beginning counts as a half everywhere */
  const shared = at => { const l = list.filter(x => x.at === at); return l.some(x => halfAt(first(x.of)) || x.of !== first(x.of) && halfAgain({}, messageOf(x.of, true) || '') || l.some(y => x.beside?.includes(y.id) && halfOf(x.of) && halfOf(y.of) && halfOf(x.of) !== halfOf(y.of))); }, halved = { 3: shared(3), 4: shared(4) };
  for (const x of list) if (x.at) { const f = first(x.of); x.half = f === x.of ? halfAt(f, halved[x.at]) : halfAgain(f, messageOf(x.of, true) || '', halved[x.at]); }
  return { list, m, first };
}
/* Which half of a look nobody has begun since the last work, while the other half is at work: said at once, both look at the same time; said at the end of the phase, one waits for the other.
   Called when everything the manager sends at one moment has begun. A look that is at work counts as done here, and so does one that is just being woken (to: the agent it goes to). */
export function halfAlone(all) {
  const busy = i => i.status === 'running', to = i => { if (i.who || i.name !== 'SendMessage' || i.status === 'failed') return null; try { const id = String(JSON.parse(i.detail).to || ''); return all.findLast(x => x !== i && x.who && (x.agentId === id || x.called === id || x.who === id)); } catch { return null; } };
  const items = all.map(i => { const of = to(i), x = of ? { ...i, who: of.who, agentId: of.agentId, status: 'running' } : i; return x.who && busy(x) && [3, 4].includes(stageOf(x.who)) ? { ...x, status: 'done', result: 'PASS' } : x; }); if (items.some(i => i.who && busy(i) && builder(i))) return '';
  const { list } = looksOf(items), build = list.findLastIndex(x => x.build); if (build < 0) return '';
  for (const at of [4, 3]) { const now = list.slice(build + 1).filter(x => x.at === at); if (!now.length || !now.every(x => HALVES.includes(x.half))) continue; const left = HALVES.filter(h => !now.some(x => x.half === h)); if (left.length === 1) return left[0]; }
  return '';
}
/* The tests that are at work and that this repair would spoil. The review, or one of two testers, has said what is wrong while another test still runs: the repair begins at once, but its first change waits for these (Runner.untilTested).
   Only a test holds it: a suite or a browser on files that are half changed finds faults that are none. Who only reads runs nothing, and looks at the repair again anyway.
   Only a repair is held: new work beside a look at a finished part goes on as before. A builder that built what the test looks at and is woken after another look has ended repairs too, also when that look said yes: notes of a review that approved are often sent back. And no test that began while somebody was building: for that one the files never stood still. */
export function testsBefore(items, run) {
  const at = items.indexOf(run), look = i => i.who && [3, 4].includes(stageOf(i.who)); const again = k => !!run.agentId && items.slice(0, k).some(x => x !== run && x.agentId === run.agentId && builder(x)); if (at < 0 || !run.amid || !builder(run)) return [];
  return items.filter((t, k) => k < at && run.amid.includes(t.id) && t.status === 'running' && stageOf(t.who) === 4 && !t.early && items.slice(items.findLastIndex((x, n) => n < k && x.who && builder(x)) + 1, at).some(x => look(x) && x.status === 'done' && (again(k) || saidBy(x) === 'no')));
}
/* For work that belongs to no plan: who said no, was cut short or could try nothing, and was not answered since. Empty when nobody did. */
export function saidNo(all) { const { list, m } = looksOf(settled(all)); return [...new Set(openIn(list, [], [...m.sure, ...m.more]).filter(x => ['no', 'none', 'cut'].includes(x.why)).flatMap(x => x.names))]; }
/* whether the newest work still waits for a yes of somebody in the team: silence is no yes */
export function unseen(all, team = []) { const { list, m } = looksOf(settled(all)); return openIn(list, [3, 4].filter(n => team.some(a => stageOf(a) === n)), [...m.sure, ...m.more]).length > 0; }
export function missing(all, team = [], files = [], alone = false) {
  const items = settled(all), asked = items.findLastIndex(i => i.kind === 'user' && !/^To [\w-]+: /.test(i.text)), has = n => team.some(a => stageOf(a) === n);
  /* "complete" with an exception is not complete */
  const said = finalWord(all, items, asked);
  if (!said) return 'The last line does not say whether the phase is complete.'; const more = said[2].replace(/^[\s*_`:.,\u2013-]+|[\s*_`]+$/g, '');
  if (said[1].toLowerCase() === 'waits') return `Nobody can see what the owner has to start. The line is ${WAITS}, with one command of at most 200 signs in backquotes.`;
  if (said[1].toLowerCase() === 'open' || more) return line(more, 600) || 'The team says that the phase is not complete.';
  const { list, m, first } = looksOf(items, alone);
  /* work under no name that may touch everything: with two modules each of them is looked at again, otherwise it needs a look at everything */
  const parts = [...m.sure, ...m.more, ...(m.sure.length < 2 && list.some(x => x.build && !x.scope && !(x.of.who && !first(x.of).all && partOf(first(x.of).job))) ? [''] : [])];
  const changed = list.some(x => x.build) || files.some(f => code(String(f?.file ?? f))), open = openIn(list, [3, 4].filter(n => has(n) && (n === 4 || changed)), parts); if (!open.length) return '';
  /* everything that is open at once: a round for each would cost the owner a round each */
  const who = (why, at) => [...new Set(open.filter(x => x.why === why && (!at || x.at === at)).flatMap(x => x.names))].join(' and '), is = why => open.some(x => x.why === why), never = (at, did) => open.some(x => x.why === 'never' && x.at === at) && `Nobody has ${did} the last change${who('never', at) ? ` of ${who('never', at)}` : ''}.`;
  const half = (at, did) => open.filter(x => x.why === 'half' && x.at === at).map(x => `Nobody has ${did} the last change${x.names.length ? ` of ${x.names.join(' and ')}` : ''} in full: the half "[all: ${x.half}]" is missing.`).join(' ');
  return [never(3, 'reviewed'), half(3, 'reviewed'), never(4, 'tested'), half(4, 'tested'), is('none') ? 'The test could not be done.' : is('part') && PART, is('cut') && `${who('cut')} was stopped before the report. Have that part looked at again.`,
    is('no') && `The last report of ${who('no')} still says that it is not right. Have it repaired and looked at again, or let the same agent look again (SendMessage).`, is('mute') && `The last report of ${who('mute')} has no verdict. A reviewer ends with a line APPROVED or CHANGES NEEDED, a tester with a line PASS or FAIL.`,
    (is('half') || m.sure.length || m.more.length || list.some(x => x.at && x.scope)) && 'A look at everything has a description, or a message, that begins with "[all]", one at a module with its name, such as "[Orders]". The same holds for a repair.'].filter(Boolean).join(' ');
}
/* "All tests pass" is the word of an agent. What the computer saw last counts more. */
const red = c => { const bad = (c.work.proof || []).filter(p => !p.ok).map(p => `"${p.command}"`); return bad.length ? `BotMates saw that the last run of ${bad.join(' and ')} failed. Repair what is wrong and run exactly that again in full, with nothing behind it such as "| tail", until it passes.` : ''; };
const named = i => i.part ? `${i.who} (${i.part}${i.half && !i.all ? `: ${i.half}` : ''})` : i.who;
/* The message to a woken agent, from what is kept of the call. null when it cannot be read, or was cut short: for a builder any word may be missing then, for a look its beginning is enough. */
const messageOf = (i, start) => { if (start && !i.detail) return ''; try { const m = JSON.parse(i.detail).message ?? ''; return typeof m === 'string' ? m : null; } catch { return start ? /"message":\s*"((?:[^"\\]|\\.){1,200})/.exec(i.detail)?.[1].replace(/\\n/g, '\n') ?? null : null; } };
/* What a look came to. A tester who says in the fixed line that nothing was tried was held up, also when the report says FAIL, and another one may try. Words about it somewhere in the report take no clear FAIL away. */
const saidBy = i => { if (i.status === 'failed') return 'cut'; const tried = stageOf(i.who) === 4 ? triedOf(i.result) : '', w = verdict(i); return tried === 'none' && !(NO.test(w) && !/^[\s>*_`#-]*TESTED[*_`]*\s*:/im.test(i.result)) ? 'none' : NO.test(w) ? 'no' : tried || (w ? 'yes' : 'mute'); };

const files = (spare = []) => `Write the plan into these two files, and change nothing else in the project:
- docs/product/PLAN.md: who it is for, what is there already, how it is built, the rules that are never broken, and the phases.
- ${FILE}: {"name": "...", "about": "one sentence", "asked": ["one thing the owner asked for", "..."], "there": [], "phases": [{"title": "a few words", "goal": "what somebody can do after it, in one or two sentences", "checks": ["how one sees that it works", "..."], "covers": [1, 2], "needs": [1]}]}. "asked" holds every separate thing that the request names, in its order and with its numbers, limits and names, also the small ones, and nothing that it does not name. "covers" has the places in that list (the first is 1) that the phase builds, and a check of the phase shows each. "there" has the places of what works already and was seen working. Each place stands in at least one of them. "needs" has the numbers of the earlier phases that this one really stands on, [] for none: when a phase is stuck, those that do not need it are built meanwhile. In doubt name one more. One to ${MOST} phases, only those that are still to be done, in the order they are built.${spare.length ? ` Beside "phases" stands "team": the experts that these phases really need and the team does not have, in exactly these names, or []: ${spare.join(', ')}. They join with the plan.` : ''}`;
const ALONE = 'The owner gave this one request and wants the finished product. Nobody is there to answer, so ask no question and wait for no approval: choose what is best for the people who will use it, prefer what can be changed later, and write each decision down with its reason. What only the owner can give (an account, a key, a domain, a payment, a legal text) gets a stand-in that works on this computer and is named as one. Files that steer agents or run by themselves (.claude, CLAUDE.md, AGENTS.md, .github, nearly every other name that begins with a dot, Git hooks, install scripts of npm) always wait for the owner and stop everything until then, so do without them; what you would put there, a CI setup for example, goes into docs/ as a proposal.';
const SKILL = path.join(SHELF, 'whole-product.md'), WAITS = '"PHASE: waits: what it is, `the command that starts it`"';
/* said when the owner presses "Go on" */
const UNHEARD = 'The owner is not here to allow this, so it was not allowed. Do not try to reach the same thing in a way that avoids the question. Find a way that needs no permission, or leave this part out, use a stand-in that is named as one, and say in the report what the owner has to allow or do.';
export const begun = command => `The owner says that this runs now: \`${command}\`. See whether it answers, and go on where you stopped. If it does not answer, end with the same last line again.`;
const FETCHES = /\b(?:npm|pnpm|yarn)\b[^;|]*?\s(?:i|ci|install|add)\b/, FETCH = 'The owner now lets this team fetch packages from npm by itself, here in the sandbox and without a question. Nothing was started by hand. Fetch what the plan names and go on where you stopped. What still needs the owner, such as a database program, holds up only the part that needs it.';
export const planText = (text, alone = false, spare = []) => `Plan a whole product

${text}

This is the plan for a whole product, not the product itself. Build nothing yet. Read ${SKILL} first, and give its path to each agent who works on this.
The folder may be empty, or hold a product that is already begun or in use. Look first at what is really there, run its tests (if the sandbox stops their database, end at once with the line ${WAITS}: the owner starts it), and plan from there to a product that real customers can use. What works stays.
Let the product manager say who it is for and what each phase must show, and the architect how it is built and in which order. Then let the reviewer (the one for security too, if there is one) look for what is missing, too large or in the wrong order, and correct it. For screens with a new look, the plan says in a few lines how it looks and feels, decided by who designs it from what the product is for, and the design system is made before the first screen; show no looks to choose from now.
${alone ? ALONE : 'Ask the owner only what would change the plan and what nobody else can decide, all at once, at most four questions, each with your recommendation first. Decide the rest yourself and write it down.'}
${files(spare)}
Then tell the owner in short, plain words: what they will have at the end, the phases, what you decided for them, and what only they can give (accounts, keys, a domain, legal texts). See now which programs of the whole plan this computer lacks, and name each with the command that installs it and the phase that needs it: later it stops the work.`;
/* what of the request this phase answers for. The last look answers for all of it */
const asks = (j, p) => { const all = (j.asked || []).map((t, i) => [i + 1, t]), mine = p.last ? all : all.filter(([n]) => p.covers?.includes(n)); return mine.length ? `${p.last ? 'Everything the owner asked for. Try each one yourself in the running product, and write into docs/product/PROGRESS.md each that does not work, with its number' : 'Of what the owner asked for, this phase answers for these. Each was seen working too'}:\n${mine.map(([n, t]) => `- ${n}. ${t}`).join('\n')}\n` : ''; };
export const phaseText = (j, n, spare = []) => { const p = j.phases[n], last = p.last; return `${p.title}

This is phase ${n + 1} of ${j.phases.length} of "${j.name}". ${p.added ? 'The last look at the whole product added this phase to the plan.' : j.alone ? 'The owner asked for the whole product in one request, and the team made the plan.' : 'The owner has agreed to the plan.'} Do not ask for approval of it again. Read docs/product/PLAN.md, docs/product/PROGRESS.md if it is there, and ${SKILL} (its path is for your agents too). What PROGRESS.md names as weak and could show data to the wrong person or lose work is repaired first.
What the owner asked for, word for word, between the two lines:
-----
${String(j.text || '').trim()}
-----

Goal of this phase: ${p.goal}
It is complete when each of these was seen working:
${p.checks.map(c => `- ${c}`).join('\n')}
${asks(j, p)}${last ? `
Look at the whole product with fresh eyes, as if somebody else had made it. Start it from a clean copy, use it as each kind of user, and go through the list "ready for real customers" in the skill, line by line. Repair what is wrong. If something large is missing that the owner's request needs, do not begin it here: write it as at most ${MORE} more phases into ${FILE}, which then holds only these.
` : `
Later phases are not part of this task: ${j.phases.slice(n + 1).map(x => x.title).join('; ') || 'none'}. Leave the way open for them.${j.phases.some(x => x.aside) ? `\nNot finished, and not in the project yet: ${j.phases.filter(x => x.aside).map(x => x.title).join('; ')}. This phase does not need it: do not build it, do not wait for it and do not rely on it.` : ''}
`}
How to work:
- First see whether the database, or whatever else nearly all tests need, answers. If the sandbox stops it, now or later, end at once with the line ${WAITS}: the owner starts it, and you go on.
- Is something missing that only a part of this phase needs, such as a program to install? Then that part alone waits: build and test everything else first, write also what needs it, and end with that line only when nothing else is left to do.
- Take the full way: design, build, one review and one test of the whole at the same time, product check. When server and screens both changed, two testers start together: "[all: server]" (data, rights, long checks) and "[all: screens]" (in the browser). Each gets its points of the list above word for word, and a point that holds for every part goes to both. After repairs both look again at the same time, each at its half, also when the repair touched only one half.
${last || n % 3 === 2 ? `- If people see screens, whoever tests them also looks at all important screens side by side, once: the second part of ${path.join(SHELF, 'design-check', 'new-look.md')}.
` : ''}- Each reviewer ends the report with a line APPROVED or CHANGES NEEDED, each tester has a line PASS or FAIL. Nobody changes a file while the last review and the last test run: they count only for what they saw. Tests are written before them, and what a test run leaves behind is ignored by Git.
- Everything from before must still work: QA runs all its tests once, at the end, and after a later repair only what that touches.${last ? ' Every long check is run once more too, also the one of the speed with a lot of data.' : ' A check that takes more than five minutes (the speed with a lot of data, faults planted one after the other, the rehearsal of an upgrade) is one of them only when this phase changed what it looks at, and then only for that part where it can be divided. For each one that is left out, QA names its last result and why it still holds.'} Data from before must survive: when saved data changes its form, QA fills the version before with data, brings it over the way a customer's would come over, and compares.
- ${j.alone ? ALONE : 'Decide small things yourself and write them down. Ask the owner only when nobody else can decide and the work cannot go on without it.'}
- At the end write into docs/product/PROGRESS.md, in short: what works now, how it was checked, what was decided, what is weak or not checked, also every risk that you name to the owner: the next phase knows only what stands there. In at most eight lines for the whole product: which kinds of fault were sent back, and what prevents each from now on. Every builder gets these lines. Write it yourself: an agent that builds anything after the last review and test makes both of them out of date.
${j.alone && spare.length && !last ? `- Does a later phase need an expert whom the team lacks? Its name in "team" in ${FILE} lets it join after this one: ${spare.join(', ')}.\n` : ''}The very last line of your answer to the owner is exactly "PHASE: complete" when every point above was seen working, or "PHASE: open: " and what is missing.`; };
/* when only the look at the last change is missing, only that is asked for: everything else was seen already */
const SMALL = /^(Nobody has (reviewed|tested) the last change|These files were changed after the review|These files changed while the review ran|The last report of .* has no verdict|.* was stopped before the report)/;
export const again = why => `This phase is not finished yet: ${why}\n${SMALL.test(why) && !/ still says that it is not right|The test could not be done|Only a part of it was tested/.test(why) ? 'Now that nobody builds, have what changed last, and what it touches, reviewed and tested, both at the same time and while the files stand still, with descriptions that begin with "[all]", and repair what they find. What was seen working before does not have to be tried again.' : 'Go on with exactly that: repair or build what is missing, have the last change reviewed and tested, and look at every point of the phase again.'}${why.includes(PART) ? ' Try the part that was not tested in another way. If this computer cannot do it at all, the tester names in its last line which part and why: "TESTED: partly (...)".' : ''} If something cannot be done here at all, say what and why, and what the owner would have to do. End with the line "PHASE: complete" or "PHASE: open: " and what is missing, or ${WAITS}.`;
const STUCK = new Set(['open', 'waits', 'look', 'script', 'clash', 'circle']);
const ofPlan = f => f === FILE || /^docs\/.*\.md$/.test(f);
const badPlan = (why, spare) => `The plan cannot be used yet: ${why}\n${files(spare)}`;
const LAST = { title: 'The whole product, with fresh eyes', goal: 'Somebody who did not build it uses the whole product, finds what is wrong or missing, and it is repaired.', checks: ['It starts from a clean copy the way the README says', 'Each kind of user can do their work from beginning to end', 'Every line of "ready for real customers" is done, or named as not done with its reason', 'All tests pass'], last: true };

export class Journeys {
  /* resume: goes on with a task that was stopped. delay: after the last word of a task the reason of a stop is still written down */
  constructor({ store, desk, runner, resume, changed = () => {}, delay = 1500, patience = 60000 }) { Object.assign(this, { store, desk, runner, resume, changed, delay, patience }); this.asked = new Map(); this.refused = new Map(); runner.unheard = (c, r) => this.again(c, r); this.watch = setInterval(() => this.nobody(), Math.min(15000, patience / 4)).unref(); store.data.journeys ||= []; this.locks = new Map(); this.timers = new Map(); this.marks = new Map(); this.hold = 30000; }
  get all() { return this.store.data.journeys; }
  one(id) { const j = this.all.find(j => j.id === id); if (!j) throw new UserError('This product plan is not there any more.'); return j; }
  of(projectId) { return this.all.findLast(j => j.projectId === projectId && j.state !== 'off'); }
  chat(id) { return id ? this.store.data.chats.find(c => c.id === id && c.work?.state !== 'removed') : null; }
  /* nobody works on it right now */
  idle(j) { const c = this.chat(this.now(j)?.chatId || j.plan); return !c || this.runner.status(c.id) === 'idle'; }
  save(j) { this.store.save(true); this.changed(j.projectId); }
  /* The phase that is being done. One that is stuck stands aside while others can be built that do not need it; when there are none left, its turn comes again. Once the owner has answered, it is the next one after what is being done now. */
  now(j, fresh) { return j.state === 'running' ? !fresh && j.phases.find(p => !p.done && !p.aside && p.chatId) || j.phases.find(p => !p.done && p.aside?.ready) || j.phases.find(p => !p.done && !p.aside && this.may(j, p)) || j.phases.find(p => !p.done && p.aside) || j.phases.find(p => !p.done) : null; }
  may(j, p, seen = new Set()) {
    if (!j.phases.some(x => x.aside)) return true; if (p.last || !p.needs || seen.has(p)) return false; seen.add(p);
    return p.needs.every(t => { const x = j.phases.find(x => x.title === t); return !x || x.done || !x.aside && this.may(j, x, new Set(seen)); });
  }
  /* Only for a team that goes on by itself, and only what concerns this one phase. It makes room for what can be built, and for one that the owner has answered. What a second phase waits for as well, such as the database, is asked for at once: every other one would stop there too. */
  setAside(j, why, note) {
    const p = this.now(j); if (!j.auto || j.paused || !p?.chatId || p.aside || !STUCK.has(why) || why === 'waits' && j.phases.some(x => x.aside?.command && x.aside.command === j.command)) return false;
    p.aside = { why, note, at: Date.now(), ...(why === 'waits' ? { command: j.command, folder: j.folder } : {}) }; const next = this.now(j); if (next.aside && !next.aside.ready) { delete p.aside; return false; }
    for (const k of ['why', 'note', 'seen', 'command', 'folder']) delete j[k]; this.save(j); this.poke(j.projectId); return true;
  }
  /* a pause and the limit in dollars hold whatever would begin new work */
  held(j) { const why = j.paused ? 'paused' : j.most && this.spent(j) >= j.most ? 'money' : ''; if (why) this.wait(j, why); return !!why; }
  /* Its turn again. What was not good enough gets new tries once, with what was built meanwhile in its copy. */
  async comeBack(j, p) {
    const { why, ran, command } = p.aside, c = this.chat(p.chatId); delete p.aside; p.late = true; const fresh = why === 'open' && !p.again; if (fresh) { p.again = true; delete p.tries; } this.save(j); if (!c || this.stands(c) !== '') return false;
    if (ran) { await this.push(j, p, c, ran === FETCH ? FETCH : begun(command), '', true); return true; }
    if (fresh) try { await this.desk.refresh(c.id); return true; } catch (e) { if (!(e instanceof UserError)) throw e; }
    return false;
  }
  ids(j) { return [j.plan, ...(j.plans || []), ...(j.phases || []).flatMap(p => [p.chatId, ...(p.old || [])])]; }
  spent(j) { return this.ids(j).reduce((n, id) => { const c = this.store.data.chats.find(c => c.id === id); return n + (!c ? 0 : this.desk.budget ? this.desk.budget.spent(c) : c.spent ?? c.used?.cost ?? 0); }, 0); }
  view(projectId) {
    const j = this.of(projectId); if (!j) return null; const p = this.now(j), c = this.chat(p ? p.chatId : j.plan), s = c ? this.runner.status(c.id) : 'idle';
    return { id: j.id, name: j.name || '', about: j.about || '', text: line(j.text, 300), state: j.state, auto: !!j.auto, npm: !!j.npm, most: j.most || 0, spent: Math.round(100 * this.spent(j)) / 100, ...(this.desk.needs ? this.desk.needs.view(j, this.desk.needs.ofPlan(j, s === 'idle')) : {}), urgent: !!c?.urgent, paused: !!j.paused, why: s === 'idle' ? j.why || '' : '', note: s === 'idle' ? j.note || '' : '', ...(s === 'idle' && j.why === 'waits' ? { command: j.command, folder: j.folder, ...startsOf(j.command, j.folder, j.began, this.store.project(projectId).path) } : {}), seen: j.state === 'agree' ? this.mark(j) : s === 'idle' && ['add', 'look', 'script'].includes(j.why) ? j.seen || '' : '', next: j.why === 'money' ? this.next(j) : 0,
      /* it goes on without the owner, but nobody works right now */
      rest: s !== 'idle' || !c ? '' : c.goOnAt ? 'later' : c.work.state === 'queued' ? this.desk.budget?.full() ? 'day' : 'line' : '', joins: j.state === 'agree' ? (j.team || []).filter(n => this.spare(j.projectId, j).includes(n)).map(titled) : [], asks: s === 'waiting', works: s === 'working', chatId: c?.id || null,
      ...(j.state === 'agree' && j.asked?.length ? { asked: j.asked.map((t, i) => ({ text: t, steps: j.phases.flatMap((x, k) => x.covers?.includes(i + 1) ? [k + 1] : []) })) } : {}),
      phases: (j.phases || []).map(x => ({ title: x.title, goal: x.goal, checks: x.checks, done: !!x.done, ...(x.done && x.untried ? { untried: x.untried } : {}), ...(x.aside ? { aside: x.aside.why, asideNote: x.aside.note || '', ...(x.aside.ready ? { ready: true } : x.aside.command ? { start: { command: x.aside.command, folder: x.aside.folder, ...startsOf(x.aside.command, x.aside.folder, j.began, this.store.project(projectId).path) } } : {}) } : {}), now: x === p, chatId: this.chat(x.chatId)?.id || null })) };
  }

  async start({ projectId, text, alone, most, mode, model, npm }) {
    const p = this.store.project(projectId), old = this.of(projectId); text = String(text || '').trim();
    if (p.personal || p.studio) throw new UserError('A whole product needs a project of its own.'); if (p.linked) throw new UserError('This does not work for linked projects yet.');
    if (old && old.state !== 'done') throw new UserError('This project has a product plan already. End it first.'); if (!text) throw new UserError('Write what the product should be, or how it should go on.'); if (text.length > 30000) throw new UserError('This text is too long. Put it into a file of the project and name the file here.');
    if (!this.store.agents(p).length) throw new UserError('A whole product needs a team. Add agents to this project first.');
    if (alone && [3, 4].some(n => !this.store.agents(p).some(a => stageOf(a.name) === n))) throw new UserError('To do it all without you, the team needs a reviewer and a tester. Add them to this project first.');
    this.able(model); if (mode === 'plan') mode = 'default';   /* "Plan only" may write no file, not even the plan */
    most = this.dollars(most); const began = scriptsNow(p.path), c = await this.desk.create(projectId, planText(text, !!alone, this.spare(projectId)), mode, model || '', npm === true ? { npm: true } : {}); c.title = 'Plan a whole product';
    const j = { id: randomUUID(), projectId, text, alone: !!alone, auto: !!alone, ...(npm === true ? { npm: true } : {}), most, mode: mode || 'default', model: model || '', state: 'planning', plan: c.id, phases: [], at: Date.now(), began };
    this.store.data.journeys = this.all.filter(x => x.projectId !== projectId); this.all.push(j); this.save(j); return this.view(projectId);
  }
  /* Codex does everything alone, so no step would ever have a review. The usual model may also change while a plan runs. */
  able(model) { if (this.runner.connections.who(model || this.store.data.usual || '') === 'codex') throw new UserError('A whole product needs a team with a reviewer, and Codex works alone. Choose another model.'); }
  /* The ready experts that a plan may still ask for: not who is there, not whom the owner does not need, and not one that came with this plan and was taken out again. */
  spare(projectId, j) { const p = this.store.project(projectId), have = new Set(this.store.agents(p).map(a => role(a.name))); return ROLES.map(r => r.name).filter(n => !have.has(n) && !p.noNeed?.includes(n) && !j?.joined?.includes(n)); }
  /* They get the words of BotMates, and what the others were told about the field of the project. The next step starts with them. */
  join(j, names, c) {
    const may = this.spare(j.projectId, j), fields = this.store.agents(this.store.project(j.projectId)).map(a => fingerprint(a.instructions)?.field.split('\n\n')[0]).filter(Boolean), domain = fields.find((f, i) => fields.indexOf(f) !== i), came = [];
    for (const n of names.filter(n => may.includes(n))) { const r = ROLES.find(r => r.name === n); try { this.store.createAgent(j.projectId, { name: n, title: r.title, tools: r.tools, instructions: instructionsFor(r, { domain }) }); came.push(n); } catch (e) { console.error(`${n} could not join the team:`, e.message); } }
    if (!came.length) return came; (j.joined ||= []).push(...came); this.runner.reload(j.projectId); if (c) this.came(c, came); return came;
  }
  came(c, names) { this.desk.tell(c, `${names.map(titled).join(', ')} joined the team, because the plan needs this work.`); }
  /* the plan as one short name: the owner agrees to what the page showed */
  mark(j) { return createHash('sha256').update(JSON.stringify(j.asked?.length ? [j.phases, j.team, j.asked, j.there] : j.team?.length ? [j.phases, j.team] : j.phases)).digest('hex').slice(0, 16); }
  /* the limit after "allow more": the same amount again */
  next(j) { return Math.ceil(this.spent(j)) + (j.step || j.most || 10); }
  async files(c) {
    if (!c.work.dir || !fs.existsSync(c.work.dir)) throw new UserError('This task has no copy of the project any more.');
    /* one look for all checks, and only what was looked at is added. Not desk.count: there a folder that cannot be read looks like one without changes */
    return this.desk.copies.checked(c.work.dir);
  }
  dollars(n) { n = Number(n || 0); if (!(n >= 0 && n <= 100000)) throw new UserError('Write the limit as a number of dollars.'); return n; }
  /* The one time the owner agrees. The plan goes into the project, so every phase and everybody later finds it there. */
  agree(id, { auto, most, seen } = {}) { return this.alone(this.one(id), j => { if (seen && j.state === 'agree' && seen !== this.mark(j)) throw new UserError('The plan has changed since you read it. Look at it again.'); if (auto !== undefined) j.auto = !!auto; if (most !== undefined) j.most = this.dollars(most); return this.take(j); }); }
  async take(j) {
    if (j.state !== 'agree') throw new UserError('This plan is not ready to agree to.'); const c = this.chat(j.plan); if (!c?.work?.dir) throw new UserError('The task with the plan is gone. Make a new plan.');
    this.desk.settled(c.id); const { tree, files: all, read } = await this.files(c), plan = complete(phasesOf(await read(FILE)), j.text), other = all.map(f => f.file).filter(f => !ofPlan(f) || steering(f)); if (this.over(j)) return; if (JSON.stringify([plan.phases, plan.team, plan.asked, plan.there]) !== JSON.stringify([j.phases, j.team || [], j.asked || [], j.there || []])) throw new UserError('The plan has changed since you read it. Look at it again.'); if (other.length) throw new UserError(`The plan also changed other files (${names(other)}). Open its task, look at them, and add it there first.`);
    if (all.length) this.fits(await this.desk.add(c.id, tree)); if (this.over(j)) return; Object.assign(j, { name: plan.name || this.store.project(j.projectId).name, about: plan.about, phases: [...plan.phases, { ...LAST }], state: 'running' }); delete j.why; delete j.note; this.join(j, plan.team, c); this.save(j);
  }
  /* whether the list of phases was in what the owner added from the task of the plan itself: then its copy has nothing new any more */
  async gave(c) { for (const u of this.desk.parts(c)) if ((await this.desk.copies.between(c.work.dir, u.before, u.after)).includes(FILE)) return true; return false; }
  /* ended, or its project was removed: nothing more is added, started or written down */
  over(j) { return j.state === 'off' || !this.all.includes(j); }
  fits(r) { if (r.moved) throw new UserError('The files changed since you looked at them. Look at them again.'); if (r.conflicts?.length) throw new UserError(`These files were changed in the project meanwhile: ${r.conflicts.slice(0, 5).join(', ')}. Open the task and bring in the changes first.`); }
  /* May the team fetch packages from npm (server/npmdoor.js)? The owner says so for the whole product, never an agent, and each of its tasks carries it. */
  /* Who works at this moment goes on as before; everybody gets it with their next start. */
  /* a yes that was taken back while the task was being made */
  agreed(c, j) { if (c.work?.npm && !j.npm) delete c.work.npm; }
  async npm(id, on) {
    const j = this.one(id); if (on && !['running', 'planning', 'agree'].includes(j.state)) throw new UserError('Nothing is being built right now.'); if (!!j.npm === on) return; if (on) j.npm = true; else delete j.npm;
    /* a no counts at once and for every task there ever was, also for one that works right now */
    for (const c of (on ? [j.plan, ...j.phases.filter(p => !p.done).map(p => p.chatId)] : this.ids(j)).map(x => this.store.data.chats.find(c => c.id === x)).filter(c => c?.work)) { if (on) c.work.npm = true; else { delete c.work.npm; this.runner.door.shut(c.id); } if (this.runner.status(c.id) === 'idle') this.runner.close(c.id); } this.save(j); if (!on) return;
    /* a step that stands still, or aside, because it asked the owner to fetch packages by hand goes on by itself */
    return this.alone(j, async () => {
      if (j.state !== 'running') return; for (const x of j.phases) if (!x.done && x.aside?.why === 'waits' && FETCHES.test(x.aside.command)) { x.aside.ready = true; x.aside.ran = FETCH; } this.save(j);
      const p = this.now(j), c = this.chat(p?.chatId); if (!j.paused && j.why === 'waits' && !p.aside && FETCHES.test(j.command) && c && this.runner.status(c.id) === 'idle') await this.push(j, p, c, FETCH, '', true);
    });
  }
  /* also while a step is being built: it counts from the next look on */
  limit(id, most) { const j = this.one(id); if (!['running', 'planning'].includes(j.state)) throw new UserError('Nothing is being built right now.'); j.most = this.dollars(most); delete j.step; this.save(j); if (j.why === 'money' && (!j.most || this.spent(j) < j.most)) { delete j.why; this.save(j); this.poke(j.projectId); } }
  pause(id) { const j = this.one(id); if (j.state !== 'running') throw new UserError('Nothing is being built right now.'); j.paused = true; this.save(j); }
  /* The owner puts the steps that are not done into another order. list: [{ at: place now, title }, ...], so an order for a list that has changed meanwhile is refused.
     The step that is being done can be put off too, when nobody works on it: its task stays as it is, and the step begins anew when its turn comes. */
  order(id, list, calm = () => {}) {
    return this.alone(this.one(id), async j => {
      if (j.state !== 'running') throw new UserError('Nothing is being built right now.'); const left = j.phases.filter(p => !p.done), to = (Array.isArray(list) ? list : []).map(x => left.find(p => p === j.phases[x?.at] && p.title === x.title));
      if (to.length !== left.length || to.includes(undefined) || new Set(to).size !== to.length) throw new UserError('The steps have changed since you looked at them. Look at them again.');
      const p = this.now(j), c = this.chat(p.chatId), then = this.now({ ...j, phases: [...j.phases.filter(p => p.done), ...to] }, true); if (then !== p && p.chatId) {
        if (c && (this.runner.status(c.id) !== 'idle' || c.work?.state === 'copying')) throw new UserError('The team works on the first step right now. Stop it, or wait until it is done. Then you can put it off.');
        if (c) { calm(c); this.unstart(c); } (p.old ||= []).push(p.chatId); for (const k of ['chatId', 'tries', 'reviewed', 'half', 'blind', 'unsteady', 'untried', 'undone', 'aside', 'again', 'late']) delete p[k]; for (const k of ['why', 'note', 'seen', 'command', 'folder']) delete j[k];
      }
      j.phases = [...j.phases.filter(p => p.done), ...to]; this.save(j);
    });
  }
  /* The owner has answered a step that stands aside: what it waited for runs now, or it may try again. title: a list that has changed meanwhile is refused. */
  ready(id, title) {
    return this.alone(this.one(id), async j => {
      const p = j.phases.find(x => !x.done && x.aside && x.title === title); if (j.state !== 'running' || !p) throw new UserError('This step does not wait any more.'); if (!['waits', 'open'].includes(p.aside.why)) throw new UserError('Open the task of this step first, and look at it there.');
      for (const x of j.phases) if (x === p || p.aside.command && x.aside?.command === p.aside.command) { x.aside.ready = true; if (x.aside.why === 'waits') x.aside.ran = true; } this.save(j);
      /* the one that is being done may wait for the very same: then it runs for that one too */
      const now = this.now(j), c = this.chat(now.chatId); if (!j.paused && j.why === 'waits' && p.aside.command === j.command && !now.aside && c && this.runner.status(c.id) === 'idle') await this.push(j, now, c, begun(j.command), '', true);
    });
  }
  /* The owner says: go on. What that means depends on why it waits. */
  go(id, seen) {
    return this.alone(this.one(id), async j => {
      const p = this.now(j), c = this.chat(p ? p.chatId : j.plan), why = j.why; if (j.state === 'done') throw new UserError('This product is finished.'); delete j.paused;
      if (c && this.runner.status(c.id) !== 'idle') return this.save(j);
      if (why === 'money') { const to = this.next(j); j.step ||= j.most; j.most = to; }
      else if (['add', 'look', 'script'].includes(why)) { /* the page sends back which files it showed: a yes is only for these */ const want = String(seen || ''); if (!want || want !== j.seen) throw new UserError('The files changed since you looked at them. Look at them again.'); delete j.why; delete j.note; delete j.seen; this.fits(await this.desk.add(c.id, want)); if (this.over(j)) return; }
      else if (why === 'waits' && c && j.phases.forEach(x => { if (x.aside?.command === j.command) x.aside.ran = true; }) === undefined) return this.push(j, p || j, c, begun(j.command), '', true);
      else if (why === 'more') j.moreOk = true;
      else if (why === 'undone') for (const x of j.phases) delete x.undone;
      else if (why === 'circle' && c) { delete c.circle; await this.resume(c); }
      else if (why === 'budget' && c && c.interrupted !== 'budget') this.desk.budget.allow(c);
      else if (why === 'gone' && !p) { const n = await this.desk.create(j.projectId, planText(j.text, j.alone, this.spare(j.projectId)), j.mode, j.model, j.npm ? { npm: true } : {}); this.agreed(n, j); n.title = 'Plan a whole product'; (j.plans ||= []).push(j.plan); Object.assign(j, { plan: n.id, state: 'planning', phases: [] }); }
      else if (why === 'gone' && p) { (p.old ||= []).push(p.chatId); delete p.chatId; delete p.tries; }
      else if (why === 'failed' && c) await this.desk.retry(c.id);
      else if (c?.interrupted) await this.resume(c);
      else if (why === 'open' && c) p ? delete p.tries : delete j.tries;
      /* said here, where the page can show what the project brings along and ask */
      if (p && !p.chatId) await mustTrust(this.store.project(j.projectId));
      delete j.why; delete j.note; this.save(j);
    });
  }
  /* What a reviewer saw: the copy when the review began, and only if it was the same at the end. Whatever changes it later, also a command, is seen that way. */
  saw(chatId, item) {
    if (!item?.who || stageOf(item.who) !== 3 || !['running', 'done'].includes(item.status)) return; const j = this.all.find(j => j.state === 'running' && j.phases.some(p => !p.done && p.chatId === chatId)), p = j?.phases.find(p => !p.done && p.chatId === chatId), dir = this.chat(chatId)?.work?.dir, key = `${chatId}:${item.id}`;
    /* an ordinary task has no phase to write it to, and a copy of the project for nothing takes time */
    if (!p || !dir) return void this.marks.delete(key); const tree = () => this.desk.copies.checked(dir).then(s => s.tree), m = this.marks.get(key);
    if (item.status === 'running') { if (!m) { const m = { chatId, at: Date.now() }; this.marks.set(key, m); m.from = tree().catch(() => null).finally(() => { m.ready = true; }); } return; }
    if (!m || m.end) return; m.end = Promise.all([m.late ? null : m.from, tree()]).then(async ([from, to]) => { if (!from) { p.blind = Date.now(); return this.store.save(); } if (m.at > p.blind) delete p.blind; const moved = await this.differs(dir, from, to); if (moved.length) p.unsteady = moved.slice(0, 50); else { p.reviewed = { tree: from }; delete p.unsteady; } this.store.save(); }).catch(e => console.error('The state after a review could not be kept:', e.message));
  }
  /* Before each step of a reviewer: it reads nothing before the state at the start is taken, or a change in that moment would count as seen. When that takes too long it goes on, and the review does not count. Costs nothing when it is taken. */
  async still(chatId, who, signal) {
    const open = stageOf(who || '') === 3 ? [...this.marks.values()].filter(m => m.chatId === chatId && !m.ready && !m.late && !m.end) : [];
    await Promise.all(open.map(m => { let t, off; const over = new Promise(r => { off = r; t = setTimeout(() => { m.late = !m.ready; r(); }, Math.max(0, m.at + this.hold - Date.now())); signal?.addEventListener('abort', off); if (signal?.aborted) r(); }); return Promise.race([m.from, over]).finally(() => { clearTimeout(t); signal?.removeEventListener('abort', off); }); }));
  }
  /* every review that has ended is written down */
  async noted(chatId) { for (const [k, m] of this.marks) if (m.chatId === chatId && m.end) { await m.end; this.marks.delete(k); } }
  async later(c, p, tree) { try { return p.reviewed ? await this.differs(c.work.dir, p.reviewed.tree, tree) : null; } catch { return null; } }
  /* the files with code that are different in two looks */
  async differs(dir, a, b) { const all = (await this.desk.copies.between(dir, a, b)).filter(f => code(f) && !test(f)), left = all.filter(f => LEFT.test(f)), had = left.length ? await this.desk.copies.before(dir, left) : []; return all.filter(f => !left.includes(f) || had.includes(f)); }
  /* The owner took a finished step out of the project again. */
  undone(chatId) { const j = this.all.find(j => j.state === 'running' && j.phases.some(p => p.done && p.chatId === chatId)); if (!j) return; j.phases.find(p => p.chatId === chatId).undone = true; this.save(j); this.poke(j.projectId); }
  /* The tasks and everything that was added stay. */
  end(id) { const j = this.one(id), c = this.chat(this.now(j)?.chatId || (j.state === 'planning' ? j.plan : null)); j.state = 'off'; this.save(j); this.unstart(c); }
  /* a step that still waits in line has done nothing yet, and would begin later all the same */
  unstart(c) { if (c?.work?.state === 'queued' && this.desk.cancel(c.id)) this.desk.line?.drop(c); }

  /* one thing at a time for each journey */
  async alone(j, job) { const was = this.locks.get(j.id) || Promise.resolve(), run = was.then(() => job(j)); this.locks.set(j.id, run.catch(() => {})); try { return await run; } finally { this.poke(j.projectId); } }
  /* something happened in this project */
  poke(projectId) { const j = this.of(projectId); if (!j || ['done', 'off'].includes(j.state) || this.timers.has(j.id)) return; this.timers.set(j.id, setTimeout(() => { this.timers.delete(j.id); const run = (this.locks.get(j.id) || Promise.resolve()).then(() => this.look(j)).catch(e => { console.error('A product plan could not go on:', e.message); if (j.state !== 'off') this.wait(j, 'error', e.message); }); this.locks.set(j.id, run); }, this.delay).unref()); }
  /* "Do it all, to the end": a request that nobody answers would hold everything for ever. After a minute the answer is no, never yes, and the team looks for another way.
     A question waits three times as long: the team is told to ask none, so one that comes anyway is worth reading for an owner who happens to be there. */
  /* A program such as npm asks for the same address again and again. It was refused because nobody was there, so for ten minutes the next one gets the same no at once, and not after a minute each. After that the owner can be asked once more. */
  again(c, r, now = Date.now()) { const at = r.tool === 'SandboxNetworkAccess' && this.refused.get(`${c.id} ${r.title}`); return at && now - at < 600000 ? UNHEARD : ''; }
  nobody(now = Date.now()) {
    const open = new Set(); for (const j of this.all) {
      if (!j.alone || !['planning', 'running'].includes(j.state)) continue; const c = this.chat(this.now(j)?.chatId || j.plan); if (!c) continue;
      for (const r of this.runner.requests(c.id)) {
        open.add(r.id); if (!this.asked.has(r.id)) this.asked.set(r.id, now); if (now - this.asked.get(r.id) < this.patience * (r.question ? 3 : 1)) continue;
        try { this.runner.answer(c.id, r.id, { decision: 'deny', message: r.question ? 'The owner is not here to answer. Take the answer you would recommend, if it can be changed later, and write down what you decided and why.' : UNHEARD }); if (r.tool === 'SandboxNetworkAccess') this.refused.set(`${c.id} ${r.title}`, now); this.desk.tell(c, r.question ? 'Nobody answered this question, so the team decides by itself.' : 'Nobody answered, so this was not allowed. The team goes on without it.'); } catch (e) { if (!(e instanceof UserError)) throw e; }
      }
    }
    for (const id of this.asked.keys()) if (!open.has(id)) this.asked.delete(id);
  }
  /* a step that was cut off while its files were written is put right first: until then its state says nothing */
  async wake() { await this.desk.mending; for (const j of this.all) this.poke(j.projectId); }
  close() { this.marks.clear(); clearInterval(this.watch); for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }
  wait(j, why, note = '') { if (this.over(j)) return; note = line(note, 600); if (j.state === 'running' && this.setAside(j, why, note)) return; /* asked first: another step may have got its answer since */ if (j.why === why && (j.note || '') === note) return; Object.assign(j, { why, note, since: Date.now() }); this.save(j); }
  /* why a task does not go on by itself, or '' when it is finished. null: it still moves */
  stands(c) {
    if (!c) return 'gone'; if (this.runner.status(c.id) !== 'idle' || ['queued', 'copying'].includes(c.work.state) || this.desk.fetching.has(c.id)) return null; if (c.work.state === 'failed') return 'failed';
    if (c.goOnAt) return null; if (c.interrupted === 'budget') return 'budget';   /* it was stopped by BotMates too, but not for going in circles */
    if (c.circle) return 'circle'; if (c.interrupted) return c.interrupted === true ? 'closed' : c.interrupted; if (c.line?.length && !c.lineHeld) return null; return '';
  }
  async look(j) {
    if (this.desk.closing || !this.all.includes(j)) return;
    if (['planning', 'agree'].includes(j.state)) {
      const c = this.chat(j.plan), why = this.stands(c); if (why === null) return; if (why) return this.wait(j, why, c?.work?.error || c?.goOnWhy); const held = waitsFor(await this.runner.items(c)); if (held) return this.stands(c) === '' && this.starts(j, c, held);
      let plan; try {
        const { files, read } = await this.files(c), all = files.map(f => f.file); if (this.over(j) || this.stands(c) !== '') return;
        /* an earlier plan may have left its list in the project. It is no answer to this request, or all of it would be built once more */
        if (!all.includes(FILE) && !await this.gave(c)) throw new UserError(`${FILE} is still the one from before this request. Look what is done already and what this request needs, then write it anew, also with "request": "${j.id.slice(0, 8)}" in it.`);
        plan = complete(phasesOf(await read(FILE)), j.text); const stray = j.alone && !all.some(steering) ? all.filter(f => !ofPlan(f)) : [];   /* with one that steers agents it is the owner who looks */
        if (stray.length) throw new UserError(`These files do not belong to a plan: ${names(stray)}. Put them back as they were, or remove them when they are new.`);
      } catch (e) { if (!(e instanceof UserError)) throw e; j.state = 'planning'; return this.push(j, j, c, badPlan(e.message, this.spare(j.projectId)), e.message); }
      const was = JSON.stringify([j.state, j.name, j.phases, j.team, j.asked, j.there]); Object.assign(j, plan, { state: 'agree' }); delete j.why; delete j.note; delete j.tries; if (JSON.stringify([j.state, j.name, j.phases, j.team, j.asked, j.there]) !== was) { j.since = Date.now(); this.save(j); }
      if (!j.alone) return; try { await this.take(j); } catch (e) { if (!(e instanceof UserError)) throw e; return this.wait(j, 'error', e.message); }
    }
    for (;;) {
      if (j.state !== 'running') return;
      /* one that stood aside, and that the owner has added or brought to its end meanwhile */
      for (const x of j.phases) { const w = x.aside && this.chat(x.chatId)?.work; if (w?.state === 'added' && !w.files && x.half !== (w.undo?.after || 'gone')) { delete x.aside; this.finish(j, x); } }
      const p = this.now(j); if (p?.aside && this.held(j)) return; if (p?.aside && await this.comeBack(j, p)) return; if (this.over(j)) return; if (!p) { j.state = 'done'; delete j.why; delete j.note; j.end = Date.now(); return this.save(j); }
      if (!p.chatId) {
        for (const x of j.phases) if (x.undone && this.chat(x.chatId)?.work.state === 'added') delete x.undone; const out = j.phases.filter(x => x.undone); if (out.length) return this.wait(j, 'undone', names(out.map(x => x.title)));
        if (this.held(j)) return;
        /* steps the owner has not read: only who said "do it all" has agreed to them already */
        if (p.added && !j.alone && !j.moreOk) return this.wait(j, 'more', names(j.phases.filter(x => x.added).map(x => x.title)));
        this.able(j.model);
        /* before the copy is made, so that they are in it */
        const more = j.alone && !j.team?.length ? this.join(j, expertsFor(p)) : [], n = j.phases.indexOf(p), c = await this.desk.create(j.projectId, phaseText(j, n, this.spare(j.projectId, j)), j.mode, j.model, j.npm ? { npm: true } : {}); this.agreed(c, j); if (this.over(j)) return this.unstart(c); c.title = `${n + 1}. ${p.title}`; c.phase = true; p.chatId = c.id; delete j.why; delete j.note; if (more.length) this.came(c, more); return this.save(j);
      }
      const c = this.chat(p.chatId), why = this.stands(c); if (why === null) { if (j.why) { delete j.why; delete j.note; this.save(j); } return; }
      /* Added by the owner on the task itself: then it is done, whatever the team said. But not what was added while the work was cut off or waited for the owner: that part is only a part, and the step goes on. */
      const at = c?.work.state === 'added' && !c.work.files ? c.work.undo?.after || 'gone' : '', held = !why && waitsFor(await this.runner.items(c)); if (this.over(j) || !why && this.stands(c) !== '') return; if ((why || held) && at && p.half !== at) { p.half = at; this.store.save(true); }
      if (why) return this.wait(j, why, c?.work?.error || c?.goOnWhy); if (held) return this.starts(j, c, held); if (at && p.half !== at) { this.finish(j, p); continue; }
      /* what is checked is what is added: the copy is named before the checks and compared when it is added */
      const project = this.store.project(j.projectId), { tree, files, read, packages } = await this.files(c), team = this.store.agents(project).map(a => a.name), said = await this.runner.items(c); let left = missing(said, team, files, !!j.alone) || red(c);
      if (!left && team.some(a => stageOf(a) === 3) && files.some(f => code(f.file) && !test(f.file))) { await this.noted(c.id); const more = await this.later(c, p, tree); if (p.blind) left = 'The state of the files at the start of a review could not be taken in time, so that review does not count. Let it run once more.'; else if ((!more || more.length) && p.unsteady) left = `These files changed while the review ran, so it does not count: ${names(p.unsteady)}. Does a test run leave them behind? Then let Git ignore them. Let the review run again while nobody changes a file.`; else if (!more) left = 'Nobody has reviewed the last change.'; else if (more.length) left = `These files were changed after the review: ${names(more)}.`; }
      if (this.over(j) || this.stands(c) !== '') return;
      if (left) return this.push(j, p, c, again(left), left); const open = j.alone ? leftToTry(said) : []; if (open.length) p.untried = open; else delete p.untried;
      if (!files.length) { this.finish(j, p); continue; }
      const own = await ownRuns(files, read, project.path, packages), odd = [...new Set([...steers(files), ...own.changed])], bare = files.some(f => code(f.file)) && [3, 4].some(n => !team.some(a => stageOf(a) === n));   /* without a reviewer or a tester nobody has looked: then it is the owner */
      if (odd.length || own.runs.length || bare || !j.auto) { if (j.seen !== tree) { j.seen = tree; this.store.save(true); } return this.wait(j, odd.length ? 'look' : own.runs.length ? 'script' : 'add', names([...odd, ...own.runs])); }
      const r = await this.desk.add(c.id, tree); if (this.over(j)) return; if (r.moved) return this.poke(j.projectId); if (!r.conflicts?.length) continue;
      /* a phase that stood aside meets what was built meanwhile: the team brings both together, once. Otherwise it was the owner who changed the same place, and the owner decides */
      if (p.late) { if (this.held(j)) return; delete p.late; this.save(j); try { await this.desk.refresh(c.id); return; } catch (e) { if (!(e instanceof UserError)) throw e; } } return this.wait(j, 'clash', names(r.conflicts));
    }
  }
  /* Something only the owner can start. A script that the project has already is started there, because the copy of this step goes away. That proves nothing about it: with "do it all" an agent may have written it and nobody looked. So the page shows what it starts, and whether that changed since the plan began (startsOf). */
  starts(j, c, { what, command }) {
    const name = /^(?:npm run|(?:pnpm|yarn|bun)(?: run)?) ([\w:.-]+)$/.exec(command)?.[1], project = this.store.project(j.projectId).path; let has; try { has = Object.hasOwn(JSON.parse(plain(path.join(project, 'package.json'))).scripts, name); } catch { /* then it is not there */ }
    const folder = has ? project : c.work.dir; if (j.command !== command || j.folder !== folder) { Object.assign(j, { command, folder }); delete j.why; } return this.wait(j, 'waits', what);
  }
  /* A phase that says too early that it is ready goes on by itself, a few times. Then the owner decides. free: the owner has sent it on, and that uses up no try. */
  async push(j, at, c, text, why, free) {
    if (this.over(j)) return;
    if (!free && (at.tries || 0) >= TRIES) return this.wait(j, 'open', why); if (j.paused) return this.wait(j, 'paused');
    let r; try { r = await this.runner.send(c, text, c.mode || 'default'); } catch (e) { if (e.budget) return this.wait(j, 'budget', e.message); if (e.halted) { this.desk.halted(c); return this.wait(j, 'stopped'); } throw e; } if (r?.elsewhere) return this.wait(j, 'elsewhere', r.elsewhere.app); if (!free) at.tries = (at.tries || 0) + 1; delete j.why; delete j.note; this.save(j);
  }
  finish(j, p) {
    p.done = Date.now(); delete j.why; delete j.note;
    /* with "do it all" a step may ask for an expert that a later one needs; otherwise the owner has agreed to a team and adds the rest */
    const c = this.chat(p.chatId); if (j.alone && c) { let t = null; try { t = phasesIn(this.store.project(j.projectId).path).team; } catch { /* no list that can be read */ } if (t) this.join(j, t, c); }
    /* the look at the whole may find that something large is missing. Once: a plan that never ends helps nobody */
    if (p.last && !j.more) { j.more = true; try { const known = new Set(j.phases.map(x => x.title)), add = phasesIn(this.store.project(j.projectId).path).phases.filter(x => !known.has(x.title)).slice(0, MORE); if (add.length) j.phases.push(...add.map(({ covers, ...x }) => ({ ...x, added: true })), { ...LAST, title: 'The whole product, once more', added: true }); } catch (e) { if (!(e instanceof UserError)) throw e; } }
    this.save(j);
  }
}
