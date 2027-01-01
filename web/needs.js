/* "Needs you" on the page All work: everything that waits for the owner in all projects, in one list. One row is open at a time, and what was put aside for later stands folded below.
   The server says what waits and since when (server/needs.js); the rows of tasks are the same ones as everywhere else, with their own slips and buttons. */
import { tr } from './lang.js';

const KINDS = ['question', 'yes', 'stopped', 'finished', 'plan'], MOST = 20;
/* When something comes back. The evening is offered only while it is still some time away, and in the middle of the night "tomorrow morning" is the one that comes next. 0: not now */
export function laterAt(when, now = Date.now()) {
  const h = new Date(now).getHours(), at = (hour, days) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.getTime(); };
  return when === 'hour' ? now + 36e5 : when === 'evening' ? h >= 5 && h < 17 ? at(18, 0) : 0 : when === 'morning' ? at(8, h < 5 ? 0 : 1) : 0;
}
/* urgent ones first, then by kind, and in each kind the one that has waited longest */
export const inOrder = list => [...list].sort((a, b) => !!b.urgent - !!a.urgent || KINDS.indexOf(a.need.kind) - KINDS.indexOf(b.need.kind) || a.need.at - b.need.at);
/* the tasks, chats and plans of all projects that wait: now, and put aside */
export function split(projects, now = Date.now()) {
  const all = projects.flatMap(p => [...p.tasks, ...(p.asking || []), ...(p.journey?.need ? [{ id: `plan:${p.journey.id}`, plan: p.journey, projectId: p.id, title: p.journey.name, need: p.journey.need, later: p.journey.later, urgent: p.journey.urgent }] : [])]).filter(x => x.need), aside = x => x.later > now;
  return { now: inOrder(all.filter(x => !aside(x))), later: all.filter(aside).sort((a, b) => a.later - b.later) };
}

