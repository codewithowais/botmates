/* "New chat from here": the button on a message and on an answer, the window that says what the new chat will know and which files it gets, and the quiet line with which the two chats name each other. */
import { icon } from '/icons.js';
import { tr } from '/lang.js';

const FILES = {
  then: 'It is a task of its own, with the files of this task as they were at that moment. Files Git ignores, such as node_modules or .env, come along as they are now.',
  last: 'It is a task of its own, with a copy of the files of this task as they are now.',
  now: 'It is a task of its own. BotMates has no saved files from that moment, so it gets the files of this task as they are now: later changes are in them too.',
};
export function fromHere({ el, post, guard, toast, dialog, chat, open }) {
  const can = () => !!chat()?.id && !!chat().fromHere && !chat().via;
  async function ask(item, more = '') {
    const of = { chatId: chat().id, id: item.id, kind: item.kind, text: String(item.text).slice(0, 500), at: item.at || 0 }, d = await post('/api/fromhere/look', of), fine = t => el('p', { className: 'fine' }, t);
    dialog('New chat from here?', 'The new chat knows everything up to this message and nothing after it. This chat stays as it is.', [
      more && el('p', {}, more),
      el('blockquote', { className: 'upto', dir: 'auto' }, String(item.text).replace(/```[\s\S]*?(```|$)/g, ' ').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 220)),
      d.task && el('div', { className: 'askbox' }, el('b', {}, d.files === 'then' ? 'The files of that moment' : 'The files as they are now'), el('p', {}, FILES[d.files])),
      !d.whole && el('div', { className: 'askbox' }, el('b', {}, 'It gets the talk as text'), el('p', {}, d.codex ? 'Codex cannot go on from the middle of a chat. So the team reads what was said so far as quoted text. Of a long chat only the last part fits.' : 'This chat cannot be continued from this place itself. So the team reads what was said so far as quoted text. Of a long chat only the last part fits.')),
      d.own && fine('Your message has no answer in the new chat. Write there what should happen next.'),
      d.task && fine('This task and your project are not touched.'),
    ].filter(Boolean), 'Start new chat', async () => {
      const r = await post('/api/fromhere', { ...of, seen: d.seen }); if (r.again) return void setTimeout(guard(() => ask(item, 'Something has changed meanwhile, so please read this once more.')), 0);
      toast('This is the new chat. Write what should happen next.'); await open(r);
    });
  }
  return {
    can, ask,
    /* on an answer, beside Copy and Read aloud */
    button: item => el('button', { type: 'button', className: 'icon onward', title: 'New chat from here', ariaLabel: 'New chat from here', onclick: guard(() => ask(item)) }, icon('flow')),
    line(box) {
      const k = chat()?.kin, to = k?.to || [], name = c => el('button', { type: 'button', className: 'kin1', onclick: guard(() => open(c)) }, el('span', { dir: 'auto' }, c.title || tr('Untitled'))); box.hidden = !k?.from && !to.length; if (box.hidden) return box.replaceChildren();
      box.replaceChildren(...[k.from && el('span', {}, 'From:'), k.from && name(k.from), to.length > 0 && el('span', {}, 'New chats from here:'), ...to.map(name)].filter(Boolean));
    },
  };
}
