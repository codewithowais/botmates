/* Two checks before anything happens: who may use the server, and what a project may run by itself. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { UserError, textOf } from './store.js';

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
/* The project and the folders above it, up to the topmost that has a .git, whatever is in it: one that is not a real repository must not end the search early. Agents look there too. */
function upward(dir) {
  const above = [], home = os.homedir(); let found = 1;
  for (let d = dir; d !== home && d !== path.dirname(d); d = path.dirname(d)) { above.push(d); if (fs.lstatSync(path.join(d, '.git'), { throwIfNoEntry: false })) found = above.length; }
  return above.length ? above.slice(0, found) : [dir];
}
const print = d => createHash('sha256').update(d).digest('hex');
/* Every file in these folders, as [folder, the name to show]. */
function filesIn(roots, what) {
  const files = [], seen = new Set(); let bytes = 0;
  const large = () => { throw new UserError(`The ${what} folder of this project is too large to check, so nothing was started. Make it smaller first.`); };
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
  for (const [d, name] of roots) { seen.clear(); walk(d, name); } return files;   /* each on its own: what a file means depends on the name it is reached by */
}
/* Codex reads .codex folders from the project up to the top. They can start programs, so every file in them is shown. */
function codexFiles(dir) {
  const files = filesIn(upward(dir).map((d, i) => [path.join(d, '.codex'), `${'../'.repeat(i)}.codex`]), '.codex');
  /* What starts programs comes first and whole. Of the rest much is cut on the screen, but a change anywhere asks again. */
  const loaded = f => /^(\.\.\/)*\.codex\/(config\.toml|hooks\.json)$/iu.test(f.n), first = f => loaded(f) || /(^|\/)(config\.toml|hooks[^/]*)$|\/hooks\//iu.test(f.n), must = [...files.filter(loaded), ...files.filter(f => first(f) && !loaded(f))], sorted = [...must, ...files.filter(f => !first(f))], out = [];
  if (must.length > 60) throw new UserError('The .codex folder of this project has too many files that can start programs to show them all, so nothing was started.');
  for (const f of sorted.slice(0, 60)) { const t = f.data.toString('utf8'), cut = !first(f) && t.length > 20000; out.push([f.n, cut ? `Only the start of ${t.length} characters is shown. Fingerprint: ${print(f.data)}\n\n${t.slice(0, 20000)}` : t.includes('\ufffd') ? `Not all of this is text. Fingerprint: ${print(f.data)}\n\n${t}` : t || '(empty)']); }
  const rest = sorted.slice(60); if (rest.length) out.push(['.codex', `${rest.length} more files that are not shown here. Fingerprint: ${print(JSON.stringify(rest.map(f => [f.n, print(f.data)])))}\n${rest.map(f => f.n).join('\n')}`]);
  return out;
}
/* A file of the project that Claude Code would read. What is there but cannot be read is said, never taken as harmless. */
function told(f) {
  const text = textOf(f); if (text !== null) return { text };
  try { const s = fs.statSync(f); if (s.isFile() && s.size > 5e6) throw new UserError(`${path.basename(f)} of this project is too large to check, so nothing was started. Make it smaller first.`); return { odd: s.isFile() ? 'This file cannot be read' : 'Not a normal file' }; }
  catch (e) { if (e instanceof UserError) throw e; return ['ENOENT', 'ENOTDIR'].includes(e.code) ? { text: '' } : { odd: 'This file cannot be read' }; }
}
const missing = e => ['ENOENT', 'ENOTDIR'].includes(e.code), DARK = 'This folder cannot be read, so what is in it was not checked';
/* Skills in a folder further down begin to count when an agent opens a file there. Claude Code leaves out what Git ignores, but the project writes those rules, so nothing is skipped for them:
   packages only come last. Links are followed, each place once. */
