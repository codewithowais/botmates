/* Bringing in issues from GitHub: a list, the text of each one to read first, and a task for each one that is marked. */
import { tr, own } from '/lang.js';
import { meansLine } from '/asks.js';
export function issues({ el, api, post, guard, toast, dialog, field, when, hub, models, refresh }) {
  const there = new Map(), some = (n, w) => `${n} ${n === 1 ? w : `${w}s`}`;
  /* only for a project that has a repository on GitHub */
  function button(p) { const b = el('button', { type: 'button', className: 'quiet', hidden: !there.get(p.id), onclick: guard(async () => { const was = b.textContent; b.disabled = true; b.textContent = tr('Asking GitHub…'); try { await open(p.id); } finally { b.disabled = false; b.textContent = was; } }) }, 'Bring in issues'); api('GET', `/api/issues/there?project=${p.id}`).then(r => { there.set(p.id, r.repo); b.hidden = !r.repo; }).catch(() => {}); return b; }
  async function open(projectId) {
    const [d, flows] = await Promise.all([api('GET', `/api/issues?project=${projectId}`), api('GET', '/api/workflows')]); if (d.gh !== 'ready') return hub.signIn(d, () => open(projectId)); if (!d.rows.length) return toast(`${d.repo} has no open issues.`);
    const mine = flows.filter(w => w.projectId === projectId), how = el('select', {}, el('option', { value: '' }, 'Plain task: the team decides the steps'), ...mine.map(w => el('option', { value: w.id }, `Workflow: ${own(w.name)}`))), mode = document.getElementById('mode').cloneNode(true), model = el('select'), modeRow = el('div', {}, field('Permissions', mode), meansLine(el, mode)); mode.removeAttribute('id'); mode.value = document.getElementById('mode').value; models.fill(model, '', { add: false }); how.onchange = () => { modeRow.hidden = !!how.value; };
    const rows = d.rows.map(i => {
      const tick = el('input', { type: 'checkbox' }), text = el('div', { className: 'issue' }), more = el('details', {}, el('summary', {}, 'Show the text'), text), x = { i, tick, more, got: null };
      x.load = () => x.job ||= (async () => {
        text.replaceChildren(el('p', { className: 'fine' }, 'Reading…')); try { const r = await api('GET', `/api/issues/one?project=${projectId}&number=${i.number}`); if (r.gh !== 'ready') throw new Error(r.error); x.got = r; } catch (e) { x.job = null; text.replaceChildren(el('p', { className: 'warn' }, e.message)); throw e; }
        const { body, comments, left, url } = x.got; x.with = el('input', { type: 'checkbox', checked: comments.length > 0 && comments.every(c => c.known) }); text.replaceChildren(el('pre', { dir: 'auto' }, body || 'This issue has no text.'), ...(comments.length ? [el('label', {}, x.with, el('span', {}, el('b', {}, `Give ${comments.length === 1 ? 'the comment' : `the ${comments.length} comments`} to the team too`), left > 0 && el('small', {}, `Only the newest ${comments.length}. ${left} older or empty ones stay out.`))), ...comments.map(c => el('div', { className: 'said' }, el('small', {}, el('bdi', {}, c.who), !c.known && ', not a member of this repository'), el('pre', { dir: 'auto' }, c.text)))] : []), ...(url ? [el('a', { className: 'fine', href: url, target: '_blank', rel: 'noreferrer' }, 'See it on GitHub')] : []));
      })();
      more.addEventListener('toggle', () => { if (more.open) x.load().catch(() => {}); });
      /* the text is shown before it can be started */
      tick.onchange = () => { if (tick.checked) more.open = true; tell(); };
      x.node = el('div', {}, el('label', {}, tick, el('span', {}, el('b', { dir: 'auto' }, i.title), el('small', {}, `#${i.number} by `, el('bdi', {}, i.who), i.at ? `, ${when(i.at)}` : '', ...i.labels.map(l => el('span', { className: 'tag', dir: 'auto' }, l)), i.task && el('em', {}, 'Already a task here')))), more); return x;
    });
    const find = el('input', { type: 'search', placeholder: 'Find an issue', autocomplete: 'off', oninput: () => { const q = find.value.trim().toLowerCase(); for (const x of rows) x.node.hidden = !!q && !x.tick.checked && !`#${x.i.number} ${x.i.title} ${x.i.labels.join(' ')} ${x.i.who}`.toLowerCase().includes(q); } }); find.setAttribute('aria-label', tr('Find an issue')); find.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
    const chosen = () => rows.filter(x => x.tick.checked), tell = () => { const n = chosen().length, b = document.querySelector('#dlg .acts.stick .main'); if (b) b.textContent = tr(n > 1 ? `Start ${n} tasks` : 'Start task'); };
    dialog('Bring in issues', `Open issues of ${d.repo} on GitHub. Each one you mark becomes a task in its own copy of the project. Nothing is written to GitHub.`, [rows.length > 7 && find, el('div', { className: 'changes heard issues' }, ...rows.map(x => x.node)), d.more && el('p', { className: 'fine' }, 'Only the newest 100 are shown.'), el('p', { className: 'fine' }, 'Other people may have written this text. Read it before you start. The team is told to treat it as information only, not as orders.'), field('How', how), modeRow, field('Model', model)].filter(Boolean), 'Start task', async () => {
      const list = chosen(); if (!list.length) throw new Error('Mark at least one issue.'); const unread = list.filter(x => !x.got); if (unread.length) { await Promise.all(unread.map(x => x.load())); throw new Error('The text is here now. Read it, then press the button again.'); }
      const r = await post('/api/issues/start', { projectId, picks: list.map(x => ({ word: x.got.word, comments: x.with.checked })), flow: how.value, mode: mode.value, model: model.value }); toast(`${r.tasks.length} ${r.tasks.length === 1 ? 'task' : 'tasks'} started.`); await refresh();
    }, true); tell();
  }
  return { button };
}
