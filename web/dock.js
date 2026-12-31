/* Your agents outside the main window: at the side of the screen, or at the top around the camera notch. Black, small, and quiet when nobody works. */
import { api, news } from '/net.js';
import { pref } from '/prefs.js';
import { face, setLooks } from '/people.js';
import { calm, slide } from '/motion.js';
import { act, wake } from '/life.js';
import { icon } from '/icons.js';
import { tell } from '/shell.js';
import { el, tr, own, bare } from '/lang.js';
const top = location.search === '?island';
const label = n => n ? own(n.split('-').filter(Boolean).map(w => /^(qa|ai|ui|ux|cto|seo|api)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' ') || n) : tr('Manager');
const place = { edge: pref('dock-edge'), notch: 0, bar: 32, idle: pref('dock-idle') === 'on' }; let list = [], over = false, note = null, timer = 0, was = new Map(), first = true;
const open = r => () => { point(null); tell({ show: r?.home ? (r.projectId ? { page: r.projectId } : {}) : r ? { id: r.id, projectId: r.projectId } : {} }); }, task = () => { point(null); tell({ show: { do: 'task' } }); };

function rows(s) {
  const out = [], all = [...s.projects, ...(s.studio ? [s.studio] : [])]; for (const p of all) {
    for (const t of p.tasks) if (['working', 'waiting'].includes(t.state)) out.push({ id: t.id, who: t.now?.who || null, state: t.state, title: t.title, doing: t.now?.text, place: p.name, projectId: p.id });
    for (const a of p.agents) if (a.chat && a.chat.status !== 'idle' && !out.some(o => o.id === a.chat.id)) out.push({ id: a.chat.id, who: a.name, state: a.chat.status, title: a.chat.title, place: p.name, projectId: p.id });
  } out.sort((a, b) => (b.state === 'waiting') - (a.state === 'waiting'));
  /* nobody works: the friends you talked to last keep you company */
  const last = all.filter(p => !p.missing).flatMap(p => p.agents.filter(a => a.chat?.saved && !out.some(o => o.id === a.chat.id)).map(a => ({ id: a.chat.id, who: a.name, state: 'idle', title: a.chat.title, place: p.name, projectId: p.id, at: a.chat.updatedAt || 0 }))).sort((a, b) => b.at - a.at), seen = new Set(out.map(o => o.who));
  if (!out.length && !last.length) { const p = all.find(p => !p.personal && !p.missing); out.push({ id: p ? `${p.id}:m` : 'none', who: null, state: 'idle', title: '', place: p?.name || 'BotMates', projectId: p?.id, home: true }); }
  for (const l of last) if (out.length < 4 && !seen.has(l.who)) { seen.add(l.who); out.push(l); }
  return out.slice(0, 6);
}
const says = r => r.state === 'done' ? r.text : r.state === 'waiting' ? tr('Needs your answer') : r.state === 'idle' ? r.home ? tr('Ready for your first task') : `${tr('Last')}: ${own(r.title) || tr('a chat')}` : own(r.title) || tr('Working'), busy = () => list.filter(r => r.state !== 'idle');

/* The app makes the window as large as needed. It grows before something opens, and shrinks when that is closed. */
let size = {}, shrink = 0;
function fit(width, height, empty = false) {
  clearTimeout(shrink); const want = { width: Math.ceil(width), height: Math.ceil(height), empty }, send = w => { if (w.width !== size.width || w.height !== size.height || w.empty !== size.empty) tell({ panel: size = w }); };
  send({ width: Math.max(want.width, size.width || 0), height: Math.max(want.height, size.height || 0), empty }); shrink = setTimeout(() => send(want), calm() ? 0 : 560);
}

