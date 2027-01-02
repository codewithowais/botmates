/* The work board: one line for each request, the same six desks for all. The one at work is marked. */
import { tr, own } from './lang.js';
import { waits } from './tasklist.js';
const STAGES = ['Plan', 'Design', 'Build', 'Review', 'Test', 'Final check'];
export const ago = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/* the desk that has the file: a running one, else the last one that did something */
export const deskOf = t => { const s = t.steps || [], r = s.findLastIndex(x => x?.state === 'running'); return r >= 0 ? r : s.findLastIndex(Boolean); };
export const at2 = ms => { const d = new Date(ms), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `at ${time}` : `on ${d.toLocaleDateString([], { weekday: 'long' })} at ${time}`; };
/* a small change is reviewed and tested at the same time */
const together = t => crowd(t).length === 2 && t.steps[3]?.state === 'running' && t.steps[4]?.state === 'running';
/* everybody who is at work right now: two builders with a part each, or a review of one part while the next is built */
const crowd = t => (t.steps || []).flatMap(s => s?.state === 'running' ? s.all || [s] : []);
/* several of one role are told apart by their module: "Frontend Engineer: Orders" */
export const full = (x, label) => x.part ? `${label(x.who)}: ${x.part}` : label(x.who);
const named = (l, label) => `${l.slice(0, -1).map(x => full(x, label)).join(', ')} and ${full(l.at(-1), label)}`;
export function says(t, label) {
  const at = deskOf(t), files = `${t.files} ${t.files === 1 ? 'file' : 'files'}`;
  switch (t.state) {
    case 'queued': return t.behind ? waits(t) : t.budget ? 'Waiting, the limit for today is reached' : 'Waiting for a free place';
    case 'copying': return t.linked ? 'Making its own copies of the projects…' : 'Making its own copy of the project…';
    case 'waiting': return 'Needs your answer';
    case 'working': return together(t) ? 'Review and test at the same time' : crowd(t).length > 3 ? `${crowd(t).length} agents are at work together` : crowd(t).length > 1 ? `At work together: ${named(crowd(t), label)}` : t.now?.who ? `${STAGES[at]}: ${full(t.now, label)}` : 'Manager is working';
    case 'cloud': return t.fetching ? 'Coming back to this computer. This takes about a minute' : t.link ? 'In Claude\u2019s cloud' : 'Answer Claude Code in Terminal to start it';
    case 'failed': return 'Could not start';
    case 'interrupted': return t.budget ? 'Stopped at its limit' : t.inTurn ? 'Goes on as soon as there is room' : t.goOnAt && !t.limit ? `Connection lost, tries again ${at2(t.goOnAt)}` : t.limit ? t.goOnAt ? `Plan used up, goes on ${at2(t.goOnAt)}` : 'Plan used up' : `Stopped${at >= 0 ? ` at ${STAGES[at]}` : ''}${t.stopped ? '' : ' when BotMates closed'}`;
    case 'added': return t.from && !t.files ? t.from.kind === 'pull' ? 'Sent to the pull request' : `Saved in the branch ${own(t.from.given)}` : t.files ? `${files} changed again` : t.linked ? 'Added to the projects' : 'Added to the project';
    case 'ready': return t.files ? `${gaps(t) || 'Finished'}, ${files} to add` : 'Finished, no files changed';
    default: return 'Finished';
  }
}
/* a tester who could try nothing has tested nothing */
const tried = t => t.steps?.[4]?.state === 'done' && t.steps[4].tried !== 'none';
/* What the team did not do, from who really worked, and for the test also from its last line. Only when an agent built something. */
export function gaps(t) {
  const done = n => t.steps?.[n]?.state === 'done'; if (!done(2)) return '';
  const left = [!done(3) && 'reviewed', !tried(t) && 'tested'].filter(Boolean), old = [done(3) && t.steps[3].old && 'reviewed', tried(t) && t.steps[4].old && 'tested'].filter(Boolean);
  return [left.length && `Not ${left.join(' and not ')}`, old.length && `Last change not ${old.join(' and not ')}`, tried(t) && !t.steps[4].old && t.steps[4].tried === 'part' && 'Only partly tested'].filter(Boolean).join('. ');
}
/* one press for what was left out */
export function makeUp(t) {
  const done = n => t.steps?.[n]?.state === 'done' && !t.steps[n].old, what = n => t.steps?.[n]?.old ? 'the last changes' : 'the changes'; if (!gaps(t) || t.direct || !(t.files > 0) || !['ready', 'added'].includes(t.state)) return null; const r = !done(3), q = !done(4) || !!t.steps[4].tried;
  return { words: r && q ? 'Review and test it now' : r ? 'Review it now' : 'Test it now', text: `${r ? `Nobody has reviewed ${what(3)} of this task yet. Have an agent who did not write them read every changed line and each place that uses it.` : ''}${r && q ? ' Then ' : ''}${q ? `${r ? 'have' : t.steps[4]?.tried === 'part' && !t.steps[4].old ? 'A part of this task was not tested. Have' : `Nobody has tested ${what(4)} of this task yet. Have`} QA try the changed parts with only the tests that fit, with a screenshot where something is on a screen.` : ''} Fix only real problems, and say plainly what was found.` };
}
/* the same in one plain sentence, for the team room */
const DOES = [w => `${w} writes down what must be right in the end`, w => `${w} decides which parts to change`, w => `${w} builds it`, w => `${w} reads the changes and looks for mistakes`, w => `${w} tries out the result`, w => `${w} compares the result with your request`];
export function tells(t, label) {
  const at = deskOf(t); if (!live(t)) return 'Everyone is done'; if (t.state === 'copying') return t.linked ? 'Making copies of your projects, so your own files stay as they are' : 'Making a copy of your project, so your own files stay as they are';
  if (t.state === 'waiting') return `${label(t.now?.who)} has a question and waits for you`;
  if (together(t)) return `${label(t.steps[3].who)} reads the changes while ${label(t.steps[4].who)} tries out the result`;
  if (crowd(t).length > 1) return `${crowd(t).length} agents work at the same time, each on a part`;
  return t.now?.who && at >= 0 ? DOES[at](label(t.steps[at].who)) : at < 0 ? 'The manager reads your request' : 'The manager passes the work on';
}
/* what really happened to it, never more */
export function proud(t) { const did = [[2, 'built'], [3, 'reviewed'], [4, 'tested']].filter(([i]) => i === 4 ? tried(t) && t.steps[4].tried !== 'part' : t.steps?.[i]?.state === 'done').map(x => x[1]), s = did.length > 1 ? `${did.slice(0, -1).join(', ')} and ${did.at(-1)}` : did[0] || 'finished', g = gaps(t); return s[0].toUpperCase() + s.slice(1) + (g ? `. ${g}` : ''); }
/* The one task whose room is open: a question first, then the one that is shown already, so the page does not jump. */
export const stands = (list, now) => (list.find(t => t.state === 'waiting') || list.find(t => t.id === now && ['copying', 'working'].includes(t.state)) || list.find(t => ['working', 'copying'].includes(t.state)))?.id || null;
/* How far a small app is, read from what its maker really did. It never goes back. */
export const MAKING = ['Reading your idea', 'Writing the app', 'Checking it'];
export const making = (lines, was = 0) => { const done = lines.filter(l => l.kind === 'tool'), wrote = done.findLastIndex(l => /^(Write|Edit) /.test(l.text)); return Math.max(was, wrote < 0 ? 0 : done[wrote].status === 'running' || !done.slice(wrote + 1).some(l => /^Read /.test(l.text)) ? 1 : 2); };
export const live = t => ['queued', 'copying', 'working', 'waiting'].includes(t.state);
export const rank = t => t.state === 'waiting' ? 0 : ['interrupted', 'failed'].includes(t.state) ? 1 : ['working', 'cloud'].includes(t.state) ? 2 : ['copying', 'queued'].includes(t.state) ? 3 : t.files ? 4 : 5;

