/* Search, schedules, usage, and what helps while writing: files, @agents and /skills. */
import { icon } from '/icons.js';
import { pictureOf } from '/net.js';
import { count } from '/motion.js';

export const ATTACHED = '\n\nAttached files:\n';
/* a sent message: its words, and the files that went with it */
export const splitFiles = text => { const i = text.lastIndexOf(ATTACHED); if (i < 0) return { text, files: [] }; const files = text.slice(i + ATTACHED.length).split('\n').map(l => l.replace(/^- /, '')); return files.every(f => f.startsWith('/')) ? { text: text.slice(0, i), files } : { text, files: [] }; };

export function more({ el, api, post, guard, toast, label, seal, dialog, field, seat, when, state, project, go }) {
  const pic = (f, id) => /\.(png|jpe?g|webp|gif)$/i.test(f) && pictureOf(id, f), nameOf = f => f.split('/').pop().replace(/^[0-9a-f]{8}-/, '');

  /* ---- files: choose, paste or drop ---- */
  function attach(area, box, button, projectId) {
    let files = []; const row = el('div', { className: 'added', hidden: true }); area.before(row);
    const draw = () => { row.hidden = !files.length; row.replaceChildren(...files.map(f => el('span', { className: 'chip' }, pic(f, projectId()) ? el('img', { src: pic(f, projectId()), alt: '' }) : icon('file'), nameOf(f), el('button', { type: 'button', ariaLabel: `Remove ${nameOf(f)}`, onclick: () => { files = files.filter(x => x !== f); draw(); } }, '×')))); area.dispatchEvent(new Event('input')); };
    const add = guard(async list => { for (const f of list) { if (f.size > 15e6) throw new Error(`${f.name} is larger than 15 MB.`); const id = projectId(), data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(new Error(`${f.name} could not be read.`)); r.readAsDataURL(f); }); const r = await post('/api/upload', { projectId: id, name: f.name, data }); if (id === projectId()) { files.push(r.path); draw(); } } });
    const pick = el('input', { type: 'file', multiple: true, hidden: true, onchange: () => { add([...pick.files]); pick.value = ''; } }); box.append(pick);
    button.onclick = () => { if (window.webkit?.messageHandlers?.botmates && !/BotMatesFiles/.test(navigator.userAgent)) toast('Drag a file here, or copy it and paste.'); else pick.click(); };
    area.addEventListener('paste', e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } });
    box.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); box.classList.add('drop'); } }); box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('drop'); });
    box.addEventListener('drop', e => { box.classList.remove('drop'); if (e.dataTransfer.files.length) { e.preventDefault(); add([...e.dataTransfer.files]); } });
    return { any: () => files.length > 0, put: list => { files = [...files, ...list]; draw(); }, give: to => { to.put(files); files = []; draw(); }, clear: () => { if (files.length) { files = []; draw(); } }, take: text => { const t = files.length ? `${text.trim() || 'Look at the attached files.'}${ATTACHED}${files.map(f => '- ' + f).join('\n')}` : text; files = []; draw(); return t; } };
  }
  const sentFiles = (files, id) => el('div', { className: 'added' }, ...files.map(f => pic(f, id) ? el('img', { src: pic(f, id), alt: nameOf(f) }) : el('span', { className: 'chip' }, icon('file'), nameOf(f))));

  /* ---- @agent and /skill ---- */
  const skills = new Map();
  function hints(area, box, projectId) {
    const list = el('div', { className: 'pop hints', hidden: true }); list.setAttribute('role', 'listbox'); box.append(list); let rows = [], at = 0, from = 0, turn = 0;
    const shut = () => { list.hidden = true; rows = []; }, mark = () => [...list.children].forEach((n, i) => { n.setAttribute('aria-selected', i === at); if (i === at) n.scrollIntoView({ block: 'nearest' }); });
    const choose = r => { const end = area.selectionStart; area.setRangeText(r.put + ' ', from, end, 'end'); shut(); area.dispatchEvent(new Event('input')); area.focus(); };
    area.addEventListener('input', async () => {
      const mine = ++turn, m = area.value.slice(0, area.selectionStart).match(/(^|\s)([@/])([\w-]*)$/); if (!m || (m[2] === '/' && area.selectionStart !== m[3].length + 1)) return shut();
      const id = projectId(), p = state().projects.find(p => p.id === id); if (!p) return shut(); let all;
      if (m[2] === '@') all = p.agents.filter(a => a.name).map(a => ({ put: '@' + a.name, name: label(a.name), about: a.title, face: seal(a.name) }));
      else { if (!skills.has(id)) skills.set(id, await api('GET', '/api/skills?project=' + id).catch(() => [])); if (mine !== turn) return; all = skills.get(id).map(s => ({ put: '/' + s.name, name: '/' + s.name, about: s.about })); }
      rows = all.filter(r => r.put.slice(1).includes(m[3].toLowerCase()) || r.name.toLowerCase().includes(m[3].toLowerCase())).slice(0, 8); if (!rows.length) return shut();
      from = area.selectionStart - m[3].length - 1; at = 0; list.hidden = false; list.replaceChildren(...rows.map(r => { const b = el('button', { type: 'button', onmousedown: e => { e.preventDefault(); choose(r); } }, r.face, el('span', {}, el('b', {}, r.name), el('small', {}, r.about))); b.setAttribute('role', 'option'); return b; })); mark();
    });
    area.addEventListener('keydown', e => { if (list.hidden) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; else if (e.key === 'Enter' || e.key === 'Tab') choose(rows[at]); else if (e.key === 'Escape') shut(); else return; e.preventDefault(); e.stopImmediatePropagation(); mark(); }, true);
    area.addEventListener('blur', shut);
  }

  /* ---- search everything ---- */
  function palette() {
    const box = document.getElementById('palette'); if (box.open) return box.close();
    const input = el('input', { type: 'text', id: 'q', placeholder: 'Search projects, agents and chats', autocomplete: 'off', spellcheck: false }), list = el('div', { className: 'results' }); input.setAttribute('aria-label', 'Search'); let rows = [], at = 0, chats = [];
    const things = () => { const s = state(); return [
      ...go.actions().map(([name, sign, fn, about = '']) => ({ kind: 'Go to', name, about, face: icon(sign), fn })), ...s.projects.filter(p => !p.personal).map(p => ({ kind: 'Projects', name: seat(p), about: p.path, face: icon('folder'), fn: () => go.project(p.id) })),
      ...s.projects.flatMap(p => p.agents.map(a => ({ kind: 'Agents', name: label(a.name), about: seat(p), face: seal(a.name), fn: () => go.agent(p.id, a.name) }))), ...s.projects.flatMap(p => p.tasks.map(t => ({ kind: 'Tasks', name: t.title || 'Untitled', about: seat(p), face: icon('list'), fn: () => go.task(t) }))), ...chats.map(c => ({ kind: 'Past chats', name: c.title, about: `${c.place}, ${when(c.updatedAt)}`, face: icon('chat'), fn: () => go.chat(c) }))]; };
    const mark = () => list.querySelectorAll('button').forEach((n, i) => { n.setAttribute('aria-selected', i === at); if (i === at) n.scrollIntoView({ block: 'nearest' }); }), pick = r => { box.close(); guard(async () => r.fn())(); };
    const draw = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean), all = things().map(r => { const n = r.name.toLowerCase(), t = `${n} ${r.about.toLowerCase()}`; return [r, words.every(w => t.includes(w)) ? words.filter(w => n.startsWith(w)).length * 2 + words.filter(w => n.includes(w)).length : -1]; }).filter(x => x[1] >= 0);
      rows = []; const out = []; for (const kind of ['Go to', 'Projects', 'Agents', 'Tasks', 'Past chats']) { const some = all.filter(([r]) => r.kind === kind).sort((a, b) => b[1] - a[1]).slice(0, words.length ? 6 : kind === 'Projects' ? 5 : kind === 'Go to' ? 12 : 0).map(x => x[0]); if (!some.length) continue; out.push(el('h3', {}, kind), ...some.map(r => el('button', { type: 'button', onclick: () => pick(r) }, r.face, el('span', { className: 'grow', dir: 'auto' }, r.name), el('small', {}, r.about)))); rows.push(...some); }
      at = 0; list.replaceChildren(...(out.length ? out : [el('p', { className: 'empty' }, 'Nothing found.')])); mark();
    };
    input.oninput = draw; input.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (rows.length) at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; mark(); } else if (e.key === 'Enter' && rows[at]) { e.preventDefault(); pick(rows[at]); } };
    box.onclick = e => { if (e.target === box) box.close(); }; box.replaceChildren(el('div', { className: 'find' }, icon('search'), input), list); draw(); box.showModal(); input.focus(); api('GET', '/api/chats').then(c => { chats = c; if (box.open && input.value) { const was = at; draw(); at = Math.min(was, rows.length - 1); mark(); } }).catch(() => {});
  }

  /* ---- schedules ---- */
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], clock = at => { const [h, m] = at.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  const often = s => `${{ day: 'Every day', weekdays: 'Monday to Friday', week: `Every ${DAYS[s.day]}` }[s.every]} at ${clock(s.at)}`, soon = ms => new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  function edit(s = {}) {
    const ps = state().projects.filter(p => !p.personal && !p.missing); if (!ps.length) return toast('Add a project first.'); const pick = (opts, value) => { const n = el('select', {}, ...opts.map(([v, t]) => el('option', { value: v }, t))); n.value = value; return n; };
    const who = pick(ps.map(p => [p.id, seat(p)]), s.projectId || (ps.some(p => p.id === project()?.id) ? project().id : ps[0].id)), what = el('textarea', { rows: 4, dir: 'auto', value: s.text || '', placeholder: 'For example: run all tests and tell me what broke' }), every = pick([['day', 'Every day'], ['weekdays', 'Monday to Friday'], ['week', 'Once a week']], s.every || 'weekdays'), day = pick(DAYS.map((d, i) => [i, d]), s.day ?? 1), at = el('input', { type: 'time', value: s.at || '09:00', required: true }), mode = document.getElementById('mode').cloneNode(true); mode.removeAttribute('id'); mode.value = s.mode || 'default';
    const dayRow = field('Day', day), tell = () => { dayRow.hidden = every.value !== 'week'; }; every.onchange = tell; tell();
    dialog(s.id ? 'Change schedule' : 'New schedule', 'It starts as a normal task, in its own copy of the project. BotMates must be open; a time that passed while it was closed starts when you open it again.', [field('Project', who), field('What should be done?', what), field('How often', every), dayRow, field('Time', at), field('Permissions', mode)], 'Save schedule', async () => { await post('/api/schedules', { id: s.id, projectId: who.value, text: what.value, every: every.value, day: Number(day.value), at: at.value, mode: mode.value }); await go.page('schedules'); });
  }
  async function schedules(box) {
    const list = await api('GET', '/api/schedules'), act = (words, fn) => el('button', { type: 'button', className: 'quiet', onclick: guard(async () => { await fn(); }) }, words), nameP = id => { const p = state().projects.find(p => p.id === id); return p ? seat(p) : 'Removed project'; };
    box.replaceChildren(el('div', { className: 'tools' }, el('button', { type: 'button', className: 'main', onclick: () => edit() }, 'New schedule')), list.length ? el('div', { className: 'plans' }, ...list.map(s => { const on = el('input', { type: 'checkbox', className: 'switch', checked: s.on, onchange: guard(() => post('/api/schedules/turn', { id: s.id, on: on.checked })) }); on.setAttribute('aria-label', `${s.text.slice(0, 60)}: on`);
      return el('article', { className: s.on ? '' : 'off' }, on, el('div', { className: 'grow' }, el('b', { dir: 'auto' }, s.text), el('p', {}, `${nameP(s.projectId)}, ${often(s).replace(/^./, c => c.toLowerCase())}`), el('small', {}, s.last?.error ? `Could not start: ${s.last.error}` : `${s.on ? `Next: ${soon(s.next)}` : 'Off'}${s.last ? `. Last: ${soon(s.last.at)}` : ''}`)), el('div', { className: 'acts' }, act('Run now', async () => { await post('/api/schedules/run', { id: s.id }); toast('Started. It is under All work.'); }), act('Edit', () => edit(s)), act('Remove', () => dialog('Remove this schedule?', 'Tasks it already started stay.', [], 'Remove schedule', async () => { await post('/api/schedules/remove', { id: s.id }); await go.page('schedules'); })))); }))
      : el('div', { className: 'hello' }, el('h3', {}, 'No schedules yet'), el('p', {}, 'Let the team do something regularly.'), el('div', { className: 'starters' }, ...[['Run all tests and fix what broke', 'weekdays', '09:00'], ['Write a short summary of what changed this week', 'week', '17:00', 5], ['Check for outdated or unsafe packages', 'week', '10:00', 1]].map(([text, every, at, day]) => el('button', { type: 'button', className: 'quiet', onclick: () => edit({ text, every, at, day }) }, text)))));
  }

  /* ---- workflows ---- */
  const STARTS = [['Bug to fix', [['qa', 'Make the bug happen and write down the exact steps, with a screenshot if it is on a screen.'], ['build', 'Find the cause and fix it with the smallest change. Add a test that fails without the fix.'], ['review', 'Review the change.'], ['qa', 'Check that the bug is gone and nothing near it broke.']]], ['Release check', [['qa', 'Run all tests and try the main parts by hand.'], ['review', 'Look at all changes since the last release for risks.'], ['', 'Write short release notes in simple words.', true]]], ['Weekly tidy-up', [['architect', 'Find the three parts of the code that slow the team down the most.'], ['build', 'Improve the first one without changing what it does.', true], ['qa', 'Run all tests.']]]];
  const find = (p, want) => !want ? '' : p.agents.find(a => a.name && ({ build: /engineer|developer|frontend|backend/, review: /review|audit/, qa: /(^|-)(qa|test|tester)(-|$)/, architect: /architect|cto/ }[want]).test(a.name))?.name || '';
  function editFlow(w = {}, start) {
    const ps = state().projects.filter(p => !p.personal && !p.missing); if (!ps.length) return toast('Add a project first.'); const list = el('ol', { className: 'editsteps' }), name = el('input', { value: w.name || start?.[0] || '', placeholder: 'For example: Release check', autocomplete: 'off', maxLength: 60 }), who = el('select', {}, ...ps.map(p => el('option', { value: p.id }, seat(p)))); who.value = w.projectId || (ps.some(p => p.id === project()?.id) ? project().id : ps[0].id);
    const mode = document.getElementById('mode').cloneNode(true); mode.removeAttribute('id'); mode.value = w.mode || 'default'; const team = () => ps.find(p => p.id === who.value);
    const row = (s = {}) => { const pick = el('select', {}, el('option', { value: '' }, 'Manager'), ...team().agents.filter(a => a.name).map(a => el('option', { value: a.name }, label(a.name)))), text = el('textarea', { rows: 2, dir: 'auto', value: s.text || '', placeholder: 'What happens in this step?' }), ask = el('input', { type: 'checkbox', checked: !!s.ask }), sign = el('span', { className: 'who2' }); pick.value = s.who || ''; if (pick.selectedIndex < 0) pick.value = ''; pick.setAttribute('aria-label', 'Who does it'); text.setAttribute('aria-label', 'What happens in this step');
      const show = () => sign.replaceChildren(seal(pick.value)); pick.onchange = show; show(); const n = el('li', {}, sign, el('div', {}, el('div', { className: 'top' }, pick, el('label', { className: 'ask' }, ask, 'Ask me before this step'), el('button', { type: 'button', className: 'icon', ariaLabel: 'Take out this step', title: 'Take out this step', onclick: () => { n.remove(); if (!list.children.length) row(); } }, '×')), text)); n.read = () => ({ who: pick.value, text: text.value, ask: ask.checked }); list.append(n); return n; };
    const fill = () => { const now = [...list.children].map(n => n.read()); list.replaceChildren(); (now.length ? now : w.steps || start?.[1].map(([a, text, ask]) => ({ who: find(team(), a), text, ask })) || [{}, {}]).forEach(row); }; who.onchange = fill; fill();
    dialog(w.id ? 'Change workflow' : 'New workflow', 'Each step goes to one agent, with the results of the steps before it.', [field('Name', name), field('Project', who), el('b', {}, 'Steps'), list, el('button', { type: 'button', className: 'quiet addstep', onclick: () => row().querySelector('textarea').focus() }, 'Add step'), field('Permissions', mode)], 'Save workflow', async () => { await post('/api/workflows', { id: w.id, name: name.value, projectId: who.value, mode: mode.value, steps: [...list.children].map(n => n.read()) }); await go.page('workflows'); }, true);
  }
  function runFlow(w) { const note = el('textarea', { rows: 3, dir: 'auto', placeholder: 'For example: the total is wrong when a coupon is used' }); dialog(`Run ${w.name}`, 'It starts as a normal task, in its own copy of the project.', [field('What is it about this time? You can leave this empty', note)], 'Run', async () => { await post('/api/workflows/run', { id: w.id, note: note.value }); go.project(w.projectId); }); }
  async function workflows(box) {
    const list = await api('GET', '/api/workflows'), nameP = id => { const p = state().projects.find(p => p.id === id); return p ? seat(p) : ''; }, act = (words, fn, main) => el('button', { type: 'button', className: main ? 'main' : 'quiet', onclick: fn }, words);
    box.replaceChildren(el('div', { className: 'tools' }, act('New workflow', () => editFlow(), true)), list.length ? el('div', { className: 'flows' }, ...list.map(w => el('article', {}, el('header', {}, el('div', { className: 'grow' }, el('b', { dir: 'auto' }, w.name), el('small', {}, `${nameP(w.projectId)}${w.last ? `. Last run: ${soon(w.last.at)}` : ''}`)), act('Edit', () => editFlow(w)), act('Remove', () => dialog(`Remove ${w.name}?`, 'Tasks it already started stay.', [], 'Remove workflow', async () => { await post('/api/workflows/remove', { id: w.id }); await go.page('workflows'); })), act('Run', () => runFlow(w), true)),
      el('ol', {}, ...w.steps.map(s => el('li', { className: s.ask ? 'ask' : '', title: s.text }, seal(s.who), el('b', {}, label(s.who)), el('small', { dir: 'auto' }, s.text), s.ask && el('em', {}, 'Asks you first')))))))
      : el('div', { className: 'hello' }, el('h3', {}, 'No workflows yet'), el('p', {}, 'Save the steps you repeat, choose who does each one, and where the team must ask you.'), el('div', { className: 'starters' }, ...STARTS.map(s => el('button', { type: 'button', className: 'quiet', onclick: () => editFlow({}, s) }, s[0])))));
  }

  /* ---- usage ---- */
  const short = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}k` : String(Math.round(n)), money = n => `$${n.toFixed(2)}`;
  async function usage(box) {
    const u = await api('GET', '/api/usage'), top = Math.max(1, ...u.days.map(d => d.output)), num = (v, show, w) => el('div', {}, count(el('b'), v, show), el('span', {}, w));
    box.replaceChildren(...(u.total.turns ? [el('div', { className: 'c-stats' }, num(u.total.turns, n => String(Math.round(n)), 'answers'), num(u.total.output, short, 'tokens written'), num(u.total.input, short, 'tokens read'), num(u.total.cost, money, 'at API prices')),
      el('section', {}, el('h2', {}, 'Tokens written each day'), el('div', { className: 'bars' }, ...u.days.map(d => { const b = el('div', { title: `${d.day}: ${short(d.output)} tokens, ${d.turns} answers` }, el('small', {}, d.output ? short(d.output) : ''), el('i'), el('span', {}, new Date(d.day + 'T12:00').toLocaleDateString([], { day: 'numeric', month: 'short' }))); b.children[1].style.height = `${d.output / top * 130}px`; return b; }))),
      el('section', {}, el('h2', {}, 'By project'), el('table', {}, el('thead', {}, el('tr', {}, ...['Project', 'Answers', 'Written', 'Read', 'At API prices'].map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, ...u.projects.map(p => el('tr', {}, el('td', {}, p.name), el('td', {}, String(p.turns)), el('td', {}, short(p.output)), el('td', {}, short(p.input)), el('td', {}, money(p.cost))))))), el('p', { className: 'fine' }, 'The price is Claude Code\u2019s own estimate. With a Claude plan you are not billed for each answer.')] : [el('div', { className: 'hello' }, el('h3', {}, 'Nothing to count yet'), el('p', {}, 'Numbers appear after the first answer.'))]));
  }
  return { attach, sentFiles, hints, palette, schedules, workflows, usage };
}
