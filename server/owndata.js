/* An app that is only being tried should not write into the owner's real data. Most apps find their data through a few settings of the system: the home folder,
   the folders for settings and app data, and the one for temporary files. Here those point to an empty place that belongs to the task.
   What an app reaches in another way (a database on a server, a full path, a link) cannot be separated like that. It is found where possible, and shown to the owner. Nothing is guessed or changed. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, clearAfter, discard, ownerless, pin } from './platform.js';

/* Tools keep whole installations below the home folder. They are looked for at their old place, or the app would not start. */
const TOOLS = { NVM_DIR: '.nvm', VOLTA_HOME: '.volta', FNM_DIR: '.fnm', ASDF_DATA_DIR: '.asdf', MISE_DATA_DIR: '.local/share/mise', PYENV_ROOT: '.pyenv', RBENV_ROOT: '.rbenv', RUSTUP_HOME: '.rustup', CARGO_HOME: '.cargo', GOPATH: 'go', BUN_INSTALL: '.bun', COREPACK_HOME: '.cache/node/corepack', NPM_CONFIG_CACHE: '.npm', NPM_CONFIG_USERCONFIG: '.npmrc' };
/* The settings for a tried app. env: what it would get otherwise; root: its home folder; tmp: its folder for temporary files. */
export function ownEnv(env, root, tmp, { platform = process.platform, home = os.homedir(), there = fs.existsSync } = {}) {
  const win = platform === 'win32', p = win ? path.win32 : path.posix, set = { HOME: root, TMPDIR: tmp, XDG_CONFIG_HOME: p.join(root, '.config'), XDG_DATA_HOME: p.join(root, '.local', 'share'), XDG_STATE_HOME: p.join(root, '.local', 'state'), XDG_CACHE_HOME: p.join(root, '.cache') };
  if (win) Object.assign(set, { USERPROFILE: root, HOMEDRIVE: p.parse(root).root.replace(/\\$/, ''), HOMEPATH: root.slice(p.parse(root).root.length - 1), APPDATA: p.join(root, 'AppData', 'Roaming'), LOCALAPPDATA: p.join(root, 'AppData', 'Local'), TEMP: tmp, TMP: tmp });
  if (platform === 'darwin') set.MAC_CHROMIUM_TMPDIR = tmp;   /* a browser that the app opens does not look at TMPDIR there */
  /* Windows does not care about big and small letters in a name, but a copy of its settings does: "Temp" would stay beside "TEMP". */
  const same = k => win ? k.toUpperCase() : k, names = new Set(Object.keys(set)), out = Object.fromEntries(Object.entries(env).filter(([k]) => !names.has(same(k)))), has = new Set(Object.keys(out).map(k => k.toUpperCase()));
  for (const [k, at] of Object.entries(TOOLS)) { const f = p.join(home, ...at.split('/')); if (!has.has(k) && there(f)) out[k] = f; }
  return { ...out, ...set };
}
/* Makes the place, new and empty each time. An old one that Windows still holds is left, and goes with the task. */
export function makePlace(area) {
  fs.mkdirSync(area, { recursive: true }); for (const d of fs.readdirSync(area)) try { fs.rmSync(path.join(area, d), { recursive: true, force: true, maxRetries: 2 }); } catch { /* still in use */ }
  const root = fs.mkdtempSync(path.join(area, 'home-')); for (const d of ['.config', '.local/share', '.local/state', '.cache', ...(process.platform === 'darwin' ? ['Library/Application Support', 'Library/Caches', 'Library/Preferences'] : process.platform === 'win32' ? ['AppData/Roaming', 'AppData/Local'] : [])]) fs.mkdirSync(path.join(root, d), { recursive: true });
  /* Windows has no helper that tidies when BotMates was killed, so there the folder carries the number of BotMates, and the next app that is tried takes the old ones away. */
  if (WIN) for (const d of ownerless(os.tmpdir(), 'bm')) discard(pin(d));
  /* Not beside it: the path to a task's copy is long, and programs talk through files here whose path may have only about 100 letters. */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), WIN ? `bm-${process.pid}-` : 'bm-')), held = pin(tmp), cleared = clearAfter(tmp); /* the profile of a browser that the app opens lies here too */ return { root, tmp, clean: () => { try { if (discard(held)) cleared(); } catch { /* the system tidies this folder too */ } } };
}

