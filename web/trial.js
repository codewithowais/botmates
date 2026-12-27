/* The choice when the owner tries the app of a task: its own empty data, or the usual data. */
import { el, own } from '/lang.js';
export function dataChoice(d, cmd) {
  const pick = (value, name, text, on) => el('label', {}, el('input', { type: 'radio', name: 'trydata', value, checked: on }), el('span', {}, el('b', {}, name), el('small', {}, text)));
  const empty = pick('own', 'Use its own empty data (safer)', 'The app gets an empty home folder. What it usually keeps there, it starts without. Each start begins empty again.', d.own), usual = pick('usual', 'Use the usual data', 'The app reads and writes the same data as always, also your real data.', !d.own);
  const list = d.shared?.length ? el('div', { className: 'shares' }, el('b', {}, 'It uses these in both cases'), el('ul', {}, ...d.shared.map(s => el('li', {}, el('b', { dir: 'auto' }, s.name), ' ', el('span', {}, 'leads to'), ' ', el('span', { dir: 'auto' }, s.to), s.from && el('small', {}, `Set in ${own(s.from)}`)))), el('p', {}, 'If one of these holds real data, change its address in the command, or do not start the app.')) : '';
  const box = el('fieldset', { className: 'trydata' }, el('legend', {}, 'Data'), empty, usual, list, el('p', { className: 'fine' }, 'BotMates cannot separate databases on servers, cloud services, full paths written in the code, and programs that find your home folder in another way, for example Java and some desktop apps. If the app does not start with empty data, it may need something from your home folder.'));
  /* a plain page keeps nothing on this computer */
  const show = () => { box.hidden = !cmd.value.trim(); }; cmd.addEventListener('input', show); show(); return { box, own: () => empty.querySelector('input').checked };
}
