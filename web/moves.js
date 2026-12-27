/* Small journeys that say where something goes: a new skill flies to its project, a new expert walks in, a sheet of work runs along a workflow, and a clock fills until the next time. */
import { calm, OUT } from '/motion.js';
const zoom = () => document.body.currentCSSZoom || 1;

/* take the picture before the page changes, let it fly afterwards */
export const grab = n => { const r = n?.getBoundingClientRect(); return r?.width ? { r, n: n.cloneNode(true) } : null; };
export function flyTo(from, ...targets) {
  if (calm() || !from) return; const to = targets.find(t => { const r = t?.isConnected && t.getBoundingClientRect(); return r && r.width && r.bottom > 0 && r.top < innerHeight; }); if (!to) return;
  const a = from.r, b = to.getBoundingClientRect(), z = zoom(), side = Math.min(b.width, b.height, 40), dx = (b.left + Math.min(b.width, 40) / 2 - a.left - a.width / 2) / z, dy = (b.top + b.height / 2 - a.top - a.height / 2) / z, box = document.createElement('div'); box.className = 'flying'; box.inert = true; box.setAttribute('aria-hidden', 'true'); box.append(from.n);
  Object.assign(box.style, { left: `${a.left / z}px`, top: `${a.top / z}px`, width: `${a.width / z}px`, height: `${a.height / z}px` }); document.body.append(box); const time = { duration: 350, delay: 90, fill: 'backwards' };
  /* sideways and down at different speeds make a curve */
  const go = box.animate([{ transform: 'none' }, { transform: `translate3d(${dx}px,0,0)` }], { ...time, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' }); from.n.animate([{ transform: 'none', opacity: 1 }, { transform: `translate3d(0,${dy * .45 - 30}px,0) scale(.85)`, opacity: 1, offset: .5 }, { transform: `translate3d(0,${dy}px,0) scale(${(side / a.width).toFixed(3)})`, opacity: .3 }], { ...time, easing: 'ease-in-out', fill: 'both' });
  go.onfinish = go.oncancel = () => { box.remove(); if (to.isConnected && !calm()) to.animate([{ transform: 'none' }, { transform: 'scale(1.18,.86)', offset: .3 }, { transform: 'scale(.95,1.08)', offset: .65 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' }); };
}

/* somebody new comes in from the side, in three steps */
let guest; export const expect = name => { guest = { name, at: performance.now() }; };
export const arrives = name => { const yes = guest?.name === name && performance.now() - guest.at < 6000; if (yes) guest = null; return yes; };
export function walkIn(n, i = 0) { if (calm() || !n) return; n.animate([['-78px,0,0', 7], ['-52px,-10px,0', -6], ['-30px,0,0', 6], ['-13px,-8px,0', -4], ['0,0,0', 0]].map(([t, r], k) => ({ transform: `translate3d(${t}) rotate(${r}deg)`, opacity: k ? 1 : 0 })), { duration: 350, delay: Math.min(i, 4) * 70, easing: 'linear', fill: 'backwards' }); }

/* one sheet runs along all the faces of a workflow */
export function runAlong(faces) {
  if (calm() || faces.length < 2) return Promise.resolve(); const z = zoom(), at = faces.map(f => { const r = f.getBoundingClientRect(); return [(r.left + r.width / 2) / z, (r.top + r.height * .55) / z]; }), n = document.createElement('i'); n.className = 'note1'; n.style.left = `${at[0][0]}px`; n.style.top = `${at[0][1]}px`; document.body.append(n);
  const go = n.animate(at.map(([x, y], i) => ({ transform: `translate(-50%,-50%) translate(${x - at[0][0]}px,${y - at[0][1]}px) rotate(${i % 2 ? 9 : -9}deg)` })), { duration: 350, easing: 'cubic-bezier(.4,0,.4,1)' }); faces.forEach((f, i) => f.animate([{ transform: 'none' }, { transform: 'translateY(-16%) scale(.96,1.06)', offset: .5 }, { transform: 'none' }], { duration: 200, delay: i / (faces.length - 1) * 250, easing: 'ease-out' }));
  return new Promise(ok => { go.onfinish = go.oncancel = () => { n.remove(); ok(); }; });
}

/* the time that has passed since the last run fills the ring; the hands show the hour it starts */
const PERIOD = { hour: 36e5, day: 864e5, weekdays: 864e5, week: 6048e5 };
export const passed = (s, now = Date.now()) => !s.on || !s.next || !PERIOD[s.every] ? 0 : Math.min(1, Math.max(.03, 1 - (s.next - now) / PERIOD[s.every]));
export const inTime = (ms, now = Date.now()) => { const m = Math.max(0, Math.round((ms - now) / 6e4)); return m < 1 ? 'in a moment' : m < 60 ? `in ${m} min` : m < 2880 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} days`; };
export function clockOf(el, s, first) {
  const a = el('b'), b = el('b'), hour = el('u'), min = el('u'), [h, m] = s.at.split(':').map(Number), turns = p => [Math.min(p, .5) * 360 - 180, Math.max(0, p - .5) * 360 - 180], n = el('span', { className: `clock1${s.on && s.next ? '' : ' idle'}`, ariaHidden: 'true' }, el('i', {}, a), el('i', {}, b), hour, min);
  const set = () => { const [x, y] = turns(passed(s)); a.style.transform = `rotate(${x}deg)`; b.style.transform = `rotate(${y}deg)`; }; set(); n.tick = set; const o = s.every === 'hour' ? new Date(s.next || Date.now()).getHours() : h; hour.style.transform = `rotate(${(o % 12) * 30 + m / 2}deg)`; min.style.transform = `rotate(${m * 6}deg)`;
  if (first && !calm()) { const p = passed(s), t1 = p > .5 ? 320 * .5 / p : 320, from = { transform: 'rotate(-180deg)' }; if (p) a.animate([from, { transform: a.style.transform }], { duration: t1, easing: p > .5 ? 'ease-in' : OUT, fill: 'backwards' }); if (p > .5) b.animate([from, { transform: b.style.transform }], { duration: 320 - t1, delay: t1, easing: 'ease-out', fill: 'backwards' }); }
  return n;
}
/* the clocks on the open page go on, twice a minute */
setInterval(() => { if (!document.hidden) for (const n of document.querySelectorAll('.clock1,.intime')) n.tick?.(); }, 30000);
/* What a friend holds is new only until it has arrived (web/life.js): two movements on one drawing would keep both off the graphics chip for good. */
globalThis.addEventListener?.('animationend', e => { if (e.target.matches?.('.prop.new')) e.target.classList.remove('new'); });
