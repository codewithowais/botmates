/* The small menu beside a message of the owner. Going back to before a message of a task: a list to read first, and one undo. A new chat from here: web/fromhere.js. */
import { icon } from '/icons.js';
const WHAT = { changed: 'Changes back', back: 'Comes back', gone: 'Goes away' };

export function points({ el, api, post, guard, toast, dialog, chat, again, onward }) {
  async function ask(item) {
    const id = chat().id, d = await api('GET', `/api/task/point?id=${id}&n=${item.point}`), n = d.files.length;
    if (!n) return toast('Nothing to go back to. The files are the same as before this message.');
    const row = f => el('li', {}, el('code', { dir: 'ltr' }, f.file), el('small', { className: `is-${f.what}` }, WHAT[f.what])), some = d.files.slice(0, 200);
    dialog('Go back to before this message?', `${n} ${n === 1 ? 'file' : 'files'} in this task\u2019s copy will be as before. Your project is not touched, and the chat stays.`, [
      el('ul', { className: 'backlist' }, ...some.map(row), ...(n > some.length ? [el('li', {}, `And ${n - some.length} more`)] : [])),
      el('p', { className: 'fine' }, 'Files Git ignores, such as node_modules or .env, stay as they are now. You can undo this until you send the next message.')], 'Go back', async () => { await post('/api/task/back', { id, n: item.point, tree: d.tree }); toast('The files are as they were before that message.'); await again(id); });
  }
  let shut = null;
  function menu(item, b) {
    if (shut) return shut(); const idle = chat().status === 'idle', back = item.point > 0 && !!chat().task, go = back && el('button', { type: 'button', disabled: !idle, onclick: () => { shut?.(); guard(ask)(item); } }, 'Go back to before this message', !idle && el('small', {}, 'Wait until the team has finished, or stop it first')), more = onward.can() && el('button', { type: 'button', onclick: () => { shut?.(); guard(onward.ask)(item); } }, 'New chat from here'), list = el('div', { className: 'pop' }, more, go), off = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !list.contains(e.target) && !b.contains(e.target)) shut?.(); };
    shut = () => { shut = null; list.remove(); b.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', off); removeEventListener('keydown', off); if (b.isConnected) b.focus(); };
    b.after(list); b.setAttribute('aria-expanded', 'true'); addEventListener('pointerdown', off); addEventListener('keydown', off); list.querySelector('button:not(:disabled)')?.focus();
  }
  return {
    /* adds the menu to a message when there is something in it */
    mark(node, item) { if (!(item.point && chat()?.task) && !onward.can()) return node; const b = el('button', { type: 'button', className: 'icon', title: 'More for this message', ariaLabel: 'More for this message', onclick: () => menu(item, b) }, icon('dots')); b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); node.append(el('span', { className: 'backto' }, b)); return node; },
    undo: async id => { await post('/api/task/back', { id, undo: true }); toast('The files are as the team left them.'); await again(id); },
  };
}
