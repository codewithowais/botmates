/* Words inside chats, for the search window. The server reads the chats the first time; until then this asks again. */
import { icon } from '/icons.js';
export function inside({ el, api, when, changed, alive }) {
  let words = '', hits = [], note = '', timer = 0, turn = 0;
  /* the text with the found words marked, always as plain text */
  const marked = h => { const out = []; let at = 0; for (const [i, n] of h.marks) { out.push(h.text.slice(at, i), el('mark', {}, h.text.slice(i, i + n))); at = i + n; } return [...out, h.text.slice(at)]; };
  const ask = async mine => {
    let r; try { r = await api('GET', `/api/find?q=${encodeURIComponent(words)}`); } catch { return; } if (mine !== turn || !alive()) return;
    note = !r.ready ? r.total ? `Reading your chats, ${r.done} of ${r.total}` : 'Reading your chats' : r.full ? `Only the newest ${r.chats} chats were searched.` : ''; hits = r.hits; changed(); if (!r.ready) timer = setTimeout(() => ask(mine), 600);
  };
  return {
    type(q) { q = q.trim(); if (q === words) return; words = q; clearTimeout(timer); turn++; note = ''; if (q.length < 2) { hits = []; return; } const mine = turn; timer = setTimeout(() => ask(mine), 180); },
    rows: go => hits.map(h => ({ kind: 'Inside chats', fn: () => go(h), node: [icon('chat'), el('span', { className: 'grow inside' }, el('span', { dir: 'auto' }, ...marked(h)), el('small', {}, el('bdi', {}, h.title), `, ${h.place}, ${when(h.at || h.updatedAt)}`))] })),
    note: () => note,
  };
}
