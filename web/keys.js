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

/* What a button belongs to: a question of an agent, a task, a schedule. "Allow" of one question is not "Allow" of the next one, so the focus moves only inside the same one */
const ROW = '[data-row],.slip,.job,li,tr,article,.pin', rowOf = n => { const q = n.closest(ROW); return q ? q.dataset.row || '?' : ''; };
const same = (box, a) => { if (a.row === '?') return; const all = [...box.querySelectorAll(a.tag)].filter(n => seen(n) && rowOf(n) === a.row && (a.id ? n.id === a.id : a.k ? n.dataset.k === a.k : n.textContent === a.text && n.title === a.title)); return all.length === 1 ? all[0] : undefined; };
const mark = n => { const up = []; for (let q = n.parentElement; q && q !== document.body; q = q.parentElement) up.push(q); return { n, up, tag: n.tagName, id: n.id, k: n.dataset?.k, text: n.textContent, title: n.title, row: rowOf(n), slip: !!n.closest('.slip') }; };
/* Back to where it was, or to the same button of the same thing. If that is gone: to words that say what is there now (the next question, the task, the name of the page) or to the message box, never to a button that does something */
function back(a) {
  if (seen(a.n)) return a.n.focus(); const menu = a.n.isConnected && a.n.closest('.menu')?.querySelector('button'); if (menu && seen(menu)) return menu.focus();   /* it was in a small menu, which is closed now */
  const up = a.up.filter(q => q.isConnected), task = up.find(q => q.matches('.job')), next = a.slip && [task, document.getElementById('slips')].map(q => q && seen(q) && q.querySelector('.slip h3')).find(Boolean);
  const n = up.map(q => same(q, a)).find(Boolean) || [next, a.slip && task?.querySelector('.inslips'), task?.querySelector('.top'), document.getElementById('text'), document.getElementById('pname'), document.getElementById('cname')].find(n => n && seen(n)); n?.focus({ preventScroll: n !== next });
}
/* A key counts only for the button that had the focus when it went down: a key that is still held does nothing to what appears meanwhile.
   A question that has just appeared cannot be answered in its first half second, by a key or by the mouse */
let down = null; const born = new Map(), QUIET = 500;
export const appears = (n, id) => { if (!born.has(id)) born.set(id, performance.now()); n.dataset.row = `ask:${id}`; return n; };
/* a question that was opened, or that has moved on the page, rests for the same moment */
export const stirs = n => { for (const s of n.querySelectorAll('.slip')) born.set(s.dataset.row?.slice(4), performance.now()); };
addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; if (!e.repeat || !down) down = { n: e.target, again: e.repeat }; else down.again = true; if (e.repeat && (down.n !== e.target || e.target.closest?.('button,a,summary,[role=button]'))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
addEventListener('keyup', () => setTimeout(() => { down = null; }), true); addEventListener('blur', () => { down = null; });
addEventListener('click', e => {
  const n = e.target.closest?.('button,a,summary,[role=button]'), slip = n?.closest('.slip'); if (!n || !e.isTrusted) return;
  const early = slip && performance.now() - (born.get(slip.dataset.row?.slice(4)) ?? 0) < QUIET, held = down && e.detail === 0 && (down.again || down.n !== n && (slip ? down.n.closest?.('.slip') !== slip : !/^(INPUT|SELECT)$/.test(down.n.tagName)));
  if (early || held) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
/* draws something again and keeps the focus */
export function holding(draw) { const f = document.activeElement; if (!f || f === document.body) return draw(); const a = mark(f), r = draw(); if (document.activeElement !== f && lost()) back(a); return r; }
/* where the focus was before a dialog opened */
let before = null; document.addEventListener('focusin', e => { if (e.target !== document.body && !e.target.closest('dialog')) before = mark(e.target); });
document.addEventListener('close', () => setTimeout(() => { if (before && !document.querySelector('dialog[open]') && lost()) back(before); }), true);
/* a new page is open and the button that led to it is gone */
export const arrive = () => setTimeout(() => { if (lost()) ['pname', 'pastname', 'cname'].map(id => document.getElementById(id)).find(n => n && seen(n))?.focus({ preventScroll: true }); });   /* later, so the page is measured only once */
document.getElementById('skip')?.addEventListener('click', () => document.getElementById('desk').focus());
