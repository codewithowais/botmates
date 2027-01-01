import { headOf, samePart } from './looks.js';
import { role, stageOf } from '../web/role.js'; export { stageOf };
import { explains } from './explain.js';
/* Where a request is in the team's process, from the manager chat's own items. */
export const STAGES = ['Plan', 'Design', 'Build', 'Review', 'Test', 'Final check'];
/* A question that was only answered changes nothing, so what was built, reviewed and tested still holds. A command may change files: after it nothing old is claimed. */
const LOOKS = /^(Read|Grep|Glob|LS|WebFetch|WebSearch|ToolSearch|TaskList|TaskGet|AskUserQuestion|Skill)$/, asks = i => i.kind === 'user' && !/^To [\w-]+: /.test(i.text);
export function settled(items, busy = false) {
  const out = []; let turn = [];
  /* "Explain the changes" may only read (server/runner.js): what was tried in it and refused is no work */
  const close = last => { const calm = explains(turn[0]?.text); if (!out.length || last && busy || turn.some(i => (i.who || i.kind === 'tool' && !LOOKS.test(i.name || '')) && !(calm && i.status === 'failed'))) out.push(...turn); };
  for (const i of items) { if (asks(i) && turn.length) { close(false); turn = []; } turn.push(i); }
  close(true); return out;
}
/* Claude Code's own helpers that only read */
export const looker = who => /^(explore|plan|claude-code-guide)$/.test(role(who));
/* A review or a test may begin on a finished part while another is still being built. Then it says nothing about the last change, and that is written down when it begins: later nobody can see it.
   amid: the looks that were at work when a builder began. Their reports were not there yet, so this work repairs nothing of what they find (openIn in looks.js).
   beside: who of the same name was at work then. Several with one name each have a module, so the yes of one is not the yes of the other. was: the piece of work this one goes on with. */
export function begins(items, t, was) {
  const on = items.filter(i => i !== t && i.who && i.status === 'running'), h = was || headOf(t.job); if (!was) t.job = h.job; for (const k of ['part', 'fixed', 'all', 'half']) if (h[k]) t[k] = h[k];
  if ([3, 4].includes(stageOf(t.who)) && on.some(builds)) t.early = true; const looks = builds(t) ? on.filter(i => [3, 4].includes(stageOf(i.who))).map(i => i.id) : []; if (looks.length) t.amid = looks; const same = on.filter(i => i.who === t.who).map(i => i.id); if (same.length) t.beside = same; return t;
}
/* A builder at work gets a message: from now on it knows the reports that are there, so its work can answer them too. */
export function told(items, to) { const r = to && items.findLast(i => i.who && builds(i) && i.status === 'running' && (i.agentId === to || i.who === to)); if (r?.amid) r.amid = r.amid.filter(id => items.some(i => i.id === id && i.status === 'running')); }
/* who only reads, and who writes the papers */
const PAPERS = /(^|-)((tech|technical|docs?)-writer|documentation(-\w+)?)$/; export const builds = i => stageOf(i.who) === 2 && !looker(i.who) && !PAPERS.test(role(i.who));
/* QA says in the last line of its report whether it really tried the thing: the work of a tester who was stopped by a refused command is done, but nothing was tested. An older report has no such line; there only plain words count.
   'none': nothing was tested. 'part': some of it was not. */
