/* From one page to the next. What was there melts away while the new page already moves in; a thing that is on both pages, like the title of a task, travels from the old place to the new one.
   The browser draws it from pictures, so the page itself is never slowed down and can be used at once. Without that ability, or with calm movement, the change simply happens. */
import { calm, OUT } from '/motion.js';
import { icon } from '/icons.js';
const root = document.documentElement; let going = null, turn = 0;
const inSight = n => { const r = n?.isConnected && n.getBoundingClientRect(); return !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
/* from, to: give the thing that travels, or nothing. The change may wait for something; the page stands still until then, so only for what is there already */
export async function flow(change, { from, to, kind = 'page', way = 1 } = {}) {
  if (calm() || !document.startViewTransition || document.querySelector('dialog[open]')) return change();
  const mine = ++turn, a = from?.(), marked = []; going?.skipTransition(); root.dataset.flow = kind; root.style.setProperty('--way', way); if (inSight(a)) { a.style.viewTransitionName = 'subject'; marked.push(a); }
  const t = going = document.startViewTransition(async () => { if (mine === turn) root.dataset.flow = kind; await change(); if (!marked.length) return; a.style.viewTransitionName = ''; const b = to?.(); if (inSight(b)) { b.style.viewTransitionName = 'subject'; marked.push(b); } });
  t.ready.catch(() => {}); t.finished.catch(() => {}).then(() => { for (const n of marked) n.style.viewTransitionName = ''; if (going === t) { going = null; delete root.dataset.flow; } }); return t.updateCallbackDone;
}
/* another colour of the whole page opens like a circle from where it was pressed */
let at = [0, 0]; addEventListener('pointerdown', e => { at = [e.clientX, e.clientY]; }, true); addEventListener('click', e => { if (!e.detail) { const r = e.target.getBoundingClientRect?.(); if (r) at = [r.left + r.width / 2, r.top + r.height / 2]; } }, true);
export function opensUp(change) { const [x, y] = at, far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)); root.style.setProperty('--fx', `${x}px`); root.style.setProperty('--fy', `${y}px`); root.style.setProperty('--fr', `${Math.ceil(far)}px`); return flow(change, { kind: 'theme' }); }
/* The filled mark of a row of filters slides to the one that was pressed. It holds for every such row, so none has to know of it. */
addEventListener('click', e => {
  const b = e.target.closest?.('.filters button'), old = b?.parentNode.querySelector('[aria-pressed=true]'); if (!old || old === b || calm()) return; const a = old.getBoundingClientRect();
  queueMicrotask(() => requestAnimationFrame(() => { if (!b.isConnected || b.getAttribute('aria-pressed') !== 'true') return; const r = b.getBoundingClientRect(); b.animate([{ transform: `translate3d(${a.left - r.left}px,${a.top - r.top}px,0) scaleX(${a.width / r.width})` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,1.25,.4,1)', pseudoElement: '::before' }); }));
}, true);
/* a soft light follows the pointer over tiles */
addEventListener('pointermove', e => { if (e.pointerType === 'touch' || calm()) return; const t = e.target.closest?.('.tile,.kinds button,.experts button'); if (!t) return; const r = t.getBoundingClientRect(); t.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`); t.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`); }, { passive: true });
/* The light under the pointer glides from one line of a list to the next, and does not jump. It belongs to the line itself, so a list that is drawn again loses nothing. */
let over = null; addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return; const b = e.target.closest?.('#railbody button,#railtop button,.sets nav button,#dlg .folders button') || null, now = performance.now(); if (b === over?.b) return; if (!b) { if (over) over.left ||= now; return; }
  const was = over; over = { b, box: b.closest('#railbody,#railtop,nav,.folders') }; if (calm() || !was?.b.isConnected || was.box !== over.box || was.left && now - was.left > 220) return; const a = was.b.getBoundingClientRect(), r = b.getBoundingClientRect(), z = document.body.currentCSSZoom || 1; if (Math.abs(a.top - r.top) > 170) return;
  b.animate([{ transform: `translate3d(${(a.left - r.left) / z}px,${(a.top - r.top) / z}px,0) scale(${a.width / r.width},${a.height / r.height})` }, { transform: 'none' }], { duration: 240, easing: OUT, pseudoElement: '::after' });
}, { passive: true });
/* A button that did something at once says so itself: its sign turns into a tick that draws itself, and comes back. */
export function done1(b) { const old = b.firstElementChild; if (!old || b.dataset.done) return; b.dataset.done = 'yes'; const n = icon('check'); n.classList.add('ticks'); old.replaceWith(n); setTimeout(() => { delete b.dataset.done; if (n.isConnected) { n.replaceWith(old); if (!calm()) old.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: OUT }); } }, 1300); }
/* the arrow leaves with the message, and the next one comes up from below */
export function sent(b) { const n = b?.querySelector('.ico'); if (!n || calm()) return; n.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate3d(0,-22px,0)', opacity: 0, offset: .4 }, { transform: 'translate3d(0,22px,0)', opacity: 0, offset: .41 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)' }); }
