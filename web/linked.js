/* Linked projects on the page: which ones belong together and what each one is, and the changes of one task shown for each project. */
import { tr, own } from '/lang.js';

export const NOT_YET = 'Not there yet for linked projects: Try it, pull requests, Claude\u2019s cloud, and going on in Terminal or on the phone. The hooks and allowed commands in the settings of a project do not apply here; what its settings forbid does.';
export function linking({ el, api, post, guard, dialog, field, seat, state, refresh, open, room }) {
  const real = () => state().projects.filter(p => !p.personal && !p.linked), named = id => state().projects.find(p => p.id === id);
  /* made new, or changed when p is given */
  function edit(p) {
    const had = new Map((p?.linked || []).map(m => [m.id, m.about])), name = el('input', { value: p?.name || '', maxLength: 60, autocomplete: 'off', placeholder: 'For example: Web shop' }), rows = new Map(), own2 = new Set(had.keys()); let asked = '';
    const propose = guard(async () => {
      const ids = [...rows].filter(([, r]) => r.box.checked).map(([id]) => id).slice(0, 12), key = asked = ids.join(); if (!ids.length) return;
      const got = await api('GET', `/api/linked/propose?ids=${ids.join()}`); if (key !== asked) return;
      for (const g of got) { const r = rows.get(g.id), uses = g.uses.map(id => own(named(id)?.name || '')).filter(Boolean); if (r && !own2.has(g.id)) r.about.value = g.about; if (r) { r.uses.hidden = !uses.length; r.uses.textContent = uses.length ? tr(`Uses ${uses.join(', ')}`) : ''; } }
    });
    /* two projects of one name can only be told apart by their folder */
    for (const q of real()) {
      const box = el('input', { type: 'checkbox', checked: had.has(q.id), disabled: q.missing && !had.has(q.id) }), about = el('input', { value: had.get(q.id) || '', maxLength: 300, autocomplete: 'off', dir: 'auto', placeholder: 'What it is, in a few words' }), uses = el('small', { dir: 'auto', hidden: true }), what = el('div', { className: 'what', hidden: !box.checked }, about, uses);
      about.setAttribute('aria-label', tr(`What ${own(q.name)} is`)); about.oninput = () => own2.add(q.id); box.onchange = () => { what.hidden = !box.checked; propose(); }; rows.set(q.id, { box, about, uses, node: el('div', { className: 'pick' }, el('label', {}, box, el('span', {}, el('b', {}, own(q.name)), el('small', { dir: 'ltr' }, q.path))), what) });
    }
    const lost = [...had.keys()].filter(id => !named(id)), gone = lost.length > 0 && el('p', { className: 'fine' }, lost.length === 1 ? 'One project of this list is not in BotMates any more. Saving takes it off.' : `${lost.length} projects of this list are not in BotMates any more. Saving takes them off.`);
    const off = p && el('button', { type: 'button', className: 'quiet', onclick: () => dialog('Stop linking these projects?', 'The projects themselves, their folders and their own tasks stay as they are.', [], 'Stop linking', async () => { await post('/api/projects/remove', { id: p.id }); await refresh(); open('all'); }) }, 'Stop linking them');
    dialog(p ? 'Linked projects' : 'Link projects', 'For a system made of several projects, for example a web page, its API and an app. One request can then change all of them, and you add the result to all of them together.', [field('Name', name), el('p', { className: 'pickhead' }, 'Which projects belong together?'), el('div', { className: 'picks' }, ...[...rows.values()].map(r => r.node)), gone, el('p', { className: 'fine' }, 'BotMates proposes what each one is from its files. Correct it where it is wrong: the manager decides from these words which projects a request needs.'), off].filter(Boolean), p ? 'Save' : 'Link them', async () => {
      const r = await post('/api/linked', { id: p?.id, name: name.value, members: [...rows].filter(([, r]) => r.box.checked).map(([id, r]) => ({ id, about: r.about.value })) }); await refresh(); open(r.id);
    }, true); propose();
  }
  /* what stands on the page of linked projects */
  function section(p) {
    return el('section', { className: 'members' }, el('div', { className: 'teamhead' }, el('h2', {}, 'Projects'), el('button', { type: 'button', className: 'quiet', onclick: () => edit(named(p.id)) }, 'Change')), el('ul', {}, ...p.linked.map(m => {
      const q = named(m.id); return el('li', {}, q ? el('button', { type: 'button', onclick: () => open(q.id) }, el('b', {}, seat(q)), el('small', { dir: 'auto' }, m.about || q.path)) : el('div', {}, el('b', {}, 'A project that is not in BotMates any more'), el('small', { dir: 'auto' }, m.about)), q?.missing && el('small', { className: 'warn' }, 'Folder not found'));
    })), p.left?.length > 0 && el('p', { className: 'fine out' }, 'These agents do not take part here, because their files set rights or limits that BotMates cannot take over exactly:', ' ', el('span', { dir: 'auto' }, p.left.map(a => `${a.name} (${named(a.id)?.name || ''})`).join(', '))), el('p', { className: 'fine' }, NOT_YET));
  }
  const sign = p => JSON.stringify([p.linked, p.left, p.linked.map(m => { const q = named(m.id); return q ? [q.name, q.missing] : 0; })]);
  /* the changes of a task, a part for each project. row draws one file */
  const parts = (d, row) => d.projects.map(k => { const files = d.files.filter(f => f.in === k.id); return el('section', { className: 'part' }, el('h3', {}, own(k.name), el('small', {}, files.length ? `${files.length} ${files.length === 1 ? 'file' : 'files'}` : 'Nothing changed')), files.length ? el('div', { className: 'changes' }, ...files.map(row)) : ''); });
  /* "api/src/a.js" of a clash, put together for each project again */
  const clash = files => { const by = new Map(); for (const f of files) { const at = f.indexOf('/'), k = f.slice(0, at); if (!by.has(k)) by.set(k, []); by.get(k).push(f.slice(at + 1)); } return el('ul', { className: 'backlist' }, ...[...by].flatMap(([k, l]) => l.map(f => el('li', {}, el('code', { dir: 'ltr' }, f), el('small', { dir: 'auto' }, k))))); };
  return { edit, section, sign, parts, clash, many: () => real().filter(p => !p.missing).length > 1 };
}
