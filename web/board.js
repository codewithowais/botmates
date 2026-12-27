/* The work board: one line for each request, the same six desks for all. The one at work is marked. */
const STAGES = ['Plan', 'Design', 'Build', 'Review', 'Test', 'Final check'];
export const ago = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
/* the desk that has the file: a running one, else the last one that did something */
export const deskOf = t => { const s = t.steps || [], r = s.findLastIndex(x => x?.state === 'running'); return r >= 0 ? r : s.findLastIndex(Boolean); };
const at2 = ms => { const d = new Date(ms), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `at ${time}` : `on ${d.toLocaleDateString([], { weekday: 'long' })} at ${time}`; };
export function says(t, label) {
  const at = deskOf(t), files = `${t.files} ${t.files === 1 ? 'file' : 'files'}`;
  switch (t.state) {
    case 'queued': return t.budget ? 'Waiting, the limit for today is reached' : 'Waiting for a free place';
    case 'copying': return 'Making its own copy of the project…';
    case 'waiting': return 'Needs your answer';
    case 'working': return t.now?.who ? `${STAGES[at]}: ${label(t.now.who)}` : 'Manager is working';
    case 'cloud': return t.fetching ? 'Coming back to this computer. This takes about a minute' : t.link ? 'In Claude\u2019s cloud' : 'Answer Claude Code in Terminal to start it';
    case 'failed': return 'Could not start';
    case 'interrupted': return t.budget ? 'Stopped at its limit' : t.limit ? t.goOnAt ? `Plan used up, goes on ${at2(t.goOnAt)}` : 'Plan used up' : `Stopped${at >= 0 ? ` at ${STAGES[at]}` : ''}${t.stopped ? '' : ' when BotMates closed'}`;
    case 'added': return t.files ? `${files} changed again` : 'Added to the project';
    case 'ready': return t.files ? `${gaps(t) || 'Finished'}, ${files} to add` : 'Finished, no files changed';
    default: return 'Finished';
  }
}
/* What the team did not do, from who really worked and not from what the report says. Only when an agent built something. */
export function gaps(t) {
  const done = n => t.steps?.[n]?.state === 'done'; if (!done(2)) return '';
  const left = [!done(3) && 'reviewed', !done(4) && 'tested'].filter(Boolean); return left.length ? `Not ${left.join(' and not ')}` : '';
}
export const live = t => ['queued', 'copying', 'working', 'waiting'].includes(t.state);
export const rank = t => t.state === 'waiting' ? 0 : ['interrupted', 'failed'].includes(t.state) ? 1 : ['working', 'cloud'].includes(t.state) ? 2 : ['copying', 'queued'].includes(t.state) ? 3 : t.files ? 4 : 5;

export function lane({ el, seal, label }, t, open) {
  const at = deskOf(t), going = live(t);
  const ol = el('ol', { className: 'lane' + (going ? ' going' : '') }, ...STAGES.map((name, i) => {
    const s = t.steps?.[i], here = i === at && going, state = !s ? 'todo' : here && t.state === 'waiting' ? 'waiting' : s.state === 'running' && !going ? 'failed' : s.state;
    const b = el('button', { type: 'button', disabled: !s, title: s ? `${label(s.who)}: open this chat` : `${name}: nobody yet`, onclick: e => { e.stopPropagation(); open(s.who); } }, s ? seal(s.who, state, i === at ? t.now?.text : '') : el('span', { className: 'empty' }), el('span', { className: 'name' }, name), el('small', {}, !s ? '' : state === 'waiting' ? 'Asks you' : state === 'running' ? 'Working' : state === 'failed' ? t.state === 'interrupted' && i === at ? 'Stopped' : 'Did not finish' : s.n > 1 ? `Done, round ${s.n}` : 'Done'));
    return el('li', { className: state + (at >= 0 && i <= at ? ' past' : '') + (i === at ? ' here' : '') }, b);
  }));
  return ol;
}
/* the same in small, for lists */
export const dots = (el, t) => { const at = deskOf(t); return el('span', { className: 'dots', title: at >= 0 ? STAGES[at] : '' }, ...STAGES.map((_, i) => el('i', { className: !t.steps?.[i] ? '' : i === at && live(t) ? t.state === 'waiting' ? 'waiting' : 'now' : t.steps[i].state === 'failed' ? 'failed' : 'done' }))); };
