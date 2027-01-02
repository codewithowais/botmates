/* Talks with the BotMates server. The page has a word of its own, which it got in its link and keeps for this address only. */
const KEY = 'botmates-word'; let words = null;
const load = () => { try { words = JSON.parse(localStorage.getItem(KEY)) || words; } catch { /* private window */ } };
const given = location.hash.match(/^#([0-9a-f]{64})\.([0-9a-f]{64})$/);
if (given) { words = { page: given[1], view: given[2] }; try { localStorage.setItem(KEY, JSON.stringify(words)); } catch { /* works until this page closes */ } history.replaceState(null, '', location.pathname); } else load();

export const hooks = { locked() {}, trust() {}, budget() {} };
const head = more => ({ ...more, 'x-botmates-page': words?.page || '' });
/* Another window may have signed in since: then its word is the right one. */
async function ask(url, options = {}) { const go = () => fetch(url, { ...options, headers: head(options.headers) }); let r = await go(); if (r.status === 401) { const was = words?.page; load(); if (words?.page !== was) r = await go(); } return r; }
export async function api(method, url, data) {
  let r; try { r = await ask(url, method === 'GET' ? {} : { method, headers: { 'content-type': 'application/json', 'x-botmates': '1' }, body: JSON.stringify(data ?? {}) }); } catch { throw new Error('BotMates does not answer. Close it and open it again. Your chats and tasks are kept.'); }
  const j = await r.json(); if (r.status === 401) hooks.locked(j.error); if (j.trust) setTimeout(() => hooks.trust(j.trust)); if (!r.ok && j.budget) setTimeout(() => hooks.budget(j.budget)); if (!r.ok) throw Object.assign(new Error(j.error), { missing: !!j.missing }); return j;
}
export const post = (url, data) => api('POST', url, data);
/* the address of a picture, for places that cannot say the word themselves */
export const see = url => `${url}${url.includes('?') ? '&' : '?'}v=${words?.view || ''}`;
export const pictureOf = (projectId, path) => see(`/api/image?project=${encodeURIComponent(projectId || '')}&path=${encodeURIComponent(path)}`);
/* Live news from the server. It connects again by itself. */
export function news({ message, open = () => {}, lost = () => {} }) {
  (async () => { for (;;) {
    try {
      const r = await ask('/api/events', { cache: 'no-store' }); if (r.status === 401) { hooks.locked((await r.json()).error); return; } if (!r.ok) throw new Error('not ready');
      open(); const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = '';
      for (;;) { const { value, done } = await reader.read(); if (done) break; const parts = (rest + value).split('\n\n'); rest = parts.pop(); for (const p of parts) { const l = p.split('\n').find(l => l.startsWith('data: ')); if (l) try { message(JSON.parse(l.slice(6))); } catch (e) { console.error(e); } } }
    } catch { /* tried again below */ }
    lost(); await new Promise(r => setTimeout(r, 1500));
  } })();
}
