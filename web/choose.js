/* Two small windows that grow out of their button: which model does the thinking, and how full the memory of a chat is.
   A list of models stays a real select, so everything that reads or sets it works as before; the button only shows it. */
import { el, tr } from '/lang.js';
import { icon } from '/icons.js';
import { calm, OUT } from '/motion.js';

const zoom = () => document.body.currentCSSZoom || 1;
/* It lies above everything, also above an open dialog, so it has to stand inside that dialog. Escape and a press beside it close it. */
function grow(b, name, kids, wide) {
  const at = b.getBoundingClientRect(), z = zoom(), box = el('div', { className: `grown ${wide}`, popover: 'auto', role: 'dialog' }, ...kids); box.setAttribute('aria-label', tr(name)); (b.closest('dialog') || document.body).append(box);
  box.addEventListener('toggle', e => { if (e.newState !== 'closed') return; b.setAttribute('aria-expanded', 'false'); if (!document.activeElement || document.activeElement === document.body || box.contains(document.activeElement)) b.focus({ preventScroll: true }); box.remove(); });
  box.showPopover(); b.setAttribute('aria-expanded', 'true'); /* the size it will have: while it grows the browser would name a smaller one */ const r = { width: box.offsetWidth * z, height: box.offsetHeight * z }, gap = 6, edge = 10, up = innerHeight - at.bottom < r.height + gap + edge && at.top > innerHeight - at.bottom, room = (up ? at.top : innerHeight - at.bottom) - gap - edge;
  box.style.maxHeight = `${Math.min(460, room / z)}px`; box.style.left = `${Math.max(edge, Math.min(at.left, innerWidth - r.width - edge)) / z}px`; if (up) box.style.bottom = `${(innerHeight - at.top + gap) / z}px`; else box.style.top = `${(at.bottom + gap) / z}px`; box.classList.toggle('up', up); return box;
}

const ABOUT = { opus: 'For hard thinking', fable: 'For the hardest problems', sonnet: 'For everyday work', haiku: 'Quick and light on your plan', codex: 'Works alone, without the team' }, SIGN = o => /^codex/.test(o.value) ? 'terminal' : 'spark';
/* foot: what is said below the list; more: where another model can be added */
/* Another name rolls in from below while the old one leaves at the top, as on a counter. Nothing around it moves before the name is there. */
export function roll(n, text) {
  const was = n.textContent; if (was === text) return; const wide = n.getBoundingClientRect().width; n.textContent = text; if (!was || !n.isConnected || calm()) return;
  const old = el('span', { className: 'rolls', ariaHidden: 'true' }, was), time = { duration: 340, easing: OUT }; n.after(old); old.style.width = `${wide}px`;
  old.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate3d(0,-110%,0)', opacity: 0 }], { ...time, duration: 220, fill: 'forwards' }).finished.catch(() => {}).then(() => old.remove()); n.animate([{ transform: 'translate3d(0,110%,0)', opacity: 0 }, { transform: 'none', opacity: 1 }], time);
}
export function choice(select, { name = 'Model', foot, more, opened } = {}) {
  if (select.shown) return select.shown; const words = el('span', {}), b = el('button', { type: 'button', className: 'choice' }, words), nameOf = o => ABOUT[o.value] ? o.text.split(', ')[0] : o.text; b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
  let box = null, rows = [], parts = [];
  const sign = () => [...select.options].map(o => `${o.value} ${o.text} ${o.dataset.gone || ''}`).join('\n'), set = v => { box?.hidePopover(); if (v === select.value) return; select.value = v; paint(); select.dispatchEvent(new Event('change', { bubbles: true })); };
  const none = el('p', { className: 'fine', hidden: true }, 'No model has that name.'), find = el('input', { type: 'search', autocomplete: 'off', spellcheck: false, placeholder: 'Search models' }), list = el('div', { className: 'models', role: 'radiogroup' }); find.setAttribute('aria-label', tr('Search models')); list.setAttribute('aria-label', tr(name));
  const sift = () => { const q = find.value.trim().toLowerCase(); for (const r of rows) r.hidden = !!q && !r.find.includes(q); for (const p of parts) { if (p.tagName === 'DETAILS' && q) p.open = true; p.hidden = [...p.querySelectorAll('button')].every(r => r.hidden); } none.hidden = parts.some(p => !p.hidden); }; find.oninput = sift;
  const row = o => { const say = o.dataset.gone ? 'No longer offered there' : ABOUT[o.value], r = el('button', { type: 'button', role: 'radio', onclick: () => set(o.value) }, icon(SIGN(o)), el('span', {}, el('b', {}, nameOf(o)), say && el('small', {}, say)), el('i', { ariaHidden: 'true' })); r.setAttribute('aria-checked', o.value === select.value); r.value = o.value; r.find = `${o.text} ${o.parentElement.label || ''}`.toLowerCase(); rows.push(r); return r; };
  const draw = () => { rows = []; parts = []; const alone = [...select.children].filter(o => o.tagName === 'OPTION' && o.value !== '+').map(row); if (alone.length) parts.push(el('div', {}, ...alone));
    for (const g of select.querySelectorAll('optgroup')) if (g.children.length) { const kids = [...g.children].map(row); parts.push(g.fold ? el('details', { open: [...g.children].some(o => o.value === select.value) }, el('summary', {}, g.label, el('span', {}, String(kids.length))), ...kids) : el('div', {}, el('h4', {}, g.label), ...kids)); }
    list.sign = sign(); list.replaceChildren(...parts, none); sift(); find.hidden = rows.length <= 7; };
  /* new models may arrive while the list is open: they appear in it, and the place and the focus stay */
  const paint = () => { const o = select.selectedOptions[0]; roll(words, o ? nameOf(o) : ''); b.title = o?.text || ''; b.setAttribute('aria-label', `${tr(name)}: ${o?.text || ''}`); b.disabled = select.disabled; if (box?.isConnected && list.sign !== sign()) { const top = list.scrollTop, on = list.contains(document.activeElement) && document.activeElement.value, open = list.querySelector('details')?.open; draw(); if (open) list.querySelector('details')?.setAttribute('open', ''); list.scrollTop = top; if (on !== false) rows.find(r => r.value === on)?.focus({ preventScroll: true }); } };
  b.onclick = e => { e.preventDefault(); find.value = ''; draw();
    const end = (foot || more) && el('footer', {}, foot && el('p', {}, foot), more && el('button', { type: 'button', className: 'quiet', onclick: () => { box.hidePopover(); more(); } }, icon('plus'), el('span', {}, 'Add a model')));
    box = grow(b, name, [find, list, end || ''], 'choose');
    box.addEventListener('keydown', e => { const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault(); const seen = rows.filter(r => !r.hidden && r.offsetParent), i = seen.indexOf(document.activeElement); seen[i < 0 ? step > 0 ? 0 : seen.length - 1 : (i + step + seen.length) % seen.length]?.focus(); });
    const now = rows.find(r => r.getAttribute('aria-checked') === 'true'); now?.scrollIntoView({ block: 'nearest' }); (now || rows[0])?.focus({ preventScroll: true }); opened?.(); };
  select.hidden = true; select.addEventListener('change', paint); select.paint = paint; paint(); return select.shown = el('span', { className: 'chosen' }, select, b);
}

