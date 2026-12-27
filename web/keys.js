/* Everything without a mouse: arrow keys in lists, and a focus that is never lost when the page is drawn again or a dialog closes. */
const seen = n => n.isConnected && n.getClientRects().length > 0 && !n.disabled, lost = () => { const a = document.activeElement; return !a || a === document.body || !seen(a); };
/* lists where the arrow keys go to the next one; Tab works everywhere as usual */
const LISTS = '#rail,.pop,.crew,.sets nav,.folders,.ideas,.kinds,.tiles,.seg,.accents,.scenes,.swatches,.filters,.starters,.lane,#steps', STEP = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
addEventListener('keydown', e => {
  const n = e.target; if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || n.tagName !== 'BUTTON' || !(STEP[e.key] || ['Home', 'End'].includes(e.key))) return;
  const box = n.closest(LISTS); if (!box) return; const all = [...box.querySelectorAll('button')].filter(seen), i = all.indexOf(n); if (all.length < 2) return;
  e.preventDefault(); (e.key === 'Home' ? all[0] : e.key === 'End' ? all.at(-1) : all[(i + STEP[e.key] + all.length) % all.length]).focus();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    /* Escape closes what is on top. What lies under a dialog hears nothing of it */
    if (e.target.closest?.('dialog[open]')) return e.stopPropagation();
    const paper = e.target.closest?.('#paper'); if (paper) { e.stopPropagation(); document.getElementById(paper.classList.contains('big') ? 'paperbig' : 'papershut').click(); }
  }
  /* Tab leaves a small menu: it closes, and goes on from the button that opened it */
  if (e.key === 'Tab' && e.target.closest?.('.menu .pop,#places,.backto .pop')) e.target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
});

const same = (box, a) => [...box.querySelectorAll(a.tag)].filter(seen).find(n => a.id ? n.id === a.id : a.k ? n.dataset.k === a.k : n.textContent === a.text && n.title === a.title);
const mark = n => { const up = []; for (let q = n.parentElement; q && q !== document.body; q = q.parentElement) up.push(q); return { n, up, tag: n.tagName, id: n.id, k: n.dataset?.k, text: n.textContent, title: n.title }; };
/* back to where it was; else to the same button in its new place; else to the piece of work it belonged to; else to the name of the page */
function back(a) {
  if (seen(a.n)) return a.n.focus(); const up = a.up.filter(q => q.isConnected);
  const n = up.map(q => same(q, a)).find(Boolean) || [up.find(q => q.matches('.job'))?.querySelector('.top'), up.find(q => q.matches('.plans,.pins,.flows,.crew,#rail'))?.querySelector('button'), document.getElementById('text'), document.getElementById('pname'), document.getElementById('cname')].find(n => n && seen(n)); n?.focus({ preventScroll: true });
}
/* draws something again and keeps the focus */
export function holding(draw) { const f = document.activeElement; if (!f || f === document.body || !seen(f)) return draw(); const a = mark(f), r = draw(); if (lost()) back(a); return r; }
/* where the focus was before a dialog opened */
let before = null; document.addEventListener('focusin', e => { if (e.target !== document.body && !e.target.closest('dialog')) before = mark(e.target); });
document.addEventListener('close', () => setTimeout(() => { if (before && !document.querySelector('dialog[open]') && lost()) back(before); }), true);
/* a new page is open and the button that led to it is gone */
export const arrive = () => { if (lost()) document.getElementById('pname')?.focus({ preventScroll: true }); };
document.getElementById('skip')?.addEventListener('click', () => document.getElementById('desk').focus());