/* ---------- at the side ---------- */
const have = new Map(), CAP = 26; let edge, tag, plus;
function side() {
  edge = el('div', { id: 'edge', role: 'toolbar', ariaLabel: 'Your agents' }); tag = el('div', { className: 'tag' }); plus = el('button', { type: 'button', className: 'plus', ariaLabel: 'New task', onclick: task }, icon('plus')); plus.say = [tr('New task'), tr('Tell your team what to do')]; edge.append(plus); document.body.append(edge, tag);
}
function drawSide() {
  const nodes = list.map(r => { const key = `${r.who}|${r.state}`; let h = have.get(r.id); if (h?.key !== key) { h = { key, node: el('button', { type: 'button' }, face(r.who)) }; have.set(r.id, h); } const n = h.node; act(n.firstChild, r.state, r.doing); n.onclick = open(r); n.className = `mate ${r.state}`; n.say = [`${label(r.who)}, ${r.place}`, says(r), r.state]; n.setAttribute('aria-label', `${n.say[0]}: ${n.say[1]}`); return n; });
  for (const id of have.keys()) if (!list.some(r => r.id === id)) have.delete(id);
  const now = [...nodes, plus]; if (now.length !== edge.children.length || now.some((n, i) => edge.children[i] !== n)) slide(() => edge.children, () => edge.replaceChildren(...now)); sideState();
}
function sideState() {
  const rest = !busy().length && !over; edge.classList.toggle('rest', rest); const at = over ? edge.querySelector('.at') : glad && have.get(glad.id)?.node; tag.classList.toggle('on', !!at);
  if (at) { const r = at.getBoundingClientRect(); tag.className = `tag on ${at.say[2] || ''}`; tag.replaceChildren(el('b', {}, at.say[0]), el('small', {}, at.say[1])); tag.style.top = `${r.top + r.height / 2}px`; }
  fit(over || glad ? 292 : rest ? 38 : 68, edge.offsetHeight + CAP * 2, place.idle && !busy().length && !over);
}

/* ---------- at the top ---------- */
let isle, view, a, b;
function crown() { a = el('span', { className: 'ear a' }); b = el('span', { className: 'ear b' }); view = el('div', { className: 'view' }); isle = el('div', { id: 'island', role: 'region', ariaLabel: 'Your agents' }, a, b, view); document.body.append(el('i', { className: 'cap' }), el('i', { className: 'cap r' }), isle); }
const line = (r, small, tail) => el('button', { type: 'button', className: `row mate ${r.state}`, onclick: open(r) }, act(face(r.who), r.state, r.doing), el('span', {}, el('b', {}, `${label(r.who)}, ${r.place}`), el('small', {}, small)), tail);
let earKey = '';
function drawTop() {
  const work = busy(), need = work.filter(r => r.state === 'waiting').length, lead = note || work[0] || list[0], key = `${lead?.who}|${note ? 'done' : lead?.state}|${need}|${work.length > 0}`;
  if (key !== earKey) { earKey = key; a.replaceChildren(el('span', { className: `mate ${note ? 'done' : lead?.state || 'idle'}` }, act(face(lead ? lead.who : null), note ? 'done' : lead?.state || 'idle', lead?.doing))); b.replaceChildren(need ? el('span', { className: 'need' }, String(need)) : work.length ? el('span', { className: 'load' }, el('i'), el('i'), el('i')) : el('span', { className: 'calmly' })); }
  if (!note && lead) act(a.querySelector('.seal'), lead.state, lead.doing);
  if (over) view.replaceChildren(...(work.length ? work.slice(0, 5).map(r => line(r, says(r), r.state === 'waiting' && el('em', {}, 'Answer'))) : [el('p', { className: 'rest1' }, 'Nobody is working right now.'), ...list.slice(0, 3).map(r => line(r, says(r)))]), el('div', { className: 'feet' }, el('button', { type: 'button', onclick: task }, 'New task'), el('button', { type: 'button', onclick: open(null) }, 'Open BotMates')));
  else if (note) view.replaceChildren(line(note, note.text));
  topState();
}
function topState() {
  const mode = over ? 'open' : note ? 'said' : '', bar = place.bar, w = mode ? 384 : (place.notch || 84) + 104, h = mode ? bar + view.offsetHeight : bar; isle.className = mode;
  const css = document.documentElement.style; css.setProperty('--bar', `${bar}px`); css.setProperty('--w', `${w}px`); css.setProperty('--h', `${h}px`); css.setProperty('--r', mode ? '30px' : '14px'); fit(w + 24, h, place.idle && !busy().length && !over && !note);
}

