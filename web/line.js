/* The messages that wait in line under the message box. The server keeps them; this draws them and lets the owner change them. */
import { icon } from '/icons.js';
import { splitFiles, ATTACHED } from '/more.js';
import { tr } from '/lang.js';

/* why it waits, in the words of the owner; anything else the server says is shown as it is */
const WHY = { stopped: 'You stopped the team.', circle: 'BotMates stopped the work, because the same step kept repeating.', budget: 'The limit in dollars is reached.', limit: 'Your Claude plan is used up.', crashed: 'Claude Code stopped in the middle of the work.', closed: 'BotMates was closed in the middle of the work.', error: 'The last step did not finish.' };
export const whyHeld = h => WHY[h] || h;
/* the line of a task in the list of work: only the first one and how many */
export const lineShort = (el, l) => l && el('p', { className: 'nextline' + (l.held ? ' held' : '') }, el('b', {}, l.held ? 'Waiting:' : 'Next:'), ' ', el('span', { dir: 'auto' }, l.first), l.n > 1 && ` and ${l.n - 1} more`, l.held && el('small', {}, whyHeld(l.held)));

export function lineBox({ el, post, guard, toast, chat, after, area, grow }) {
  const box = el('section', { id: 'line', hidden: true, ariaLabel: 'Messages in line' }), list = el('ol'), top = el('div', { className: 'linetop' }), rows = new Map(); box.append(top, list); after.after(box); let of = null, open = null;
  const take = r => { if (chat()?.id === of) { chat().line = r.line; draw(); } }, call = (what, data) => { const id = of; return post(`/api/line/${what}`, { chatId: id, ...data }).then(r => { if (chat()?.id === id && r.line !== undefined) take(r); return r; }); };
  const written = new Map(), shut = () => { if (!open) return; clearInterval(open.timer); open = null; };
  /* the owner went to another page in the middle of a change: the line goes on, and the words are there when they press Edit again */
  const left = () => { if (!open) return; const { id, text, was, hold } = open; if (text.value.trim() !== was.trim()) { written.set(id, text.value); toast('Your change to the waiting message is not saved yet. Press Edit there to go on with it.'); } shut(); hold(false); };
  function change(x) {
    if (open) { if (open.id !== x.id) toast('Save or cancel the other message first.'); return; } const id = x.id, parts = splitFiles(x.text), text = el('textarea', { rows: 2, dir: 'auto', value: written.get(x.id) ?? parts.text }), mine = of, hold = on => post('/api/line/edit', { chatId: mine, id, open: on }).catch(() => {}); text.setAttribute('aria-label', tr('Message in line'));
    const leave = () => { written.delete(id); shut(); draw(); rows.get(id)?.querySelector('.edit')?.focus(); }, save = guard(async () => { if (!text.value.trim()) throw new Error('Write a message first, or remove it.'); await call('edit', { id, n: x.n, text: text.value.trim() + (parts.files.length ? `${ATTACHED}${parts.files.map(f => `- ${f}`).join('\n')}` : '') }); leave(); });
    text.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hold(false); leave(); } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } };
    /* it does not go out while it is open here; the server forgets that after a while, in case this page is gone */
    hold(true); open = { id, text, hold, was: parts.text, timer: setInterval(() => hold(true), 15000), node: el('li', { className: 'changing' }, text, el('div', { className: 'acts' }, el('button', { type: 'button', className: 'quiet', onclick: () => { hold(false); leave(); } }, 'Cancel'), el('button', { type: 'button', className: 'main', onclick: save }, 'Save'))) }; draw(); text.focus(); text.setSelectionRange(text.value.length, text.value.length);
  }
  const small = (sign, title, fn, off) => el('button', { type: 'button', className: 'icon', title, ariaLabel: title, disabled: !!off, onclick: guard(fn) }, icon(sign));
  function row(x, i, all) {
    const { text, files } = splitFiles(x.text), go = el('button', { type: 'button', className: 'quiet', title: 'Gives it to the team right now, in the middle of its work', disabled: chat().status === 'waiting', onclick: guard(async () => { go.disabled = true; try { await call('now', { id: x.id }); } finally { go.disabled = false; } }) }, 'Send now');
    return el('li', {}, el('span', { className: 'what', dir: 'auto', title: text.slice(0, 600) }, text.slice(0, 600), files.length > 0 && el('small', {}, ` ${files.length} ${files.length === 1 ? 'file' : 'files'}`)), el('span', { className: 'does' }, go, el('button', { type: 'button', className: 'quiet edit', onclick: () => change(x) }, 'Edit'), small('up', 'Move up', () => call('move', { ids: all.map(o => o.id).toSpliced(i, 1).toSpliced(i - 1, 0, x.id) }), !i), small('close', 'Remove from the line', () => call('remove', { id: x.id }))));
  }
  function draw() {
    const c = chat(), items = c?.id && !c.agent && c.line?.items || []; if (of !== c?.id) { left(); of = c?.id; rows.clear(); list.replaceChildren(); }
    /* it went out while the owner was changing it: what was written is not lost */
    if (open && !items.some(x => x.id === open.id)) { const { text, was } = open; shut(); if (text.value.trim() !== was.trim() && !area.value.trim()) { area.value = text.value; grow(); toast('This message was already sent. What you changed is in the message box.'); } }
    box.hidden = !items.length; if (!items.length) { rows.clear(); return void list.replaceChildren(); }
    const held = c.line.held, asks = c.status === 'waiting', said = held ? `${tr('Waiting.')} ${tr(whyHeld(held))}` : asks ? 'Waiting for your answer' : c.status === 'idle' ? 'Going out in a moment' : `Next, when the team has finished`, key = `${said} ${c.status}`;
    if (top.dataset.is !== key) { top.dataset.is = key; top.className = `linetop${held ? ' held' : ''}`; top.replaceChildren(el('b', {}, said), held ? el('button', { type: 'button', className: 'main', title: c.status === 'idle' ? 'Sends the first message now, and the others after it' : 'The messages go out when the team has finished', onclick: guard(() => call('go')) }, 'Go on with these') : ''); }
    const want = items.map((x, i) => { if (open?.id === x.id) return open.node; const k = JSON.stringify([x, i === 0, items.map(o => o.id), c.status === 'waiting']), old = rows.get(x.id); if (old?.key === k) return old; const n = row(x, i, items); n.key = k; n.dataset.row = `line:${x.id}`; rows.set(x.id, n); return n; }), put = () => { for (const n of [...list.children]) if (!want.includes(n)) n.remove(); want.forEach((n, i) => { if (list.children[i] !== n) list.insertBefore(n, list.children[i] || null); }); };
    for (const id of rows.keys()) if (!items.some(x => x.id === id)) rows.delete(id); const at = document.activeElement, was = list.contains(at) && at.title; put(); if (was && !at.isConnected) [...list.querySelectorAll('button')].find(b => b.title === was && !b.disabled)?.focus();
  }
  return { draw, add: async text => { const id = chat().id, r = await post('/api/line/add', { chatId: id, text }); if (chat()?.id === id) { chat().line = r.line; draw(); } } };
}
