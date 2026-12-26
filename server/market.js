/* The marketplace: skills written for BotMates, skills from a GitHub link, and apps Claude Code can connect to.
   A skill is a text file with instructions. Nothing is ever overwritten, and what comes from the internet is shown before it is saved. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { UserError, slug } from './store.js';
import { rights } from './access.js';
import { parseHead, value } from './profile.js';

const LIBRARY = path.join(path.dirname(fileURLToPath(import.meta.url)), '../library/skills');
export function ownSkills(dir = LIBRARY) {
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(f => { const h = parseHead(fs.readFileSync(path.join(dir, f), 'utf8')), v = k => value(h, k); return { name: f.slice(0, -3), title: v('title'), about: v('about'), description: v('description'), group: v('group'), icon: v('icon'), color: v('color'), example: v('example'), body: h.body.trim() }; });
}
const fileOf = s => `---\nname: ${s.name}\ndescription: ${JSON.stringify(s.description)}\n---\n${s.body}\n`;

/* The services say themselves how a program connects to them; the sign-in happens in the browser, between the owner and the service. */
export const APPS = [
  ['linear', 'Linear', 'Issues and projects', 'https://mcp.linear.app/mcp'], ['notion', 'Notion', 'Pages, docs and databases', 'https://mcp.notion.com/mcp'], ['atlassian', 'Jira and Confluence', 'Tickets and team docs', 'https://mcp.atlassian.com/v2/mcp'], ['sentry', 'Sentry', 'Errors from your live app', 'https://mcp.sentry.dev/mcp'],
  ['figma', 'Figma', 'Designs and components', 'https://mcp.figma.com/mcp'], ['vercel', 'Vercel', 'Deployments and logs', 'https://mcp.vercel.com'], ['supabase', 'Supabase', 'Database, auth and storage', 'https://mcp.supabase.com/mcp'], ['stripe', 'Stripe', 'Payments and customers', 'https://mcp.stripe.com'], ['context7', 'Context7', 'Current docs for libraries', 'https://mcp.context7.com/mcp'],
].map(([id, name, about, url]) => ({ id, name, about, url }));

