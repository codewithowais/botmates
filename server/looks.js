/* Which modules a phase has, who looked at which, and what is still open. Here is no agent and no chat, only lists, so every order of events can be tried in a test. */

/* A module is named by the manager, a model, and read by the owner: a short name in letters of any script, with nothing in it that is invisible, looks like code or turns the line. */
const clean = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .,&+/()'-]/gu, '').replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/ +/g, ' ').trim().slice(0, 40).trim(), low = s => s.toLowerCase();
/* "Re-review: ...", "Phase 1: ...", "Whole product: ..." begin with a word about the work or the whole, not with the name of a part */
const ALL = /^(all|everything|(the )?(whole|entire)( [\p{L}\p{N}-]+)?)$/iu;
const WORK = new Set('a again and after before build bug by change check code complete each every everything final findings finish first fix follow for from full in it join last look new next of on open parts phase qa quick re rebuild regression repair retest review rework round same second security small step task test testing tests the then third to up update urgent verify whole with work'.split(' '));
const work = s => ALL.test(s) || low(s).split(/[^\p{L}\p{N}]+/u).every(w => !w || /^\p{N}+$/u.test(w) || WORK.has(w));
/* The fixed form is "[Orders] the screens", and "[all] last look" for everything. "Orders: the screens" is understood too. */
export function headOf(job) {
  job = String(job || ''); const m = /^\s*\[([^\]\n]{1,80})\]\s*:?\s*/.exec(job), rest = m && job.slice(m[0].length);
  if (m && ALL.test(m[1].trim())) return { part: '', all: true, job: rest || 'everything' }; const part = clean((m || /^\s*([^:\n]{1,40}?)\s*:\s/.exec(job))?.[1]);
  return m ? part ? { part, fixed: true, job: `${part}: ${rest}` } : { part, job } : { part: work(part) ? '' : part, job };
}
export const partOf = job => headOf(job).part;
export const samePart = (a, b) => low(String(a || '')) === low(String(b || ''));

const pieces = s => s.split(/\s*(?:[,&+/]|\s(?:and|aur|und)\s)\s*/iu).filter(Boolean), inside = (text, name) => new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')}($|[^\\p{L}\\p{M}\\p{N}])`, 'iu').test(text);
/* The modules that builders were given. One name before a colon alone may be anything; two of them are a division. "Orders and Stock" is no module of its own when both are there. */
export function modulesOf(jobs) {
  const all = new Map(), sure = new Set(); for (const j of jobs) { const h = j.fixed || j.all ? j : headOf(j.job); if (h.part) { all.set(low(h.part), h.part); if (h.fixed) sure.add(low(h.part)); } }
  const keys = [...all.keys()].filter(k => all.size > 1 || sure.has(k)); return keys.filter(k => { const p = pieces(k); return p.length < 2 || !p.every(x => keys.includes(x)); }).map(k => all.get(k));
}
/* What a piece of work is about: the names of modules, or null for everything. A name that nobody knows counts as itself, so it never passes for everything while there are modules. */
export function scopeOf(j, modules) {
  const h = j.fixed || j.all ? j : headOf(j.job); if (h.all) return null; const known = modules.map(low), part = low(h.part || '');
  if (part && (h.fixed || known.length)) { if (known.includes(part)) return [part]; const p = pieces(part); return p.length > 1 && p.every(x => known.includes(x)) ? p : [part]; }
  const named = known.filter(k => inside(String(j.job || ''), k)); return named.length ? named : null;
}

/* What is still open at the end of a phase. One rule: each module, or simply everything when there are none, needs a yes of each kind after the last work on it, and everybody who did not say yes must be answered.
   list, in the order things began: { build: true, scope } for work that changes files, or { at: 3 review or 4 test, who, id, agent, scope, said, early, beside } for a look.
   said: 'yes', 'no', 'mute' (a report without a verdict), 'cut' (stopped before the report), 'none' or 'part' (not or only partly tested). early: somebody was still building. beside: the ids of those with the same name who ran at the same time.
   need: which kinds of looks are asked for. Gives back [{ at, why: 'never' | what was said, names: modules or who }], the first one first. */
export function openIn(list, need, modules = []) {
  const out = [], about = (x, u) => !x.scope || x.scope.includes(u), known = modules.map(low);
  for (const at of [3, 4]) {
    const looks = list.map((x, k) => ({ ...x, k })).filter(x => x.at === at), units = [...new Set([...known, ...looks.filter(x => x.fixed).flatMap(x => x.scope || [])])]; if (!units.length) units.push('');
    const last = u => list.findLastIndex(x => x.build && about(x, u)), names = a => a.scope || units;
    const twins = (a, b) => list.some(x => (x.id === b.id || b.agent && x.agent === b.agent) && x.beside?.includes(a.id) || (x.id === a.id || a.agent && x.agent === a.agent) && x.beside?.includes(b.id));
    /* a later yes about the same. The same agent speaks for itself. Another one with the same name (a tester for any tester, unless it was a no) does when they did not run at once; after a no only when somebody repaired it in between. */
    const answers = (a, b) => b.k > a.k && b.said === 'yes' && !b.early && (!!a.agent && a.agent === b.agent || (a.who === b.who || at === 4 && a.said !== 'no') && !twins(a, b) && (a.said !== 'no' || list.slice(a.k + 1, b.k).some(x => x.build && names(a).some(u => about(x, u)))));
    if (need.includes(at)) { const never = units.filter(u => !looks.some(x => x.k > last(u) && !x.early && about(x, u))); if (never.length) out.push({ at, why: 'never', names: never.map(u => modules.find(m => low(m) === u) || u).filter(Boolean) }); }
    /* what was not finished before the last work on it is looked at again anyway; a no stays */
    for (const a of looks) { if (a.said === 'yes' || a.early && a.said !== 'no') continue; const left = names(a).filter(u => a.said === 'no' || a.k > last(u)); if (left.some(u => !looks.some(b => answers(a, b) && about(b, u)))) out.push({ at, why: a.said, names: [a.name || a.who] }); }
  }
  const order = ['never', 'none', 'part', 'cut', 'no', 'mute']; return out.sort((a, b) => order.indexOf(a.why) - order.indexOf(b.why));
}
