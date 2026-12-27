/* Draws the small cards an agent can put in its answer. Everything goes in as text, never as HTML. */
import { tr } from '/lang.js';
import { SHOW } from '/shell.js';
const svg = (tag, props = {}, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); n.append(...kids); return n; };
const list = (v, max = 40) => Array.isArray(v) ? v.slice(0, max) : [], str = v => v == null ? '' : String(v);
const head = (el, d) => d.title && el('h4', { dir: 'auto' }, str(d.title));
const num = n => Number(n).toLocaleString('en', { maximumFractionDigits: 2 });

function chart(el, d, c) {
  const series = list(d.series, 3).map(s => ({ name: str(s.name), values: list(s.values).map(Number) })), labels = list(d.labels).map(str), all = series.flatMap(s => s.values);
  if (!all.length || all.some(v => !Number.isFinite(v))) throw new Error('no numbers');
  /* in a small place the drawing itself is smaller, so its words stay as large as the others */
  const slim = c?.slim || innerWidth < 700, W = slim ? 340 : 560, H = slim ? 180 : 210, L = 46, B = 26, T = 12, unit = str(d.unit), lo = Math.min(0, ...all), raw = Math.max(0, ...all) - lo || 1;
  const pow = 10 ** Math.floor(Math.log10(raw / 4)), step = [1, 2, 2.5, 5, 10].map(k => k * pow).find(k => raw / k <= 4.5), bottom = Math.floor(lo / step) * step, top = Math.ceil((lo + raw) / step) * step;
  const y = v => T + (H - T - B) * (1 - (v - bottom) / (top - bottom)), n = Math.max(labels.length, ...series.map(s => s.values.length)), slot = (W - L - 8) / n, g = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${str(d.title)}. ${series.map(s => `${s.name}: ${s.values.map((v, i) => `${labels[i] || i + 1} ${v}`).join(', ')}`).join('. ')}` });
  for (let v = bottom; v <= top + step / 9; v += step) g.append(svg('line', { x1: L, x2: W - 8, y1: y(v), y2: y(v), class: Math.abs(v) < step / 9 ? 'axis' : 'grid' }), svg('text', { x: L - 7, y: y(v) + 4, 'text-anchor': 'end' }, num(v)));
  const every = Math.ceil(n / (slim ? 6 : 12)); labels.forEach((t, i) => { if (i % every === 0) g.append(svg('text', { x: L + slot * (i + .5), y: H - 7, 'text-anchor': 'middle' }, t.length > 11 ? t.slice(0, 10) + '…' : t)); });
  const tip = (s, v, i) => svg('title', {}, `${labels[i] || i + 1}, ${s.name}: ${num(v)} ${unit}`);
  if (d.type === 'line') for (const [k, s] of series.entries()) {
    g.append(svg('polyline', { points: s.values.map((v, i) => `${L + slot * (i + .5)},${y(v)}`).join(' '), class: `line s${k}`, pathLength: 1 }));
    s.values.forEach((v, i) => g.append(svg('circle', { cx: L + slot * (i + .5), cy: y(v), r: 4, class: `s${k}` }, tip(s, v, i))));
  } else {
    const w = Math.min(46, slot * .72 / series.length);
    for (const [k, s] of series.entries()) s.values.forEach((v, i) => {
      const x = L + slot * (i + .5) - w * series.length / 2 + k * w, a = Math.min(y(0), y(v)), h = Math.max(1, Math.abs(y(v) - y(0)));
      g.append(svg('rect', { x: x + 1, y: a, width: Math.max(1, w - 2), height: h, rx: Math.min(3, w / 4), class: `s${k}`, style: `transform-origin:0 ${y(0)}px;animation-delay:${i * 35}ms` }, tip(s, v, i)));
      if (series.length === 1 && n <= 8) g.append(svg('text', { x: x + w / 2, y: v < 0 ? a + h + 13 : a - 4, 'text-anchor': 'middle', class: 'val' }, num(v)));
    });
  }
  return el('figure', { className: 'c-chart' }, head(el, d), (series.length > 1 || unit) && el('p', { className: 'legend' }, ...(series.length > 1 ? series.map((s, k) => el('span', {}, el('i', { className: `s${k}` }), s.name)) : []), unit && el('span', {}, unit)), g);
}
const MARKS = { pass: '✓', fail: '✕', skip: '–', todo: '' }, SAID = { pass: 'Passed', fail: 'Failed', skip: 'Skipped', todo: 'To do' };
const CARDS = {
  chart,
  stats: (el, d) => el('div', { className: 'c-stats' }, ...list(d.items, 6).map(i => el('div', { className: ['good', 'bad'].includes(i.tone) ? i.tone : '' }, el('b', { dir: 'auto' }, str(i.value)), el('span', { dir: 'auto' }, str(i.label)), i.note && el('small', { dir: 'auto' }, str(i.note))))),
  checks: (el, d) => { const items = list(d.items), ok = items.filter(i => i.state === 'pass').length, bad = items.filter(i => i.state === 'fail').length; return el('div', { className: 'c-checks' }, el('div', { className: 'top' }, el('h4', { dir: 'auto' }, str(d.title) || tr('Checks')), el('span', { className: bad ? 'bad' : '' }, bad ? `${bad} failed, ${ok} passed` : `${ok} of ${items.length} passed`)), el('ul', {}, ...items.map((i, n) => { const s = Object.hasOwn(MARKS, i.state) ? i.state : 'todo', li = el('li', { className: s }, el('i', { role: 'img', title: SAID[s], ariaLabel: SAID[s] }, MARKS[s]), el('span', { dir: 'auto' }, str(i.text)), i.note && el('small', { dir: 'auto' }, str(i.note))); li.style.setProperty('--n', Math.min(n, 12)); return li; }))); },
  steps: (el, d) => el('div', { className: 'c-steps' }, head(el, d), el('ol', {}, ...list(d.items).map(i => el('li', { className: ['done', 'now'].includes(i.state) ? i.state : 'next' }, el('b', { dir: 'auto' }, str(i.title)), i.text && el('span', { dir: 'auto' }, str(i.text)))))),
  files: (el, d) => el('div', { className: 'c-files' }, head(el, d), el('ul', {}, ...list(d.items, 60).map(i => el('li', {}, el('code', {}, str(i.file)), el('span', { dir: 'auto' }, str(i.note)), el('small', {}, i.add != null && el('ins', {}, `+${num(i.add)}`), ' ', i.del != null && el('del', {}, `−${num(i.del)}`)))))),
  options: (el, d, c) => {
    const items = list(d.items, 6), done = c.answered, box = el('div', { className: 'c-options' + (done ? ' done' : '') }, d.question && el('h4', { dir: 'auto' }, str(d.question)), el('div', {}, ...items.map(i => el('button', { type: 'button', disabled: !!done, className: done && done.includes(str(i.title)) ? 'picked' : '', onclick: e => { for (const b of box.querySelectorAll('button')) b.disabled = true; e.currentTarget.classList.add('picked'); c.send(str(i.title), box); } }, el('b', { dir: 'auto' }, str(i.title), i.best && el('em', {}, 'Recommended')), i.text && el('span', { dir: 'auto' }, str(i.text))))));
    return box;
  },
  compare: (el, d, c) => {
    const range = el('input', { type: 'range', min: 0, max: 100, value: 50, oninput: () => box.style.setProperty('--at', range.value + '%') }); range.setAttribute('aria-label', tr('Before and after'));
    const box = el('div', { className: 'frame' }, el('img', { src: c.picture(str(d.after)), alt: 'After' }), el('img', { className: 'was', src: c.picture(str(d.before)), alt: 'Before' }), el('i'), range, el('span', { className: 'l' }, 'Before'), el('span', { className: 'r' }, 'After')); box.style.setProperty('--at', '50%');
    return el('figure', { className: 'c-compare' }, head(el, d), box);
  },
  artifact: (el, d, c) => { const file = str(d.file), kind = file.split('.').pop().toLowerCase(), seen = ['html', 'htm', 'svg', 'md'].includes(kind); return el('div', { className: 'c-artifact' }, el('span', { className: 'sheet' }, kind.slice(0, 4)), el('span', { className: 'what' }, el('b', { dir: 'auto' }, str(d.title) || file.split('/').pop()), el('small', { dir: 'auto' }, str(d.text) || file.split('/').pop())), el('button', { type: 'button', className: seen ? 'main' : 'quiet', onclick: () => seen ? c.paper(file, str(d.title)) : c.reveal(file) }, seen ? 'Open' : SHOW)); },
};
export const isCard = name => Object.hasOwn(CARDS, name);
export function drawCard(el, name, text, ctx) { const n = CARDS[name](el, JSON.parse(text), ctx); n.classList.add('card'); return n; }