export function triedOf(text) {
  const t = String(text || ''), said = [...t.matchAll(/^[\s>*_`#-]*TESTED[*_`]*\s*:[\s*_`]*(yes|partly|no)\b/gim)].at(-1)?.[1].toLowerCase();
  if (said) return { no: 'none', partly: 'part' }[said] || ''; return /^[\s>*_`#-]*(not tested|blocked)\b|\bnothing (was|has been|could be) tested\b|\bno tests? (ran|was run|were run)\b/im.test(t) ? 'none' : '';
}
export function progress(all, busy = false) {
  const items = settled(all, busy);
  let steps = [], runs = [];
  for (const i of items) {
    /* a new request after a finished round starts a new line */
    if (i.kind === 'user' && !/^To [\w-]+: /.test(i.text) && steps[4] && steps.every(s => !s || s.state !== 'running')) steps = [], runs = [];
    if (!i.who) continue;
    /* a team without a reviewer gives the review to somebody else who did not build it */
    const own = stageOf(i.who), at = own === 0 && steps[4] ? 5 : own < 2 && steps[2] && /^(re-?|independent |code )?review/i.test(i.job || '') ? 3 : own, s = steps[at] ||= { who: i.who, n: 0 };
    /* several may be at the same desk, each with a part: it is at work as long as one of them is */
    const on = (runs[at] ||= []).filter(x => x.status === 'running'); runs[at].push(i); if (i.status === 'running') on.push(i); const now = on.at(-1) || i, all = on.map(({ who, part = '' }) => ({ who, part }));
    /* one module that was cut off or not tested, and not done again, is not made good by the others */
    const left = runs[at].filter((x, k) => x === i || x.part && x.agentId && !runs[at].slice(k + 1).some(y => y.agentId === x.agentId || !y.part || samePart(y.part, x.part)));
    s.who = now.who; s.n++; s.state = now.status === 'done' && left.some(x => x.status === 'failed') ? 'failed' : now.status; delete s.part; if (now.part) s.part = now.part; delete s.all; if (all.length > 1) s.all = all; delete s.old; delete s.tried; if (i.early) s.old = true; const less = at === 4 && left.filter(x => x.status === 'done').map(x => triedOf(x.result)).find(Boolean); if (less) s.tried = less;
    /* what was reviewed or tested before somebody built again says nothing about the last change */
    if (at === 2 && !looker(i.who)) for (const n of [3, 4, 5]) if (steps[n]) steps[n].old = true;
  }
  return Array.from({ length: 6 }, (_, n) => steps[n] || null);
}
/* The pictures QA took in its last round: what is shown when the work is tested. Without a QA agent, the pictures in the last answer. */
export function proofOf(whole, busy = false) {
  const items = settled(whole, busy);
  const from = items.findLastIndex(i => i.kind === 'user' && !/^To [\w-]+: /.test(i.text)), now = items.slice(Math.max(0, from)), find = t => [...String(t || '').matchAll(/!\[([^\]\n]*)\]\(((?:\/|[A-Za-z]:[\\/])[^)\n]+?\.(?:png|jpe?g|webp|gif))\)/gi)].map(m => ({ alt: m[1].slice(0, 120), path: m[2] }));
  const qa = now.findLast(i => i.who && stageOf(i.who) === 4 && i.status === 'done' && find(i.result).length), all = qa ? find(qa.result) : find(now.findLast(i => i.kind === 'text' && find(i.text).length)?.text);
  /* some models name the file and do not show it: the names that BotMates gives its own pictures are known */
  if (!all.length) for (const i of now.filter(i => i.who && stageOf(i.who) === 4 && i.status === 'done').slice(-1)) for (const m of String(i.result || '').matchAll(/(?<![\w.:/\\])((?:\/|[A-Za-z]:[\\/])[^\n`"'<>()]*?[\\/]proof[\\/][^\n`"'<>()\\/]+[\\/]([\w-]+)-(\d{3,4})-[0-9a-f]{8}\.png)/g)) all.push({ alt: `${m[2].replace(/-html$/, '').replace(/-/g, ' ')}, ${m[3]}`, path: m[1] });
  return [...new Map(all.map(p => [p.path, p])).values()].slice(0, 8);
}
/* A builder's work came to its end: whoever began to look, or to work under the same name, before that did so beside it. The same for a look: who began to build before its end did not know its report. For a saved chat, where only the end tells that somebody was still at work. */
export function ended(items, t) { for (const i of items.slice(items.indexOf(t) + 1)) if (i.who) { if (builds(t) && [3, 4].includes(stageOf(i.who))) i.early = true; if (builds(i) && [3, 4].includes(stageOf(t.who)) && !i.amid?.includes(t.id)) (i.amid ||= []).push(t.id); if (i.who === t.who && !i.beside?.includes(t.id)) (i.beside ||= []).push(t.id); } }
/* After a stop: whose work was cut off. Without this the manager may go on as if a review had been done. Each agent by itself, because several may have one name; what somebody did again since then is left out. */
export function cutOff(items) {
  const own = items.slice(Math.max(0, items.findLastIndex(i => i.kind === 'user' && !/^To [\w-]+: |^The (owner stopped|limit in dollars|usage limit)|^(Claude Code stopped|BotMates was closed)/.test(i.text)))).filter(i => i.who);
  const again = (a, b) => a.agentId && a.agentId === b.agentId || a.who === b.who && samePart(a.part, b.part) && !b.beside?.includes(a.id) && !a.beside?.includes(b.id), left = own.filter((a, k) => (a.status === 'failed' || a.status === 'running') && !own.slice(k + 1).some(b => again(a, b)));
  return left.length ? `These agents were stopped before they handed in a report: ${left.map(i => `${i.who}${i.job ? ` (${i.part && !i.job.startsWith(i.part) ? `${i.part}: ` : ''}${i.job})` : ''}`).join(', ')}. That work is not done. If it is still needed, give it to them again before the next step, and never report it as done.` : '';
}