export function needs({ el, icon, fold, act, post, toast, when, hour, full, place, says, sayPlan, asks, planCard, go, draw, refresh, stirs }) {
  let one = null, shut = false, wide = false, all = false, list = [], aside = [], order = [], above = ''; const was = new Map(), plans = new Map();
  const box = () => document.getElementById('page').querySelector('.needs'), rowOf = id => [...box()?.querySelectorAll('.job') || []].find(n => n.dataset.need === id), top = n => n?.querySelector('.top');
  const set = id => { one = id; shut = !id; };
  /* What waits now. stays: this one was just answered and its stamp is still to be seen, so it keeps its place for that moment. */
  function read(projects, stays) {
    const r = split(projects), have = new Set([...r.now, ...r.later].map(x => x.id)), old = [...was.values()].filter(x => !have.has(x.id) && stays(x.id)); list = old.length ? inOrder([...r.now, ...old]) : r.now; aside = r.later; was.clear(); for (const x of list) was.set(x.id, x);
    /* The first one is open. When it is done, the next one in the list opens, unless the owner has closed the last one by hand. */
    if (one && !was.has(one)) { const i = order.indexOf(one); one = order.slice(i + 1).find(id => was.has(id)) || null; if (!one && !shut) one = list[0]?.id || null; } else if (!one && !shut) one = list[0]?.id || null;
    order = list.map(x => x.id); return { shown: all ? list : list.slice(0, Math.max(MOST, order.indexOf(one) + 1)), ids: new Set([...list, ...aside].flatMap(x => [x.id, x.plan?.chatId])) };   /* the plan speaks for its task too */
  }
  /* what is needed, in one line. The words of an agent are shown as they are */
  function line(x) {
    const n = x.need, what = (...kids) => el('span', { className: 'what' }, ...kids); if (x.plan) return what(sayPlan(x.plan));
    if (n.kind === 'question') return what(el('span', {}, 'A question for you'), n.ask?.text && el('span', { className: 'now', dir: 'auto' }, n.ask.text));
    if (n.kind === 'yes') return what(el('span', { dir: 'auto' }, asks(n.ask, x)));
    return what(el('span', {}, says(x)), x.state === 'failed' && x.error && el('span', { className: 'now', dir: 'auto' }, x.error));
  }
  const backAt = ms => new Date(ms).toDateString() === new Date().toDateString() ? `Back at ${hour(ms)}` : `Back tomorrow at ${hour(ms)}`;
  const chip = x => x.urgent && el('span', { className: 'urgent' }, 'Urgent');
  /* puts it aside, or brings it back. The next row gets the keys, never a button that does something */
  const put = async (x, until) => { const i = order.indexOf(x.id), near = order[i + 1] || order[i - 1], r = await post('/api/later', { ...(x.plan ? { plan: x.plan.id } : { id: x.id }), when: until, seen: x.need.seen }); await refresh(); if (until) { toast(backAt(r.until)); next(near); } else { set(x.id); draw(); next(x.id); } };
  const menu = x => { const way = (until, words) => { const at = laterAt(until); return at && act([el('span', {}, words), el('small', {}, hour(at))], () => put(x, until)); }, m = fold([way('hour', 'In 1 hour'), way('evening', 'This evening'), way('morning', 'Tomorrow morning')], 'Later', 'clock'); m.classList.add('later2'); return m; };
  function next(id) { const n = top(rowOf(id)) || top(rowOf(one)) || top(box()?.querySelector('.job')) || box()?.querySelector('h2'); if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' }); } }
  function plan(x) {
    const key = JSON.stringify([x.plan, one === x.id, laterAt('evening') > 0, when(x.need.at)]), old = plans.get(x.id); if (old?.key === key) return old.node; const open = one === x.id;
    const node = el('article', { className: `job waitsplan${open ? ' open' : ''}` }, el('div', { className: 'head' }, el('button', { type: 'button', className: 'top', ariaExpanded: String(open), onclick: () => turn(x.id) }, el('span', { className: 'fold' }), el('span', { className: 'words' }, el('b', { dir: 'auto' }, x.title || tr('A whole product')), el('span', { className: 'sub' }, chip(x), el('span', { className: 'of', dir: 'auto' }, place(x.projectId)), line(x))), el('time', { title: full(x.need.at) }, when(x.need.at))), menu(x)), open ? el('div', { className: 'inner' }, planCard(x.projectId)) : '');
    node.dataset.row = x.id; node.dataset.need = x.id; if (old) old.node.replaceWith(node); plans.set(x.id, { key, node }); return node;
  }
  const turn = id => { set(one === id ? null : id); draw(); const n = rowOf(id); if (n) stirs(n); };
  const section = () => el('section', { className: 'needs', hidden: true }, el('div', { className: 'needhead' }, el('h2', { tabIndex: -1 }, 'Needs you'), el('span', { className: 'many' }), el('span', { className: 'grow' }), el('span', { className: 'keys1', ariaHidden: 'true' }, el('kbd', {}, 'J'), el('kbd', {}, 'K'), ' ', el('span', {}, 'move'), el('kbd', {}, 'Enter'), ' ', el('span', {}, 'open'), el('kbd', {}, 'L'), ' ', el('span', {}, 'later'))), el('div', { className: 'jobs' }), el('div', { className: 'rest1' }));
  /* rows: the nodes of the shown ones, in order. any: whether there is work at all */
  function paint(shown, any) {
    const b = box(); if (!b) return; for (const id of plans.keys()) if (!was.has(id)) plans.delete(id);
    b.hidden = !list.length && !aside.length && !any; const n = b.querySelector('.many'); n.hidden = !list.length; n.textContent = list.length; n.title = tr(`${list.length} waiting for you`); b.querySelector('.keys1').hidden = !list.length;
    const more = list.length - shown.length, is = JSON.stringify([!!list.length, more, wide, aside.map(x => [x.id, x.later, x.title])]), rest = b.querySelector('.rest1'); if (rest.dataset.is === is) return; rest.dataset.is = is;
    const open = el('button', { type: 'button', className: 'quiet laters', onclick: () => { wide = !wide; draw(); } }, icon('clock'), `Later (${aside.length})`, icon('down1')); open.setAttribute('aria-expanded', wide);
    rest.replaceChildren(...[!list.length && el('p', { className: 'calm1' }, 'Nothing needs you right now.'), more > 0 && el('button', { type: 'button', className: 'quiet', onclick: () => { all = true; draw(); } }, `Show ${more} more`), aside.length > 0 && open,
      wide && aside.length > 0 && el('ul', { className: 'aside1' }, ...aside.map(x => { const n = el('li', {}, el('button', { type: 'button', className: 'to', onclick: () => go(x) }, el('b', { dir: 'auto' }, x.title || tr('Untitled')), el('small', {}, el('span', { dir: 'auto' }, place(x.projectId)), ' ', el('span', {}, backAt(x.later)))), act('Bring back', () => put(x, ''))); n.dataset.row = `later:${x.id}`; return n; }))].filter(Boolean));
  }
  /* After the rows have their places: when others came above the open one, what can be pressed in it has moved, so for a moment it does nothing. Keys that were in a row which has left go to the next one. */
  function settle(from) { const now = order.slice(0, order.indexOf(one) + 1).join(); if (one && above !== now) { const n = rowOf(one); if (n) stirs(n); } above = now; if (from && !box()?.contains(from)) next(one); }

  /* ---- keys. None of them answers anything: J, K and the arrows move, Enter opens the row that has the focus, L opens the menu of Later, Esc closes the row ---- */
  const LETTER = e => /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key([JKL])$/.exec(e.code)?.[1].toLowerCase() || '';
  document.addEventListener('keydown', e => {
    const b = box(), n = e.target; if (!b || b.hidden || !b.checkVisibility() || b.closest('[inert]') || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (n.closest?.('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open],.pop:not([hidden])')) return;   /* somebody types, or something lies on top */
    const rows = [...b.querySelectorAll(':scope>.jobs>.job')], mine = n.closest?.('.needs .job'), i = rows.indexOf(mine), k = LETTER(e), step = k === 'j' || e.key === 'ArrowDown' && n.matches?.('.needs .top') ? 1 : k === 'k' || e.key === 'ArrowUp' && n.matches?.('.needs .top') ? -1 : 0;
    if (step) { const to = rows[i < 0 ? step > 0 ? 0 : rows.length - 1 : i + step]; if (rows.length) e.preventDefault(); if (to) { top(to).focus({ preventScroll: true }); top(to).scrollIntoView({ block: 'nearest', behavior: 'instant' }); } return; }
    const at = mine || rowOf(one); if (!at || e.repeat) return;
    if (k === 'l') { e.preventDefault(); at.scrollIntoView({ block: 'nearest', behavior: 'instant' }); at.querySelector('.later2>button')?.click(); }
    else if (e.key === 'Escape' && one && (mine ? mine.dataset.need === one : n === document.body)) { e.preventDefault(); const id = one; set(null); draw(); top(rowOf(id))?.focus({ preventScroll: true }); }
  });
  return { read, line, chip, menu, plan, section, paint, settle, next, turn, open: id => { if (!was.has(id)) return false; set(id); return true; }, has: id => was.has(id), isOpen: id => one === id, begin: () => { one = null; shut = wide = all = false; order = []; above = ''; }, evening: () => laterAt('evening') > 0 };
}
