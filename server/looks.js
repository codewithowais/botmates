/* Which modules a phase has, who looked at which, and what is still open. Here is no agent and no chat, only lists, so every order of events can be tried in a test. */

/* A module is named by the manager, a model, and read by the owner: a short name in letters of any script, with nothing in it that is invisible, looks like code or turns the line. */
const clean = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .,&+/()'-]/gu, '').replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/ +/g, ' ').trim().slice(0, 40).trim(), low = s => s.toLowerCase();
/* "Re-review: ...", "Phase 1: ...", "Whole product: ..." begin with a word about the work or the whole, not with the name of a part */
const ALL = /^(all|everything|(the )?(whole|entire)( [\p{L}\p{N}-]+)?)$/iu;
const WORK = new Set('a again and after before build bug by change check code complete each every everything final findings finish first fix follow for from full in it join last look new next of on open parts phase qa quick re rebuild regression repair retest review rework round same second security small step task test testing tests the then third to up update urgent verify whole with work'.split(' '));
const work = s => ALL.test(s) || low(s).split(/[^\p{L}\p{N}]+/u).every(w => !w || /^\p{N}+$/u.test(w) || WORK.has(w));
/* Two may share one look: one takes the server, one the screens. The name of a half, or '?' for one that nobody knows: half a look must never pass for a whole one. '' when both are named. */
export const HALVES = ['server', 'screens']; const HALF = { server: /(?<![\p{L}\p{N}])(servers?|backend|back-end|api)(?![\p{L}\p{N}])/iu, screens: /(?<![\p{L}\p{N}])(screens?|frontend|front-end|ui)(?![\p{L}\p{N}])/iu };
const halfIn = text => { const h = HALVES.filter(k => HALF[k].test(text)); return LESS.test(text) || !h.length ? '?' : h.length > 1 ? '' : h[0]; };
/* it begins with the name of one half: "server", "the screens: every size". "The repair of the screens" is about the repair. */
const begun = text => { const t = low(text).split(/[:.,;(\n\u2013\u2014]/)[0], h = halfIn(t), w = t.split(/[^\p{L}\p{N}-]+/u).find(w => w && !/^(an?|all|and|at|again|every|final|for|full|last|look|check|review|second|test|tests|testing|of|on|the|whole|qa|tester|phase|re-?(check|test|view)|\d+)$/.test(w)) || ''; return HALVES.includes(h) && HALF[h].test(w) ? h : ''; };
/* The fixed form is "[Orders] the screens", "[all] last look" for everything, and "[all: server]" or "[all: screens]" for half of it. "Orders: the screens" is understood too. */
export function headOf(job) {
  job = String(job || ''); const m = /^\s*\[([^\]\n]{1,80})\]\s*:?\s*/.exec(job), rest = m && job.slice(m[0].length), [, left = '', right] = m && (/^([^:]+):(.*)$/.exec(m[1]) || /^\s*(all|everything)\s*[,;(\u2013\u2014-]+(.+)$/iu.exec(m[1])) || [], every = ALL.test(left.trim());
  /* "[all] server" and "[all screens]" are written by who means half of it */
  const bare = m && !left && /^\s*(all|everything)\s+(.+)$/iu.exec(m[1])?.[2], half = left ? every || clean(left) && !work(left) ? halfIn(right) : '' : bare ? begun(bare) : m && ALL.test(m[1].trim()) ? begun(rest) : '';
  if (every && !half) return { part: '', all: true, job: rest || 'everything' };
  if (half && (every || !left)) { const part = left || bare ? clean(right || bare) || '?' : half; return { part, all: true, half, job: left || bare ? `${part}: ${rest || 'everything'}` : rest }; }
  if (half && half !== '?') return { part: clean(left), fixed: true, half, job: `${clean(left)}: ${half}: ${rest}` };
  if (m && ALL.test(m[1].trim())) return { part: '', all: true, job: rest || 'everything' }; const part = clean((m || /^\s*([^:\n]{1,40}?)\s*:\s/.exec(job))?.[1]);
  return m ? part ? { part, fixed: true, ...(half ? { half } : {}), job: `${part}: ${rest}` } : { part, job } : { part: work(part) ? '' : part, job };
}
export const partOf = job => headOf(job).part;
export const samePart = (a, b) => low(String(a || '')) === low(String(b || ''));

const pieces = s => s.split(/\s*(?:[,&+/]|\s(?:and|aur|und)\s)\s*/iu).filter(Boolean), inside = (text, name) => new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')}($|[^\\p{L}\\p{M}\\p{N}])`, 'iu').test(text);
/* A word that means everything wins over a module beside it ("the whole phase after the Orders fix"), but not when it belongs to that module ("all screens of Orders"), and "everything except Orders" is no look that can be counted. */
const WHOLE = /(?<![\p{L}\p{N}])(all|everything|whole|entire|complete)(?![\p{L}\p{N}])/giu, LESS = /(?<![\p{L}\p{N}])(except|excluding|without|but|not|only|just)(?![\p{L}\p{N}])/iu, OF = /^\s*(([\p{L}\p{N}-]+\s+){0,2}(of|in|for|at|on|about)\s+)?(the\s+)?$/iu;
const LOOK = /^(review|test|check|audit|look|run|suite|round|pass|qa|acceptance|inspection)/u;
const whole = (text, names) => [...low(text).matchAll(WHOLE)].some(m => { const rest = low(text).slice(m.index + m[0].length); return !names.some(n => rest.includes(n) && OF.test(rest.slice(0, rest.indexOf(n)))); });
const headed = j => j.fixed || j.all ? j : headOf(j.job), restOf = (h, j) => h.part ? String(j.job || '').replace(/^\s*(\[[^\]\n]*\]\s*:?|[^:\n]*:)\s*/, '') : String(j.job || ''), short = s => /(\u2026|\.\.\.)$/.test(s);
/* Which parts of the work there are. list: the builders and looks in the order they began, { build: true, job, ... } or { said }.
   sure: the modules. Only the names in brackets with which the work was divided, before anybody looked at it. After that a manager writes "[Repair]", "[Shared]" or a word nobody foresees, and such a builder may touch everything. A base that was approved before anybody had a name may come first, when at least two modules follow it.
   more: every other name of a builder. It has to be looked at too, but its work is never taken for a part only. */