const MOST = 20000;
function further(dir, most = MOST) {
  const out = [], dark = [], queue = [], last = [], seen = new Set(); let count = 0;
  const visit = ([at, real]) => {
    if (seen.has(real)) return; seen.add(real); count++; let l; try { l = fs.readdirSync(real, { withFileTypes: true }); } catch (e) { if (!missing(e)) dark.push(at); return; }
    for (const e of l) {
      const linked = e.isSymbolicLink(); if (e.name === '.git' || !linked && !e.isDirectory()) continue; const f = at ? `${at}/${e.name}` : e.name; let to = path.join(real, e.name);
      if (linked) try { to = fs.realpathSync.native(to); if (!fs.statSync(to).isDirectory()) continue; } catch (e) { if (!missing(e) && e.code !== 'ELOOP') dark.push(f); continue; }
      if (at && e.name.toLowerCase() === '.claude') out.push(f); (e.name === 'node_modules' ? last : queue).push([f, to]);
    }
  };
  try { queue.push(['', fs.realpathSync.native(dir)]); } catch { return { out, dark, more: false }; }
  for (let i = 0, j = 0; ; ) { const next = i < queue.length ? queue[i++] : last[j++]; if (!next) break; if (count >= most) return { out: out.sort(), dark: dark.sort(), more: true }; visit(next); }
  return { out: out.sort(), dark: dark.sort(), more: false };
}
/* A skill folder can be a whole plugin, with programs that start by themselves. Shown whole is what Claude Code loads by its name, and every file that is named in one of those. The rest is counted and belongs to the fingerprint. */
const LOADED = /^((\.claude-plugin|hooks|monitors)\/[^/]*|[^/]*\.json)$/;
function pluginText(files, d) {
  const key = n => path.posix.normalize(n.normalize('NFC').toLowerCase()).replace(/^\/+|\/+$/g, ''), must = new Set(files.filter(f => LOADED.test(key(f.n)))), queue = [...must];
  /* the words in a file: a name can be written in codes there, so JSON is read as JSON */
  const words = t => { const out = [t]; try { JSON.parse(t, (k, v) => { out.push(k); if (typeof v === 'string') out.push(v); return v; }); } catch { /* as it is written */ } return new Set(out.flatMap(w => [w, ...w.split(/[\s"'`=;,()<>|&]+/)]).map(w => key(w.replace(/\$\{?\w+\}?/g, '.').replaceAll('\\', '/')))); };
  for (const f of queue) { const said = words(f.data.toString('utf8')); for (const o of files) { if (must.has(o)) continue; const parts = key(o.n).split('/'); if (parts.some((_, i) => said.has(parts.slice(0, i + 1).join('/')))) { must.add(o); queue.push(o); } } }
  const size = [...must].reduce((n, f) => n + f.data.length, 0), rest = files.length - must.size;
  if (must.size > 60 || size > 1e6) throw new UserError(`The plugin in ${d} has too many files that can start programs to show them all, so nothing was started.`);
  return `Fingerprint of all ${files.length} files: ${print(JSON.stringify(files.map(f => [f.n, print(f.data)])))}\n${rest ? `${rest} other files are not shown, because nothing shown here names them. A change in them asks again.\n` : ''}${[...must].sort((a, b) => LOADED.test(key(b.n)) - LOADED.test(key(a.n))).map(f => { const t = f.data.toString('utf8'); return `\n${f.n}${t.includes('\ufffd') ? ' (not all of this is text)' : ''}\n${t}\n`; }).join('')}`;
}
export function ownCommands(dir, most) {
  const out = [], add = (file, what, text) => out.push({ file, what, text: typeof text === 'string' ? text : JSON.stringify(text, null, 1) }), above = upward(dir), up = i => '../'.repeat(i);
  /* the owner's own settings of a repository are read from its top as well */
  for (const file of ['.claude/settings.json', '.claude/settings.local.json', ...above.slice(1).map((_, i) => `${up(i + 1)}.claude/settings.local.json`)]) {
    const { text: raw, odd } = told(path.join(dir, file)); if (odd) { add(file, 'Settings that cannot be read', odd); continue; } if (!raw.trim()) continue;
    let s; try { s = JSON.parse(raw); } catch { add(file, 'Settings that cannot be read', raw); continue; }
    if (!s || typeof s !== 'object') continue;
    if (s.hooks && Object.keys(s.hooks).length) add(file, 'Commands that run by themselves', s.hooks);
    const { deny, ask, ...rights } = s.permissions || {}; for (const k of Object.keys(rights)) if (Array.isArray(rights[k]) && !rights[k].length) delete rights[k];
    if (Object.keys(rights).length) add(file, 'Allowed without asking', rights);
    const more = Object.fromEntries(Object.entries(s).filter(([k]) => !HARMLESS.has(k))); if (Object.keys(more).length) add(file, 'Other settings', more);
  }
  /* Claude Code takes these from every folder above, also outside the repository. The one in the owner's home is the owner's own. */
  for (let d = dir, i = 0; !i || d !== os.homedir(); d = path.dirname(d), i++) { const mcp = told(path.join(d, '.mcp.json')); if (mcp.odd || mcp.text.trim()) add(`${up(i)}.mcp.json`, 'Programs that start with Claude Code', mcp.odd || mcp.text); if (d === path.dirname(d)) break; }
  let home = dir; try { home = fs.realpathSync.native(dir); } catch { /* gone */ }
  const seen = new Set(), look = f => { const { text, odd } = told(path.join(dir, f)), head = odd || rights(text); if (head) add(f, 'Rights of an agent, skill or command', head); };
  const plugin = d => add(d, 'A plugin with its own commands', pluginText(filesIn([[path.join(dir, d), d]], d).map(f => ({ n: f.n.slice(d.length + 1), data: f.data })), d));
  const walk = d => {
    let real, l; try { real = fs.realpathSync.native(path.join(dir, d)); if (seen.has(real)) return; seen.add(real); l = fs.readdirSync(real, { withFileTypes: true }); } catch (e) { if (!missing(e) && e.code !== 'ELOOP') add(d, 'Not everything was checked', DARK); return; }
    for (const e of l.sort((a, b) => a.name < b.name ? -1 : 1)) {
      const f = `${d}/${e.name}`; let folder = e.isDirectory();
      if (e.isSymbolicLink()) {
        let to = ''; try { to = fs.realpathSync.native(path.join(dir, f)); folder = fs.statSync(to).isDirectory(); } catch { /* leads nowhere */ }
        if (to !== home && !to.startsWith(home + path.sep)) add(f, 'A link to a place outside this project', to || 'Nowhere right now');
      }
      if (folder) walk(f); else if (/\.md$/i.test(f)) look(f);
    }
  };
  for (let i = 0; i < above.length; i++) for (const d of ['agents', 'skills', 'commands']) walk(`${up(i)}.claude/${d}`);
  /* looked for apart from the walk above, which goes to each place once, by whichever name comes first */
  const places = new Set(), plugins = d => {
    let real, l; try { real = fs.realpathSync.native(path.join(dir, d)); if (places.has(real)) return; places.add(real); l = fs.readdirSync(real, { withFileTypes: true }); } catch { return; }
    if (l.some(e => e.name.toLowerCase() === '.claude-plugin')) plugin(d);   /* also the skills folder itself: a link in it may lead back to it */
    for (const e of l.sort((a, b) => a.name < b.name ? -1 : 1)) if (e.isDirectory() || e.isSymbolicLink()) plugins(`${d}/${e.name}`);
  };
  plugins('.claude/skills');
  const deep = further(dir, most); for (const d of deep.out) for (const k of ['skills', 'commands']) walk(`${d}/${k}`);
  for (const d of deep.dark) add(d, 'Not everything was checked', DARK);
  if (deep.more) add('.', 'Not everything was checked', `This project has more than ${(most || MOST).toLocaleString('en')} folders. Skills in the others are not shown here.`);
  for (const [file, text] of codexFiles(dir)) add(file, 'Settings and programs for Codex', text);
  return out;
}
/* A task works in a copy of the project alone, without the folders above it. */
export const ownPart = items => items.filter(i => !i.file.startsWith('../'));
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
  return trustedByClaude(project.path, file) && (dir === project.path || v === versionOf(ownPart(ownCommands(project.path))));
}
export function mustTrust(project, dir = project.path, chatId = '') {
  if (trusted(project, dir)) return; const items = ownCommands(dir);
  throw Object.assign(new UserError(`${project.name} brings its own commands or permissions. Look at them and allow them first.`), { trust: { projectId: project.id, name: project.name, chatId, version: versionOf(items), items } });
}
