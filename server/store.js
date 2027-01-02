/* Projects, agents and the list of chats. Saved in data/state.json on this computer. */
import { isClaude } from './claudemodels.js';
import { role } from '../web/role.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHead, unquote, value } from './head.js';
import { randomUUID } from 'node:crypto';

export class UserError extends Error {}

/* The text of a file somebody else may have made: never a pipe or a device, which would hold everything up for ever, and never too much. null when there is none to read. */
export function textOf(file, most = 5e6) { try { const s = fs.statSync(file); return s.isFile() && s.size <= most ? fs.readFileSync(file, 'utf8') : null; } catch { return null; } }
/* The same for a file that must belong to a project: a link may lead to another place in it, never out of it. */
export function ownText(root, file) { try { return fs.realpathSync.native(file).startsWith(fs.realpathSync.native(root) + path.sep) ? textOf(file) : null; } catch { return null; } }
export const namesIn = dir => { try { return fs.readdirSync(dir).sort(); } catch { return []; } };

/* The skills an agent was given: on one line, in brackets, or one below the other */
function named(line, head = '') { const list = line ? line.replace(/^\[|\]$/g, '').split(',') : (head.match(/^skills:[ \t]*\r?\n((?:[ \t]*-[^\n]*\n?)+)/m)?.[1] || '').split('\n').map(l => l.replace(/^\s*-/, '')); return list.map(s => s.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean); }
export function parseAgent(source, fallbackName) {
  const head = parseHead(source), of = key => value(head, key), description = of('description'), skills = head.fields.findLast(f => f.key === 'skills')?.lines || [];
  return { name: of('name') || fallbackName, title: of('title') || description.split(/\.\s|\.$/)[0], description, model: of('model') || null, skills: named(unquote((skills[0] || '').slice(7)), skills.join('\n')), instructions: head.body.trim() };
}

/* The agents of several linked projects as one team. all: [{ key, agents }]. The same agent in two projects is one, but only when the whole files are the same: two with the same words can have different limits; two different ones of the same name say where they are from. from: the projects, was: the name there */
export function unite(all) {
  const by = new Map(), same = a => a.file ?? JSON.stringify(a); for (const { key, agents } of all) for (const a of agents) { const l = by.get(a.name) || by.set(a.name, new Map()).get(a.name), k = same(a); if (l.has(k)) { if (!l.get(k).from.includes(key)) l.get(k).from.push(key); } else l.set(k, { ...a, was: a.name, from: [key] }); }
  return [...by.values()].flatMap(l => l.size < 2 ? [...l.values()] : [...l.values()].map(a => ({ ...a, name: `${a.name}-of-${a.from[0]}` }))).sort((a, b) => a.name < b.name ? -1 : 1);
}

export const slug = s => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/* nothing in it yet: what somebody new begins with */
export function isFresh(dir) { try { return !fs.readdirSync(dir).some(f => !f.startsWith('.')); } catch { return false; } }
/* What is not on the disk yet. However this program ends by itself, it is written first. */
const unsaved = new Set(); let guarded = false;
const guard = () => { if (guarded) return; guarded = true; process.on('exit', () => { for (const s of unsaved) s.save(true); }); };

