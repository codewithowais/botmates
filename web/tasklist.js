/* Several tasks from one list: each line that was written or pasted becomes a task of its own. And what a waiting task says and offers on the board. */
import { el, tr } from './lang.js';

export const MOST = 20;
const SIGN = /^(?:(?:[-*+\u2022\u25e6\u2013]|\d{1,3}[.)])\s+|[-*+\u2022](?=\[))?(?:\[([ xX]?)\]\s*)?/, far = s => [.../^\s*/.exec(s)[0]].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);
/* The tasks in a text, each with the lines it stands on. An indented line belongs to the task above it. Ticked off is done already, so it is no task. */
export function tasksIn(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), full = lines.filter(l => l.trim()), edge = Math.min(...full.map(far)), out = []; let now = null;
  lines.forEach((line, at) => {
    if (!line.trim()) return; if (now && far(line) > edge) { now.lines.push(at); now.more.push(line.trimEnd()); return; }
    const words = line.trim(), m = SIGN.exec(words), said = words.slice(m[0].length).trim(); now = { title: said, more: [], lines: [at], done: /x/i.test(m[1] || '') }; if (said && !/^[-*+\u2022]$/.test(said)) out.push(now);
  });
  return out.map(({ more, ...t }) => { const in1 = Math.min(...more.map(far)); return { ...t, text: [t.title, ...more.map(l => '  '.repeat(far(l) > in1 ? 2 : 1) + l.trim())].join('\n') }; });
}
/* the text without some of its tasks */
export const without = (text, tasks) => { const gone = new Set(tasks.flatMap(t => t.lines)); return String(text).replace(/\r\n?/g, '\n').split('\n').filter((l, i) => !gone.has(i)).join('\n'); };

/* why a task from a list does not begin yet */
export const waits = t => ({ works: 'Waits for the task before it', add: 'Waits until you add the task before it', failed: 'The one before could not start', stopped: 'The one before was stopped', gone: 'The one before was removed' })[t.behind.why];

/* The part of the "New task" window for a list. area: the field with the text. turned: what else in the window changes with it. */
export function several({ area, post, toast, turned }) {
  let on = false, after = ''; const one = area.placeholder, name = `how${Date.now()}`, big = area.rows, turn = el('button', { type: 'button', className: 'quiet', id: 'several' }, 'Several tasks'), count = el('b', { role: 'status' }), list = el('ol'), note = el('p', { className: 'fine' });
  const way = (value, checked, words, more) => { const box = el('input', { type: 'radio', name, value, checked }); return { box, node: el('label', {}, box, el('span', {}, el('b', {}, words), el('small', {}, more))) }; };
  const side = way('side', true, 'At the same time', 'Each task works in its own copy. What has no free place waits in line.'), chain = way('chain', false, 'One after the other', 'The next task begins when the one before is finished and you have added its work to the project, because each copy is made from the project as it is then.');
  const how = el('fieldset', { className: 'ways' }, el('legend', {}, 'When do they begin?'), side.node, chain.node), node = el('div', { className: 'several', hidden: true }, count, list, note, how), tasks = () => tasksIn(area.value).filter(t => !t.done);
  const button = () => document.querySelector('#dlg .acts .main');
  function draw() {
    if (!on) return; const all = tasks(), left = tasksIn(area.value).length - all.length, n = all.length, says = tr(n ? n === 1 ? '1 task' : `${n} tasks` : 'No tasks yet. Write or paste one on each line.'); if (count.textContent !== says) count.textContent = says; list.hidden = !n; how.hidden = n < 2;
    list.replaceChildren(...all.map((t, i) => el('li', { className: i < MOST ? '' : 'over' }, el('span', { dir: 'auto' }, el('b', {}, t.title), t.text !== t.title && el('small', {}, t.text.split('\n').slice(1).map(l => l.trim()).join(' \u00b7 '))), el('button', { type: 'button', className: 'icon', title: 'Take this task out', onclick: () => { area.value = without(area.value, [t]); area.dispatchEvent(new Event('input')); (list.querySelectorAll('button')[Math.min(i, n - 2)] || area).focus(); } }, '\u00d7'))));
    note.textContent = tr(n > MOST ? `Up to ${MOST} tasks can be made at once. Take out ${n - MOST}.` : left ? 'Lines that are ticked off are left out.' : ''); note.className = n > MOST ? 'warn' : 'fine'; note.hidden = !note.textContent; const b = button(); if (b) b.textContent = tr(n > 1 ? `Start ${n} tasks` : 'Start task');
  }
  turn.onclick = () => { on = !on; node.hidden = !on; turn.textContent = tr(on ? 'Only one task' : 'Several tasks'); area.placeholder = on ? tr('One task on each line. An indented line belongs to the task above it.') : one; area.rows = on ? 7 : big; if (!on) { const b = button(); if (b) b.textContent = tr('Start task'); } turned(on); draw(); area.focus(); };
  area.addEventListener('input', draw);
  return { turn, node, on: () => on,
    /* Makes them all. When one fails on the way, those that are there leave the text, and the next try goes on behind the last of them. */
    async start({ dress = t => t, ...more }) {
      const all = tasks(); if (!all.length) throw new Error('Write at least one task.'); if (all.length > MOST) throw new Error(`Up to ${MOST} tasks can be made at once. Take out ${all.length - MOST}.`); const text = area.value, one1 = chain.box.checked;
      const r = await post('/api/tasks', { ...more, texts: all.map(t => dress(t.text)), chain: one1, after: one1 ? after : '' }), n = r.ids.length;
      if (r.error) { after = r.ids.at(-1); area.value = without(text, all.slice(0, n)); area.dispatchEvent(new Event('input')); return n === 1 ? `1 task is made and stands on the board. The others are still here. ${r.error}` : `${n} tasks are made and stand on the board. The others are still here. ${r.error}`; }
      toast(n === 1 ? '1 task is on the board.' : one1 ? `${n} tasks are on the board, one after the other.` : `${n} tasks are on the board.`);
    } };
}
/* What can be pressed on a task that waits. loud: only the next step of one that would not go on by itself; otherwise the rest, which stands with the other buttons. */
export function waiting(t, loud, { act, post, toast }) {
  const stuck = ['failed', 'stopped', 'gone'].includes(t.behind?.why), now = t.behind && stuck === loud && act('Start now', async () => { const r = await post('/api/task/now', { id: t.id }); toast(r.began ? 'It starts from the project as it is now, without the work of the task before it.' : r.urgent ? 'It starts after the urgent tasks, without waiting for the task before it.' : 'It is first in line and starts as soon as there is room, without waiting for the task before it.'); }, stuck);
  return [now, !loud && t.canFirst && act('Put first', async () => { const r = await post('/api/task/first', { id: t.id }); toast(r.urgent ? 'It starts after the urgent tasks.' : 'It is the next one to start.'); })].filter(Boolean);
}
