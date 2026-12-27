/* Waiting, in three steps that are the same everywhere. Less than a third of a second: nothing is shown, it would only flash. Longer: a quiet outline in the shape of what comes, or three dots in the button that was pressed.
   Long work: a friend that shows what is going on, with the step in words and the time it has taken. Nothing here takes a press away from the owner. */
import { act } from '/life.js';
import { calm, OUT, SPRING } from '/motion.js';
import { el, tr } from '/lang.js';

export const SOON = 300;
/* shows something only when the waiting is long enough to be noticed; what comes back ends it */
export const later = (show, ms = SOON) => { const t = setTimeout(show, ms); return () => clearTimeout(t); };
export const dots3 = more => el('span', { className: `typing${more ? ` ${more}` : ''}`, ariaHidden: 'true' }, el('i'), el('i'), el('i'));

/* A button answers for itself: it keeps its size and its place, and its words give way to three dots until the work is done. */
export function waits(b, work) {
  if (!b?.matches?.('.main,.quiet,.icon,.round') || typeof work?.then !== 'function') return work; let n = null, at = 0; const said = b.textContent;
  const stop = later(() => { if (!b.isConnected || b.querySelector('.typing') || b.textContent !== said || b.classList.contains('turning')) return; n = dots3('inside3'); at = performance.now(); b.append(n); b.setAttribute('aria-busy', 'true'); });
  /* once shown it stays for a moment, or it would flash after all */
  const end = () => { stop(); if (n) setTimeout(() => { n.remove(); b.removeAttribute('aria-busy'); }, Math.max(0, 260 - (performance.now() - at))); }; work.then(end, end); return work;
}

/* Somebody is at it: the friend does with its hands what the words say. `says` changes the words, `end` takes it away. */
export function atWork(face, words) {
  const what = el('span', { className: 'what' }), time = el('time'), n = el('div', { className: 'atwork', role: 'status' }, face, what, dots3(), time), from = Date.now();
  const says = w => { if (what.textContent !== tr(w)) what.textContent = tr(w); act(face, 'working', w); }; says(words);
  const tick = setInterval(() => { if (!n.isConnected) return clearInterval(tick); const s = Math.floor((Date.now() - from) / 1000); if (s >= 5) time.textContent = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; }, 1000);
  n.says = says; n.end = () => { clearInterval(tick); act(face, 'idle'); n.remove(); }; return n;
}

/* A chat on its way: its outline lies over the page that is left, and goes when the chat is there. Several steps of the same way count as one. */
let ways = 0, stop = null, sheet = null;
/* a thin line along the upper edge: the page is there, and something newer is on its way */
export const line = desk => { const n = el('i', { className: 'lineload', ariaHidden: 'true' }); desk.append(n); return () => n.remove(); };
export async function coming(desk, face, work) {
  if (!ways++) stop = later(() => { sheet = el('div', { id: 'coming', role: 'status', ariaLabel: 'Loading' }, el('div', { className: 'bones talk' }, ...['one', 'two', 'mine1', 'two', 'three'].map(c => el('i', { className: c }))), el('div', { className: 'atwork' }, act(face(), 'working', 'Look'), el('span', { className: 'what' }, 'Looking for the chat'), dots3())); desk.append(sheet); });
  try { return await work(); } finally { if (!--ways) { stop(); const n = sheet; sheet = null; if (n) { act(n.querySelector('.seal'), 'idle'); if (calm()) n.remove(); else { const go = n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }); n.style.pointerEvents = 'none'; go.onfinish = go.oncancel = () => n.remove(); } } } }
}