/* what belongs to a project and comes back with it */
const KEPT = ['chats', 'schedules', 'workflows', 'lessons', 'pins', 'made'];
export class Store {
  /* later: changes wait this many ms and are then written together, beside the work. 0 writes each one at once. */
  constructor(dataDir, { later = 0, every = 36e5 } = {}) {
    this.kept = path.join(dataDir, 'kept'); this.every = every; this.keptAt = Date.now();
    this.file = path.join(dataDir, 'state.json'); this.later = later; this.turn = 0; this.read = new Map();   /* agents by their file */
    for (const s of unsaved) if (s.file === this.file) s.save(true);
    fs.mkdirSync(dataDir, { recursive: true });
    this.data = { projects: [], chats: [], current: {} };
    /* a broken one was put aside, and BotMates ended before a new one was written: the copies are still there, and starting empty would hide them */
    if (fs.existsSync(this.file) || namesIn(dataDir).some(n => n.startsWith('state.json.broken-'))) this.data = { ...this.data, ...this.load() };
  }
  /* A file that cannot be read is put aside, never overwritten, and the newest good copy takes its place: from the last good start, or one that was kept since. */
  load() {
    const good = this.file + '.last', read = f => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); if (!d || !Array.isArray(d.projects ?? []) || !Array.isArray(d.chats ?? [])) throw new Error('not a state file'); d.projects = (d.projects || []).filter(p => p?.id && typeof p.path === 'string'); d.chats = (d.chats || []).filter(c => c?.id); if (!d.current || typeof d.current !== 'object') d.current = {}; return d; };
    try { const d = read(this.file); try { fs.copyFileSync(this.file, good + '.new'); fs.chmodSync(good + '.new', 0o600); fs.renameSync(good + '.new', good); } catch (e) { console.error('No copy of the state file could be made:', e.message); } return d; }
    catch (e) {
      if (['EACCES', 'EPERM', 'EIO', 'EMFILE'].includes(e.code)) throw e;   /* there, but not readable now: starting empty would hide everything */
      const at = Date.now(), aside = `${this.file}.broken-${at}`; if (e.code !== 'ENOENT') { fs.renameSync(this.file, aside); console.error(`The state file could not be read (${e.message}). It is kept as ${aside}.`); }
      const age = f => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || 0, copies = [good, ...this.copies().map(n => path.join(this.kept, n))].sort((a, b) => age(b) - age(a));
      for (const f of copies) try { const d = read(f); this.repaired = { from: 'last', at }; return d; } catch { /* the next one */ }
      this.repaired = { from: 'empty', at }; return {};
    }
  }
  copies() { return namesIn(this.kept).filter(n => /^state-\d{4}-\d\d-\d\d-\d\d\.json$/.test(n)); }
  /* BotMates often stays open for weeks. So a copy is put aside once an hour when something was saved: the last six, and one of each of the last seven days. */
  async keep(now = Date.now()) {
    if (now < this.keptAt) this.keptAt = now; if (now - this.keptAt < this.every || this.keeping) return; this.keptAt = now; this.keeping = true;
    const f = path.join(this.kept, `state-${new Date(now).toISOString().slice(0, 13).replace('T', '-')}.json`);
    try {
      await fs.promises.mkdir(this.kept, { recursive: true, mode: 0o700 }); await fs.promises.copyFile(this.file, f + '.new'); await fs.promises.chmod(f + '.new', 0o600); await fs.promises.rename(f + '.new', f);
      const all = this.copies().reverse(), days = new Map(); for (const n of all) if (!days.has(n.slice(0, 16))) days.set(n.slice(0, 16), n);
      const stay = new Set([...all.slice(0, 6), ...[...days.values()].slice(0, 7)]); for (const n of all) if (!stay.has(n)) await fs.promises.rm(path.join(this.kept, n), { force: true });
    } catch (e) { console.error('No copy of the state file could be kept:', e.message); fs.promises.rm(f + '.new', { force: true }).catch(() => {}); }
    this.keeping = false;
  }
  /* Everything stays in memory when the disk refuses, and it tries again. A full disk must not stop work or lose the old file.
     now: for a step that cannot be told from the files later, like work that was just added to a project */
  save(now = false) {
    if (this.later && !now) { this.fresh = true; if (!unsaved.has(this)) { unsaved.add(this); guard(); } if (!this.timer && !this.writing) this.timer = setTimeout(() => this.writeSoon(), this.later).unref(); return; }
    clearTimeout(this.timer); this.timer = null; this.turn++; this.fresh = false;
    try { this.write(); unsaved.delete(this); this.fine(); this.keep(); } catch (e) { this.refused(e); }
  }
  fine() { if (this.trouble) { this.trouble = ''; this.onTrouble?.(''); } }
  refused(e) {
    if (this.later) { unsaved.add(this); guard(); }
    const first = !this.trouble; this.trouble = e.code === 'ENOSPC' ? 'The disk is full.' : `The disk answered: ${e.message}`; if (first) { console.error('Could not save:', e.message); this.onTrouble?.(this.trouble); }
    clearTimeout(this.again); this.again = setTimeout(() => this.save(), 5000); this.again.unref();
  }
  /* The same as write(), but the disk works beside the program: a large file held everything up for a moment after each message.
     The new file is complete on the disk before it takes the place of the old one, so a power cut leaves one of the two whole. */
  async writeSoon() {
    this.timer = null; this.fresh = false; const turn = ++this.turn, tmp = `${this.file}.next`; this.writing = true;
    try {
      await fs.promises.writeFile(tmp, JSON.stringify(this.data), { mode: 0o600, flush: true });
      if (turn === this.turn) { fs.renameSync(tmp, this.file); if (!this.fresh) unsaved.delete(this); this.fine(); this.keep(); }   /* else a newer one was written meanwhile */
    } catch (e) { fs.promises.rm(tmp, { force: true }).catch(() => {}); if (turn === this.turn) this.refused(e); }
    this.writing = false; if (this.fresh) this.save();
  }
  write() {
    const tmp = this.file + '.tmp';
    try { fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600, ...(this.later ? { flush: true } : {}) }); fs.renameSync(tmp, this.file); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* the disk is gone */ } throw e; }
  }

  project(id) { const p = this.data.projects.find(p => p.id === id); if (!p) throw new UserError('That project is not in BotMates any more.'); return p; }
  /* a folder that may be a project */
  folder(input, make = false) {
    let dir = String(input || '').trim();
    if (dir === '~' || /^~[\\/]/.test(dir)) dir = os.homedir() + dir.slice(1);
    if (!path.isAbsolute(dir)) throw new UserError(`Enter the full folder path, for example ${process.platform === 'win32' ? 'C:\\Projects\\my-app' : '~/Projects/my-app'}.`);
    /* only the last part may be new, so a typing mistake does not make a whole tree */
    if (!fs.existsSync(dir) && fs.existsSync(path.dirname(dir))) { if (!make) throw Object.assign(new UserError('There is no folder at that path yet.'), { missing: true }); fs.mkdirSync(dir); }
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new UserError('There is no folder at that path.');
    dir = fs.realpathSync.native(dir);
    if (dir === path.parse(dir).root || dir === fs.realpathSync.native(os.homedir())) throw new UserError('Choose a project folder, not your whole home folder. Agents can change files in it.');
    return dir;
  }
  addProject(input, name, make = false) {
    const dir = this.folder(input, make);
    const known = this.data.projects.find(p => p.path === dir);
    if (known) return known;
    /* a project that comes back gets its tasks and chats back */
    const gone = (this.data.gone || []).filter(p => p.path === dir), kept = gone.filter(p => this.workOf(p.id)), old = kept.at(-1) || gone.at(-1); if (old) this.data.gone = this.data.gone.filter(p => !gone.includes(p));
    const p = { ...(old || {}), id: old?.id || randomUUID(), name: String(name || '').trim().slice(0, 60) || old?.name || path.basename(dir), path: dir };
    /* several had this folder, one after the other: the last one with work comes back, and what was done in the others is in it. A schedule of theirs waits until the owner switches it on. */
    const others = new Set(kept.filter(o => o !== old).map(o => o.id)); if (others.size) for (const k of KEPT) for (const x of this.data[k] || []) if (others.has(x.projectId)) { x.projectId = p.id; if (k === 'schedules') Object.assign(x, { on: false, next: null }); }
    const plans = this.data.journeys || []; if (others.size && !plans.some(j => j.projectId === p.id)) for (const j of plans) if (others.has(j.projectId)) j.projectId = p.id;
    this.data.projects.push(p); this.save();
    return p;
  }
  editProject(id, { name, group }) {
    const p = this.project(id), clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
    if (name !== undefined) { if (!clean(name, 60)) throw new UserError('Give the project a name.'); p.name = clean(name, 60); }
    if (group !== undefined) { if (clean(group, 30)) p.group = clean(group, 30); else delete p.group; }
    this.save();
  }
  /* The folder was moved, or the project came from another computer. What it may run is asked again there. */
  moveProject(id, input) {
    const p = this.project(id), dir = this.folder(input); if (p.personal || p.studio || p.linked) throw new UserError('This folder belongs to BotMates.');
    if (this.data.projects.some(o => o !== p && o.path === dir)) throw new UserError('That folder is already another project here.');
    p.path = dir; delete p.trust; delete p.tryWith; delete p.tryUsual; delete p.check; delete p.checkWith; this.save(); return p;
  }
  workOf(id) { return KEPT.some(k => (this.data[k] || []).some(x => x.projectId === id)); }
  /* Only takes it off the list. The folder and its chats stay, also those of another project that had this folder before. */
  removeProject(id) { const { path, name, group } = this.project(id); this.data.gone = [...(this.data.gone || []).filter(p => p.id !== id && (p.path !== path || this.workOf(p.id))), { id, path, name, ...(group ? { group } : {}) }].slice(-200); this.data.projects = this.data.projects.filter(p => p.id !== id); this.save(); }

  agents(project) {
    if (project.linked) return this.borrowed?.(project) || [];   /* server/linked.js */
    const dir = path.join(project.path, '.claude', 'agents');
    /* one file that cannot be read leaves out one agent, not the whole office */
    return namesIn(dir).filter(f => f.endsWith('.md')).flatMap(f => {
      const file = path.join(dir, f); let s; try { s = fs.statSync(file); } catch { return []; }
      const mark = `${s.mtimeMs} ${s.ctimeMs} ${s.size} ${s.ino}`; let k = this.read.get(file);
      if (k?.mark !== mark) { const text = ownText(project.path, file); if (text === null) return []; this.read.set(file, k = { mark, agent: parseAgent(text, f.slice(0, -3)) }); }
      return [{ ...k.agent }];
    });
  }
  hasSkill(project, name) { return fs.existsSync(path.join(project.path, '.claude', 'skills', name, 'SKILL.md')); }
  createAgent(projectId, { name, title, instructions, tools, model, skills = [] }) {
    const p = this.project(projectId), id = slug(name); if (p.linked) throw new UserError('Linked projects have no agents of their own. Add the agent to one of the projects.');
    const line = s => String(s || '').replace(/\s+/g, ' ').trim();
    if (!id) throw new UserError('Give the agent a name using English letters or numbers.');
    if (!line(title)) throw new UserError('Say what this agent helps with.');
    const same = this.agents(p).find(a => role(a.name) === id); if (same) throw new UserError(`${same.name} already works on this project. Choose another name.`);
    const dir = path.join(p.path, '.claude', 'agents');
    fs.mkdirSync(dir, { recursive: true });
    const body = String(instructions || '').trim() || `You help with: ${line(title)}`;
    try { fs.writeFileSync(path.join(dir, id + '.md'), `---\nname: ${id}\ndescription: ${JSON.stringify(line(title).slice(0, 300))}\n${tools ? `tools: ${line(tools)}\n` : ''}${isClaude(model) ? `model: ${model}\n` : ''}${skills.length && skills.every(s => /^[\w:.-]+$/.test(s)) ? `skills: ${skills.join(', ')}\n` : ''}---\n${body}\n`, { flag: 'wx' }); }
    catch (e) { if (e.code === 'EEXIST') throw new UserError(`A file for ${id} already exists. Choose another name.`); throw e; }
    return id;
  }

  /* a chat by its id: this is asked hundreds of times for one page */
  find(id) {
    const { chats } = this.data; let c = this.index?.of === chats ? this.index.get(id) : null; if (c || !id) return c || null;
    if (this.index?.of !== chats || this.index.size !== chats.length) { this.index = new Map(chats.map(c => [c.id, c])); this.index.of = chats; } return this.index.get(id) || null;
  }
  chat(id) { const c = this.find(id); if (!c) throw new UserError('That chat was not found.'); return c; }
  chatFor(projectId, agent) {
    const id = this.data.current[`${projectId}/${agent || ''}`];
    return this.find(id);
  }
  newChat(projectId, agent, extra = {}) {
    const p = this.project(projectId);
    if (agent && !this.agents(p).some(a => a.name === agent)) throw new UserError('That agent is not on this project any more.');
    const c = { id: randomUUID(), projectId, agent: agent || null, sessionId: null, preview: '', updatedAt: Date.now(), ...extra };
    this.data.chats.push(c); this.makeCurrent(c);
    return c;
  }
  makeCurrent(c) { this.data.current[`${c.projectId}/${c.agent || ''}`] = c.id; this.save(); }
}