export function modulesOf(list) {
  const heads = list.map(x => { const h = x.build ? headed(x) : null; return h?.all ? { all: true } : h; }), from = heads.findIndex(h => h?.fixed && !work(h.part)), names = new Map(), sure = new Map();
  for (const h of heads) if (h?.part && !names.has(low(h.part))) names.set(low(h.part), h.part);
  if (from >= 0) { const end = list.findIndex((x, k) => k > from && !x.build), before = list.slice(0, from).findLast(x => !x.build); for (const h of heads.slice(from, end < 0 ? undefined : end)) if (h?.fixed && !work(h.part)) sure.set(low(h.part), h.part); if (before && (sure.size < 2 || before.said !== 'yes')) sure.clear(); }
  /* one name for all the work is simply its name */
  else if (names.size === 1 && heads.every(h => !h || h.part)) for (const [k, v] of names) sure.set(k, v);
  const joint = (k, of) => { const p = pieces(k); return p.length > 1 && p.every(x => of.has(x)); }; for (const k of [...sure.keys()]) if (joint(k, sure)) sure.delete(k);
  return { cut: from >= 0, plain: list.map((x, k) => heads[k] && !heads[k].part ? low(String(x.job || '').trim()) : '').filter(Boolean), sure: [...sure.values()], more: [...names].filter(([k]) => !sure.has(k) && !joint(k, sure)).map(([, v]) => v) };
}
/* What a builder may touch: the module of its name and each one that its text names. null is everything: another name, no name at all, a text that was cut short. */
export function touches(j, { sure, more }) {
  const h = headed(j), known = sure.map(low), text = restOf(h, j), part = low(h.part || ''), own = known.includes(part) ? [part] : pieces(part); if (h.all || part && !own.every(x => known.includes(x)) || short(text) || more.some(m => inside(text, low(m)))) return null;
  const all = [...new Set([...part ? own : [], ...known.filter(k => inside(text, k))])]; return all.length && (part || !whole(text, known)) ? all : null;
}
/* What a look is about. null is everything, [] nothing that can be counted: a name in brackets that no builder had. Without brackets a sentence that names no part is about everything. Where the work was divided in brackets, or has several names, one name before a colon that says nothing of a look ("Mail: work") is a part that nobody knows. */
export function looksAt(j, { sure, more, plain = [], cut }) {
  const h = headed(j), names = [...sure, ...more].map(low), part = low(h.part || ''), rest = restOf(h, j); if (h.all && !h.half) return null; if (names.includes(part) && !HALVES.includes(h.half)) return [part]; if (h.half === '?') return [];
  /* "[all: screens of Orders]" is about Orders */
  if (h.all) { const n = names.filter(k => inside(part, k) && !HALF[h.half].test(k)); return n.length ? n : null; } if (names.includes(part)) return [part];
  const of = text => { const p = pieces(low(text)); if (p.length > 1 && p.every(x => names.includes(x))) return p; const n = names.filter(k => inside(text, k)); return n.length && LESS.test(text) && whole(text, names) ? [] : whole(text, names) ? null : n; };
  const free = text => { const m = /^([^:\n]{1,80}):\s/.exec(text); for (const t of m ? [m[1], text.slice(m[0].length)] : [text]) { const s = of(t); if (!s || s.length || LESS.test(t) && whole(t, names)) return s; } return short(text) || m && names.length && (plain.includes(low(m[1].trim())) || (cut || names.length > 1) && !low(m[1]).split(/[^\p{L}\p{N}]+/u).some(w => LOOK.test(w) || WORK.has(w)) && !whole(text, names)) ? [] : null; };
  if (!h.fixed) return free(String(j.job || '')); const s = of(h.part), some = /^(?:all|everything) (.+)$/.exec(part)?.[1];
  /* "[all rights]" is a share that nobody knows, "[all modules]" is everything */
  if (!s && some && !work(some.replace(/(?<![\p{L}])(modules?|products?|apps?|features?|changes|looks|checks)(?![\p{L}])/gu, ''))) return []; return !s || s.length ? s : work(h.part) ? free(rest) : [];
}
/* An agent that was woken goes on with its first piece of work (was). A builder touches what the message names as well; a look is about something else only when the message begins with a name in brackets. text: null when the message cannot be read whole. */
export const touchesAgain = (was, text, m) => { const own = touches(was, m); if (!own || text === null) return null; const h = headOf(text); if (h.all || h.fixed && !m.sure.some(x => samePart(x, h.part)) || /(?<![\p{L}\p{N}])(everything|whole|entire)(?![\p{L}\p{N}])/iu.test(text) || m.more.some(x => inside(text, low(x)))) return null; return [...new Set([...own, ...m.sure.map(low).filter(k => inside(text, k))])]; };
/* Which half a look is about, '' for the whole. shared: the look was divided. Without the fixed form, also after the name of a module, it counts only then: elsewhere "Test the screens" is simply the test. */
export const halfOf = j => { const h = headed(j); return begun(String(j.job || '')) || (h.fixed ? begun(restOf(h, j)) : ''); };
export const halfAt = (j, shared) => { const h = headed(j); return h.half || (shared && !h.all ? halfOf(j) : ''); };
export const halfAgain = (was, text, shared) => { const h = headOf(text); return h.all || h.fixed ? halfAt({ job: text }, shared) : halfAt(was, shared); };
export const looksAgain = (was, text, m) => { const h = text === null ? null : headOf(text); return !h ? [] : h.all || h.fixed ? looksAt(h, m) : looksAt(was, m); };

