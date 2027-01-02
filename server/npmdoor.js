/* A door from the sandbox of a task to npm, and to nothing else. Without it a team that works alone cannot fetch a single package: the question waits for an owner who is not there, and the whole product stands still.
   It lets packages in and nothing out: only GET, only the address of a package or of one of its files, to npm's public registry alone, without a header or a question mark of the agent's own. So nothing can be published through it and nobody signs in; npm learns the names that are asked for, as it does from everybody.
   What a package brings with it, its scripts too, runs in the sandbox like everything else of the task. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const HOME = 'https://registry.npmjs.org', PART = '[a-zA-Z0-9~_-][a-zA-Z0-9._~-]{0,120}', NAME = `(?:@${PART}(?:/|%2[fF]))?${PART}`;
/* a package with all its versions, one version of it, or one file of it */
const WAYS = [new RegExp(`^/${NAME}$`), new RegExp(`^/${NAME}/[a-zA-Z0-9][a-zA-Z0-9.+-]{0,80}$`), new RegExp(`^/${NAME}/-/${PART}\\.tgz$`)];
export const leadsToNpm = url => typeof url === 'string' && url.length < 500 && !url.includes('..') && !/^\/-\//.test(url) && WAYS.some(w => w.test(url));
const SHORT = 'application/vnd.npm.install-v1+json';

/* Names that npm does not know are the one thing that could carry words out, to npm's own log. A team needs few of them; after so many the door stays shut for this task. A question counts before it goes out, so that many at once count too, and only what npm knows is given back. */
const MISSES = 90;

export class NpmDoor {
  constructor({ get = fetch, ms = 120000, most = 24, misses = MISSES } = {}) { Object.assign(this, { get, ms, most, misses }); this.busy = 0; this.line = []; this.keys = new Map(); }
  /* The address for npm_config_registry, with a word in it that only this task knows: another program of this computer, or another task, finds nothing here. may(): asked each time, because the owner can take the yes back. */
  async open(id, may = () => true) {
    if (!this.server) { this.server = http.createServer((q, s) => { this.pass(q, s).catch(() => s.destroy()); }); this.server.unref(); this.ready = new Promise((ok, no) => { this.server.once('error', no); this.server.listen(0, '127.0.0.1', ok); }); }
    await this.ready; this.shut(id); const key = randomBytes(24).toString('hex'); this.keys.set(key, { id, may, missed: 0 }); return `http://127.0.0.1:${this.server.address().port}/${key}/`;
  }
  shut(id) { for (const [k, v] of this.keys) if (v.id === id) this.keys.delete(k); }
  async pass(q, s) {
    const no = (c, t) => { s.writeHead(c, { 'content-type': 'application/json', connection: 'close' }); s.end(JSON.stringify({ error: t })); }, [, key, url] = /^\/([0-9a-f]{48})(\/.*)$/.exec(q.url) || [], who = this.keys.get(key);
    if (!who || !who.may()) return no(403, 'This door is for the tasks of BotMates whose owner allowed it.'); 
    if (q.method !== 'GET' && q.method !== 'HEAD') return no(403, 'BotMates lets packages in from npm, and sends nothing there.'); if (!leadsToNpm(url)) return no(403, 'BotMates fetches only packages from npm here.');
    if (who.missed >= this.misses) return no(403, 'Too many names that npm does not know. BotMates fetches nothing more for this task until it is opened again.'); if (this.line.length > 2000) return no(503, 'Too much at once.');
    if (this.busy >= this.most) await new Promise(r => this.line.push(r)); else this.busy++;
    /* the owner may have taken the yes back while this one stood in line */
    const go = this.keys.get(key) === who && who.may(); let owes = false; const back = () => { if (owes) who.missed--; owes = false; };
    const off = new AbortController(), late = setTimeout(() => off.abort(), this.ms); s.once('close', () => off.abort());
    try {
      if (!go) return no(403, 'This door is for the tasks of BotMates whose owner allowed it.'); if (who.missed >= this.misses) return no(403, 'Too many names that npm does not know.'); who.missed++; owes = true;
      const r = await this.get(HOME + url, { method: q.method, redirect: 'error', signal: off.signal, headers: { accept: String(q.headers.accept || '').includes(SHORT) ? `${SHORT}; q=1.0, application/json; q=0.8, */*` : '*/*' } }), head = { 'content-type': r.headers.get('content-type') || 'application/octet-stream' }; if (r.ok || r.status === 304) back();
      for (const k of ['etag', 'last-modified', 'cache-control']) if (r.headers.get(k)) head[k] = r.headers.get(k); s.writeHead(r.status, head); if (q.method === 'HEAD' || !r.body) return s.end(); await pipeline(Readable.fromWeb(r.body), s);
    } catch { if (!off.signal.aborted) back(); /* npm was not reached at all */ if (!s.headersSent) no(502, 'npm could not be reached.'); else s.destroy(); } finally { clearTimeout(late); const next = this.line.shift(); if (next) next(); else this.busy--; }
  }
  close() { this.keys.clear(); this.server?.closeAllConnections?.(); this.server?.close(); this.server = null; }
}

