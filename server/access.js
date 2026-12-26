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
/* Proof that this server knows the key, without telling it. The Mac app asks for it before it sends the key. */
export const proves = (key, nonce) => createHmac('sha256', key).update(`botmates-hello:${nonce}`).digest('hex');
/* A browser that was signed in gets a ticket of its own, never the key: browsers send cookies to every port of this computer. Only its hash is kept. */
const DAYS = 90 * 86400000;
export class Tickets {
  constructor(dataDir) { this.file = path.join(dataDir, 'tickets.json'); try { this.all = JSON.parse(read(this.file)); } catch { this.all = []; } if (!Array.isArray(this.all)) this.all = []; }
  make(now = Date.now()) {
    const t = randomBytes(32).toString('hex'); this.all = [...this.all.filter(x => now - x.at < DAYS), { hash: sum(t).toString('hex'), at: now }].slice(-30);
    fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.new', JSON.stringify(this.all), { mode: 0o600 }); fs.renameSync(this.file + '.new', this.file); return t;
  }
  has(t, now = Date.now()) { if (!/^[0-9a-f]{64}$/.test(t || '')) return false; const h = sum(t).toString('hex'); return this.all.some(x => now - x.at < DAYS && sameKey(x.hash, h)); }
}
export function hasKey(req, key, port, tickets) {
  if (req.headers['x-botmates-key']) return sameKey(req.headers['x-botmates-key'], key);
  return tickets.has((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).find(c => c[0] === cookieName(port))?.[1]);
}

/* ---- trust ----
   A project's own settings can start programs without a question. Claude Code asks about this only in Terminal, so BotMates asks here. */
const HARMLESS = new Set(['$schema', 'model', 'outputStyle', 'language', 'permissions', 'hooks']);
/* What the top part of an agent, skill or command may say without a question. Anything else, or anything that cannot be read with certainty, is shown. */
const PLAIN = new Set(['name', 'title', 'description', 'model', 'color', 'tools', 'disallowedTools', 'disallowed-tools', 'skills', 'argument-hint', 'arguments', 'version', 'license', 'author', 'metadata', 'tags', 'category', 'homepage', 'compatibility', 'when_to_use', 'user-invocable', 'disable-model-invocation', 'effort', 'maxTurns', 'memory', 'background', 'paths']);
function rights(text) {
  if (!/^\uFEFF?\s*---/.test(text)) return '';
  const lines = text.replace(/^\uFEFF?\s*/, '').split(/\r\n|[\n\r\u0085\u2028\u2029]/), end = lines.findIndex((l, i) => i && /^\s*(---|\.\.\.)/.test(l)), head = lines.slice(0, end < 0 ? 40 : end).join('\n');
  if (end < 0 || lines[0].trim() !== '---') return head;
  let begun = false;
  for (const l of lines.slice(1, end)) {
    if (!l.trim() || /^#/.test(l)) continue;
    if (/^[ \t]/.test(l) || /^- /.test(l)) { if (begun) continue; return head; }
    const key = l.match(/^([A-Za-z][\w-]*):(\s|$)/)?.[1]; if (!key || !PLAIN.has(key)) return head; begun = true;
  }
  return '';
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
