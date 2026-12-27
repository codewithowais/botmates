/* Movement. Only position, size and opacity change, so the graphics chip does the work and typing is never held up. Everything can be interrupted. */
import { tr } from '/lang.js';
import { together } from '/stream.js';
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
/* a window grows out of the button that opened it, and goes back there. Call it before the window opens */
export function origin(dialog) { const f = fresh(), z = zoom(); if (!f) return void dialog.style.removeProperty('--away'); dialog.style.setProperty('--away', `translate3d(${((f.x - innerWidth / 2) * .55 / z).toFixed(1)}px,${((f.y - innerHeight / 2) * .55 / z).toFixed(1)}px,0) scale(.55)`); }
/* What stands below makes room. Take the picture before the change, play it after: the page has its new layout at once, and only transforms and clips move. */
const below = (n, stop) => { const out = []; for (let p = n; p && p !== stop; p = p.parentElement) for (let s = p.nextElementSibling; s && out.length < 30; s = s.nextElementSibling) out.push(s); return out; };
const inset = n => { const m = /^inset\(\S+ \S+ (-?[\d.]+)px/.exec(getComputedStyle(n).clipPath); return m ? Math.max(0, Number(m[1])) : 0; }, TIME = 300;
export function watch(n, stop) {
  if (calm() || !n.isConnected) return () => {}; const z = zoom(), rest = below(n, stop), was = rest.map(x => x.getBoundingClientRect().top), seen = n.getBoundingClientRect().height / z - inset(n); n.folding?.();
  for (const x of rest) x.moving?.cancel();
  const page = n.closest('#board'), low = page && rest[0] && n.getBoundingClientRect().top < page.getBoundingClientRect().top + 90 && page.scrollTop > 40 && [rest[0].offsetTop, page.scrollTop];
  /* keep: a part that closes stays visible until it is covered */
  return keep => {
    /* it began above what is on the screen: the page moves with it, so what the owner reads stays where it is */
    if (low) { const d = rest[0].offsetTop - low[0] - (page.scrollTop - low[1]); if (Math.abs(d) > 1) page.scrollTop += d; }
    const now = n.getBoundingClientRect().height / z, more = Math.round((now - seen) * 10) / 10; let cut = 0;
    rest.forEach((x, i) => { const r = x.getBoundingClientRect(), d = (was[i] - r.top) / z; if (Math.abs(d) < 1 || Math.min(was[i], r.top) > innerHeight || Math.max(was[i], r.top) + r.height < 0) return; x.moving = x.animate([{ transform: `translate3d(0,${d}px,0)` }, { transform: 'none' }], { duration: TIME, easing: OUT }); });
    if (more > 1) cut = more; else if (more < -1 && keep) { keep.hidden = false; const full = n.getBoundingClientRect().height / z; cut = now - full; if (cut >= 0) { keep.hidden = true; return; } n.style.marginBottom = `${cut}px`; } else return;
    const at = c => `inset(-24px -24px ${c}px -24px)`, full = n.getBoundingClientRect().height / z, go = n.animate(cut > 0 ? [{ clipPath: at(cut) }, { clipPath: at(0) }] : [{ clipPath: at(Math.max(0, full - seen)) }, { clipPath: at(-cut) }], { duration: TIME, easing: OUT, fill: 'forwards' });
    const end = n.folding = () => { if (n.folding !== end) return; n.folding = null; go.onfinish = null; if (cut < 0) { keep.hidden = true; n.style.marginBottom = ''; } go.cancel(); }; go.onfinish = end;
  };
}
export const room = (n, change, stop, keep) => { const play = watch(n, stop); change(); play(keep); };
/* everything that opens in place does it this way; what is filled in when it opens counts too */
let filling = null; addEventListener('toggle', e => { if (e.target === filling?.n) filling.play = watch(filling.n, filling.stop); }, true);
addEventListener('click', e => {
  const s = e.target.closest?.('summary'), n = s?.parentElement; if (!s || n.tagName !== 'DETAILS' || e.defaultPrevented || calm() || e.target.closest('button,a,input,select,textarea') && s.contains(e.target.closest('button,a,input,select,textarea'))) return;
  e.preventDefault(); const stop = n.closest('#scroll,#board,dialog'), mine = filling = { n, stop }; n.addEventListener('toggle', () => { mine.play?.(); if (filling === mine) filling = null; }, { once: true }); room(n, () => { n.open = !n.open; }, stop);
});
/* A list with keys: what did not change stays the same node, so nothing blinks, and the rest makes room. */
export function tend(box, fresh) {
  const old = new Map([...box.children].map(n => [n.dataset.k, n])), sign = n => [n.className, n.textContent, n.title, n.getAttribute('aria-current')].join('|'); fresh = fresh.filter(Boolean);
  const next = fresh.map(n => { n.sign = sign(n); const o = old.get(n.dataset.k); if (o?.sign !== n.sign) return n; if (n.onclick) o.onclick = n.onclick; return o; }); if (next.length === box.children.length && next.every((n, i) => box.children[i] === n)) return next;
  const moved = !calm() && old.size && fresh.map(n => n.dataset.k).join() !== [...old.keys()].join(), was = moved && new Map([...old].map(([k, n]) => [k, n.offsetTop])), stay = new Set(next); for (const n of old.values()) if (!stay.has(n)) n.remove();
  next.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
  if (moved) { const now = next.map(n => n.offsetTop); next.forEach((n, i) => { const a = was.get(n.dataset.k), d = a - now[i]; if (a === undefined) n.animate([{ opacity: 0, transform: 'translate3d(0,-8px,0)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: OUT }); else if (d) n.animate([{ transform: `translate3d(0,${d}px,0)` }, { transform: 'none' }], { duration: 280, easing: OUT }); }); }
  return next;
}
/* keeps the end of a chat in view while it grows, without jumps from line to line, in the same pictures in which new words appear (web/stream.js) */
export function chaser(box, on) {
  let last = 0;
  function step(t) { const gap = box.scrollHeight - box.clientHeight - box.scrollTop; if (!on() || gap < 1) { last = 0; return; } const k = 1 - Math.exp(-Math.min(50, last ? t - last : 16) / 70); last = t; box.scrollTop += Math.max(1, gap * k); together(step); }
  return () => { together(step); };
}
/* things that change place glide there, in every direction */
export function slide(nodes, change) { if (calm()) return change(); const was = new Map([...nodes()].map(n => [n, n.getBoundingClientRect()])); change(); for (const n of nodes()) { const a = was.get(n); if (!a) { n.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: OUT }); continue; } const b = n.getBoundingClientRect(), x = (a.left - b.left) / zoom(), y = (a.top - b.top) / zoom(); if (x || y) n.animate([{ transform: `translate3d(${x}px,${y}px,0)` }, { transform: 'none' }], { duration: 380, easing: OUT }); } }
/* a choice among several: the marker moves to the new one */
export function seg(el, options, value, pick, name) {
  const box = el('div', { className: 'seg', role: 'group' }, ...options.map(([v, t]) => { const b = el('button', { type: 'button', onclick: () => { const old = box.querySelector('[aria-pressed=true]'), a = old?.getBoundingClientRect(); for (const x of box.children) x.setAttribute('aria-pressed', x === b); if (old && old !== b && !calm()) { const r = b.getBoundingClientRect(); b.animate([{ transform: `translate3d(${(a.left - r.left) / zoom()}px,0,0) scaleX(${a.width / r.width})` }, { transform: 'none' }], { duration: 340, easing: OUT, pseudoElement: '::before' }); } pick(v); } }, el('span', {}, t)); b.setAttribute('aria-pressed', v === value); return b; })); if (name) box.setAttribute('aria-label', tr(name)); return box;
}
/* a number counts up to its value */
export function count(n, to, show, from = 0) { const mine = n.counting = {}; if (calm()) { n.textContent = show(to); return n; } const t0 = performance.now(), run = t => { if (n.counting !== mine) return; const k = Math.min(1, Math.max(0, t - t0) / 600); n.textContent = show(from + (to - from) * (1 - (1 - k) ** 4)); if (k < 1) requestAnimationFrame(run); }; n.textContent = show(from); requestAnimationFrame(run); return n; }
/* tiles lean a little towards the pointer */
export function lean(box) { let tile = null, frame = 0, e = null; const rest = () => { if (tile) tile.style.transform = ''; tile = null; }; box.addEventListener('pointermove', x => { if (x.pointerType === 'touch' || calm()) return; e = x; frame ||= requestAnimationFrame(() => { frame = 0; const t = e.target.closest?.('.tile'); if (t !== tile) rest(); tile = t; if (!t) return; const r = t.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - .5, dy = (e.clientY - r.top) / r.height - .5; t.style.transform = `perspective(700px) rotateX(${(-dy * 5).toFixed(2)}deg) rotateY(${(dx * 6).toFixed(2)}deg) translateY(-3px)`; }); }, { passive: true }); box.addEventListener('pointerleave', () => { cancelAnimationFrame(frame); frame = 0; rest(); }); }
