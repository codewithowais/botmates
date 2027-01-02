/* Several agents work in one folder at the same time. What the file tools write is held for its writer (Runner.holds). A command can do more, and three things in it cost somebody else's work without a word:
   Git takes the changes of everybody back, two installers at once lose a package that one of them wrote down, and a formatter or generator writes over the files of the others.
   The first two are refused while somebody else is at work, the third is noticed and told to both.
   And agents write most of their files by command (cat > file, sed -i, a few lines of Python), so such a file is held for its writer as well (writes).
   This is a guard against accidents, in the forms that agents really write. It is no border for security: who wants around it gets around it. What cannot be placed for certain is let through, because a false no costs a team more than a rare miss. */
import fs from 'node:fs';
import path from 'node:path';
import { elsewhere, placeOf, WIN } from './platform.js';

/* The hooks wait for what is found here, and with them the whole of BotMates, so nobody's text may take long. Real commands are far below these numbers; what is beyond them is not read, and so let through. */
const MOST = { commands: 2000, words: 5000, docs: 200, place: 1024, pattern: 500, script: 1e5, line: 2000, calls: 500 };
/* A line as the shell takes it apart: lists of words, and '(' and ')' where a shell of its own begins and ends. Quoted text is one word, so what only talks about a command is none; comments are left out. Where the output goes to stands in "to", the text of a heredoc in "doc". */
function split(text) {
  const out = []; let words = [], word = null, drop = false; const docs = [];
  const put = () => { if (word !== null && !drop) { if (words.length < MOST.words) words.push(word); } else if (word && drop === '>' && !(words.to?.length >= MOST.docs)) (words.to ||= []).push(word); if (word !== null) drop = false; word = null; }, over = () => { put(); drop = false; if (words.length || words.to) out.push(words); words = []; };
  for (let i = 0; i < text.length && out.length < MOST.commands; i++) {
    const c = text[i], next = text[i + 1];
    if (c === '\\') { if (next !== '\n') word = (word ?? '') + (next ?? ''); i++; }
    else if (c === "'") { const end = text.indexOf("'", i + 1); word = (word ?? '') + text.slice(i + 1, end < 0 ? undefined : end); if (end < 0) break; i = end; }
    else if (c === '"') { word ??= ''; for (i++; i < text.length && text[i] !== '"'; i++) { if (text[i] === '\\' && /["\\$`\n]/.test(text[i + 1] || '')) i++; word += text[i] ?? ''; } }
    else if (c === '`') { const end = text.indexOf('`', i + 1); word = `${word ?? ''}\`\``; if (end < 0) break; i = end; }
    else if (c === '$' && next === '(') { let deep = 1; for (i += 2; i < text.length && deep; i++) deep += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0; i--; word = `${word ?? ''}$()`; }
    else if (c === '#' && word === null) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; }
    else if (c === '<' || c === '>' || c === '&' && next === '>') {
      if (/^\d+$/.test(word ?? '')) word = null; put(); const doc = /^<<(-?)[ \t]*(["']?)([\w.-]+)\2/.exec(text.slice(i)); if (doc) { if (docs.length < MOST.docs) docs.push([doc[3], words]); i += doc[0].length - 1; continue; }
      const from = i; while (/[<>&|]/.test(text[i + 1] || '')) i++; drop = /^&?>+\|?$/.test(text.slice(from, i + 1)) ? '>' : true; }
    else if (c === '(' || c === ')') { over(); out.push(c); }
    else if (c === '\n') { over(); for (let d, of; ([d, of] = docs.shift() || []).length;) { const end = new RegExp(`^[\\t ]*${d.replace(/[.-]/g, '\\$&')}[ \\t]*$`, 'm').exec(text.slice(i + 1)); of.doc = text.slice(i + 1, end ? i + 1 + end.index : undefined); i = end ? i + end.index + end[0].length : text.length; } }
    else if (/[;&|]/.test(c)) over(); else if (/\s/.test(c)) put(); else word = (word ?? '') + c;
  }
  over(); return out;
}
/* The command itself: without settings, words of the shell, and programs that only start another one */
function bare(w) {
  const { to, doc } = w; w = [...w]; for (;;) {
    if (/^\w+=/.test(w[0] || '')) { w.shift(); continue; }   /* before the name is taken from it: the value may hold a path */
    if (/^(\w+=.*|then|do|else|elif|if|while|until|!|\{|nohup|exec|time|sudo|env|command|nice|timeout)$/s.test(path.basename(w[0] || ''))) { const by = path.basename(w.shift()); if (by === 'command' && /^-[vV]/.test(w[0] || '')) return []; const own = { nice: /^-n$/, timeout: /^-[sk]$/, env: /^-u$/, sudo: /^-u$/ }[by]; while (own && w[0]?.startsWith('-') || by === 'time' && w[0] === '-p') { const f = w.shift(); if (own?.test(f)) w.shift(); } if (by === 'timeout') w.shift(); }
    else return Object.assign(w.length ? [path.basename(w[0]).replace(/\.(exe|cmd)$/i, ''), ...w.slice(1)] : w, { to, doc });
  }
}
const dark = w => /[$`]/.test(w);
/* Git Bash on Windows writes C:\ as /c/ */
export const drive = (p, win = WIN) => win ? p.replace(/^\/([a-z])(?:\/|$)/i, '$1:/') : p;
/* The simple commands in a line, each with the folder it runs in. After a "cd" to a place that only the shell knows nothing is said until the brackets around it end. */
export function parts(command, cwd, deep = 0, win = WIN) {
  /* W=/some/where; cd $W: a plain value stays known, any other is forgotten */
  const out = [], around = [], vars = new Map([['PWD', cwd]]), plain = x => x.length > MOST.place || x.split('$').length > 6 ? x : x.replace(/\$(?:(\w+)|\{(\w+)\})/g, (all, a, b) => vars.get(a || b) ?? all); let at = cwd;
  /* another computer is never asked: such a word counts as one that only the shell knows, also behind the magic of Git */
  const known = x => elsewhere(x.replace(/^:(\([\w,:]*\)|\/)?(?=[\\/]{2})/, ''), win) ? '$' : x;
  for (const s of split(String(command || ''))) {
    if (s === '(') { around.push(at); continue; } if (s === ')') { if (around.length) at = around.pop(); continue; }
    for (const x of s) { const m = /^(\w{1,60})=([^]{0,1000})$/.exec(x); if (!m) break; const v = plain(m[2]); if (dark(v) || v.length > MOST.pattern || deep) vars.delete(m[1]); else vars.set(m[1], v); } if (s[0] === 'for' || s[0] === 'read') vars.delete(s[1]); vars.set('PWD', at || '$PWD');
    const w = bare(s); if (!w.length && !w.to) continue; for (let k = 0; k < w.length; k++) w[k] = known(plain(w[k])); if (w.to) w.to = w.to.map(x => known(plain(x)));
    if (w[0] === 'cd' || w[0] === 'pushd') { const to = drive(w.slice(1).find(x => !/^-[LPe@]+$/.test(x)) || ''); at = !to || dark(to) || /^[~-]/.test(to) || !at && !path.isAbsolute(to) ? null : path.resolve(at || cwd, to); if (at?.length > MOST.place) at = null; continue; }
    if (w[0] === 'popd') { at = null; continue; }
    if (!at) continue; const said = /^(ba|z|da)?sh$/.test(w[0]) && !deep ? w.findIndex((x, i) => i && /^-\w*c$/.test(x)) : -1; if (said > 0) out.push(...parts(w[said + 1], at, 1, win)); else out.push({ at, w });
  }
  return out;
}
/* What a pathspec of Git covers: { all } for everything in this folder, { path } for a file or folder, { fits } for a pattern. A "*" goes over folders too, except after ":(glob)". */
function covers(spec, at) {
  if (spec.length > MOST.pattern && /[*?[]/.test(spec)) return null;
  const [, magic = '', short = ''] = /^:(?:\(([\w,:]*)\)|([/!^]+))/.exec(spec) || []; if (/exclude/.test(magic) || /[!^]/.test(short)) return null; const top = /\btop\b/.test(magic) || short.includes('/'), glob = /\bglob\b/.test(magic), literal = /\bliteral\b/.test(magic);
  let from = at; if (top) for (let d = at; ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, '.git'))) { from = d; break; } if (path.dirname(d) === d) break; }
  const s = spec.replace(/^:(\([\w,:]*\)|\/)/, ''); if (/^(\.?\/?|\*+|\*\*\/\*)$/.test(s)) return { path: from, all: true }; const first = literal ? -1 : s.search(/[*?[]/); if (first < 0) return { path: path.resolve(from, drive(s)) };
  const cut = s.lastIndexOf('/', first) + 1, folder = placeOf(path.resolve(from, s.slice(0, cut))), rest = s.slice(cut).normalize('NFC').replace(/\*\*\/|\*+|\?|\[[^\]/]+\]|[^*?[]+|\[/g, x => x === '**/' && glob ? '(?:.*/)?' : x[0] === '*' ? glob && x === '*' ? '[^/]*' : '.*' : x === '?' ? '[^/]' : x[0] === '[' && x.length > 1 ? x.replace(/^\[!/, '[^').replace(/\\/g, '\\\\') : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (rest.split('*').length > 6) return null;   /* nobody means that, and to compare it could take for ever */
  let r; try { r = new RegExp(`^${rest}(/.*)?$`, 'i'); } catch { return null; } return { path: folder, fits: f => f.startsWith(folder + path.sep) && r.test(f.slice(folder.length + 1).split(path.sep).join('/')) };
}
/* The places whose changes Git would take back. A copy of the project elsewhere may be treated in any way. */
export function takesBack(command, cwd, win = WIN) {
  const out = [];
  for (let { at, w } of parts(command, cwd, 0, win)) {
    if (w[0] !== 'git') continue; let i = 1; for (; w[i]?.startsWith('-'); i++) { if (w[i] === '-C') { if (!w[i + 1] || dark(w[i + 1])) break; at = path.resolve(at, drive(w[++i])); } else if (w[i] === '-c') i++; else if (/^--(git-dir|work-tree)/.test(w[i])) break; } if (w[i]?.startsWith('-')) continue;
    const [verb, ...a] = w.slice(i), cut = a.indexOf('--'), before = cut < 0 ? a : a.slice(0, cut), has = r => before.some(x => r.test(x)), names = before.filter(x => !x.startsWith('-')), said = (cut < 0 ? names : a.slice(cut + 1)).filter(x => !dark(x)), all = { path: at, all: true }, force = /^(-[a-zA-Z]*f[a-zA-Z]*|--force)$/, each = l => l.map(x => covers(x, at)).filter(Boolean);
    /* "pop" and "apply" bring something back, and Git itself refuses them where a file has changed */
    if (verb === 'stash') { if (a[0] && !/^(-.*|push|save)$/.test(a[0])) continue; const m = before.findIndex(x => /^(-\w*m|--message)$/.test(x)), own = cut >= 0 ? a.slice(cut + 1) : a[0] === 'push' ? before.slice(1).filter((x, k) => !x.startsWith('-') && k + 1 !== m + 1) : []; if (!own.length) out.push(all); else out.push(...each(own.filter(x => !dark(x)))); }
    else if (verb === 'reset' && has(/^--(hard|merge|keep)$/) || verb === 'switch' && has(/^(-f|--force|--discard-changes)$/) || verb === 'checkout' && has(force)) out.push(all);
    else if (verb === 'clean' && has(force) && !has(/^(-[a-zA-Z]*n[a-zA-Z]*|--dry-run)$/)) { if (said.length) out.push(...each(said)); else if (cut < 0 && !names.length) out.push(all); }
    /* "git checkout main" is a branch: only a pattern or what is a file or a folder there counts, unless "--" says it */
    else if (verb === 'checkout' && !has(/^-[bB]$/)) out.push(...each(said.filter(x => cut >= 0 || x === '.' || /^:|[*?[]/.test(x) || fs.existsSync(path.resolve(at, x)))));
    else if (verb === 'restore' && !(has(/^(-S|--staged)$/) && !has(/^(-W|--worktree)$/))) out.push(...each(said));
  }
  return out;
}
/* The folder in which a command puts packages in or takes them out, or '' */
const INSTALLS = { npm: /^(i|install|add|ci|un|uninstall|remove|rm|update|up|upgrade|dedupe)$/, pnpm: /^(i|install|add|remove|rm|update|up)$/, yarn: /^(install|add|remove|up|upgrade)$/, bun: /^(i|install|add|remove|rm|update)$/, pip: /^(install|uninstall)$/, pip3: /^(install|uninstall)$/, uv: /^(add|remove|sync|lock)$/, poetry: /^(add|remove|install|update|lock)$/, bundle: /^(install|add|update)$/, composer: /^(install|require|remove|update)$/, cargo: /^(add|remove|update)$/, pod: /^(install|update)$/ };
export function installs(command, cwd) {
  for (const { at, w } of parts(command, cwd)) { const does = Object.hasOwn(INSTALLS, w[0]) && INSTALLS[w[0]], rest = w.slice(1).filter(x => !x.startsWith('-')); if (does && (rest[0] ? does.test(rest[0]) : w[0] === 'yarn' && w.length === 1) && !w.some(x => /^(-g|--global|--dry-run|--package-lock-only)$/.test(x))) return placeOf(at); }
  return '';
}
/* The files that a command writes, as far as its own words say it. "sure" is what it plainly writes or takes away; "maybe" is what a script names that writes something, one cannot say what.
   Agents put a script into a temporary folder and run it later, so "scripts" remembers for one agent what it wrote there. */
const LITERAL = `\\w{0,2}(['"\`])((?:(?!\\1)[^\\n$\\\\]){1,300})\\1`, NAME = '([A-Za-z_]\\w{0,60})\\b', WRITES = /['"][wax]b?\+?['"]|\.write_(text|bytes)\(|\b(write|append)File(Sync)?\(/;
/* every pattern here begins at the edge of a word and has an end, so its time grows with the text and not faster */
const all = (r, t) => { const out = []; for (const m of t.matchAll(new RegExp(r, 'g'))) if (out.push(m) >= MOST.calls) break; return out; };
function byScript(text) {
  /* what stands between three quotes is text that a Python script puts somewhere, not what it does */
  const code = text.replace(/("""|''')[^]*?\1/g, '""').split('\n').filter(l => l.length <= MOST.line).join('\n'), sure = new Set(), vars = new Set(), put = (v, lit) => { if (lit !== undefined) sure.add(lit); else if (v) vars.add(v); };
  if (/\bchdir\(/.test(code)) return { sure: [], maybe: [] };   /* it works somewhere else */
  for (const m of all(`\\bopen\\( ?(?:${LITERAL}|${NAME}) ?, ?(?:mode=)?['"][wax]`, code)) put(m[3], m[2]);
  for (const m of all(`\\bPath\\( ?(?:${LITERAL}|${NAME}) ?\\)\\.write_`, code)) put(m[3], m[2]);
  for (const m of all(`\\b${NAME}\\.write_(?:text|bytes)\\(`, code)) put(m[1]);
  for (const m of all(`\\b(?:write|append)File(?:Sync)?\\( ?(?:${LITERAL}|${NAME}) ?,`, code)) put(m[3], m[2]);
  /* p = 'a.js'. A name that also gets another value is not certain. */
  const main = code.replace(/^def .*\n(?:[ \t]+.*\n|\n)*/gm, ''), given = (v, within = code) => { const l = all(`(?<![\\w.])${v} ?=(?!=) ?([^\\n;]{0,320})`, within).map(m => new RegExp(`^(?:(?:pathlib\\.)?Path\\( ?)?${LITERAL} ?\\)? ?(?:$|,|#|//)`).exec(m[1])?.[2]); return l.every(Boolean) && !new RegExp(`\\bfor ?\\(?(?:[\\w,()]+ ){0,6}[\\w,(]*\\b${v}\\b`).test(code) ? l : []; };
  for (const v of [...vars].slice(0, 20)) {
    /* a function of the script that writes what it is given first: sub('a.js', old, new) */
    const does = new Set(all(`\\b(?:def|function) ${NAME}\\( ?${v}\\b|\\b${NAME} ?= ?(?:async ?)?\\(? ?${v}\\b[^=\\n]{0,200}=>`, code).map(m => m[1] || m[2]));
    for (const f of [...does].slice(0, 5)) for (const m of all(`(?<!def |function )\\b${f}\\( ?(?:${LITERAL}|${NAME} ?,)`, code)) for (const g of m[2] ? [m[2]] : given(m[3], main)) sure.add(g);
    if (!does.size) for (const g of given(v)) sure.add(g);
  }
  return { sure: [...sure].slice(0, 200), maybe: WRITES.test(code) ? [...new Set(all('(?<![\\w@./()+-])[\\w@./()+-]{1,300}(?![\\w@./()+-])', code).map(m => m[0]).filter(f => /[\w)]\.\w{1,8}$/.test(f)))].slice(0, 200) : [] };
}
export function writes(command, cwd, scripts = new Map(), win = WIN) {
  const sure = [], maybe = new Set();
  for (const { at, w } of parts(command, cwd, 0, win)) {
    const add = (f, more = {}) => { f = drive(f || '', win); if (!f || dark(f) || elsewhere(f, win) || /^(~|\/dev\/)/.test(f)) return; const c = /[*?[]/.test(f) && !fs.existsSync(path.resolve(at, f)) ? covers(f, at) : { path: path.resolve(at, f) }; if (c) sure.push({ ...c, all: false, ...more }); }, a = w.slice(1), names = a.filter(x => !x.startsWith('-')), flag = r => a.some(x => r.test(x)), tool = w[0] || '';
    for (const f of w.to || []) { add(f, { made: true }); if (w.doc && /\.(py|[cm]?js)$/.test(f)) { scripts.delete(path.basename(f)); scripts.set(path.basename(f), w.doc.slice(0, MOST.script)); if (scripts.size > 20) scripts.delete(scripts.keys().next().value); } }
    if (tool === 'tee') for (const f of names) add(f, { made: true });
    else if (tool === 'sed' && flag(/^(-[a-zA-Z]*i|--in-place)/) || tool === 'perl' && flag(/^-[a-zA-Z0-9]*i/)) {
      const files = []; let told = false; for (let k = 0; k < a.length; k++) { const x = a[k]; if (/^-/.test(x)) { if (tool === 'sed' && x === '-i' && a[k + 1] === '') k++; if (tool === 'sed' ? /^(-[a-zA-Z]*[ef]|--expression|--file)$/.test(x) : /^-[a-zA-Z0-9]*e$/.test(x)) { told = true; k++; } } else files.push(x); }
      for (const f of told ? files : files.slice(1)) add(f); }
    else if ((tool === 'cp' || tool === 'mv') && names.length > 1 && !flag(/^(-t|--target-directory)/)) { const to = drive(names.at(-1), win), from = names.slice(0, -1); if (!dark(to)) { const into = to.endsWith('/') || isFolder(path.resolve(at, to)); for (const f of from) add(into ? path.join(to, path.basename(f)) : to, { made: true }); } if (tool === 'mv') for (const f of from) add(f, { under: true }); }
    else if (tool === 'rm' || tool === 'unlink') for (const f of names) add(f, { under: true });
    else if (/^(python[\d.]*|node)$/.test(tool)) {
      const k = a.findIndex(x => /^-\w*[ce]$|^--eval$/.test(x)), file = names.find(x => scripts.has(path.basename(x))); let code = k >= 0 ? a[k + 1] : w.doc && !file ? w.doc : scripts.get(path.basename(file || '')); if (!code) continue; code = code.slice(0, MOST.script); const used = [...scripts.keys()].filter(m => m !== path.basename(file || '') && (code.includes(m) || new RegExp(`\\b(from|import) ${m.replace(/\W.*/s, '')}\\b`).test(code))), by = byScript([...used.map(m => scripts.get(m)), code].join('\n').slice(0, 2 * MOST.script)); for (const f of by.sure) add(f, { made: true }); for (const f of by.maybe) if (!f.startsWith('~') && !elsewhere(f, win)) maybe.add(path.resolve(at, drive(f, win))); }
  }
  return { sure, maybe: [...maybe] };
}
/* The folders in which a patch is put into the files. Its words do not say which files those are. */
export function patches(command, cwd) {
  return parts(command, cwd).flatMap(({ at, w }) => { if (w[0] === 'patch') return w.includes('--dry-run') ? [] : [at]; if (w[0] !== 'git') return []; let i = 1; for (; w[i]?.startsWith('-'); i++) if (w[i] === '-C') { if (!w[i + 1] || dark(w[i + 1])) return []; at = path.resolve(at, drive(w[++i])); } else if (w[i] === '-c') i++;
    return /^(apply|am)$/.test(w[i]) && !w.some(x => /^--(check|stat|numstat|summary)$/.test(x)) ? [at] : []; });
}
/* A check of the whole, such as "npm test" or "npx vitest run": the words of it. Empty for a part of it, when a file, a folder or the name of a test is given. */
export const wholeCheck = command => wholeIn(command, path.sep)?.whole || '';
/* the same with the folder it runs in, also after a "cd" */
export function wholeIn(command, cwd) {
  for (const { w, at } of parts(command, cwd)) {
    const all = w.filter(x => !/^\w+=/.test(x)), i = all.findIndex(x => /^(npm|pnpm|yarn|bun|npx|node|vitest|jest|mocha|playwright|pytest)$/.test(path.basename(x))); if (i) continue; const rest = all.slice(1).filter(x => x !== '--'), name = path.basename(all[0]), word = rest.find(x => !x.startsWith('-') && x !== 'run') || '';
    if (rest.some(x => /[/\\]|\.(c|m)?[jt]sx?$|\.py$|^-t$|^-k$|^--(test-name-pattern|testNamePattern|grep)/.test(x) && !/^-.*=/.test(x) || /^--(test-name-pattern|grep)/.test(x))) continue;
    if (/^(npm|pnpm|yarn|bun)$/.test(name) ? /^(t|test|tests|prove|check|verify|ci|e2e|mutations?|load)([:-][\w:-]+)?$/.test(word) : name === 'npx' ? /^(vitest|jest|mocha)$/.test(word) || word === 'playwright' && rest.includes('test') : name === 'node' ? rest.includes('--test') : true) return { at, whole: rest.length ? `${name} ${rest.filter(x => x !== 'run' && !/^--(reporter|output)/.test(x)).join(' ')}` : name };
  } return null;
}
/* How such a check really ended, from the computer and not from the words of an agent: true, false, or null when it cannot be told. The exit code counts only when it is that of the check: behind "| tail" or "; echo done" it belongs to another program. There the count that the test program itself prints at the end decides.
   What was cut off, ran out of time or met the sandbox says nothing about the code. */
/* One line of the count: how many failed, or null when it is none. Short lines and plain patterns only, because the output can be anything.
   A file of tests that cannot be read has no tests to fail, so it is only counted among the files ("Test Files", "Test Suites") or as an error, while "Tests" says that all passed. */
function failedIn(l) {
  const own = /^[#\u2139] (?:fail|cancelled) (\d+)$/.exec(l) || /^Errors +(\d+) errors?$/.exec(l); if (own) return Number(own[1]);
  if (!/^(Tests|Test Files|Test Suites)\b/.test(l) && !(l.startsWith('=') && l.endsWith('=') && / in \d/.test(l))) return null; const bad = [...l.matchAll(/\b(\d+) (?:failed|errors?)\b/g)]; return bad.length ? bad.reduce((n, m) => n + Number(m[1]), 0) : /\b\d+ passed\b/.test(l) ? 0 : null;
}
export function howItEnded(command, { error, output = '' } = {}) {
  const words = String(command).replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, 'x').trim(), last = words.split('&&').at(-1), said = `${output}\n${error || ''}`.slice(-20000).replace(/\x1b\[[\d;]*m/g, '');
  if (/<sandbox_violations>|\bEPERM\b|Operation not permitted/.test(said)) return null;
  if (!/[|;\n]|(?<![&>])&(?![&>])/.test(words) && wholeCheck(last)) { if (error === undefined) return true; const code = Number(/^Exit code (\d+)/.exec(error)?.[1]); return code > 0 && code < 124 ? false : null; }
  const seen = said.split('\n').slice(-200).map(l => l.trim()).filter(l => l.length < 300).map(failedIn).filter(n => n !== null); return seen.length ? seen.every(n => n === 0) : null;
}
/* Nothing but waiting: "sleep 5", also with a word after it, and a command that does nothing at all: "true", "echo waiting", "# No-op". What it asks another command for, or where it goes, is something. */
export function onlyWaits(command) {
  if (String(command ?? '').split('\n').every(l => /^\s*(#|$)/.test(l))) return true; const all = parts(command, path.sep).map(p => p.w);
  if (!/\b(cd|pushd|popd)\b/.test(command) && all.length && all.every(w => !w.to && /^(echo|printf|true|:|wait)$/i.test(w[0]) && !w.some(dark))) return true;
  return all.some(w => /^(sleep|start-sleep)$/i.test(w[0])) && all.every(w => !w.to && /^(sleep|start-sleep|echo|printf|true|:|date|for|done)$/i.test(w[0]));
}
/* A wait of more than about four minutes in one step: "sleep 590", or a loop that only looks whether something is there ("until grep -q done log; do sleep 5; done") and may run that long. Where the loop is followed by work of its own, the time may be meant for that, so nothing is said. */
const LOOKING = /^(sleep|start-sleep|echo|printf|true|:|date|for|seq|done|break|fi|test|\[\[?|grep|egrep|rg|cat|head|tail|sed|awk|wc|ls|uptime|ps|pgrep|lsof|kill|curl|sort|uniq|tr|cut)$/i, SPAN = { s: 1, m: 60, h: 3600, d: 86400 };
export function waitsLong(command, timeout, most = 270) {
  const all = parts(command, path.sep).map(p => p.w), naps = all.filter(w => /^sleep$/i.test(w[0])); if (!naps.length) return false;
  if (naps.some(w => w.slice(1).reduce((n, x) => { const m = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(x); return m ? n + m[1] * SPAN[m[2] || 's'] : n; }, 0) > most)) return true;
  return Number(timeout) > most * 1000 && /(^|[\s;&|])done(?![\w-])/.test(command) && all.every(w => !w.length || LOOKING.test(w[0]));
}
/* What a file looks like from outside: cheap, also for fifty of them */
const isFolder = f => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
export const seen = f => { try { const s = fs.statSync(f); return `${s.mtimeMs} ${s.size} ${s.ino}`; } catch { return 'gone'; } };
/* "0007_orders.sql" and "0007_stock.sql": two took the same next number. The two halves of one step (.up, .down) belong together, and a date is no number that two share by chance. */
export function sameNumber(a, b) { const of = f => /^(\d{2,6})[_-]+(.+)$/.exec(path.basename(f)), x = of(a), y = of(b), stem = s => s.replace(/([._-](up|down))?(\.\w+)?$/i, ''); return !!x && !!y && path.dirname(a) === path.dirname(b) && Number(x[1]) === Number(y[1]) && stem(x[2]) !== stem(y[2]); }
