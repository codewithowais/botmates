/* The lines of a change, drawn as plain text and never as formatted text, so a file cannot dress itself up as something else.
   Signs that are invisible, break a line in the middle or turn the reading direction are shown by their number. */
/* One rule for changes and for permission slips (server/messages.js): for what is run or changed. Not for prose, where Urdu, Persian and emoji need some of these signs. */
export const visible = t => String(t ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu, c => c === '\n' || c === '\t' ? c : `\u2039U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}\u203a`);
const plain = l => visible(l.replace(/\r$/, ''));
export function diffView(el, text) {
  const pre = el('pre', {}, el('code', {}, ...(String(text || '').replace(/\n+$/, '') || 'No text to show.').split('\n').map(l => el('span', { className: { '+': 'plus', '-': 'minus', '@': 'at' }[l[0]] || '' }, plain(l) + '\n')))); pre.dataset.lang = 'diff';
  return el('div', { className: 'reply' }, el('div', { className: 'code' }, pre));
}
