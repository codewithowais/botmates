/* Two checks before anything happens: who may use the server, and what a project may run by itself. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { UserError } from './store.js';

const sum = t => createHash('sha256').update(String(t || '')).digest();
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

/* ---- the key ----
   Every request for data needs it, so other users of this computer and web pages cannot give orders. It is made once and only this user can read it. */
export function accessKey(dataDir) {
  const f = path.join(dataDir, 'key'); let key = read(f).trim();
  if (!/^[0-9a-f]{64}$/.test(key)) { key = randomBytes(32).toString('hex'); fs.mkdirSync(dataDir, { recursive: true }); fs.rmSync(f, { force: true }); fs.writeFileSync(f, key, { mode: 0o600, flag: 'wx' }); }
  fs.chmodSync(f, 0o600); return key;
}
export const sameKey = (a, b) => timingSafeEqual(sum(a), sum(b));
export const cookieName = port => `botmates-${port}`;   /* cookies do not know ports */
/* Proof that this server knows the key, without telling it. The Mac app asks for it before it sends the key. The port is part of it, so another program cannot pass on the answer of a server on another port. */
export const proves = (key, nonce, port) => createHmac('sha256', key).update(`botmates-hello:${port}:${nonce}`).digest('hex');
/* A browser that was signed in gets a ticket of its own, never the key. Browsers send cookies to every port of this computer, so the ticket alone opens nothing:
   the page also has to say its own word, which it got in the link and which stays in the storage of exactly this address. Pictures and pages cannot send a header; they get a second word that only shows files. Only hashes are kept. */
const DAYS = 30 * 86400000, hex = t => sum(t).toString('hex'), word = t => /^[0-9a-f]{64}$/.test(t || '');
export class Tickets {
  constructor(dataDir) { this.file = path.join(dataDir, 'tickets.json'); try { this.all = JSON.parse(read(this.file)); } catch { this.all = []; } if (!Array.isArray(this.all)) this.all = []; }
  make(now = Date.now()) {
    const [ticket, page, view] = [0, 0, 0].map(() => randomBytes(32).toString('hex')); this.all = [...this.all.filter(x => x.page && now - x.at < DAYS), { hash: hex(ticket), page: hex(page), view: hex(view), at: now }].slice(-30);
    this.save(); return { ticket, page, view };
  }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.new', JSON.stringify(this.all), { mode: 0o600 }); fs.renameSync(this.file + '.new', this.file); }
  one(t, now) { if (!word(t)) return null; const h = hex(t); return this.all.find(x => x.page && now - x.at < DAYS && sameKey(x.hash, h)); }
  has(t, page, now = Date.now()) { const x = this.one(t, now); return !!x && word(page) && sameKey(x.page, hex(page)); }
  sees(t, view, now = Date.now()) { const x = this.one(t, now); return !!x && word(view) && sameKey(x.view, hex(view)); }
  clear() { this.all = []; this.save(); }
}
const ticketOf = (req, port) => (req.headers.cookie || '').split(';').map(c => c.trim().split('=')).find(c => c[0] === cookieName(port))?.[1];
export function hasKey(req, key, port, tickets) {
  if (req.headers['x-botmates-key']) return sameKey(req.headers['x-botmates-key'], key);
  return tickets.has(ticketOf(req, port), req.headers['x-botmates-page']);
}
export const maySee = (req, view, key, port, tickets) => hasKey(req, key, port, tickets) || tickets.sees(ticketOf(req, port), view);

/* ---- trust ----
   A project's own settings can start programs without a question. Claude Code asks about this only in Terminal, so BotMates asks here. */
