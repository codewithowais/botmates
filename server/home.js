/* The dashboard, the library of everything that was made, and the App Studio. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { UserError, slug } from './store.js';

const KINDS = new Set(['chart', 'stats', 'checks', 'steps', 'files', 'note']);
export const BLOCK = /```ui-([a-z]+)\s*\n([\s\S]*?)\n\s*```/g;
const FULL = 'The dashboard is full. Remove a card first.';
const ON_DASHBOARD = 'This is for the owner\u2019s dashboard. Only read; change no files, and do it yourself without the team. Answer with one ui-chart, ui-stats, ui-checks or ui-steps card that has a "dashboard" field with a short name for it, and at most one sentence of text. Use only real numbers you have checked. If something cannot be found out, say so plainly.';

/* The short name of a card. A name in other letters, or one that is too long, gets a sign of the whole name: without it all Urdu names would be empty, and long ones that begin alike would be one card. A short name stays itself, so a refresh can use it. */
export function keyOf(name) {
  const all = String(name || '').normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' '), plain = all.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!all || plain && plain.length <= 40 && !/[^\P{L}a-z]|[^\P{N}0-9]/u.test(all)) return plain;
  return `${plain.slice(0, 31)}-${createHash('sha256').update(all).digest('hex').slice(0, 8)}`.replace(/^-+/, '').replace(/-+/g, '-');
}

/* Cards the owner or an agent put on the dashboard. A card with the same short name from the same project takes the place of the old one. */
export class Dashboard {
  constructor(store, changed = () => {}, works = () => true) { Object.assign(this, { store, changed, works, at: '' }); store.data.pins ||= []; }
  /* busy: the chat that brings it up to date, only as long as that chat is really at it */
  list() { return this.seen().map(p => p.busy && !this.works(p.busy) ? { ...p, busy: '' } : p); }
  /* a chat began, ended or was taken away: the page is told when that changes a card */
  look() { const at = this.seen().filter(p => p.busy && this.works(p.busy)).map(p => p.busy).join(); if (at !== this.at) { this.at = at; this.changed(); } }
  room() { if (this.seen().length >= 60) throw new UserError(FULL); }
  seen() { const ids = new Set(this.store.data.projects.map(p => p.id)); return this.store.data.pins.filter(p => !p.projectId || ids.has(p.projectId)); }
  one(id) { const p = this.store.data.pins.find(p => p.id === id); if (!p) throw new UserError('That card is not on the dashboard any more.'); return p; }
  put({ kind, text, projectId = '', chatId = '', ask = '', key = '' }) {
    kind = String(kind || ''); text = String(text || ''); if (!KINDS.has(kind)) throw new UserError('This cannot go on the dashboard.'); if (!text.trim()) throw new UserError('Write something first.'); if (text.length > 20000) throw new UserError('That is too long for the dashboard.');
    if (kind !== 'note') { let d; try { d = JSON.parse(text); } catch { throw new UserError('This card cannot be read.'); } if (!d || typeof d !== 'object') throw new UserError('This card cannot be read.'); key ||= typeof d.dashboard === 'string' ? d.dashboard : ''; }
    const name = String(key), was = slug(name); key = keyOf(name); if (projectId) this.store.project(projectId);
    /* cards of older versions have a short name that lost something, and no name: the first full one that fits takes the card over */
    const mine = this.store.data.pins.filter(p => p.projectId === projectId), old = key && (mine.find(p => p.key && keyOf(p.key) === key) || was && mine.find(p => !p.name && p.key && keyOf(p.key) === keyOf(was))), pin = old || { id: randomUUID(), projectId }; if (!old) this.room();
    if (!old || name !== old.key) Object.assign(pin, { key, ...(key ? { name: name.slice(0, 200) } : {}) });
    Object.assign(pin, { kind, text, at: Date.now(), ...(chatId ? { chatId } : {}), ...(ask ? { ask } : {}) }); delete pin.busy;
    if (!old) this.store.data.pins.push(pin); this.store.save(); this.changed(); return pin;
  }
  edit(id, text) { const p = this.one(id); if (p.kind !== 'note') throw new UserError('Only notes can be changed.'); if (!String(text || '').trim()) throw new UserError('Write something first.'); p.text = String(text).slice(0, 20000); p.at = Date.now(); this.store.save(); this.changed(); }
  remove(id) { this.one(id); this.store.data.pins = this.store.data.pins.filter(p => p.id !== id); this.store.save(); this.changed(); }
  sort(ids) { const at = id => { const i = ids.indexOf(id); return i < 0 ? 1e9 : i; }; this.store.data.pins.sort((a, b) => at(a.id) - at(b.id)); this.store.save(); }
  /* an answer of the manager: cards that name themselves for the dashboard go there. Gives back what the owner must know. */
  heard(chat, text) { let why = ''; for (const [, kind, json] of text.matchAll(BLOCK)) { if (!KINDS.has(kind)) continue; try { const d = JSON.parse(json); if (typeof d.dashboard === 'string' && keyOf(d.dashboard)) this.put({ kind, text: json, projectId: chat.projectId, chatId: chat.id, ask: chat.forDashboard || '' }); } catch (e) { if (e.message === FULL) why = FULL; /* the rest is shown in the chat as it is */ } } return why; }
  static request(text) { return `${text}\n\n${ON_DASHBOARD}`; }
}