const FILES = ['.env', '.env.local', '.env.development', '.env.development.local', '.env.production', '.env.production.local'];
const KIND = { postgres: 'PostgreSQL', postgresql: 'PostgreSQL', mysql: 'MySQL', mysql2: 'MySQL', mariadb: 'MariaDB', mongodb: 'MongoDB', 'mongodb+srv': 'MongoDB', redis: 'Redis', rediss: 'Redis', amqp: 'a message queue', amqps: 'a message queue', sqlserver: 'SQL Server', mssql: 'SQL Server', libsql: 'libSQL' };
const DATA = /(^|_)(DATABASE|DB|SQLITE|MYSQL|POSTGRES|PG|MONGO|MONGODB|REDIS|SUPABASE|FIREBASE|STORAGE|S3|BUCKET|QUEUE|DATA)(_|[A-Z]*$)/, PLACE = /(PATH|FILE|DIR|FOLDER|DIRECTORY)$/;
const SECRET = /PASS|PWD|SECRET|TOKEN|KEY|CREDENTIAL|AUTH/, HOST = /^(?:[\w.-]+|\[[\da-f:.]+\])(?::\d+)?(?:,(?:[\w.-]+|\[[\da-f:.]+\])(?::\d+)?)*$/i;
/* Says where a value leads, without names of users, passwords or keys. Empty: nothing the owner has to know. */
export function whereTo(name, value, dir, { platform = process.platform } = {}) {
  name = name.toUpperCase(); const p = platform === 'win32' ? path.win32 : path.posix, v = String(value || '').trim(), scheme = v.match(/^(?:jdbc:)?([a-z][a-z0-9+]*):\/\//i)?.[1].toLowerCase();
  /* A name that sounds like a password: nothing of its value is ever shown, only what kind of place it is, when that is certain. */
  if (SECRET.test(name)) return KIND[scheme] ? `${KIND[scheme]}, address not shown` : p.isAbsolute(v) && PLACE.test(name) ? 'a folder or file, address not shown' : '';
  if (scheme && scheme !== 'file') {
    if (!KIND[scheme] && !(/^(https?|wss?)$/.test(scheme) && DATA.test(name))) return '';
    /* An address is shown only when it is certain that it is one. With a second @ it could be a part of a password. */
    const m = v.replace(/^(?:jdbc:)?[a-z][a-z0-9+]*:\/\//i, '').match(/^(?:[^@/?#\s]*@)?([^@/?#;\s]+)(?:[/?#;](.*))?$/s); return `${KIND[scheme] || 'a server'}${m && HOST.test(m[1]) && !m[2]?.includes('@') ? ` on ${m[1]}` : ''}`;
  }
  const file = v.replace(/^(file|sqlite3?):(\/\/)?/i, '').split('?')[0];
  if (p.isAbsolute(file) && file.length > 1 && (scheme === 'file' || /^(file|sqlite)/i.test(v) || PLACE.test(name) || DATA.test(name))) return file === dir || file.startsWith(dir + p.sep) ? '' : `the folder or file ${file}`;
  if (DATA.test(name) && /(HOST|HOSTNAME|SERVER|ADDRESS|ENDPOINT|BUCKET)$/.test(name) && v.length < 200 && HOST.test(v)) return /BUCKET$/.test(name) ? `the storage ${v}` : `a server on ${v}`;
  return '';
}
/* The beginning of a normal file. A pipe or a device with this name would never end, and a very large file is not needed whole. */
export function readStart(file, max = 200000) {
  let fd; try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0)); if (!fs.fstatSync(fd).isFile()) return '';
    const b = Buffer.alloc(max); let n = 0, got; while (n < max && (got = fs.readSync(fd, b, n, max - n, n)) > 0) n += got; return b.toString('utf8', 0, n);
  } catch { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
const lines = text => [...text.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\r\n]*))/gm)].map(m => [m[1], m[2] ?? m[3] ?? m[4].replace(/(^|\s)#.*$/, '').trim()]);
/* The names of the settings in a file, and never what they are. bare: only those that have no value there. */
export const namesIn = (file, bare = false) => [...new Set(lines(readStart(file)).filter(([, v]) => !bare || !v).map(([k]) => k))];
export { FILES as SETTINGS };
/* What a tried app would still share with the real one */
export function shared(dir, env = {}, opt = {}) {
  const out = [], add = (from, name, value) => { const to = whereTo(name, value, dir, opt); if (to && !out.some(x => x.name === name && x.to === to)) out.push({ from, name, to }); };
  for (const f of FILES) for (const [k, v] of lines(readStart(path.join(dir, f)))) add(f, k, v);
  for (const [k, v] of Object.entries(env)) if (DATA.test(k.toUpperCase()) || KIND[String(v).split(':')[0]]) add('', k, v);
  /* a link in the copy still leads to the real folder */
  const look = (at, deep) => { let all; try { all = fs.readdirSync(at, { withFileTypes: true }); } catch { return; } for (const d of all.slice(0, 500)) { if (['node_modules', '.git', '.venv', 'venv', 'vendor'].includes(d.name)) continue; const f = path.join(at, d.name); if (d.isSymbolicLink()) try { const to = fs.realpathSync.native(f), root = fs.realpathSync.native(dir); if (to !== root && !to.startsWith(root + path.sep)) out.push({ from: '', name: path.relative(dir, f), to: `a link to ${to}` }); } catch { /* it leads nowhere */ } else if (deep && d.isDirectory()) look(f, deep - 1); } };
  look(dir, 1); return out.slice(0, 12);
}