const MAX = { files: 40, one: 300e3, all: 1.5e6 };
export class Market {
  constructor({ home = os.homedir(), ask = fetch, claudeFile = path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), '.claude.json') } = {}) { Object.assign(this, { home, ask, claudeFile }); this.seen = new Map(); }
  dir(project) { return path.join(project ? project.path : this.home, '.claude', 'skills'); }
  /* what is there already: here, or for every project of this user */
  has(project, name) { return ['SKILL.md'].some(f => fs.existsSync(path.join(this.dir(project), name, f))); }
  list(projects) { return ownSkills().map(({ body, description, ...s }) => ({ ...s, everywhere: this.has(null, s.name), in: projects.filter(p => this.has(p, s.name)).map(p => p.id) })); }
  text(name) { const s = ownSkills().find(s => s.name === name); if (!s) throw new UserError('That skill was not found.'); return fileOf(s); }
  save(project, name, files) {
    const dir = path.join(this.dir(project), name); if (fs.existsSync(dir)) throw new UserError(`There is already a skill called ${name} ${project ? 'in this project' : 'for all your projects'}. It was not changed.`);
    const made = `${dir}.botmates-new`; fs.rmSync(made, { recursive: true, force: true });
    for (const [f, data] of files) { const to = path.join(made, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data, { flag: 'wx' }); }
    fs.renameSync(made, dir); return { name };
  }
  add(project, name) { return this.save(project, name, [['SKILL.md', this.text(name)]]); }

  /* ---- from GitHub ---- */
  async get(url, json) {
    let r; try { r = await this.ask(url, { headers: { 'User-Agent': 'BotMates', ...(json ? { Accept: 'application/vnd.github+json' } : {}) }, redirect: 'error', signal: AbortSignal.timeout(15000) }); } catch { throw new UserError('GitHub could not be reached. Check the internet and try again.'); }
    if (r.status === 404) throw new UserError('Nothing was found at that link. Private repositories cannot be read here.');
    if (r.status === 403 || r.status === 429) throw new UserError('GitHub allows only a few requests an hour without a login. Try again later.');
    if (!r.ok) throw new UserError(`GitHub answered with an error (${r.status}).`);
    if (json) return r.json(); const b = Buffer.from(await r.arrayBuffer()); if (b.length > MAX.one) throw new UserError('A file of this skill is too large.'); return b;
  }
  static link(text) {
    const m = String(text || '').trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/]+)(?:\/(.+))?)?$/);
    if (!m || /^https?:|^\.+$/.test(m[1]) || m[2] === '..') throw new UserError('Paste a link to a skill or a repository on GitHub.');
    return { owner: m[1], repo: m[2], ref: m[3] ? decodeURIComponent(m[3]) : '', path: m[4] ? decodeURIComponent(m[4]).replace(/(^|\/)SKILL\.md$/i, '') : '' };
  }
  /* The skills behind a link. With one skill, or after a choice, its whole text and every file comes back too. */
  async look(text) {
    const l = Market.link(text), base = `https://api.github.com/repos/${l.owner}/${l.repo}`, ref = l.ref || (await this.get(base, true)).default_branch, commit = (await this.get(`${base}/commits/${encodeURIComponent(ref)}`, true)).sha;
    if (!/^[0-9a-f]{40,64}$/.test(commit || '')) throw new UserError('GitHub gave an answer that could not be read.');
    const { tree = [], truncated } = await this.get(`${base}/git/trees/${commit}?recursive=1`, true), under = p => !l.path || p === l.path || p.startsWith(l.path + '/');
    const found = tree.filter(t => t.type === 'blob' && /(^|\/)SKILL\.md$/.test(t.path) && under(t.path)).map(t => t.path.replace(/\/?SKILL\.md$/, ''));
    if (!found.length) throw new UserError(truncated ? 'This repository is too large to search. Paste the link of the skill\u2019s own folder.' : 'There is no skill (a SKILL.md file) at that link.');
    if (found.length > 1 && !found.includes(l.path)) return { from: `${l.owner}/${l.repo}`, many: found.slice(0, 200).map(p => ({ path: p, name: p.split('/').pop() || l.repo, link: `https://github.com/${l.owner}/${l.repo}/tree/${ref}/${p}` })) };
    const at = found.includes(l.path) ? l.path : found[0], inside = tree.filter(t => (at ? t.path.startsWith(at + '/') : true) && t.type !== 'tree').map(t => ({ ...t, name: at ? t.path.slice(at.length + 1) : t.path }));
    const files = (at ? inside : inside.filter(t => t.name === 'SKILL.md')).filter(t => t.type === 'blob' && t.mode !== '120000');
    if (files.some(t => t.name.split('/').some(p => !p || p === '..' || p === '.') || /[\0\\:]/.test(t.name) || path.isAbsolute(t.name)) || new Set(files.map(t => t.name.toLowerCase())).size !== files.length) throw new UserError('This skill has file names that cannot be saved here.');
    if (files.length > MAX.files || files.reduce((n, t) => n + (t.size || 0), 0) > MAX.all) throw new UserError('This skill is too large to add here.');
    const got = await Promise.all(files.map(async t => [t.name, await this.get(`https://raw.githubusercontent.com/${l.owner}/${l.repo}/${commit}/${t.path.split('/').map(encodeURIComponent).join('/')}`)]));
    const main = got.find(f => f[0] === 'SKILL.md')[1].toString('utf8'), h = parseHead(main), name = slug(at.split('/').pop() || l.repo) || 'skill', id = randomUUID(), wants = rights(main), programs = got.map(f => f[0]).filter((f, i) => /\.(sh|bash|zsh|py|js|mjs|cjs|ts|rb|pl|php|command|exe|bat|ps1|swift|go|lua)$/i.test(f) || got[i][1].subarray(0, 2).toString() === '#!');
    this.seen.set(id, { name, files: got, wants }); if (this.seen.size > 20) this.seen.delete(this.seen.keys().next().value);
    return { from: `${l.owner}/${l.repo}`, one: { id, name, about: value(h, 'description').slice(0, 400), files: got.map(([f, d]) => { const text = d.toString('utf8'), binary = text.includes('\0') || !Buffer.from(text).equals(d); return { file: f, size: d.length, binary, text: binary ? '' : text }; }).sort((a, b) => (b.file === 'SKILL.md') - (a.file === 'SKILL.md')), wants, programs } };
  }
  /* saves exactly what the owner has seen */
  addSeen(project, id) {
    const s = this.seen.get(id); if (!s) throw new UserError('Look at the skill again first.');
    if (s.wants && !project) throw new UserError('This skill asks for rights of its own. Add it to one project; BotMates then asks you before it is used.');
    return this.save(project, s.name, s.files);
  }

  /* ---- apps ---- */
  apps() { let own = {}; try { own = JSON.parse(fs.readFileSync(this.claudeFile, 'utf8')).mcpServers || {}; } catch { /* none yet */ } const urls = Object.values(own).map(s => s?.url); return APPS.map(a => ({ ...a, added: Object.hasOwn(own, a.id) || urls.includes(a.url) })); }
  app(id) { const a = APPS.find(a => a.id === id); if (!a) throw new UserError('That app was not found.'); return a; }
}
