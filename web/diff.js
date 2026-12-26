/* The lines of a change, drawn as plain text and never as formatted text, so a file cannot dress itself up as something else.
   Signs that are invisible, break a line in the middle or turn the reading direction are shown by their number. */
const plain = l => l.replace(/\r$/, '').replace(/[^\P{Cf}]|[^\P{Cc}\t]|[\u2028\u2029]/gu, c => `\u2039U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}\u203a`);
export function diffView(el, text) {
  const pre = el('pre', {}, el('code', {}, ...(String(text || '').replace(/\n+$/, '') || 'No text to show.').split('\n').map(l => el('span', { className: { '+': 'plus', '-': 'minus', '@': 'at' }[l[0]] || '' }, plain(l) + '\n')))); pre.dataset.lang = 'diff';
  return el('div', { className: 'reply' }, el('div', { className: 'code' }, pre));
}
