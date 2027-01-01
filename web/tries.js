/* One request tried in two or three ways: the choice in "New task", the sign on each task, and the view that puts the finished ways side by side.
   Keeping one goes through the same window as every other task ("Add to project"), and the other ways stay until the owner takes them away. */
import { tr } from './lang.js';
import { live, says } from './board.js';

const done = (t, n) => t.steps?.[n]?.state === 'done', lines = n => n === 1 ? 'line' : 'lines';
/* never more than what really happened */
export const reviewed = t => !done(t, 3) ? 'Not done' : t.steps[3].old ? 'Before the last change' : 'Done';
export const tested = t => !done(t, 4) || t.steps[4].tried === 'none' ? 'Not done' : t.steps[4].old ? 'Before the last change' : t.steps[4].tried === 'part' ? 'Only partly' : 'Done';
/* the other ways of the same request that are still there */
export const others = (t, tasks) => t.way ? tasks.filter(o => o.id !== t.id && o.way?.id === t.way.id) : [];
export const comparable = (t, tasks) => !!t.way && [t, ...others(t, tasks)].filter(o => !live(o)).length > 1;
const took = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'Less than a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export function tries({ el, api, post, guard, toast, field, dialog, money, tasks, pictureOf, picture, label, open, add, undo, tryApp, refresh }) {
  const $d = () => document.getElementById('dlg'), mine = t => tasks().find(o => o.id === t.id) || t, taken = t => others(t, tasks()).find(o => o.state === 'added');
  /* ---- in "New task" ---- */
  function choice() {
    const n = el('select', {}, el('option', { value: 1 }, 'One way, as usual'), el('option', { value: 2 }, 'Two ways, then I choose'), el('option', { value: 3 }, 'Three ways, then I choose')), means = el('p', { className: 'fine means' });
    const tell = () => { means.hidden = n.value === '1'; means.textContent = tr(n.value === '3' ? 'Three teams do the same request at the same time, each in its own copy and with its own approach. You compare the results and keep one. This uses about 3 times as much of your plan.' : 'Two teams do the same request at the same time, each in its own copy and with its own approach. You compare the results and keep one. This uses about 2 times as much of your plan.'); }; n.onchange = () => { tell(); means.scrollIntoView({ block: 'nearest' }); }; tell();
    return { row: el('div', {}, field('Ways', n), means), get n() { return this.row.hidden ? 1 : Number(n.value); } };
  }
  /* ---- on the task ---- */
  const words = t => `Way ${t.way.n} of ${t.way.of}`, tag = t => t.way && el('span', { className: 'of waytag' }, words(t));
  /* what the buttons of a task depend on besides the task itself */
  const sign = t => t.way && others(t, tasks()).map(o => o.id + o.state).join();
  const button = (t, act) => comparable(t, tasks()) && act('Compare', () => compare(t), t.state === 'ready' && !taken(t));
  /* Adding a second way would put both into the project. */
  const note = t => { const o = taken(t); return o ? [el('div', { className: 'askbox' }, el('b', {}, `Way ${o.way.n} of this request is in your project already`), el('p', {}, 'This adds a second way on top of it. If you want this one instead, press Undo on the other one first.'))] : []; };

  async function compare(t) {
    const r = await api('GET', `/api/task/ways?id=${t.id}`), rows = r.map(x => ({ ...x, t: tasks().find(o => o.id === x.id) })).filter(x => x.t), kept = rows.find(x => x.t.state === 'added'), rest = kept && rows.filter(x => x !== kept && !live(x.t) && x.t.state !== 'added');
    const press = (name, fn, main) => el('button', { type: 'button', className: main ? 'main' : 'quiet', onclick: guard(fn) }, name), away = fn => () => { $d().close(); return fn(); };
    const card = x => {
      const { t } = x, going = live(t), fact = (name, v) => [el('dt', {}, name), el('dd', {}, v)], pics = going ? [] : t.proof || [], n = el('section', { className: `try1${t.state === 'added' ? ' kept' : ''}`, ariaLabel: words(t) });
      n.append(el('h3', {}, `Way ${x.n}`, el('small', {}, t.state === 'failed' ? 'Could not start' : says(t, label))), el('p', { className: 'approach', dir: 'auto' }, going ? tr('This way is still at work. Its result is not here yet.') : t.state === 'failed' ? tr(t.error) : x.approach || tr('This way did not name its approach. Open it to read its answer.')));
      if (!going && t.state !== 'failed') n.append(el('dl', {}, ...fact('Review', reviewed(t)), ...fact('Test', tested(t)), ...(t.state === 'added' ? [] : fact('Changes', x.files ? el('span', {}, `${x.files} ${x.files === 1 ? 'file' : 'files'}`, ' ', el('ins', { title: `${x.add} new ${lines(x.add)}` }, `+${x.add}`), ' ', el('del', { title: `${x.del} removed ${lines(x.del)}` }, `\u2212${x.del}`)) : 'No files changed')), ...(x.ms ? fact('Time', took(x.ms)) : []), ...(t.used?.cost ? fact('Estimated cost', `about ${money(t.used.cost).replace(/^less than /, '')}`) : [])));
      if (pics.length) n.append(el('div', { className: 'shots' }, ...pics.slice(0, 4).map(p => { const src = pictureOf(t.projectId, p.path), b = el('button', { type: 'button', title: p.alt || 'Screenshot', onclick: () => large(src, p.alt, t) }, el('img', { src, alt: p.alt || 'Screenshot', onerror: () => b.remove() })); return b; })));
      const may = !going && t.canTry && (x.files > 0 || t.state === 'added');
      n.append(el('div', { className: 'acts' }, ...[!going && !kept && x.files > 0 && press('Keep this one', () => add(mine(t)), true), x === kept && t.undo && press('Undo', away(() => undo(mine(t)))), may && (t.app?.state === 'open' ? el('a', { className: 'quiet', href: t.app.url, target: '_blank', rel: 'noreferrer' }, 'Open the app') : press('Try it', () => tryApp(mine(t)))), press('Open', away(() => open(t)))].filter(Boolean))); return n;
    };
    dialog('Compare the ways', '', [el('p', { className: 'tried', dir: 'auto' }, t.title), kept ? el('p', { className: 'fine' }, `Way ${kept.n} is in your project. To keep another one instead, press Undo there first.`) : el('p', { className: 'fine' }, '"Keep this one" shows you the changes first. Nothing is removed by itself: the other ways stay until you remove them.'), el('div', { className: 'tries' }, ...rows.map(card)), rest?.length > 0 && el('button', { type: 'button', className: 'quiet', onclick: () => leave(kept.t) }, 'Remove the other ways')].filter(Boolean), 'Done', () => {}, true); $d().querySelector('.stick .main').className = 'quiet';   /* the strong buttons are the choice itself */
  }
  /* A picture takes the same window, so the comparison comes back when it is closed. */
  function large(src, alt, t) { const d = $d(); d.addEventListener('close', () => { picture(src, alt || ''); d.addEventListener('close', guard(() => compare(t)), { once: true }); }, { once: true }); d.close(); }

  /* asked after one was added, and later from the comparison */
  function leave(t) {
    const all = others(mine(t), tasks()).filter(o => o.state !== 'added'), go = all.filter(o => !live(o)), stay = all.filter(live); if (!go.length) return;
    const says1 = o => o.files ? `Way ${o.way.n}: ${o.files} changed ${o.files === 1 ? 'file' : 'files'} will be deleted` : `Way ${o.way.n}: no changed files`;
    dialog('Remove the other ways?', `Way ${t.way.n} is in your project. Removing the others deletes their copies with everything they changed. Their chats stay under Past chats.`, [el('ul', { className: 'backlist' }, ...go.map(o => el('li', {}, says1(o)))), stay.length > 0 && el('p', { className: 'fine' }, 'A way that is still at work stays. Stop it first if you do not need it.'), el('p', { className: 'fine' }, 'You can keep them and remove them later with Compare.')].filter(Boolean), 'Remove the other ways', async () => { for (const o of go) await post('/api/task/remove', { id: o.id }); toast(go.length === 1 ? 'The other way was removed.' : 'The other ways were removed.'); await refresh(); });
    $d().querySelector('.acts .quiet').textContent = tr('Keep them');
  }
  /* the window that added it closes first */
  const added = t => { if (t.way) setTimeout(() => leave(t), 0); };
  return { choice, tag, sign, button, note, added, taken, title: t => t?.way ? tr(`Way ${t.way.n} of ${t.way.of}: `) : '' };
}