/* Everything agents made to look at or keep: pages, pictures and documents. Files stay where they are; this is only a list. */
const SORT = { html: 'page', htm: 'page', svg: 'picture', png: 'picture', jpg: 'picture', jpeg: 'picture', webp: 'picture', gif: 'picture', md: 'document', pdf: 'document', docx: 'document', txt: 'document', csv: 'document', xlsx: 'document', pptx: 'document' };
const sortOf = f => SORT[path.extname(f).slice(1).toLowerCase()] || '';
export class Shelf {
  constructor(store, runner) { Object.assign(this, { store, runner }); store.data.made ||= []; }
  heard(chat, text) {
    for (const [, kind, json] of text.matchAll(BLOCK)) if (kind === 'artifact') try {
      const d = JSON.parse(json), base = this.runner.dirOf(chat), file = path.resolve(base, String(d.file || '')); if (!d.file) continue;
      this.store.data.made = [...this.store.data.made.filter(m => m.file !== file), { file, title: String(d.title || '').slice(0, 120), about: String(d.text || '').slice(0, 200), projectId: chat.projectId, chatId: chat.id, at: Date.now() }].slice(-400); this.store.save();
    } catch { /* not a card */ }
  }
  list(real) {
    const out = new Map(), add = (project, file, more = {}) => { const kind = sortOf(file); if (!kind) return; const f = real(project, file); if (!f || out.has(f)) return; let s; try { s = fs.statSync(f); } catch { return; } out.set(f, { file: f, name: path.basename(f).replace(/^[0-9a-f]{8}-/, ''), kind, at: s.mtimeMs, size: s.size, projectId: project.id, ...more }); };
    const by = new Map(this.store.data.projects.map(p => [p.id, p]));
    for (const m of [...this.store.data.made].reverse()) if (by.has(m.projectId)) add(by.get(m.projectId), m.file, { title: m.title, about: m.about, chatId: m.chatId });
    /* what QA wrote under a screenshot says more than the name of the file. By the whole path: many tasks have a shot-1.png */
    const said = new Map(this.store.data.chats.flatMap(c => (c.proof || []).filter(s => s.alt).map(s => [path.resolve(s.path), s.alt])));
    for (const p of by.values()) { const walk = (d, deep) => { let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of l) { if (out.size > 1500) return; if (e.isDirectory() && deep < 3) walk(path.join(d, e.name), deep + 1); else if (e.isFile()) { const f = path.resolve(d, e.name); add(p, f, said.has(f) ? { title: said.get(f) } : {}); }; } }; walk(this.runner.proofDir(p), 0); }
    return [...out.values()].sort((a, b) => b.at - a.at).slice(0, 400);
  }
}

