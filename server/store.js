/* Projects, agents and the list of chats. Saved in data/state.json on this computer. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export class UserError extends Error {}

export function parseAgent(source, fallbackName) {
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const head = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const f = line.match(/^([\w-]+):\s*(.*)$/); if (f) head[f[1]] = f[2].trim().replace(/^(["'])(.*)\1$/, '$2'); }
  const description = head.description || '';
  return { name: head.name || fallbackName, title: head.title || description.split(/\.\s|\.$/)[0], description, model: head.model || null, instructions: (m ? m[2] : source).trim() };
}

export const slug = s => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export class Store {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'state.json');
    fs.mkdirSync(dataDir, { recursive: true });
    this.data = { projects: [], chats: [], current: {} };
    if (fs.existsSync(this.file)) this.data = { ...this.data, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) };
  }
  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  project(id) { const p = this.data.projects.find(p => p.id === id); if (!p) throw new UserError('That project is not in BotMates any more.'); return p; }
  addProject(input, name) {
    let dir = String(input || '').trim();
    if (dir === '~' || /^~[\\/]/.test(dir)) dir = os.homedir() + dir.slice(1);
    if (!path.isAbsolute(dir)) throw new UserError(`Enter the full folder path, for example ${process.platform === 'win32' ? 'C:\\Projects\\my-app' : '~/Projects/my-app'}.`);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new UserError('There is no folder at that path.');
    dir = fs.realpathSync.native(dir);
    if (dir === path.parse(dir).root || dir === fs.realpathSync.native(os.homedir())) throw new UserError('Choose a project folder, not your whole home folder. Agents can change files in it.');
    const known = this.data.projects.find(p => p.path === dir);
    if (known) return known;
    const p = { id: randomUUID(), name: String(name || '').trim().slice(0, 60) || path.basename(dir), path: dir };
    this.data.projects.push(p); this.save();
    return p;
  }
  editProject(id, { name, group }) {
    const p = this.project(id), clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
    if (name !== undefined) { if (!clean(name, 60)) throw new UserError('Give the project a name.'); p.name = clean(name, 60); }
    if (group !== undefined) { if (clean(group, 30)) p.group = clean(group, 30); else delete p.group; }
    this.save();
  }
  /* Only takes it off the list. The folder and its chats stay. */
  removeProject(id) { this.project(id); this.data.projects = this.data.projects.filter(p => p.id !== id); this.save(); }

  agents(project) {
    const dir = path.join(project.path, '.claude', 'agents');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(f => parseAgent(fs.readFileSync(path.join(dir, f), 'utf8'), f.slice(0, -3)));
  }
  hasSkill(project, name) { return fs.existsSync(path.join(project.path, '.claude', 'skills', name, 'SKILL.md')); }
  createAgent(projectId, { name, title, instructions, tools, model }) {
    const p = this.project(projectId), id = slug(name);
    const line = s => String(s || '').replace(/\s+/g, ' ').trim();
    if (!id) throw new UserError('Give the agent a name using English letters or numbers.');
    if (!line(title)) throw new UserError('Say what this agent helps with.');
    if (this.agents(p).some(a => a.name === id)) throw new UserError(`${id} already works on this project. Choose another name.`);
    const dir = path.join(p.path, '.claude', 'agents');
    fs.mkdirSync(dir, { recursive: true });
    const body = String(instructions || '').trim() || `You help with: ${line(title)}`;
    try { fs.writeFileSync(path.join(dir, id + '.md'), `---\nname: ${id}\ndescription: ${JSON.stringify(line(title).slice(0, 300))}\n${tools ? `tools: ${line(tools)}\n` : ''}${['opus', 'sonnet', 'haiku'].includes(model) ? `model: ${model}\n` : ''}---\n${body}\n`, { flag: 'wx' }); }
    catch (e) { if (e.code === 'EEXIST') throw new UserError(`A file for ${id} already exists. Choose another name.`); throw e; }
    return id;
  }

  chat(id) { const c = this.data.chats.find(c => c.id === id); if (!c) throw new UserError('That chat was not found.'); return c; }
  chatFor(projectId, agent) {
    const id = this.data.current[`${projectId}/${agent || ''}`];
    return this.data.chats.find(c => c.id === id) || null;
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
