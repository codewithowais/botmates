/* The marketplace: skills, agents and apps, each added with one press to a project or to all of them. */
import { icon } from '/icons.js';
import { brand } from '/brands.js';
import { bot, lookOf, COLORS } from '/people.js';
import { seg, deal, calm, OUT } from '/motion.js';
import { grab, flyTo, expect } from '/moves.js';
import { tr, own } from '/lang.js';

export function marketPage({ el, api, post, guard, toast, dialog, field, label, seat, state, project, go }) {
  let tab = 'skills', group = '', flying = null, asked = null; /* where something new lives: its project on the left, or the name of the open page when the left side is not there */
  const home = id => [document.querySelector(id ? `#railbody [data-k="p:${CSS.escape(id)}"] :is(.crewface,.ico)` : '#railtop [data-k=market] .ico'), document.getElementById('pname')]; const real = () => state().projects.filter(p => !p.personal && !p.linked && !p.missing), nameOf = id => { const p = state().projects.find(p => p.id === id); return p ? seat(p) : ''; };
  const where = (everywhere, taken = []) => { const ps = real(), s = el('select', {}, ...ps.map(p => el('option', { value: p.id, disabled: taken.includes(p.id) }, seat(p) + (taken.includes(p.id) ? ` (${tr('has it')})` : ''))), ...(everywhere ? [el('option', { value: '' }, 'All my projects')] : [])), first = project()?.id; s.value = ps.some(p => p.id === first && !taken.includes(p.id)) ? first : ps.find(p => !taken.includes(p.id))?.id ?? ''; return s; };
  const tile = (color, sign, name, about, tag, press) => { const t = el('button', { type: 'button', className: 'tile', onclick: guard(e => { flying = grab(e.currentTarget.querySelector('.art')); return press(); }) }, el('span', { className: 'art' }, sign), el('span', { className: 'grow' }, el('b', {}, name), el('small', {}, about)), tag); t.style.setProperty('--c', COLORS[color] || COLORS.violet); return t; };
  const has = list => list.length ? el('em', { className: 'ok' }, list.length === 1 ? 'Added' : `In ${list.length}`) : el('em', { className: 'add' }, icon('plus'), el('span', { className: 'sr' }, 'Add'));
  /* an agent can join more projects as long as one is without it */
  const inHow = list => !list.length || real().every(p => list.includes(p.id)) ? has(list) : el('em', { className: 'ok more1' }, el('span', {}, `In ${list.length} ${list.length === 1 ? 'project' : 'projects'}`), icon('plus'), el('span', { className: 'sr' }, 'Add'));
  const ORDER = ['Plan', 'Write', 'Design', 'Build', 'Check'], place = g => (ORDER.indexOf(g) + 9) % 9, kinds = items => [...new Set(items.map(i => i.group))].sort((a, b) => place(a) - place(b));
  const groups = (items, draw) => { const names = kinds(items).filter(g => !group || g === group); return names.map(g => el('section', {}, el('h2', {}, g), el('div', { className: 'tiles' }, ...items.filter(i => i.group === g).map(draw)))); };

  async function skill(s) {
    const { text } = await api('GET', `/api/market/skill?name=${encodeURIComponent(s.name)}`), to = where(true, s.in), body = text.replace(/^---[\s\S]*?\n---\n/, '');
    dialog(s.title, s.about, [el('div', { className: 'askbox' }, el('b', {}, 'Try it with'), el('p', { dir: 'auto' }, s.example)), field('Add it to', to), el('details', { className: 'own' }, el('summary', {}, 'Read the instructions'), el('pre', {}, body)), s.everywhere && el('p', { className: 'fine' }, 'All your projects already have it.')], 'Add skill', async () => {
      const id = to.value, from = flying; await post('/api/market/add', { name: s.name, projectId: id }); await go.page('market'); setTimeout(flyTo, 0, from, ...home(id)); if (id) { toast(`${tr(s.title)} is in ${nameOf(id)}. Your agents use it when it fits.`); go.tryIt(id, s.example); } else toast(`${tr(s.title)} is ready in all your projects.`);
    }, true);
  }
  function seen(from, s) {
    const to = where(!s.wants); dialog(`Add ${s.name}?`, `From ${from} on GitHub. Not checked by BotMates. A skill tells your agents what to do, so read it before you add it.`, [s.about && el('p', { dir: 'auto' }, s.about),
      s.wants && el('div', { className: 'askbox' }, el('b', {}, 'It asks for rights of its own'), el('p', {}, 'BotMates will ask you again before any agent uses it.'), el('pre', {}, s.wants)), s.programs.length > 0 && el('div', { className: 'askbox' }, el('b', {}, 'It brings programs along'), el('p', {}, `Agents can run them: ${s.programs.join(', ')}`)),
      s.files.some(f => f.binary) && el('div', { className: 'askbox' }, el('b', {}, 'Not everything can be shown'), el('p', {}, `These files are not text, so you cannot read them here: ${s.files.filter(f => f.binary).map(f => f.file).join(', ')}`)),
      ...s.files.filter(f => !f.binary).map(f => el('details', { className: 'own', open: f.file === 'SKILL.md' }, el('summary', {}, f.file), el('pre', {}, f.text || '(empty)'))), field('Add it to', to)], 'Add skill', async () => { await post('/api/market/add', { seen: s.id, projectId: to.value }); toast(`${s.name} was added.`); await go.page('market'); flyTo(flying, ...home(to.value)); }, true);
  }
  const look = async (link, b) => { const was = b?.textContent; if (b) { b.disabled = true; b.textContent = tr('Looking…'); } try { const r = await post('/api/market/look', { link }); if (r.one) return seen(r.from, r.one); dialog(`Skills from ${r.from}`, 'Choose one to read it first.', [el('div', { className: 'folders' }, ...r.many.map(m => el('button', { type: 'button', onclick: guard(async () => { document.getElementById('dlg').close(); await look(m.link); }) }, own(m.name), el('small', {}, m.path))))], 'Done', () => {}); } finally { if (b) { b.disabled = false; b.textContent = was; } } };

  function skills(d, body) {
    const q = el('input', { type: 'search', placeholder: 'Search, or paste a GitHub link', ariaLabel: 'Search skills, or paste a GitHub link', autocomplete: 'off', spellcheck: false }), go2 = el('button', { type: 'button', className: 'main', hidden: true, onclick: guard(e => look(q.value, e.currentTarget)) }, 'Look at it'), list = el('div'), names = kinds(d.skills), chips = el('div', { className: 'filters', role: 'group' });
    const draw = moved => { const link = /github\.com\/|^[\w.-]+\/[\w.-]+$/i.test(q.value.trim()), words = link ? [] : q.value.toLowerCase().split(/\s+/).filter(Boolean), hits = d.skills.filter(s => words.every(w => `${s.title} ${s.about} ${s.group} ${tr(s.title)} ${tr(s.about)}`.toLowerCase().includes(w))); go2.hidden = !link; list.replaceChildren(...(hits.length ? groups(hits, s => tile(s.color, icon(s.icon), s.title, s.about, has(s.everywhere ? ['all'] : s.in), () => skill(s))) : [el('p', { className: 'empty' }, 'No skill has those words. You can also paste a link to a skill on GitHub.')])); if (moved) deal(list.querySelectorAll('.tile')); };
    chips.append(...['', ...names].map(g => { const b = el('button', { type: 'button', onclick: () => { group = g; for (const x of chips.children) x.setAttribute('aria-pressed', x === b); draw(true); } }, g || 'All'); b.setAttribute('aria-pressed', group === g); return b; })); chips.setAttribute('aria-label', tr('Kind'));
    q.oninput = () => { if (group) { group = ''; for (const x of chips.children) x.setAttribute('aria-pressed', x === chips.firstChild); } draw(); }; q.onkeydown = e => { if (e.key === 'Enter' && !go2.hidden) go2.click(); }; draw(); body.replaceChildren(el('div', { className: 'finder' }, icon('search'), q, go2), chips, list);
  }
  function agents(d, body) {
    const face = name => bot(lookOf(name)), add = r => {
      /* several projects at once; who has it already is marked */
      const ps = real(); if (!ps.length) return toast('Add a project first.'); const first = project()?.id, free = ps.filter(p => !r.in.includes(p.id)), start = free.some(p => p.id === first) ? first : free.length === 1 ? free[0].id : null;
      const boxes = ps.map(p => { const had = r.in.includes(p.id); return [p.id, el('input', { type: 'checkbox', checked: had || p.id === start, disabled: had, onchange: () => count() }), seat(p), had]; }), open = boxes.filter(([, , , had]) => !had), chosen = () => open.filter(([, b]) => b.checked && !b.disabled).map(([id]) => id);
      const all = open.length > 1 && el('button', { type: 'button', className: 'quiet', onclick: () => { const on = chosen().length < open.length; for (const [, b] of open) b.checked = on; count(); } }, 'Choose all'), count = () => { const n = chosen().length, go1 = document.querySelector('#dlg button.main'); if (all) all.textContent = tr(n === open.length ? 'Choose none' : 'Choose all'); if (go1) { go1.disabled = !n; go1.textContent = tr(n > 1 ? `Add to ${n} projects` : 'Add agent'); } };
      const list = el('div', { className: 'picks', role: 'group', ariaLabel: 'Join which projects?' }, ...boxes.map(([, b, name, had]) => el('div', { className: 'pick' }, el('label', {}, b, el('span', {}, own(name), had && el('small', {}, 'Already on the team'))))));
      dialog(label(r.name), r.title.split(': ').pop(), [el('div', { className: 'looks' }, face(r.name)), el('div', { className: 'pickhead' }, el('span', {}, 'Join which projects?'), all), list, el('p', { className: 'fine' }, 'You can change what it knows later, in its profile. Each project has its own copy.')], 'Add agent', async () => {
        const ids = chosen(), done = []; if (!ids.length) throw new Error(tr('Choose at least one project.'));
        try { for (const id of ids) { await post('/api/team/add', { projectId: id, domain: '', roles: [{ name: r.name, focus: '' }] }); done.push(id); r.in.push(id); } }
        finally { for (const [id, b] of open) if (done.includes(id)) { b.checked = true; b.disabled = true; } await go.refresh(); }
        expect(r.name); if (done.length === 1) return go.agent(done[0], r.name); toast(`${tr(label(r.name))} is now in ${done.length} projects.`); await go.page('market');
      }); count();
    };
    body.replaceChildren(el('div', { className: 'band' }, el('div', { className: 'grow' }, el('b', {}, 'Make your own'), el('p', {}, 'Choose its colour, body and hat, and tell it what it knows.')), el('button', { type: 'button', className: 'main', onclick: () => real().length ? go.hatch(project() && !project().personal ? project().id : real()[0].id) : toast('Add a project first.') }, 'New agent')), ...groups(d.roles, r => tile(lookOf(r.name).color, face(r.name), label(r.name), r.title.split(': ').pop(), inHow(r.in), () => add(r))));
  }
  const HOW = { signin: 'You sign in on its own page, in your browser. BotMates never sees the password.', open: 'It needs no account.', plugin: 'It comes as the plugin its maker keeps in Anthropic\u2019s official list, and it asks you to sign in there.', token: 'It needs an access token, which you make on its website and paste into the terminal window. BotMates never sees it.' };
  function connect(a) {
    if (a.added) return toast(`${a.name} is already in Claude Code. Type /mcp there to sign in or remove it.`);
    dialog(`Connect ${a.name}?`, `${tr(HOW[a.kind])} ${tr('Your agents can then do there what your account may do, in all your projects.')}`, [el('div', { className: 'askbox' }, el('b', {}, 'Then try'), el('p', {}, a.example)), el('details', { className: 'own' }, el('summary', {}, 'What is added'), el('pre', {}, a.plugin || a.url))], 'Connect in Terminal', async () => { await post('/api/market/app', { id: a.id }); asked = a.id; toast('Follow the steps in the window that opened.'); });
  }
  /* back from the terminal: what was connected there moves up to the connected ones */
  let shelf = null; const tileOf = id => shelf.querySelector(`[data-app="${CSS.escape(id)}"]`);
  addEventListener('focus', guard(async () => {
    const here = () => asked && tab === 'apps' && shelf?.isConnected; if (!here()) return; const id = asked, d = await api('GET', '/api/market'); if (!here() || asked !== id || !d.apps.find(a => a.id === id)?.added) return;
    asked = null; const a = tileOf(id)?.getBoundingClientRect(); apps(d, shelf); const n = tileOf(id), b = n.getBoundingClientRect(), z = document.body.currentCSSZoom || 1; toast(`${d.apps.find(x => x.id === id).name} is connected.`);
    if (a && !calm()) n.animate([{ transform: `translate3d(${(a.left - b.left) / z}px,${(a.top - b.top) / z}px,0)` }, { transform: 'none' }], { duration: 350, easing: OUT });
  }));
  function apps(d, body) {
    let kind = ''; const q = el('input', { type: 'search', placeholder: `Search ${d.apps.length} apps`, ariaLabel: 'Search apps', autocomplete: 'off', spellcheck: false }), list = el('div'), names = [...new Set(d.apps.map(a => a.group))], chips = el('div', { className: 'filters', role: 'group' });
    const one = a => { const t = el('button', { type: 'button', className: 'tile app1', onclick: guard(() => connect(a)) }, brand(a.id, a.name), el('span', { className: 'grow' }, el('b', {}, a.name), el('small', {}, a.about)), a.added ? el('em', { className: 'ok' }, 'Connected') : el('em', { className: 'add' }, icon('plus'), el('span', { className: 'sr' }, 'Connect'))); t.dataset.app = a.id; return t; };
    const draw = moved => { const words = q.value.toLowerCase().split(/\s+/).filter(Boolean), hits = d.apps.filter(a => (!kind || a.group === kind) && words.every(w => `${a.name} ${a.about} ${a.group} ${tr(a.about)} ${tr(a.group)}`.toLowerCase().includes(w))), mine = hits.filter(a => a.added), rest = hits.filter(a => !a.added);
      const part = (t, items) => items.length > 0 && el('section', {}, el('h2', {}, t), el('div', { className: 'tiles' }, ...items.map(one))); list.replaceChildren(...[part('Connected', mine), ...names.map(g => part(g, rest.filter(a => a.group === g)))].filter(Boolean)); if (!hits.length) list.append(el('p', { className: 'empty' }, 'No app has those words. Claude Code can connect to any service that speaks MCP: run "claude mcp add" with its address.')); if (moved) deal(list.querySelectorAll('.tile')); };
    chips.append(...['', ...names].map(g => { const b = el('button', { type: 'button', onclick: () => { kind = g; for (const x of chips.children) x.setAttribute('aria-pressed', x === b); draw(true); } }, g || 'All'); b.setAttribute('aria-pressed', kind === g); return b; })); chips.setAttribute('aria-label', tr('Kind')); q.oninput = () => draw(); draw();
    body.replaceChildren(el('div', { className: 'finder' }, icon('search'), q), chips, list, el('p', { className: 'fine' }, 'Names and signs belong to their owners. BotMates is not made or checked by them.'));
  }
  return async function market(page) {
    const d = await api('GET', '/api/market'), body = shelf = el('div', { className: 'shelf' }), show = (t, first) => { tab = t; ({ skills, agents, apps })[t](d, body); if (!first) deal(body.querySelectorAll('.tile,.band')); };
    page.append(seg(el, [['skills', 'Skills'], ['agents', 'Agents'], ['apps', 'Apps']], tab, show, 'Marketplace'), body); show(tab, true);
  };
}
