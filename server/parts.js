/* The table at the end of a design: which part is built by whom (server/standards.js, the rules of the architect). BotMates reads it only to see whether the manager has forgotten a builder.
   It is written by a model, so it is read strictly: what is not quite clear counts as not there, and then nothing is said. */
import { builds, stageOf } from './progress.js';
import { samePart } from './looks.js';
import { role, sameAgent } from '../web/role.js';

const MOST = 12, COLUMNS = ['part', 'expert', 'files', 'needs'], bare = s => s.replace(/[*`]/g, '').trim().replace(/^_+|_+$/g, ''), FREE = /^([-\u2013\u2014]*|none|nothing|no)\.?$/i;
/* one line of the table as its cells, or null. A | inside backquotes, as in `{a|b}.ts`, is ambiguous for whoever draws it, so then the number of cells is wrong and the table does not count. */
const cells = l => { l = l.trim(); return l.length > 2 && l.startsWith('|') && l.endsWith('|') && !l.endsWith('\\|') ? l.slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim()) : null; };
/* `server/{a,b}.ts` are two files */
const open = c => c.replace(/([^\s`{},|]*)\{([^{}]*)\}([^\s`{},|]*)/g, (_, a, l, z) => l.split(',').map(x => a + x.trim() + z).join(' ')), filesOf = c => open(c).replace(/[*_`]{2,}|`/g, ' ').split(/[\s,;()]+/).map(f => f.replace(/^\.\//, '').replace(/\/(\*\*?)?$/, '/')).filter(f => /[/.]/.test(f) && /\p{L}/u.test(f));
const under = (a, b) => a === b || a.endsWith('/') && b.startsWith(a);

/* [{ part, who, needs }], needs: the names of other parts, or null when the words say something else. null: no table that can be read surely. */
export function tableIn(text, team) {
  const lines = String(text || '').split(/\r?\n/), heads = lines.flatMap((l, i) => { const c = cells(l)?.map(x => bare(x).toLowerCase()); return c && COLUMNS.every(k => c.filter(x => x === k).length === 1) ? [[i, c]] : []; });
  if (heads.length !== 1) return null; const [[at, head]] = heads, of = (c, k) => c[head.indexOf(k)]; if (!cells(lines[at + 1] || '')?.every(c => /^:?-+:?$/.test(c)) || cells(lines[at + 1]).length !== head.length) return null;
  const rows = []; for (const l of lines.slice(at + 2)) { if (!l.trim().startsWith('|')) { if (l.trim() === '\u2026') return null; /* the report was shortened here */ break; } const c = cells(l); if (!c || c.length !== head.length || rows.length === MOST) return null; rows.push({ part: bare(of(c, 'part')), who: sameAgent(bare(of(c, 'expert')), team), files: filesOf(of(c, 'files')), needs: bare(of(c, 'needs')) }); }
  if (!rows.length || rows.some((r, i) => !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &+/'-]{0,39}$/u.test(r.part) || rows.some((o, k) => k < i && samePart(o.part, r.part)))) return null;
  /* two that would change the same files are no two builders */
  if (rows.some((r, i) => rows.some((o, k) => k !== i && r.files.some(f => o.files.some(g => under(f, g)))))) return null;
  return rows.map(({ part, who, needs }) => { const names = FREE.test(needs) ? [] : needs.split(/\s*(?:[,;&+]|\sand\s)\s*/i).map(n => rows.find(r => r.part !== part && samePart(r.part, n))?.part); return { part, who, needs: names.every(Boolean) ? names : null }; }).filter(r => team.includes(r.who) && builds(r));
}
const names = (job, part) => new RegExp(`(^|[^\\p{L}\\p{N}])${part.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(job);
/* The one sentence for the manager when the table has more builders than began, or ''. items: the chat of the manager, at a moment when all it has sent has begun. Only the first builders after the newest design count: later somebody may have changed the plan. */
export function unstarted(items, team, most) {
  const at = items.findLastIndex(x => x.who && stageOf(x.who) === 1 && role(x.who) !== 'ux-designer'), design = items[at]; if (!design || design.status !== 'done') return null;
  const later = items.slice(at + 1); if (later.some(x => x.kind === 'user' || x.who && stageOf(x.who) > 2)) return null;
  const rows = tableIn(design.result, team); if (!rows) return null; const due = rows.filter(r => r.needs?.length === 0), began = later.filter(x => x.who && builds(x) && x.status !== 'failed'), want = Math.min(due.length, most);
  if (!began.length || began.length >= want) return null;
  /* who is surely there: the name of the part in the description, otherwise one builder of that kind for one part of that kind */
  const left = new Set(due), idle = new Set(began), two = began.map(b => due.filter(r => names(b.job || '', r.part))).find(l => l.length > 1);
  for (const r of due) { const b = [...idle].find(b => b.who === r.who && names(b.job || '', r.part)); if (b) { idle.delete(b); left.delete(r); } } for (const b of idle) { const mine = [...left].filter(r => r.who === b.who); if (mine.length === 1) { left.delete(mine[0]); idle.delete(b); } }
  const list = l => l.map(r => `"${r.part}" (${r.who})`).join(', ');
  return { id: design.id, text: `BotMates: in the table of the design ${due.length} parts can begin now, each with a builder of its own, and ${began.length === 1 ? 'only 1 builder' : `only ${began.length} builders`} began.${two ? ` One of them got both ${list(two)}.` : idle.size ? '' : ` Not begun: ${list([...left])}.`} Unless the plan was changed since, start the missing ones now, in one message${due.length > most ? `, at most ${most} at once` : ''}.` };
}
/* The experts that a phase needs by its own clear words. Only for a plan that named nobody: one from before plans could do that, or one where it was forgotten. Few words, and only such as leave no doubt: one expert too many is in the way, and whoever is missing here can still be named by the team. */
const PHONE = /\b(?:phone|mobile|native|iphone|android|ios) apps?\b|\bapps? (?:on|for) (?:the )?(?:iphone|android|ios)\b|\breact native\b/i, NOT = /\b(?:no|not|without|never|later|instead)\b/i;
const RUNS = [/\bdeploy/i, /\broll(?:s|ed|ing)?[ -]?back\b/i, /\b(?:docker|kubernetes|container files?)\b/i, /\bbackups?\b.*\brestor|\brestor.*\bbackups?\b/i], LOAD = /\b(?:load|stress)[ -]tests?\b/i;
/* who may see what, and money: what the phase is for, not a word in one of its checks */
const GUARD = [/\b(?:sign(?:s|ing)?|log(?:s|ging)?)[ -]?(?:in|up)\b|\blogin\b|\bpasswords?\b|\bauth(?:entication|orization)\b/i, /\b(?:rights|permissions?|access control|user roles?|roles and|and roles)\b/i, /\b(?:multi-?)?tenan(?:ts?|cy)\b|\bnobody (?:can )?sees? (?:another|the data)/i, /\b(?:payments?|checkout|subscriptions?|billing)\b/i];
export function expertsFor({ title = '', goal = '', checks = [] }) {
  const first = [title, ...goal.split(/(?<=[.;!?])\s+/)], all = [...first, ...checks], says = [];
  if (first.some(t => PHONE.test(t) && !NOT.test(t))) says.push('mobile-engineer'); if (RUNS.filter(r => all.some(t => r.test(t))).length > 1) says.push('devops-engineer'); if (all.some(t => LOAD.test(t))) says.push('performance-engineer'); if (first.some(t => GUARD.some(g => g.test(t)) && !NOT.test(t))) says.push('security-reviewer'); return says;
}