/* Something new grows out of the place where it was made, and what did not work goes back there. */
const zoom = () => document.body.currentCSSZoom || 1;
export const placeOf = n => { const r = n?.getBoundingClientRect(); return r?.width ? r : null; };
export function grows(n, from) { if (calm() || !from || !n?.isConnected) return; const b = n.getBoundingClientRect(), z = zoom(), y = Math.max(-180, Math.min(180, (from.bottom - b.bottom) / z)), x = Math.max(-60, Math.min(60, (from.left - b.left) / z)) * .4; n.animate([{ transform: `translate3d(${x}px,${y}px,0) scale(.94)`, opacity: .2 }, { opacity: 1, offset: .45 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: OUT }); }
export function goesBack(n, to) { if (calm() || !to || !n?.isConnected) return void n?.remove(); const b = n.getBoundingClientRect(), go = n.animate([{ transform: 'none', opacity: 1 }, { transform: `translate3d(0,${(to.bottom - b.bottom) / zoom()}px,0) scale(.94)`, opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }); go.onfinish = go.oncancel = () => n.remove(); }
/* the sign of BotMates goes from the middle of the screen to its place on the left, and the page is there */
/* The greeting takes less than two seconds and hides no waiting: the page is made below it meanwhile. A press or a key ends it. Then it closes like an iris into the sign at the top. */
const GREETS = 1900, JOINS = 1300; let hurry = () => {}; const pressed = new Promise(ok => { hurry = ok; }); for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => hurry(), { once: true, capture: true });
export async function opens(boot) {
  if (!boot) return; const root = document.documentElement;
  if (root.dataset.greet && !calm()) {
    await Promise.race([pressed, new Promise(r => setTimeout(r, (root.dataset.greet === 'stay' ? JOINS : GREETS) - performance.now()))]); const home = document.querySelector('.brand img'), b = placeOf(home), z = zoom(), x = (b ? b.left + b.width / 2 : innerWidth / 2) / z, y = (b ? b.top + b.height / 2 : innerHeight / 2) / z, far = Math.hypot(Math.max(x, innerWidth / z - x), Math.max(y, innerHeight / z - y));
    boot.style.pointerEvents = 'none'; boot.animate([{ clipPath: `circle(${far}px at ${x}px ${y}px)` }, { clipPath: `circle(0px at ${x}px ${y}px)` }], { duration: 560, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' }).finished.catch(() => {}).then(() => { boot.remove(); delete root.dataset.greet; });
    /* the friends go along into the sign: they shrink towards it as fast as the circle does */
    for (const n of boot.children) { const r = n.getBoundingClientRect(); n.style.transformOrigin = `${x - r.left / z}px ${y - r.top / z}px`; n.animate([{ transform: 'none' }, { transform: 'scale(.04)' }], { duration: 560, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' }); }
    document.getElementById('desk').animate([{ transform: 'scale(.975)' }, { transform: 'none' }], { duration: 640, easing: OUT }); if (b) home.animate([{ transform: 'none' }, { transform: 'scale(1.28) rotate(-8deg)', offset: .4 }, { transform: 'none' }], { duration: 620, delay: 430, easing: SPRING }); return;
  }
  const sign = boot.querySelector('.f2'), home = document.querySelector('.brand img'), a = placeOf(sign), b = placeOf(home), seen = sign && Number(getComputedStyle(boot.querySelector('.friends')).opacity) > .2; boot.classList.add('gone'); setTimeout(() => boot.remove(), 400);
  if (calm() || !seen || !a || !b) return; const z = zoom(); sign.getAnimations().forEach(x => x.cancel()); sign.animate([{ transform: 'none' }, { transform: `translate3d(${(b.left + b.width / 2 - a.left - a.width / 2) / z}px,${(b.top + b.height / 2 - a.top - a.height / 2) / z}px,0) scale(${b.width / a.width})` }], { duration: 380, easing: OUT, fill: 'forwards' }); home.animate([{ transform: 'scale(.8)' }, { transform: 'none' }], { duration: 420, delay: 260, easing: SPRING, fill: 'backwards' });
}
/* taken out again: the paper that went into the project comes back to its task, in a low bow */
export function paperBack(from, to) {
  const a = placeOf(from), b = placeOf(to); if (calm() || !a || !b) return; const z = zoom(), n = el('i', { className: 'paper1', ariaHidden: 'true' }), x = a.left + a.width / 2, y = a.top + a.height / 2, dx = (b.left + 40 - x) / z, dy = (b.top + b.height / 2 - y) / z; n.style.left = `${x / z}px`; n.style.top = `${y / z}px`; document.body.append(n);
  const go = n.animate([{ transform: 'translate3d(0,0,0) scale(.4)', opacity: 0 }, { transform: `translate3d(${dx * .5}px,${dy * .5 + 34}px,0) rotate(-10deg)`, opacity: 1, offset: .5 }, { transform: `translate3d(${dx}px,${dy}px,0) scale(.7)`, opacity: 0 }], { duration: 520, easing: 'ease-in-out' }); go.onfinish = go.oncancel = () => n.remove();
}