/* What is still open at the end of a phase. One rule: each module, or simply everything when there are none, needs a yes of each kind after the last work on it, and everybody who did not say yes must be answered.
   list, in the order things began: { build: true, scope, amid } for work that changes files, or { at: 3 review or 4 test, who, id, agent, scope, half, said, early, beside, fine } for a look. half: one of HALVES, or anything else for the whole; everything is looked at when both halves were.
   fine: a report with PASS, also when only a part was tested: it takes back an earlier no, and what was not tested stays open by itself.
   said: 'yes', 'no', 'mute' (a report without a verdict), 'cut' (stopped before the report), 'none' or 'part' (not or only partly tested). early: somebody was still building. beside: the ids of those with the same name who ran at the same time.
   amid: the ids of the looks that were at work when this work began. A repair may begin before every report is there, and then nothing may pass for seen that was not:
   - A look counts by its beginning. What began before a repair is no yes for what the repair touches, whenever its report comes.
   - A no is repaired only by work that began after it was said, or whose builder was told of it while at work (told in progress.js). Otherwise somebody fresh could say yes over a finding that nobody had heard of.
   modules: every part that needs its look; '' is the rest of the work, which only a look at everything covers.
   need: which kinds of looks are asked for. Gives back [{ at, why: 'never' | 'half' (then with half: the one that is missing) | what was said, names: modules or who }], the first one first. */