/* Small apps made from one sentence. Each has a folder and a chat of its own, so several can be made side by side. */
export const STUDIO = `The owner is in the App Studio of BotMates and wants a small app, game or tool. You make it yourself, from start to finish.
- Write one complete file, app.html, in the folder you are in: all styles and scripts inside, nothing loaded from the internet. It runs shut in, without a server and without localStorage. To remember something, send parent.postMessage({ botmates: 'save', data: string }, '*'); after parent.postMessage({ botmates: 'load' }, '*') the page gets a message { botmates: 'kept', data: string or null }. Take only messages whose source is parent, and keep everything working when no answer comes.
- If app.html is already there, the owner started from a finished app: read it first, keep its look and its data, and change only what is asked.
- Decide small things yourself. Ask only when two readings would give very different apps.
- Make it feel like a finished product: a clear purpose at first sight, real example content, a layout that also works at 380 px width, keyboard use, visible focus, readable contrast in light and dark, and smooth movement that respects prefers-reduced-motion. Give it a look that fits its subject, not a generic template.
- Give the page a short, good <title>. That is the app's name.
- You have no shell here, and need none: work with the file tools.
- Read the file through once more before you finish: no missing functions, no dead buttons, no empty states without words.
- If a browser tool is there, try the app and fix what is wrong. Otherwise say that you have not tried it.
- When it is ready, answer in one or two sentences in the owner's language and add a ui-artifact card for app.html.
- For later messages change the same file, and only what was asked.`;
/* Finished apps that come with BotMates. Using one makes a copy; the original never changes. */
const SHELF = path.join(path.dirname(fileURLToPath(import.meta.url)), '../library/apps'), decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"');
export const templates = (dir = SHELF) => fs.readdirSync(dir).filter(f => f.endsWith('.html')).map(f => { const t = fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 2000), meta = n => decode(t.match(new RegExp(`<meta name="${n}" content="([^"]*)"`))?.[1] || ''), [color, icon, ...ideas] = meta('botmates').split('|'); return { name: f.slice(0, -5), title: t.match(/<title>([^<]+)/)[1], about: meta('description'), color, icon, ideas, file: path.join(dir, f) }; });
const KEEP = 'saved.json', MOST = 300e3;
export class Studio {
  constructor(store, dataDir) { Object.assign(this, { store, root: path.join(dataDir, 'studio') }); }
  get project() { return this.store.data.projects.find(p => p.studio); }
  make(text) {
    text = String(text || '').trim(); if (!text) throw new UserError('Say what the app should do.');
    fs.mkdirSync(this.root, { recursive: true }); const p = this.project || Object.assign(this.store.addProject(this.root, 'App Studio'), { studio: true }), name = `${slug(text).split('-').slice(0, 5).join('-') || 'app'}-${randomBytes(3).toString('hex')}`, dir = path.join(p.path, name); fs.mkdirSync(dir);
    return this.store.newChat(p.id, null, { title: text.replace(/\s+/g, ' ').slice(0, 80), mode: 'acceptEdits', dir });
  }
  /* a finished app, copied into a folder of its own */
  use(name) {
    const t = templates().find(t => t.name === name); if (!t) throw new UserError('That app was not found.');
    const c = this.make(t.title); fs.copyFileSync(t.file, path.join(c.dir, 'app.html')); c.from = t.name; this.store.save(); return c;
  }
  one(id) { const c = this.chats().find(c => c.id === id); if (!c) throw new UserError('That app was not found.'); return c; }
  /* the app that belongs to a file which is open */
  at(file) { return this.chats().find(c => { try { return fs.realpathSync.native(path.join(c.dir, 'app.html')) === fs.realpathSync.native(file); } catch { return false; } }); }
  /* what an app remembers lies beside it, in the same folder */
  kept(file) { const c = this.at(file); try { return { data: fs.readFileSync(path.join(c.dir, KEEP), 'utf8') }; } catch { return { data: null }; } }
  keep(file, data) { const c = this.at(file); if (!c) return; if (typeof data !== 'string' || data.length > MOST) throw new UserError('This app wants to remember more than it may.'); const f = path.join(c.dir, KEEP); fs.writeFileSync(`${f}.new`, data); fs.renameSync(`${f}.new`, f); }
  /* before each change the app as it is now goes into its history, so nothing good is lost */
  version(c) {
    const file = path.join(c.dir, 'app.html'), dir = path.join(c.dir, 'versions'); let now; try { now = fs.readFileSync(file); } catch { return; }
    const old = this.versions(c); if (old[0] && fs.readFileSync(path.join(dir, `${old[0].at}.html`)).equals(now)) return;
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${Math.max(Date.now(), (old[0]?.at || 0) + 1)}.html`), now); for (const v of old.slice(29)) fs.rmSync(path.join(dir, `${v.at}.html`));
  }
  versions(c) { try { return fs.readdirSync(path.join(c.dir, 'versions')).filter(f => /^\d+\.html$/.test(f)).map(f => ({ at: parseInt(f), file: path.join(c.dir, 'versions', f) })).sort((a, b) => b.at - a.at); } catch { return []; } }
  back(id, at) { const c = this.one(id), v = this.versions(c).find(v => v.at === Number(at)); if (!v) throw new UserError('That version was not found.'); const data = fs.readFileSync(v.file); this.version(c); fs.writeFileSync(path.join(c.dir, 'app.html'), data); return {}; }
  chats() { const p = this.project; return p ? this.store.data.chats.filter(c => c.projectId === p.id && c.dir && !c.gone) : []; }
  list(status) {
    return this.chats().map(c => { const file = path.join(c.dir, 'app.html'); let at = 0, title = ''; try { at = fs.statSync(file).mtimeMs; title = fs.readFileSync(file, 'utf8').slice(0, 20000).match(/<title>([^<]{1,80})<\/title>/i)?.[1].trim() || ''; } catch { /* not written yet */ } return { id: c.id, projectId: c.projectId, title: title || c.title, ask: c.title, file: at ? file : '', at: at || c.updatedAt, status: status(c.id), preview: c.preview, versions: this.versions(c).length }; }).sort((a, b) => b.at - a.at);
  }
  /* only takes it off the list; the folder stays */
  hide(id) { const c = this.one(id); c.gone = true; this.store.save(); return { dir: c.dir }; }
}