/* Who has a registry of their own, such as a company, keeps it: then nothing is changed, and the team asks as before. Every place where npm and pnpm look is read; a file that cannot be read counts as one. */
const PLAIN = /^["']?https?:\/\/registry\.(?:npmjs\.org|yarnpkg\.com)\/?["']?$/i;
/* An agent can write in the project: a pipe there must not hold BotMates up, and a link must not lead elsewhere. What is no plain file counts as a registry of the owner's own, so the door stays shut. */
function textIn(f, follow) { const fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0) | (follow ? 0 : fs.constants.O_NOFOLLOW || 0)); try { const s = fs.fstatSync(fd); if (!s.isFile() || s.size > 50e6) throw new Error('no plain file'); return fs.readFileSync(fd, 'utf8'); } finally { fs.closeSync(fd); } }
/* also the parts of a project with several packages, and what the lock file says about where a package came from */
function inside(dir) {
  const found = [], look = (d, deep) => { let all; try { all = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of all) { if (found.length > 400) return; if (e.isDirectory() && deep && e.name !== 'node_modules' && e.name !== '.git') look(path.join(d, e.name), deep - 1); else if (!e.isDirectory() && ['.npmrc', '.yarnrc', '.yarnrc.yml', 'pnpm-workspace.yaml'].includes(e.name)) found.push(path.join(d, e.name)); } }; look(dir, 4); return found;
}
const lockedElsewhere = dir => ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml'].some(f => { let t; try { t = textIn(path.join(dir, f)); } catch (e) { return e.code !== 'ENOENT'; } return [...t.matchAll(/(?:"resolved":\s*"|^\s+resolved\s+"|tarball:\s*)(https?:\/\/[^/"\s]+)/gm)].some(m => !PLAIN.test(m[1])); });
export function ownRegistry(dir, home = os.homedir(), env = process.env) {
  for (const [k, v] of Object.entries(env)) if (/^p?npm_config_(.*:)?registry$/i.test(k) && v && !PLAIN.test(v)) return true; if (lockedElsewhere(dir)) return true;
  const named = k => Object.entries(env).filter(([n, v]) => n.toLowerCase() === k && v).map(([, v]) => v), prefixes = [path.dirname(path.dirname(process.execPath)), '/usr/local', '/opt/homebrew', ...named('npm_config_prefix'), ...(env.APPDATA ? [path.join(env.APPDATA, 'npm')] : [])];
  const files = [...[dir, home].flatMap(d => ['.npmrc', '.yarnrc', '.yarnrc.yml', 'pnpm-workspace.yaml'].map(f => path.join(d, f))), ...named('npm_config_userconfig'), ...named('npm_config_globalconfig'), ...prefixes.map(p => path.join(p, 'etc', 'npmrc')), ...['.config/pnpm/rc', '.config/pnpm/config.yaml', 'Library/Preferences/pnpm/rc', 'Library/Preferences/pnpm/config.yaml', 'AppData/Local/pnpm/config/rc', 'AppData/Local/pnpm/config/config.yaml'].map(f => path.join(home, f))];
  return [...files, ...inside(dir)].some(f => { let t; try { t = textIn(f, !f.startsWith(dir + path.sep)); } catch (e) { return !['ENOENT', 'ENOTDIR'].includes(e.code); }
    return t.split(/\r?\n/).some(l => { if (/^\s*[#;]/.test(l)) return false; const m = /(?:^|[\s:"'])(?:npmRegistryServer|registry|registries)["']?\s*(?:[=:]|\s)\s*(.*)$/i.exec(l); return !!m && !PLAIN.test(m[1].trim()); }); });
}
/* A new one with each start, with a name nobody knew before: commands that still run from an earlier start could have put a link in its place. */
export function freshCache(beside) { for (const f of fs.readdirSync(beside)) if (/^\.npm-\w{6}$/.test(f)) fs.rmSync(path.join(beside, f), { recursive: true, force: true }); return fs.mkdtempSync(path.join(beside, '.npm-')); }
/* Each task has a cache of its own beside its copy, which goes with it: into a common one a task could put something for the next. The owner's own settings for npm may hold a key, so commands cannot read them, and npm is told not to look. */
export const doorEnv = (at, cache) => at ? { npm_config_registry: at, pnpm_config_registry: at, npm_config_cache: cache, npm_config_userconfig: os.devNull } : {};
/* An agent that also names npm's own address for the command gets it without that: the door is there, and the address itself stays shut. Any other address is a question as before. */
export const throughDoor = input => { const { allowed_domains: to, ...rest } = input || {}; return Array.isArray(to) && to.every(d => /^registry\.npmjs\.org(:443)?$/i.test(d)) ? rest : input; };
export const doorNote = at => at ? 'Packages: the owner lets this team fetch packages from npm. "npm install", "npm ci" and "npm view" work here in the sandbox without a question, through a door of BotMates that only fetches. Name no registry, no cache and no allowed_domains of your own. pnpm cannot open its store inside the sandbox: a new project takes npm. Programs such as a database, browsers and other addresses are not part of it. Look at a new package with mcp__app__packages first, and take it only when it is well known and needed.' : '';
