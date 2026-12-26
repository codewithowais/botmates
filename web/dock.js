/* The dock at the edge of the screen: who works now, who needs you. A press opens the chat in the main window. */
import { api, news } from '/net.js';
import '/prefs.js';
import { face, setLooks } from '/people.js';
import { slide } from '/motion.js';
import { icon } from '/icons.js';
const box = document.getElementById('dock'), el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null && k !== false)); return n; }, tell = m => window.webkit?.messageHandlers?.botmates?.postMessage(m);
const label = n => n ? n.split('-').map(w => /^(qa|ai|ui|ux|cto|seo|api)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' ') : 'Manager', have = new Map(); let timer = 0;
function rows(s) {
  const out = []; for (const p of [...s.projects, ...(s.studio ? [s.studio] : [])]) {
    for (const t of p.tasks) if (['working', 'waiting'].includes(t.state)) out.push({ id: t.id, who: t.now?.who || null, state: t.state, title: t.title, place: p.name, projectId: p.id });
    for (const a of p.agents) if (a.chat && a.chat.status !== 'idle' && !out.some(o => o.id === a.chat.id)) out.push({ id: a.chat.id, who: a.name, state: a.chat.status, title: a.chat.title, place: p.name, projectId: p.id });
  } return out.sort((a, b) => (b.state === 'waiting') - (a.state === 'waiting')).slice(0, 7);
}
async function draw() {
  const s = await api('GET', '/api/state'); if (setLooks(s.looks)) have.clear(); const list = rows(s);
  const nodes = list.map(r => { const key = `${r.who}|${r.state}`; let h = have.get(r.id); if (h?.key !== key) { h = { key, node: el('button', { type: 'button', onclick: () => tell({ show: { id: r.id, projectId: r.projectId } }) }, face(r.who)) }; have.set(r.id, h); } h.node.className = `mate ${r.state}`; h.node.title = `${label(r.who)}, ${r.place}: ${r.state === 'waiting' ? 'needs your answer' : r.title}`; h.node.setAttribute('aria-label', h.node.title); return h.node; });
  for (const id of have.keys()) if (!list.some(r => r.id === id)) have.delete(id);
  const home = box.querySelector('.home') || el('button', { type: 'button', className: 'home', title: 'Open BotMates', ariaLabel: 'Open BotMates', onclick: () => tell({ show: {} }) }, icon('chat')); slide(() => box.children, () => box.replaceChildren(...nodes, home)); tell({ dockSize: { rows: nodes.length, height: box.offsetHeight } });
}
const soon = () => { clearTimeout(timer); timer = setTimeout(() => draw().catch(() => {}), 200); };
news({ open: soon, message: e => { if (['status', 'tasks', 'task', 'requests'].includes(e.type)) soon(); } });