/* A desk nobody sat at, when the work has gone past it: a small change needs no plan and no design, and that is not something left to do. A missing review or test is. */
const past = (t, i) => { if (t.steps?.[i]) return ''; const built = !!t.steps?.[2]; return i < 2 ? built || t.steps?.slice(i + 1).some(Boolean) ? 'skipped' : '' : i === 5 ? built && !live(t) ? 'skipped' : '' : i > 2 && built && !live(t) ? 'missing' : ''; };
/* the state of a desk in words, for those who cannot see its colour */
const DESK = { done: 'Finished', running: 'Working now', waiting: 'Needs your answer', failed: 'Did not finish', todo: 'Nobody yet', skipped: 'No agent did this', missing: 'Not done' };
export function lane({ el, seal, label }, t, open) {
  const at = deskOf(t), going = live(t);
  const ol = el('ol', { className: 'lane' + (going ? ' going' : '') }, ...STAGES.map((name, i) => {
    const s = t.steps?.[i], here = i === at && going, state = !s ? past(t, i) || 'todo' : here && t.state === 'waiting' ? 'waiting' : s.state === 'running' && !going ? 'failed' : s.state === 'done' && s.tried === 'none' ? 'missing' : s.state;
    const b = el('button', { type: 'button', disabled: !s, title: s ? `${(s.all || [s]).map(x => full(x, label)).join(', ')}: open this chat` : state === 'skipped' ? `${name}: no agent did this` : state === 'missing' ? `${name}: not done` : `${name}: nobody yet`, ariaLabel: [tr(name), s && (s.all || [s]).map(x => full(x, label)).join(', '), tr(DESK[state] || ''), s?.old && tr('Before the last change')].filter(Boolean).join('. '), onclick: e => { e.stopPropagation(); open(s.who); } }, s ? seal(s.who, state, s.who === t.now?.who ? t.now.text : '') : el('span', { className: 'empty' }), el('span', { className: 'plank' }), el('span', { className: 'name' }, name), el('small', {}, !s ? state === 'skipped' ? 'Skipped' : state === 'missing' ? 'Not done' : '' : s.old && state === 'done' ? 'Outdated' : state === 'waiting' ? 'Asks you' : state === 'running' ? s.all ? `${s.all.length} at work` : '' : state === 'failed' ? t.state === 'interrupted' && i === at ? 'Stopped' : 'Did not finish' : s.n > 1 ? `Round ${s.n}` : ''));
    return el('li', { who: s?.who, className: state + (at >= 0 && i <= at ? ' past' : '') + (i === at ? ' here' : '') }, b);
  }));
  return ol;
}
/* Two or more at work: a line for each, with its module and what it does right now. A desk has room for one face only, and on a phone for no words. */
export function together1({ el, seal, label }, list, t, open) {
  const rows = live(t) && t.crew?.length > 1 ? t.crew : [], is = rows.map(r => [r.id, r.who, r.part].join()).join('|'); list.hidden = !rows.length;
  if (list.is !== is) { list.is = is; list.replaceChildren(...rows.map(r => el('li', {}, el('button', { type: 'button', title: `${full(r, label)}: open this chat`, onclick: () => open(r.who) }, seal(r.who, 'running', r.text), el('span', { dir: 'auto' }, el('b', {}, full(r, label)), el('small', {}, r.text)))))); return; }
  rows.forEach((r, i) => { const s = list.children[i].firstChild.lastChild.lastChild; if (s.textContent !== r.text) s.textContent = r.text; });
}
/* the same in small, for lists */
export const dots = (el, t) => { const at = deskOf(t); return el('span', { className: 'dots', ariaHidden: 'true', title: at >= 0 ? STAGES[at] : '' }, ...STAGES.map((_, i) => el('i', { className: !t.steps?.[i] ? past(t, i) : live(t) && (i === at || t.steps[i].state === 'running') ? t.state === 'waiting' && i === at ? 'waiting' : 'now' : t.steps[i].state === 'failed' ? 'failed' : t.steps[i].tried === 'none' ? 'missing' : 'done' }))); };
