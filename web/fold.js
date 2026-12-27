/* What is seldom needed stands behind one small button, so the next step is the only loud thing. One menu is open at a time; it grows out of its button. */
import { el, tr } from '/lang.js';
import { icon } from '/icons.js';

let open = null; const shut = focus => { const f = open; if (!f) return; open = null; f.list.hidden = true; f.b.setAttribute('aria-expanded', 'false'); if (focus && f.b.isConnected) f.b.focus(); };
addEventListener('pointerdown', e => { if (open && !open.box.contains(e.target)) shut(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && open) shut(true); });
export function fold(items, name, sign = 'dots', words = '') {
  items = items.filter(Boolean); if (!items.length) return ''; const b = el('button', { type: 'button', className: words ? 'quiet' : 'icon' }, icon(sign), words && el('span', {}, words)), list = el('div', { className: 'pop', hidden: true }, ...items), box = el('div', { className: 'menu folded' }, b, list), me = { box, b, list };
  b.setAttribute('aria-expanded', 'false'); if (!words) { b.title = tr(name); b.setAttribute('aria-label', tr(name)); }
  b.onclick = () => { const mine = open === me; shut(); if (mine) return; open = me; list.hidden = false; b.setAttribute('aria-expanded', 'true');
    /* it opens where there is room: up when the end of the page is near, to the right when it stands at the left edge */
    list.classList.remove('up', 'right'); const r = list.getBoundingClientRect(), page = (box.closest('#desk') || document.body).getBoundingClientRect(), at = b.getBoundingClientRect(); list.classList.toggle('up', r.bottom > page.bottom - 6 && at.top - r.height > page.top + 60); list.classList.toggle('right', r.left < page.left + 6); list.querySelector('button,a')?.focus({ preventScroll: true }); };
  /* a button that asks somewhere first shows that itself, so the menu waits for it */
  list.addEventListener('click', e => { const x = e.target.closest('button,a'); if (!x) return; if (!x.disabled) return shut(); const w = new MutationObserver(() => { if (x.disabled && x.isConnected) return; w.disconnect(); if (open === me) shut(); }); w.observe(x, { attributes: true, attributeFilter: ['disabled'] }); });
  return box;
}
