/* Why something stopped or failed is said by BotMates, not by the agent, so it does not stand in the saved chat of Claude Code. It is kept here, with its chat, and put back at its place
   when the chat is read again. Only what the owner has to know later: not that a connection was slow for a moment. */
export const MOST = 20, LONG = 2000;
const same = (a, b) => String(a || '').trim() === String(b || '').trim();
export function keepNotice(chat, item) { chat.notices = [...(chat.notices || []), { id: item.id, text: item.text.slice(0, LONG), at: item.at }].slice(-MOST); }
/* Items of a saved chat, with the notices between them. Claude Code writes some errors down as an answer too: what the program wrote right before a notice, or what says the same, is said once. */
export function withNotices(chat, items) {
  if (!chat.notices?.length) return items; const out = [...items];
  for (const n of chat.notices) {
    const at = out.findIndex(i => i.at > n.at), k = at < 0 ? out.length : at, last = out[k - 1], twin = last?.kind === 'text' && (last.program || same(last.text.slice(0, LONG), n.text)) ? 1 : 0; out.splice(k - twin, twin, { kind: 'notice', ...n });
  }
  return out;
}