/* ---------- the pointer: the app reports it, because a window in the background hears nothing of it ---------- */
let wait = 0;
function point(at) {
  if (at) wake();
  clearTimeout(wait); const root = top ? isle : edge, on = at && document.elementFromPoint(at.x, at.y), hit = root.contains(on) && on.closest('button'); for (const n of root.querySelectorAll('.at')) if (n !== hit) n.classList.remove('at'); if (hit) hit.classList.add('at');
  const next = !!on && root.contains(on), act = () => { if (over !== next) { over = next; if (top) drawTop(); else sideState(); } else if (!top) sideState(); }; if (over === next) act(); else wait = setTimeout(act, next ? top ? 140 : 30 : 260);
}
addEventListener('pointermove', e => { if (e.pointerType !== 'touch') point({ x: e.clientX, y: e.clientY }); }); document.documentElement.addEventListener('pointerleave', () => point(null)); document.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { const r = e.target.getBoundingClientRect(); point({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); } });
window.botmatesPoint = (x, y) => point(x == null ? null : { x, y });
window.botmatesPlace = p => { Object.assign(place, p); document.documentElement.dataset.edge = place.edge; if (!first) (top ? topState : sideState)(); };

/* at the side too, finished work says so once: its manager comes out, is glad and tells which task it was */
let glad = null, gladly = 0;
function proud(id, t) {
  clearTimeout(gladly); glad = { id, who: null, state: 'done', title: t.title, place: t.place, projectId: t.projectId, text: `${tr('Finished')}: ${own(t.title)}` }; list = [glad, ...list.filter(r => r.id !== id)].slice(0, 6);
  gladly = setTimeout(() => { glad = null; draw().catch(() => {}); }, 6000);
}
async function draw() {
  const s = await api('GET', '/api/state'); if (rows(s).some(r => r.state !== 'idle')) wake(); if (setLooks(s.looks)) { have.clear(); earKey = ''; } list = rows(s); if (glad) list = [glad, ...list.filter(r => r.id !== glad.id)].slice(0, 6);
  /* finished work says so once */
  const now = new Map(s.projects.flatMap(p => p.tasks.map(t => [t.id, { state: t.state, title: t.title, files: t.files, projectId: p.id, place: p.name }])));
  if (!first) for (const [id, t] of now) if (['ready', 'done'].includes(t.state) && ['working', 'waiting'].includes(was.get(id)?.state)) { if (!top) { proud(id, t); continue; } note = { id, who: null, state: 'done', title: t.title, place: t.place, projectId: t.projectId, text: `${tr('Finished')}: ${own(t.title)}` }; setTimeout(() => { note = null; drawTop(); }, 6000); }
  was = now; first = false; (top ? drawTop : drawSide)();
}
/* a hidden window does not move, so there everything is in its place at once */
const still = () => { if (document.hidden) document.documentElement.dataset.still = ''; else requestAnimationFrame(() => { delete document.documentElement.dataset.still; }); }; still(); document.addEventListener('visibilitychange', still);
document.documentElement.dataset.edge = place.edge; (top ? crown : side)();
const soon = () => { clearTimeout(timer); timer = setTimeout(() => draw().catch(() => {}), 200); };
addEventListener('storage', e => { if (e.key === 'botmates-page-lang') location.reload(); });
news({ open: soon, message: e => { if (['status', 'tasks', 'task', 'requests', 'projects'].includes(e.type)) soon(); } });