export function openIn(list, need, modules = []) {
  const out = [], about = (x, u) => !x.scope || x.scope.includes(u), units = [...new Set(modules.map(low))]; if (!units.length || units.length < 2 && list.some(x => x.build && !x.scope)) units.push('');
  for (const at of [3, 4]) {
    const looks = list.map((x, k) => ({ ...x, k })).filter(x => x.at === at);
    const last = u => list.findLastIndex(x => x.build && about(x, u)), part = (x, h) => !HALVES.includes(x.half) || x.half === h, names = a => a.scope?.some(u => units.includes(u)) ? a.scope : units;
    const twins = (a, b) => a.beside?.includes(b.id) || b.beside?.includes(a.id);
    /* a later yes about the same. The same agent speaks for itself. Another one with the same name (a tester for any tester, unless it was a no) does when they did not run at once; after a no only when somebody repaired it in between. */
    const answers = (a, b) => b.k > a.k && (b.said === 'yes' || a.said === 'no' && b.said === 'part' && b.fine) && !b.early && (!!a.agent && a.agent === b.agent || (a.who === b.who || at === 4 && a.said !== 'no') && !twins(a, b) && (a.said !== 'no' || list.slice(a.k + 1, b.k).some(x => x.build && !x.amid?.includes(a.id) && names(a).some(u => about(x, u)))));
    if (need.includes(at)) { const none = HALVES.map(h => units.filter(u => !looks.some(x => x.k > last(u) && !x.early && about(x, u) && part(x, h)))), never = none[0].filter(u => none[1].includes(u)), put = (why, us, more) => { if (us.length) out.push({ at, why, ...more, names: us.map(u => modules.find(m => low(m) === u) || u).filter(Boolean) }); }; put('never', never); HALVES.forEach((half, n) => put('half', none[n].filter(u => !never.includes(u)), { half })); }
    /* what was not finished before the last work on it is looked at again anyway; a no stays */
    for (const a of looks) { if (a.said === 'yes' || a.early && a.said !== 'no') continue; const left = names(a).filter(u => a.said === 'no' || a.k > last(u)); if (left.some(u => HALVES.some(h => part(a, h) && !looks.some(b => answers(a, b) && about(b, u) && part(b, h))))) out.push({ at, why: a.said, names: [a.name || a.who] }); }
  }
  const order = ['never', 'half', 'none', 'part', 'cut', 'no', 'mute']; return out.sort((a, b) => order.indexOf(a.why) - order.indexOf(b.why));
}
