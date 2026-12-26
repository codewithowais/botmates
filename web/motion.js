/* Movement. Only position, size and opacity change, so the graphics chip does the work and typing is never held up. Everything can be interrupted. */
const mq = matchMedia('(prefers-reduced-motion:reduce)');
/* a hidden window does not run animations, so what comes in there must be complete at once */
export const calm = () => document.hidden || mq.matches || document.documentElement.dataset.motion === 'calm';
export const OUT = 'cubic-bezier(.16,1,.3,1)', SPRING = CSS.supports('transition-timing-function', 'linear(0,1)') ? 'linear(0,.009,.035 2.1%,.141 4.4%,.723 12.9%,.938 16.7%,1.017,1.077 20.4%,1.121 22.9%,1.149 25.7%,1.163 29%,1.158 32.4%,1.036 44.8%,1.008 50%,.989 56.2%,.985 63.3%,1.001 85.9%,1)' : 'cubic-bezier(.2,1.4,.4,1)';
/* positions on the screen are larger than those in the page when the owner chose large text */
const zoom = () => document.body.currentCSSZoom || 1;
/* where the owner pressed last: windows and faces grow from there */
let last = null; addEventListener('click', e => { const seal = e.target.closest?.('button,summary,a')?.querySelector('.seal'), r = seal?.getBoundingClientRect(); last = { at: performance.now(), x: e.clientX, y: e.clientY, seal: r?.width ? r : null }; }, true);
const fresh = () => last && performance.now() - last.at < 1500 ? last : null;
/* a page or chat comes in; the parts follow each other closely */
export function enter(box, from = 1) { if (calm() || !box) return; [...box.children].slice(0, 14).forEach((n, i) => n.animate([{ opacity: 0, transform: `translate3d(${from * 14}px,8px,0)` }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 26, easing: OUT, fill: 'backwards' })); }
/* tiles appear one after the other */
export function deal(nodes, step = 18) { if (calm()) return; [...nodes].slice(0, 40).forEach((n, i) => n.animate([{ opacity: 0, transform: 'translate3d(0,14px,0) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: Math.min(i * step, 320), easing: OUT, fill: 'backwards' })); }
/* the face that was pressed flies to its new place */
export function fly(to) { const f = fresh(); if (calm() || !f?.seal || !to) return; const b = to.getBoundingClientRect(), z = zoom(); if (!b.width) return; const a = f.seal; last = null; to.style.transformOrigin = '0 0'; const go = to.animate([{ transform: `translate3d(${(a.left - b.left) / z}px,${(a.top - b.top) / z}px,0) scale(${a.width / b.width})` }, { transform: 'none' }], { duration: 460, easing: OUT }); go.onfinish = go.oncancel = () => { to.style.transformOrigin = ''; }; }
/* a window grows out of the button that opened it */
export function origin(dialog) { const f = fresh(); if (calm() || !f) return; const r = dialog.getBoundingClientRect(), z = zoom(); if (r.width) dialog.style.transformOrigin = `${Math.max(-200, Math.min(r.width + 200, f.x - r.left)) / z}px ${Math.max(-200, Math.min(r.height + 200, f.y - r.top)) / z}px`; }
/* things that change place glide there, in every direction */
export function slide(nodes, change) { if (calm()) return change(); const was = new Map([...nodes()].map(n => [n, n.getBoundingClientRect()])); change(); for (const n of nodes()) { const a = was.get(n); if (!a) { n.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: OUT }); continue; } const b = n.getBoundingClientRect(), x = (a.left - b.left) / zoom(), y = (a.top - b.top) / zoom(); if (x || y) n.animate([{ transform: `translate3d(${x}px,${y}px,0)` }, { transform: 'none' }], { duration: 380, easing: OUT }); } }
/* a choice among several: the marker moves to the new one */
export function seg(el, options, value, pick, name) {
  const box = el('div', { className: 'seg', role: 'group' }, ...options.map(([v, t]) => { const b = el('button', { type: 'button', onclick: () => { const old = box.querySelector('[aria-pressed=true]'), a = old?.getBoundingClientRect(); for (const x of box.children) x.setAttribute('aria-pressed', x === b); if (old && old !== b && !calm()) { const r = b.getBoundingClientRect(); b.animate([{ transform: `translate3d(${(a.left - r.left) / zoom()}px,0,0) scaleX(${a.width / r.width})` }, { transform: 'none' }], { duration: 340, easing: OUT, pseudoElement: '::before' }); } pick(v); } }, el('span', {}, t)); b.setAttribute('aria-pressed', v === value); return b; })); if (name) box.setAttribute('aria-label', name); return box;
}
/* a number counts up to its value */
export function count(n, to, show) { if (calm()) { n.textContent = show(to); return n; } const t0 = performance.now(), run = t => { const k = Math.min(1, (t - t0) / 700); n.textContent = show(to * (1 - (1 - k) ** 4)); if (k < 1) requestAnimationFrame(run); }; n.textContent = show(0); requestAnimationFrame(run); return n; }
/* tiles lean a little towards the pointer */
export function lean(box) { let tile = null, frame = 0, e = null; const rest = () => { if (tile) tile.style.transform = ''; tile = null; }; box.addEventListener('pointermove', x => { if (x.pointerType === 'touch' || calm()) return; e = x; frame ||= requestAnimationFrame(() => { frame = 0; const t = e.target.closest?.('.tile'); if (t !== tile) rest(); tile = t; if (!t) return; const r = t.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - .5, dy = (e.clientY - r.top) / r.height - .5; t.style.transform = `perspective(700px) rotateX(${(-dy * 5).toFixed(2)}deg) rotateY(${(dx * 6).toFixed(2)}deg) translateY(-3px)`; }); }, { passive: true }); box.addEventListener('pointerleave', () => { cancelAnimationFrame(frame); frame = 0; rest(); }); }
