/* Settings: what BotMates keeps on this computer, and a button to make it less. */
import { calm, OUT } from '/motion.js';
import { tr } from '/lang.js';

export const size = n => n < 1e6 ? 'less than 1 MB' : n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`;
export function spaceSettings({ el, api, post, toast, dialog, row, box, button }) {
  return async function fill(b, was) {
    const s = await api('GET', '/api/space'), all = s.spared + s.open + s.pictures.size + s.data + s.kit, spare = s.spared + s.pictures.size;
    const kinds = [['done', 'Copies of finished tasks', 'Their work is in your project already.', s.spared], ['open', 'Copies of tasks you still need', 'Each task works in its own copy, so your project stays as it is. A copy goes when you remove its task.', s.open], ['pics', 'Test pictures older than 30 days', 'Newer ones always stay.', s.pictures.size], ['data', 'Chats with their daily copy, settings and newer pictures', 'Always stay.', s.data], ['kit', 'Claude\u2019s agent kit', 'BotMates needs it to work.', s.kit]].filter(k => k[3] > 0);
    const bar = el('div', { className: 'spacebar', ariaHidden: 'true' }, ...kinds.map(([k, , , n]) => { const i = el('i', { className: k }); i.style.flexGrow = Math.max(n / all, 0.012); return i; }));
    const clear = async () => {
      const boxes = s.done.map(d => [d.id, el('input', { type: 'checkbox', checked: true, ariaLabel: d.title })]), pics = s.pictures.files > 0 && el('input', { type: 'checkbox', checked: true, ariaLabel: 'Test pictures older than 30 days' });
      dialog('Free up space', 'This cannot be undone. Your projects are not touched.', [
        boxes.length && el('p', { className: 'fine' }, 'The chats of these tasks stay. Their work can no longer be taken back with Undo, and a new message needs a new task.'),
        el('div', { className: 'tidy inside' }, ...s.done.map((d, i) => el('label', {}, boxes[i][1], el('span', { className: 'grow' }, el('b', { dir: 'auto' }, d.title), el('small', { dir: 'auto' }, d.project)), el('small', {}, size(d.size)))), pics && el('label', {}, pics, el('span', { className: 'grow' }, el('b', {}, 'Test pictures older than 30 days')), el('small', {}, size(s.pictures.size))))].filter(Boolean), 'Free up space', async () => {
        const tasks = boxes.filter(([, i]) => i.checked).map(([id]) => id); if (!tasks.length && !pics?.checked) throw new Error('Choose something first.');
        const r = await post('/api/space/free', { ids: tasks, pictures: !!pics?.checked }); toast(r.n ? `Up to ${size(r.size)} is free again.` : 'Nothing could be removed. A task may be at work.'); await fill(b, all);
      });
    };
    b.className = 'later space'; b.replaceChildren(box(el('div', { className: 'spacehead' }, el('div', {}, el('b', { className: 'spacesum' }, size(all)), el('small', {}, 'BotMates on this computer, without the app itself')), spare > 1e6 && button('Free up space', clear, true)), bar,
      ...kinds.map(([k, name, about, n]) => { const r = row(name, about, el('span', { className: 'spacesize' }, size(n))); r.prepend(el('i', { className: `spacedot ${k}`, ariaHidden: 'true' })); return r; })),
    el('p', { className: 'fine' }, tr(spare > 1e6 ? 'On a Mac a copy shares its unchanged files with your project, so it often takes less than it says here.' : 'There is nothing to clear. BotMates is tidy.')));
    /* the bar fills once; after clearing it shrinks from what it was */
    if (!calm()) { bar.animate([{ transform: `scaleX(${was ? Math.min(3, was / Math.max(all, 1)) : 0})` }, { transform: 'none' }], { duration: 520, easing: OUT }); [...b.querySelectorAll('.set')].forEach((n, i) => n.animate([{ opacity: 0, transform: 'translate3d(0,8px,0)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: 60 + i * 35, easing: OUT, fill: 'backwards' })); }
  };
}
