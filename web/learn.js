/* "Something was missed": one sentence of the owner becomes a short lesson, which is read and changed before it is kept. And what each agent has learned so far. */
import { tr } from '/lang.js';
export function learning({ el, api, post, guard, toast, dialog, field, label, when, refresh, openIn, learnt = () => {} }) {
  const RIGHTS = 'The agents read it as a reminder. It never allows them anything.', box = () => document.getElementById('dlg'), last = fn => setTimeout(fn, 0);   /* the dialog before closes itself first */

  /* step 1: what was missed. from: { projectId, chatId, agent, title } */
  function missed(from) {
    const what = el('textarea', { rows: 3, dir: 'auto', placeholder: 'For example: the page looked fine, but an empty name was saved' }), wait = el('p', { className: 'fine' }); wait.setAttribute('role', 'status'); let mine = null;
    dialog(from.agent ? `What did ${label(from.agent)} miss?` : 'What was missed?', 'One sentence is enough. It becomes a short lesson for your agents, so this kind of mistake is less likely to come back.', [from.title && el('p', { className: 'fine', dir: 'auto' }, from.title), field('What was missed', what), wait].filter(Boolean), 'Go on', async () => {
      const text = what.value.trim(); if (!text) throw new Error('Write what was missed first.'); wait.textContent = tr('Making a short rule of it. This takes a few seconds.');
      try { const p = await post('/api/lessons/propose', { projectId: from.projectId, chatId: from.chatId || '', agent: from.agent || '', text }); if (box().open && box().contains(mine)) last(() => proposed(from, text, p)); } finally { wait.textContent = ''; }
    }); mine = what;
  }
  /* step 2: the rule, who gets it, and where it counts */
  function proposed(from, said, p) {
    let sure = false, fix = false; const out = new Set(), text = el('textarea', { rows: 3, dir: 'auto', value: p.text, maxLength: 300, oninput: () => { sure = false; } }), who = p.team.map(n => [n, el('input', { type: 'checkbox', checked: p.names.includes(n) || !!p.joins?.names.includes(n) })]), all = el('input', { type: 'checkbox', checked: !!p.joins?.all }), join = p.joins && el('input', { type: 'checkbox', checked: true, ariaLabel: 'Put it in the place of this earlier lesson' }), full = el('div', { hidden: true });
    dialog('Keep this lesson?', p.own ? 'No short rule could be made just now, so these are your own words. Change them if you like.' : 'Your agents get this rule before they start. Change it if it should say something else.', [
      field('The lesson', text),
      join && el('label', { className: 'line2' }, join, el('span', {}, 'Put it in the place of this earlier lesson', el('small', { dir: 'auto' }, p.joins.text))),
      el('fieldset', { className: 'skills' }, el('legend', {}, 'Who should remember it'), el('div', {}, ...who.map(([n, i]) => el('label', {}, i, el('span', {}, label(n)))))),
      el('label', { className: 'line2' }, all, el('span', {}, 'It counts in all my projects', el('small', {}, 'Otherwise only in this one. There, agents with the same job get it.'))), full, el('p', { className: 'fine' }, RIGHTS)].filter(Boolean), 'Keep the lesson', async () => {
      const mend = fix; fix = false;
      const r = await post('/api/lessons/keep', { projectId: from.projectId, text: text.value, names: who.filter(([, i]) => i.checked).map(([n]) => n), all: all.checked, joins: join?.checked ? p.joins.id : '', ids: [...out, ...[...full.querySelectorAll('input:checked')].map(i => i.value)], sure, said });
      if (r.ask) { sure = true; throw new Error(r.ask); }
      if (r.full) { for (const i of full.querySelectorAll('input:checked')) out.add(i.value); full.hidden = false; full.replaceChildren(el('fieldset', { className: 'skills leave' }, el('legend', {}, `${label(r.full.name)} has ${r.full.most} lessons already. Which one can go?`), el('div', {}, ...r.full.list.map(l => el('label', {}, el('input', { type: 'radio', name: 'leave', value: l.id }), el('span', {}, el('span', { dir: 'auto' }, l.text), el('small', {}, l.idle ? 'Not needed so far' : `Followed ${l.used} ${l.used === 1 ? 'time' : 'times'}`))))))); throw new Error('Nothing is kept yet. Choose a lesson that can go, then press the button again.'); }
      if (!mend) { toast('The lesson is kept. Your agents get it from their next work on.'); await refresh(); return void last(() => learnt(r.lesson.names)); }
      try { const f = await post('/api/lessons/fix', { projectId: from.projectId, chatId: from.chatId || '', agent: from.agent || '', text: said }); toast(f.here ? 'The lesson is kept, and the team repairs it in this task.' : 'The lesson is kept, and a new task repairs it.', { words: 'Open chat', go: () => openIn({ id: f.chatId, projectId: from.projectId }) }); }
      catch (e) { toast(`${tr('The lesson is kept, but the repair did not start.')} ${tr(e.message)}`, null, true); } await refresh(); last(() => learnt(r.lesson.names));
    }, true);
    const go = box().querySelector('.acts .main'); if (p.fix) go.after(el('button', { type: 'button', className: 'quiet', title: p.fix === 'here' ? 'The team goes on in this task, because its work is not in the project yet' : 'A new task starts with your sentence', onclick: () => { fix = true; box().querySelector('form').requestSubmit(go); } }, 'Keep and repair now'));
  }

  /* ---- what an agent has learned ---- */
  function list(projectId, agent) {
    const node = el('div', { className: 'lessons' }), again = guard(load);
    async function load() {
      const all = await api('GET', `/api/lessons?project=${projectId}&name=${encodeURIComponent(agent || '')}`);
      node.replaceChildren(...(all.length ? all.map(row) : [el('p', { className: 'fine' }, 'Nothing yet. When something was missed, open the menu of the chat or the task and say so in one sentence.')]));
    }
    function row(l) {
      const n = el('div', { className: 'lesson' }), draw = () => {
        const others = l.names.filter(x => x !== (agent || '')).map(label).join(', ');
        n.replaceChildren(el('p', { dir: 'auto' }, l.text), el('small', {}, el('span', {}, when(l.at)), l.all && el('span', {}, 'In all projects'), others && el('span', {}, `Also for ${others}`), el('span', {}, l.used ? `Followed ${l.used} ${l.used === 1 ? 'time' : 'times'}` : l.given ? 'Not needed so far' : 'Not used yet'), l.idle && el('span', { className: 'old' }, 'It may go')),
          el('div', { className: 'acts left' }, el('button', { type: 'button', className: 'quiet', ariaLabel: `Edit: ${l.text}`, onclick: edit }, 'Edit'), el('button', { type: 'button', className: 'quiet', ariaLabel: `Remove: ${l.text}`, onclick: ask }, 'Remove')));
      };
      const back = () => { draw(); n.querySelector('button').focus(); };
      function edit() {
        let sure = false; const t = el('textarea', { rows: 3, dir: 'auto', value: l.text, maxLength: 300, ariaLabel: 'The lesson', oninput: () => { sure = false; } });
        n.replaceChildren(t, el('div', { className: 'acts left' }, el('button', { type: 'button', className: 'main', onclick: guard(async () => { const r = await post('/api/lessons/edit', { id: l.id, text: t.value, sure }); if (r.ask) { sure = true; throw new Error(r.ask); } l = r.lesson; back(); toast('Saved.'); }) }, 'Save'), el('button', { type: 'button', className: 'quiet', onclick: back }, 'Cancel'))); t.focus();
      }
      function ask() {
        const no = el('button', { type: 'button', className: 'quiet', onclick: back }, 'Keep it'), shared = l.all || l.names.length > 1;
        n.replaceChildren(el('p', { dir: 'auto' }, l.text), el('small', {}, l.all ? 'It counts in all projects, so it goes away everywhere.' : shared ? 'It goes away for everybody who has it.' : 'It cannot be brought back.'), el('div', { className: 'acts left' }, el('button', { type: 'button', className: 'main', onclick: guard(async () => { await post('/api/lessons/remove', { id: l.id }); toast('The lesson is removed.'); await again(); node.tabIndex = -1; node.focus(); }) }, 'Remove'), no)); no.focus();
      }
      draw(); return n;
    }
    again(); return node;
  }
  function learned(projectId, agent) { dialog(`What ${label(agent)} learned`, 'Rules that came from something you found missed. They are given before the work starts.', [list(projectId, agent), el('p', { className: 'fine' }, RIGHTS)], 'Done', () => {}, true); }

  /* in a task: which lessons the agents had, and what they say about them */
  function draw(j, t, later) {
    const l = later ? t.learned || [] : []; if (!l.length) { j.learned?.remove(); return; }
    const followed = new Set(l.filter(x => x.said === 'followed').map(x => x.n)).size, all = [...new Map(l.map(x => [x.n, x.text]))], open = !!j.learned?.open;
    const n = el('details', { className: 'learned', open }, el('summary', {}, followed ? `${followed} of ${all.length} ${all.length === 1 ? 'lesson' : 'lessons'} followed` : l.every(x => x.said === 'not needed') ? `${all.length} ${all.length === 1 ? 'lesson' : 'lessons'} given, none was needed` : `${all.length} ${all.length === 1 ? 'lesson' : 'lessons'} given`), el('ul', {}, ...all.map(([k, text]) => el('li', {}, el('span', { dir: 'auto' }, text), ...l.filter(x => x.n === k).map(x => el('small', {}, el('b', {}, label(x.who)), ' ', el('span', {}, { followed: 'followed it', 'not followed': 'did not follow it', 'not needed': 'did not need it' }[x.said] || 'said nothing about it'), x.note && ': ', x.note && el('span', { dir: 'auto' }, x.note)))))), el('p', { className: 'fine' }, 'This is what the agents say. Look at the changes or the pictures to be sure.'));
    if (j.learned?.isConnected) j.learned.replaceWith(n); else j.feed.before(n); j.learned = n;
  }
  /* one line: which skills the agents opened for this task. '' is the manager. */
  function used(j, t, best) {
    const l = t.skills || [], by = [...new Set(l.map(s => s.name))]; if (!by.length) { j.skills?.remove(); return; }
    const n = el('p', { className: 'used', title: 'Instructions for a kind of work. An agent opens one by itself when the work needs it.' }, el('b', {}, 'Skills used'), ...by.map(name => el('span', {}, el('bdi', {}, tr(name)), ' ', el('small', {}, l.filter(s => s.name === name).map(s => label(s.who || null)).join(', ')))));
    j.skills?.remove(); (best ? j.next : j.feed).before(n); j.skills = n;   /* a finished task shows it above its buttons, any other one among its details */
  }
  return { missed, learned, list, draw, used };
}
