/* Two checks before anything happens: who may use the server, and what a project may run by itself. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SHARE_ENV, Worker } from 'node:worker_threads';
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
    /* on a full disk the owner still gets in; this ticket then lasts until BotMates is closed, or is written with the next one */
    try { this.save(); } catch (e) { console.error('Could not save who is signed in:', e.message); } return { ticket, page, view };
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
/* Every file in these folders, given as [folder, the name to show], under every name it can be reached by: what a file means depends on its name, so no name is left out because another was there first.
   Only a folder inside itself ends the way. Where links make too much of it, it is refused. via: the real places that lead to the file. strict: refuse what cannot be read, too. */
function filesIn(roots, what, strict) {
  const files = []; let bytes = 0, count = 0;
  const large = () => { throw new UserError(`The ${what} folder of this project is too large to check, so nothing was started. Make it smaller first.`); };
  const dark = (n, why) => { if (strict) throw new UserError(`${n} of this project cannot be read, so it was not checked and nothing was started. Make it readable or remove it first.`); files.push({ n, data: Buffer.from(why), via: [] }); };
  const walk = (d, name, chain) => {
    let real, l; try { real = fs.realpathSync.native(d); if (chain.includes(real)) return; l = fs.readdirSync(real, { withFileTypes: true }); } catch (e) { if (e.code !== 'ENOENT') dark(`${name}/`, 'This folder cannot be read'); return; }
    const via = [...chain, real];
    for (const e of l.sort((a, b) => a.name < b.name ? -1 : 1)) {
      const f = path.join(real, e.name), n = `${name}/${e.name}`, link = e.isSymbolicLink(); let to = f, s; if (++count > 2000) large();
      try { if (link) to = fs.realpathSync.native(f); s = fs.statSync(to); }
      catch (e) { if (link && ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(e.code)) files.push({ n, data: Buffer.from(`A link to nowhere right now: ${fs.readlinkSync(f)}`), via: [...via, f] }); else dark(n, 'This file cannot be read'); continue; }
      const from = link ? `A link to ${to}\n` : '';
      if (s.isDirectory()) { if (link) files.push({ n, data: Buffer.from(from), via: [...via, to] }); walk(to, n, via); continue; }
      if (!s.isFile()) { dark(n, `${from}Not a normal file`); continue; }
      if ((bytes += s.size) > 20e6) large();
      let data; try { data = fs.readFileSync(to); } catch { dark(n, 'This file cannot be read'); continue; }
      files.push({ n, data: Buffer.concat([Buffer.from(from), data]), via: [...via, to] });
    }
  };
  for (const [d, name] of roots) walk(d, name, []); return files;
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
/* A skill folder can be a whole plugin, with programs that start by themselves. What starts them, by its name or because the manifest says so, is shown whole. Which other files those run cannot be known, so the rest is named, and the fingerprint covers everything. */
const STARTS = ['.claude-plugin', 'hooks', 'monitors'], there = f => !!fs.lstatSync(f, { throwIfNoEntry: false });
/* What the manifest of a plugin declares: every text in it that is a place in the plugin, in whichever field, so a new field is not missed. What cannot be followed is said at the top. */
function declared(root) {
  const places = [], odd = [], top = fs.realpathSync.native(root);
  for (const n of ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json']) {
    if (!there(path.join(root, n))) continue; const all = new Set();
    try { JSON.parse(textOf(path.join(root, n)).replace(/^\uFEFF/, ''), (k, v) => { all.add(k); if (typeof v === 'string') all.add(v); return v; }); } catch { odd.push(`Look closely: ${n} is not valid JSON, so what it declares could not be followed.`); continue; }
    for (const t of all) {
      if (!t.trim() || t.includes('\0')) continue; const to = path.resolve(top, t.replace(/\$(\{CLAUDE_PLUGIN_ROOT\}|CLAUDE_PLUGIN_ROOT\b)/g, '.')), inside = p => p === top || p.startsWith(top + path.sep);
      if (!inside(to)) { if (/(^|[\\/])\.\.([\\/]|$)/.test(t) || there(to)) odd.push(`Look closely: ${t} in ${n} leads out of the plugin.`); continue; }
      if (/^~[\\/]/.test(t)) odd.push(`Look closely: ${t} in ${n} leads out of the plugin.`);
      let real; try { real = fs.realpathSync.native(to); } catch { try { if (there(to)) places.push(path.join(fs.realpathSync.native(path.dirname(to)), path.basename(to))); } catch { /* not a place */ } continue; }
      if (!inside(real)) odd.push(`Look closely: ${t} in ${n} leads out of the plugin.`); places.push(real);
    }
  }
  return { places, odd };
}
function pluginText(root, d) {
  const files = filesIn([[root, d]], d, true), short = f => f.n.slice(d.length + 1), { places: said, odd } = declared(root), places = new Set(said);
  for (const n of [...STARTS, ...fs.readdirSync(root).filter(n => /\.json$/i.test(n.normalize('NFKC')))]) try { places.add(fs.realpathSync.native(path.join(root, n))); } catch { /* not there, or a link to nowhere: its name is in the list */ }
  const must = files.filter(f => f.via.some(p => places.has(p))), rest = files.filter(f => !must.includes(f)), role = f => STARTS.includes(short(f).split('/')[0]) ? 0 : 1;
  if (must.length > 60 || must.reduce((n, f) => n + f.data.length, 0) > 1e6) throw new UserError(`The plugin in ${d} has too many files that can start programs to show them all, so nothing was started.`);
  return `${odd.map(o => o + '\n').join('')}Fingerprint of all ${files.length} files: ${print(JSON.stringify(files.map(f => [f.n, print(f.data)])))}\n${must.sort((a, b) => role(a) - role(b)).map(f => { const t = f.data.toString('utf8'); return `\n${short(f)}${t.includes('\ufffd') ? ' (not all of this is text)' : ''}\n${t}\n`; }).join('')}${rest.length ? `\n${rest.length} other files\nThese files were not checked. The plugin can run them.\n${rest.slice(0, 200).map(short).join('\n')}${rest.length > 200 ? `\nand ${rest.length - 200} more` : ''}` : ''}`;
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
  const plugin = d => add(d, 'A plugin with its own commands', pluginText(path.join(dir, d), d));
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
    if (there(path.join(real, '.claude-plugin'))) plugin(d);   /* also the skills folder itself: a link in it may lead back to it */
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

/* The same look, without holding up the server: server/checker.js. A look that ends without an answer is an error, so nothing starts on it. */
export const readCommands = (dir, most) => new Promise((ok, no) => {
  const w = new Worker(new URL('./checker.js', import.meta.url), { workerData: { dir, most }, env: SHARE_ENV });
  w.on('message', m => Array.isArray(m.items) ? ok(m.items) : no(m.forOwner ? new UserError(m.error) : new Error(m.error || 'The project could not be checked.')));
  w.on('error', no); w.on('exit', () => no(new Error('The project could not be checked, so nothing was started.')));
});

/* Folders the owner already said yes to in Claude Code itself */
function trustedByClaude(folder, file = path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), '.claude.json')) {
  let all; try { all = JSON.parse(read(file)).projects || {}; } catch { return false; }
  for (let d = folder; ; d = path.dirname(d)) { if (Object.hasOwn(all, d) && all[d]?.hasTrustDialogAccepted === true) return true; if (d === path.dirname(d)) return false; }
}
async function look(project, dir, file) {
  const items = await readCommands(dir); if (!items.length || (project.personal && dir === project.path)) return { yes: true, items };
  const v = versionOf(items); if (project.trust?.includes(v)) return { yes: true, items };
  /* a task's copy counts only while it says the same as the project */
  return { yes: trustedByClaude(project.path, file) && (dir === project.path || v === versionOf(ownPart(await readCommands(project.path)))), items };
}
export const trusted = async (project, dir = project.path, file) => (await look(project, dir, file)).yes;
/* Always await it. What was true before (the project is there, a task is free) has to be looked at again after it. */
export async function mustTrust(project, dir = project.path, chatId = '') {
  const { yes, items } = await look(project, dir); if (yes) return;
  throw Object.assign(new UserError(`${project.name} brings its own commands or permissions. Look at them and allow them first.`), { trust: { projectId: project.id, name: project.name, chatId, version: versionOf(items), items } });
}