const HARMLESS = new Set(['$schema', 'model', 'outputStyle', 'language', 'permissions', 'hooks']);
/* What the top part of an agent, skill or command may say without a question. Anything else, or anything that cannot be read with certainty, is shown. */
const PLAIN = new Set(['name', 'title', 'description', 'model', 'color', 'tools', 'disallowedTools', 'disallowed-tools', 'skills', 'argument-hint', 'arguments', 'version', 'license', 'author', 'metadata', 'tags', 'category', 'homepage', 'compatibility', 'when_to_use', 'user-invocable', 'disable-model-invocation', 'effort', 'maxTurns', 'memory', 'background', 'paths']);
/* Programs disagree about where that part ends. Only a line of exactly three dashes counts here; anything that looks like an end but is not exactly that is shown to the owner. */
export function rights(text) {
  if (!/^\uFEFF?\s*---/.test(text)) return '';
  const lines = text.replace(/^\uFEFF?\s*/, '').split(/\r?\n/), end = lines.findIndex((l, i) => i && l === '---'), head = lines.slice(0, end < 0 ? 400 : end).join('\n');
  if (end < 0 || lines[0] !== '---' || /[\r\u0085\u2028\u2029]/.test(head) || lines.slice(1, end).some(l => /^\s*(---|\.\.\.)/.test(l))) return head;
  let begun = false;
  for (const l of lines.slice(1, end)) {
    if (!l.trim() || /^#/.test(l)) continue;
    if (/^[ \t]/.test(l) || /^- /.test(l)) { if (begun) continue; return head; }
    const key = l.match(/^([A-Za-z][\w-]*):(\s|$)/)?.[1]; if (!key || !PLAIN.has(key)) return head; begun = true;
  }
  return '';
}
/* Codex reads .codex folders from the project up to the top of its Git repository. They can start programs, so every file in them is shown. */
function codexFiles(dir) {
  const files = [], seen = new Set(), home = os.homedir(); let bytes = 0;
  const large = () => { throw new UserError('The .codex folder of this project is too large to check, so nothing was started. Make it smaller first.'); };
  const walk = (d, name) => {
    let real, l; try { real = fs.realpathSync.native(d); if (seen.has(real)) return; seen.add(real); l = fs.readdirSync(real, { withFileTypes: true }); } catch (e) { if (e.code !== 'ENOENT') files.push({ n: `${name}/`, data: Buffer.from('This folder cannot be read') }); return; }
    for (const e of l.sort((a, b) => a.name < b.name ? -1 : 1)) {
      const f = path.join(real, e.name), n = `${name}/${e.name}`, link = e.isSymbolicLink(); let to = f, s;
      if (files.length + seen.size > 2000) large();
      try { if (link) to = fs.realpathSync.native(f); s = fs.statSync(to); } catch { files.push({ n, data: Buffer.from(link ? 'A link to nowhere right now' : 'This file cannot be read') }); continue; }
      const from = link ? `A link to ${to}\n` : '';
      if (s.isDirectory()) { if (link) files.push({ n, data: Buffer.from(from) }); walk(to, n); continue; }
      if (!s.isFile()) { files.push({ n, data: Buffer.from(`${from}Not a normal file`) }); continue; }
      if ((bytes += s.size) > 20e6) large();
      let data; try { data = fs.readFileSync(to); } catch { data = Buffer.from('This file cannot be read'); }
      files.push({ n, data: Buffer.concat([Buffer.from(from), data]) });
    }
  };
  const above = []; let top = false; for (let d = dir; d !== home && d !== path.dirname(d); d = path.dirname(d)) { above.push(d); if (fs.existsSync(path.join(d, '.git'))) { top = true; break; } }
  (top ? above : [dir]).forEach((d, i) => walk(path.join(d, '.codex'), `${'../'.repeat(i)}.codex`));
  /* What starts programs comes first and whole. Of the rest much is cut on the screen, but a change anywhere asks again. */
  const print = d => createHash('sha256').update(d).digest('hex'), loaded = f => /^(\.\.\/)*\.codex\/(config\.toml|hooks\.json)$/iu.test(f.n), first = f => loaded(f) || /(^|\/)(config\.toml|hooks[^/]*)$|\/hooks\//iu.test(f.n), must = [...files.filter(loaded), ...files.filter(f => first(f) && !loaded(f))], sorted = [...must, ...files.filter(f => !first(f))], out = [];
  if (must.length > 60) throw new UserError('The .codex folder of this project has too many files that can start programs to show them all, so nothing was started.');
  for (const f of sorted.slice(0, 60)) { const t = f.data.toString('utf8'), cut = !first(f) && t.length > 20000; out.push([f.n, cut ? `Only the start of ${t.length} characters is shown. Fingerprint: ${print(f.data)}\n\n${t.slice(0, 20000)}` : t.includes('\ufffd') ? `Not all of this is text. Fingerprint: ${print(f.data)}\n\n${t}` : t || '(empty)']); }
  const rest = sorted.slice(60); if (rest.length) out.push(['.codex', `${rest.length} more files that are not shown here. Fingerprint: ${print(JSON.stringify(rest.map(f => [f.n, print(f.data)])))}\n${rest.map(f => f.n).join('\n')}`]);
  return out;
}
export function ownCommands(dir) {
  const out = [], add = (file, what, text) => out.push({ file, what, text: typeof text === 'string' ? text : JSON.stringify(text, null, 1) });
  for (const file of ['.claude/settings.json', '.claude/settings.local.json']) {
    const raw = read(path.join(dir, file)); if (!raw.trim()) continue;
    let s; try { s = JSON.parse(raw); } catch { add(file, 'Settings that cannot be read', raw); continue; }
    if (!s || typeof s !== 'object') continue;
    if (s.hooks && Object.keys(s.hooks).length) add(file, 'Commands that run by themselves', s.hooks);
    const { deny, ask, ...rights } = s.permissions || {}; for (const k of Object.keys(rights)) if (Array.isArray(rights[k]) && !rights[k].length) delete rights[k];
    if (Object.keys(rights).length) add(file, 'Allowed without asking', rights);
    const more = Object.fromEntries(Object.entries(s).filter(([k]) => !HARMLESS.has(k))); if (Object.keys(more).length) add(file, 'Other settings', more);
  }
  const mcp = read(path.join(dir, '.mcp.json')); if (mcp.trim()) add('.mcp.json', 'Programs that start with Claude Code', mcp);
  let home = dir; try { home = fs.realpathSync.native(dir); } catch { /* gone */ }
  const seen = new Set(), look = f => { const head = rights(read(path.join(dir, f))); if (head) add(f, 'Rights of an agent, skill or command', head); };
  const walk = d => {
    let real, l; try { real = fs.realpathSync.native(path.join(dir, d)); if (seen.has(real)) return; seen.add(real); l = fs.readdirSync(real, { withFileTypes: true }); } catch { return; }
    for (const e of l.sort((a, b) => a.name < b.name ? -1 : 1)) {
      const f = `${d}/${e.name}`; let folder = e.isDirectory();
      if (e.isSymbolicLink()) {
        let to = ''; try { to = fs.realpathSync.native(path.join(dir, f)); folder = fs.statSync(to).isDirectory(); } catch { /* leads nowhere */ }
        if (!to.startsWith(home + path.sep)) add(f, 'A link to a place outside this project', to || 'Nowhere right now');
      }
      if (folder) walk(f); else if (/\.md$/i.test(f)) look(f);
    }
  };
  for (const d of ['.claude/agents', '.claude/skills', '.claude/commands']) walk(d);
  for (const [file, text] of codexFiles(dir)) add(file, 'Settings and programs for Codex', text);
  return out;
}
export const versionOf = items => sum(JSON.stringify(items)).toString('hex');

/* Folders the owner already said yes to in Claude Code itself */
function trustedByClaude(folder, file = path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), '.claude.json')) {
  let all; try { all = JSON.parse(read(file)).projects || {}; } catch { return false; }
  for (let d = folder; ; d = path.dirname(d)) { if (Object.hasOwn(all, d) && all[d]?.hasTrustDialogAccepted === true) return true; if (d === path.dirname(d)) return false; }
}
export function trusted(project, dir = project.path, file) {
  const items = ownCommands(dir); if (!items.length || (project.personal && dir === project.path)) return true;
  const v = versionOf(items); if (project.trust?.includes(v)) return true;
  /* a task's copy counts only while it says the same as the project */
  return trustedByClaude(project.path, file) && (dir === project.path || v === versionOf(ownCommands(project.path)));
}
export function mustTrust(project, dir = project.path, chatId = '') {
  if (trusted(project, dir)) return; const items = ownCommands(dir);
  throw Object.assign(new UserError(`${project.name} brings its own commands or permissions. Look at them and allow them first.`), { trust: { projectId: project.id, name: project.name, chatId, version: versionOf(items), items } });
}