const PARTS = [['Instructions and tools', ['system_prompt', 'system_tools', 'mcp_tools', 'mcp_instructions', 'custom_agents']], ['Project notes', ['memory_files']], ['Skills', ['skills']], ['What was said and done', ['messages']]], size = n => n >= 1000 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k` : String(n);
/* The ring beside the message field. It is only there when the chat's model tells how full it is. */
export function memory({ now, busy, shorten, fresh }) {
  const ring = el('i', { ariaHidden: 'true' }), b = el('button', { type: 'button', className: 'icon memory', hidden: true }, ring); b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
  const share = f => Math.min(100, Math.max(1, Math.round(f.used / f.max * 100)));
  b.onclick = () => { const f = now(); if (!f) return; const n = share(f), rows = PARTS.map(([t, ids], i) => [t, ids.reduce((a, id) => a + (f.parts[id] || 0), 0), i]).filter(r => r[1]); let box = null; const act = (t, sign, fn) => el('button', { type: 'button', className: 'quiet', onclick: () => { box.hidePopover(); fn(); } }, icon(sign), el('span', {}, t));
    const bar = el('div', { className: 'filled', ariaHidden: 'true' }, ...rows.map(([, v, i]) => { const x = el('i', { className: `p${i}` }); x.style.width = `${v / f.max * 100}%`; return x; }));
    box = grow(b, 'Memory of this chat', [el('header', {}, el('b', {}, 'Memory of this chat'), el('span', {}, `${n}% full`)), bar, el('ul', {}, ...rows.map(([t, v, i]) => el('li', {}, el('i', { className: `p${i}` }), el('span', {}, t), el('small', {}, size(v)))), el('li', { className: 'rest' }, el('i'), el('span', {}, 'Free'), el('small', {}, size(Math.max(0, f.max - f.used))))),
      el('p', { className: 'fine' }, 'Counted in tokens. When it is nearly full, Claude shortens the chat by itself and keeps what matters.'), el('footer', {}, busy() ? el('p', {}, 'It can be shortened when the work is done.') : (f.parts.messages || 0) < 15000 ? el('p', {}, 'This chat is still short.') : act('Shorten it now', 'layers', shorten), fresh && act('New chat', 'plus', fresh))], 'memo'); box.querySelector('footer button')?.focus({ preventScroll: true }); };
  return { b, draw() { const f = now(), n = f ? share(f) : 0; b.hidden = !f; if (!f) return; ring.style.setProperty('--n', n); b.classList.toggle('near', n >= 75); b.classList.toggle('half', n >= 50); const t = `${tr('Memory of this chat')}: ${tr(`${n}% full`)}`; b.title = t; b.setAttribute('aria-label', t); } };
}
