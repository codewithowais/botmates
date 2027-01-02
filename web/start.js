/* What a new task begins from: the project as it is, a branch, or an open pull request. And the window that gives the work of such a task back.
   Names of branches and titles come from other people. They stand in nodes of their own as plain text, never in the words of the page around them. */
import { tr, own } from '/lang.js';

const KINDS = { branch: 'branches', pull: 'pulls' };
export function starts({ el, api, post, field, when }) {
  /* ---- in "New task" ---- */
  function choice(projectId, turned) {
    const kind = el('select', { id: 'startfrom' }, el('option', { value: '' }, 'The project as it is now'), el('option', { value: 'branch' }, 'A branch'), el('option', { value: 'pull' }, 'An open pull request')), means = el('p', { className: 'fine means' }), list = el('div'), box = el('div', { className: 'startlist' }, list, means), row = el('div', {}, field('Start from', kind), box); let rows = [], turn = 0;
    const line = (x, n) => {
      const tick = el('input', { type: 'radio', name: 'startfrom', disabled: !!x.fork }); x.tick = tick; const pull = kind.value === 'pull';
      return x.node = el('div', {}, el('label', {}, tick, el('span', {}, el('b', { dir: 'auto' }, pull ? x.title : x.name), el('small', {}, pull && `#${x.number} `, x.who && el('bdi', {}, x.who), x.who && x.at ? ', ' : '', x.at ? when(x.at) : '', !pull && x.remote && el('span', { className: 'tag' }, 'on the remote'), pull && el('span', { className: 'tag', dir: 'auto' }, x.name)), !pull && x.said && el('small', { dir: 'auto' }, x.said), x.fork && el('small', {}, `It comes from a fork, and BotMates cannot send changes there. Fetch it into a branch first: gh pr checkout ${x.number}`))));
    };
    async function load() {
      const mine = ++turn, k = kind.value; rows = []; list.replaceChildren(el('p', { className: 'fine' }, k === 'pull' ? 'Asking GitHub…' : 'Reading…')); let d; try { d = await api('GET', `/api/start/${KINDS[k]}?project=${projectId}`); } catch (e) { if (mine === turn) list.replaceChildren(el('p', { className: 'warn' }, e.message)); return; }
      if (mine !== turn) return; if (d.gh && d.gh !== 'ready') return list.replaceChildren(el('p', { className: 'warn' }, d.error), d.gh === 'offline' ? '' : el('p', { className: 'fine' }, d.gh === 'missing' ? 'Install it from cli.github.com and sign in with gh auth login in a terminal. Then choose this again.' : 'Run gh auth login in a terminal. Then choose this again.')); rows = d.rows;
      if (!rows.length) return list.replaceChildren(el('p', { className: 'fine' }, k === 'pull' ? 'There is no open pull request.' : 'This project has no branches yet.'));
      const find = el('input', { type: 'search', placeholder: k === 'pull' ? 'Find a pull request' : 'Find a branch', autocomplete: 'off', oninput: () => { const q = find.value.trim().toLowerCase(); for (const x of rows) x.node.hidden = !!q && !x.tick.checked && !`#${x.number || ''} ${x.name} ${x.title || ''} ${x.said || ''} ${x.who}`.toLowerCase().includes(q); } }); find.setAttribute('aria-label', find.placeholder); find.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
      list.replaceChildren(rows.length > 7 ? find : '', el('div', { className: 'changes heard starts', role: 'radiogroup', ariaLabel: k === 'pull' ? 'Open pull requests' : 'Branches, the newest first' }, ...rows.map(line)), d.more ? el('p', { className: 'fine' }, `Only the newest ${rows.length} are shown.`) : ''); box.scrollIntoView({ block: 'nearest' });
    }
    const tell = () => { box.hidden = !kind.value; means.textContent = tr(kind.value === 'pull' ? 'The task gets its own copy with the files of this pull request. At the end you look at the changes and send them to it with a button. Your open files stay as they are.' : 'The task gets its own copy with the files of this branch, as they were committed last. What you have not committed does not come along. At the end you save the work as a commit on a branch. Your open files stay as they are.'); turned(); };
    kind.onchange = () => { tell(); if (kind.value) load(); else { turn++; rows = []; } }; box.hidden = true;
    return { row, get on() { return !row.hidden && !!kind.value; }, get value() { if (!this.on) return {}; const x = rows.find(x => x.tick?.checked); if (!x) throw new Error(kind.value === 'pull' ? 'Choose a pull request.' : 'Choose a branch.'); return kind.value === 'pull' ? { from: 'pull', number: x.number } : { from: 'branch', ref: x.ref }; } };
  }
  /* ---- on the task ---- */
  const tag = t => t.from && !(t.state === 'added' && !t.files && t.from.given === t.from.name) && el('span', { className: 'of fromtag', dir: 'auto', title: t.from.kind === 'pull' ? 'The pull request this task began from' : 'The branch this task began from' }, t.from.kind === 'pull' ? `#${t.from.number} ${t.from.name}` : t.from.name);
  const WHY = { open: n => `${n} is open in your project right now, so BotMates does not write to it.`, moved: n => `${n} has moved on since this task began. BotMates does not write over that.`, gone: n => `${n} is not there any more.`, remote: n => `${n} is on the remote. Nothing is sent there; a branch is made here.` };
  /* the part of the window with the changes: on which branch the commit goes, and what it says */
  function back(t, d) {
    const f = d.from, branch = el('input', { value: f.branch, spellcheck: false, autocomplete: 'off', maxLength: f.why ? 100 : 1000, required: true, id: 'givebranch' }), title = el('input', { value: t.title || '', dir: 'auto', maxLength: 250, required: true, autocomplete: 'off', id: 'givetitle' }), where = el('p');
    const tell = () => { where.textContent = f.why || branch.value.trim() !== f.branch ? tr('The commit goes to a new branch that begins where this task began. You can merge it when you want.') : tr('The commit goes on top of this branch.'); }; branch.oninput = tell; tell();
    return { nodes: [el('div', { className: 'askbox goes' }, el('b', {}, 'The work goes to a branch of your project'), f.why && el('p', {}, WHY[f.why](own(f.was))), where, el('p', {}, 'Your open files stay as they are, and nothing is pushed.', f.who ? ` ${tr(`Signed by ${f.who.name} <${f.who.email}>.`)}` : '')), el('div', { className: 'halves' }, field('What changed', title), field('Branch', branch))],
      give: () => post('/api/task/give', { id: t.id, seen: d.tree, branch: branch.value, title: title.value }) };
  }
  return { choice, tag, back };
}
