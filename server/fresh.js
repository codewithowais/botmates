/* Does this project start somewhere else than on this computer? Only agents have said so until now. Here BotMates looks itself, without any AI: it makes a copy with exactly the files that Git would give to somebody else, and does in it
   what a new computer does, one after the other: install, build, run the tests when the owner wants it, start, and see whether an address answers. The first thing that fails ends it, and is said in plain words.
   The copy has no .env, no installed packages and no database file of the owner. The commands get an empty home folder, as in "Try it" (owndata.js), and of the settings of this computer only those that every program needs.
   Nothing here commits, and no value of an .env is ever shown or stored: only the names of its settings are compared. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { MAC, WIN, clearAfter, git as program, ownerless } from './platform.js';
import { UserError } from './store.js';
import { Previews, guess, lastWords, launch, pageIn, portWords, unpaint } from './preview.js';
import { SETTINGS, makePlace, namesIn, ownEnv, shared } from './owndata.js';
import { mustTrust } from './access.js';
import { plainName, skipOf, tooFull } from './tasks.js';
import { alone, line, start } from './pulls.js';
import { childEnv } from './shell.js';
import { SELF, startsOf } from './journey.js';

const STEPS = ['copy', 'install', 'build', 'test', 'start'], MINUTE = 60000, EXAMPLE = /(^|\/)\.?env\.(example|sample|template|dist)$/i;
const sum = s => createHash('sha256').update(s).digest('hex'), look = f => fs.lstatSync(f, { throwIfNoEntry: false }), there = (...f) => !!look(path.join(...f));
/* What this computer could not do says nothing about the project. */
const UNSURE = new Set(['net', 'disk', 'port', 'late', 'odd', 'changed', 'moved']);
const fault = (why, more = {}) => { throw Object.assign(new Error(why), { fault: { why, ...more } }); };

/* ---- what the commands get ---- */
/* A setting that stands in the shell of the owner would hide that it is missing for everybody else. So only what is known to belong to the system goes along, and how this computer reaches the internet. */
const USUAL = /^(PATH|PATHEXT|SHELL|USER|LOGNAME|USERNAME|LANG|LANGUAGE|LC_\w+|TERM|TZ|TMPDIR|DISPLAY|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|OS|PROGRAMFILES(\(X86\))?|PROGRAMW6432|COMMONPROGRAMFILES(\(X86\))?|PROGRAMDATA|PUBLIC|ALLUSERSPROFILE|NUMBER_OF_PROCESSORS|PROCESSOR_\w+|(HTTPS?|NO|ALL)_PROXY|SSL_CERT_(FILE|DIR)|NODE_EXTRA_CA_CERTS|NPM_CONFIG_(REGISTRY|CACHE|USERCONFIG|CAFILE|PROXY|HTTPS_PROXY)|JAVA_HOME|ANDROID_HOME|DOCKER_HOST|(NVM|FNM|ASDF_DATA|MISE_DATA)_DIR|VOLTA_HOME|PYENV_ROOT|RBENV_ROOT|RUSTUP_HOME|CARGO_HOME|GOPATH|BUN_INSTALL|COREPACK_HOME)$/i;
export function newEnv(env) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => USUAL.test(k)));
  /* BotMates itself may have been started by npm, which puts the programs of its own packages in front */
  for (const k of Object.keys(out)) if (/^path$/i.test(k)) out[k] = out[k].split(path.delimiter).filter(d => !/[\\/]node_modules[\\/]\.bin[\\/]?$/.test(d)).join(path.delimiter);
  return { ...out, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false', BROWSER: 'none', FORCE_COLOR: '0' };
}

/* ---- which commands ---- */
/* The one reader of package.json: what is suggested, what the owner reads and what is compared later comes from here. null: there is none. What cannot be read for certain is refused, because then nobody could say what the commands run. */
export function packOf(dir) {
  const f = path.join(dir, 'package.json'); if (!look(f)) return null; let fd;
  try {
    if (!look(f).isFile()) throw new Error('not a file'); fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0)); if (!fs.fstatSync(fd).isFile()) throw new Error('not a file');
    const p = JSON.parse(fs.readFileSync(fd, 'utf8').replace(/^\uFEFF/, '')), group = v => !!v && typeof v === 'object' && !Array.isArray(v); if (!group(p) || p.scripts !== undefined && (!group(p.scripts) || Object.values(p.scripts).some(v => typeof v !== 'string'))) throw new Error('not a package'); return p;
  } catch { throw new UserError('The package.json of this project cannot be read, or it is a link. So BotMates cannot say what its commands run, and nothing is started.'); } finally { if (fd !== undefined) fs.closeSync(fd); }
}
const LOCKS = [['pnpm-lock.yaml', 'pnpm', 'pnpm install --frozen-lockfile'], ['yarn.lock', 'yarn', 'yarn install --frozen-lockfile'], ['bun.lock', 'bun', 'bun install --frozen-lockfile'], ['bun.lockb', 'bun', 'bun install --frozen-lockfile'], ['package-lock.json', 'npm', 'npm ci'], ['npm-shrinkwrap.json', 'npm', 'npm ci']];
/* only for words about what went wrong: a build may have written anything there */
const safe = dir => { try { return packOf(dir); } catch { return null; } };
const needsOf = p => ['dependencies', 'devDependencies', 'optionalDependencies'].flatMap(k => Object.keys(p?.[k] || {}));
/* Only for Node it is clear what to do. For everything else the owner writes the commands. */
export function commandsFor(dir, tried = '', pack = packOf(dir)) {
  const none = { install: '', build: '', test: '', start: guess(dir) || tried, lock: '', known: !!guess(dir) || !!pageIn(dir) }; if (!pack) return none;
  const lock = LOCKS.find(([f]) => there(dir, f)), s = pack.scripts || {}, pm = lock?.[1] || /^(npm|pnpm|yarn|bun)@/.exec(pack.packageManager || '')?.[1] || 'npm', has = n => typeof s[n] === 'string' && !!s[n].trim(), run = n => `${pm} run ${n}`;
  const install = lock ? pm === 'yarn' && (there(dir, '.yarnrc.yml') || /^yarn@[2-9]/.test(pack.packageManager || '')) ? 'yarn install --immutable' : lock[2] : needsOf(pack).length || pack.workspaces ? `${pm} install` : '';
  const go = ['start', 'serve', 'preview', 'dev'].find(has); return { install, build: has('build') ? run('build') : '', test: has('test') && !/no test specified/.test(s.test) ? run('test') : '', start: go ? run(go) : tried || (there(dir, 'server.js') ? 'npm start' : ''), lock: lock?.[0] || '', known: true };
}
/* What the owner has read in the window is what runs: the same scripts, letter by letter. Compared when the button is pressed, and again in the copy, because the project can change in between. */
const readAs = pack => sum(JSON.stringify(pack && Object.entries(pack.scripts || {})));
/* the window was about this folder and this command for the tests, too */
const seenAs = (dir, pack, test) => `${readAs(pack)}.${sum(`${dir}\0${test}`)}`;
const command = v => { v = String(v ?? '').trim(); if (v.length > 500 || /[\r\n\0]/.test(v)) throw new UserError('Write the command in one line.'); return v; };

/* ---- the files that Git would give to somebody else ---- */
/* Like the owner's own Git would see them, with the files that are not committed yet. Without hooks, and nothing is written into the project.
   A .gitattributes can name a filter, and the settings of the project can say which program that is, also in a file they include. To see whether a file is changed Git would start it. So every filter that is set anywhere gets no program here; its name can hold any sign, and that is safe only in these variables.
   A file that such a filter keeps in another form, for example with Git LFS, may then be named as not committed. That is only a line on the card. */
async function harmless(dir, env) {
  const r = await start(program(), [...CALM, 'config', '--includes', '--name-only', '-z', '--get-regexp', '^filter\\.'], { cwd: dir, env: alone(env) }); if (![0, 1].includes(r.code)) throw new UserError(`Git could not read this project: ${line(r.err, 300)}`);
  /* a name that is no text would change on its way through here, and the real one would keep its program */
  if (!Buffer.from(r.out).equals(r.raw)) throw new UserError('The Git settings of this project name a filter that cannot be read as text, so BotMates does not look at it. Take it out of the settings first.');
  const names = new Set(parts(r.out).map(k => k.slice(0, k.lastIndexOf('.')))), set = [...names].flatMap(n => [[`${n}.clean`, ''], [`${n}.smudge`, ''], [`${n}.process`, ''], [`${n}.required`, 'false']]);
  if (!set.length) return {}; set.push(['botmates.calm', 'yes']); const off = { GIT_CONFIG_COUNT: String(set.length), ...Object.fromEntries(set.flatMap(([k, v], i) => [[`GIT_CONFIG_KEY_${i}`, k], [`GIT_CONFIG_VALUE_${i}`, v]])) };
  /* a Git from before 2.31 does not know these variables, and would start the filters without a word */
  if ((await start(program(), [...CALM, 'config', '--get', 'botmates.calm'], { cwd: dir, env: alone(off) })).out.trim() !== 'yes') throw new UserError('This Git is too old for this project. Get a newer one from git-scm.com/downloads, install it, and try again.'); return off;
}
const CALM = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'submodule.recurse=false', 'core.quotePath=false'].flatMap(x => ['-c', x]), parts = t => t.split('\0').filter(Boolean);
export async function listing(dir) {
  const g = (args, env) => start(program(), [...CALM, ...args], { cwd: dir, env: alone({ GIT_OPTIONAL_LOCKS: '0', ...env }) }), no = r => { if (r.code) throw new UserError(`Git could not read this project: ${line(r.err, 300)}`); return r.out; };
  const at = await g(['rev-parse', '--show-prefix']), out = new Set(), inner = [], take = list => { for (const f of list) if (f.endsWith('/')) inner.push(f.slice(0, -1)); else out.add(f); };
  if (at.code === 'ENOENT') throw new UserError('BotMates needs Git for this, and it is not on this computer yet. Get it from git-scm.com/downloads, install it, and try again.');
  if (!at.code) {
    const off = await harmless(dir); take(parts(no(await g(['ls-files', '-z', '-c', '-o', '--exclude-standard'], off)))); const up = at.out.replace(/\r?\n$/, ''), rows = parts(no(await g(['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=all', '--', '.'], off)));
    return { files: [...out].sort(), inner, git: true, part: !!up, loose: rows.map(r => r.slice(3)).map(f => f.startsWith(up) ? f.slice(up.length) : f) };
  }
  if (there(dir, '.git')) no(at);
  /* no Git at all: a Git folder for this moment, outside of the project, with the usual rules */
  const room = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-git-')), env = { GIT_DIR: path.join(room, 'g'), GIT_WORK_TREE: dir };
  try { no(await start(program(), [...CALM, 'init', '-q', '--template='], { cwd: room, env: alone({ GIT_DIR: env.GIT_DIR }) })); fs.mkdirSync(path.join(env.GIT_DIR, 'info'), { recursive: true }); fs.writeFileSync(path.join(env.GIT_DIR, 'info', 'exclude'), skipOf(dir).join('\n') + '\n'); take(parts(no(await g(['ls-files', '-z', '-o', '--exclude-standard'], env)))); return { files: [...out].sort(), inner, git: false, part: false, loose: [] }; }
  finally { fs.rmSync(room, { recursive: true, force: true }); }
}
/* What lies behind a name. A link that leads out of the project leads nowhere on a new computer, and here it would lead to the owner's real files. */
function kindOf(dir, f) {
  const up = f.split('/').slice(0, -1); for (let i = 1; i <= up.length; i++) if (!look(path.join(dir, ...up.slice(0, i)))?.isDirectory()) return { kind: 'gone' };
  const s = look(path.join(dir, f)); if (!s) return { kind: 'gone' }; if (s.isDirectory()) return { kind: 'inner' }; if (s.isFile()) return { kind: 'file', s }; if (!s.isSymbolicLink()) return { kind: 'gone' };
  const to = fs.readlinkSync(path.join(dir, f)), at = path.posix.join(path.posix.dirname(f), to.replaceAll('\\', '/')); return { kind: path.isAbsolute(to) || at === '..' || at.startsWith('../') ? 'away' : 'link', to };
}
const quick = (dir, files) => sum(files.map(f => { const s = look(path.join(dir, f)); return s ? `${f}\0${s.size}\0${s.mtimeMs}\0${s.mode}` : f; }).join('\n'));
/* One state of the files, by what is in them. With a place to go, they are copied there on the way, and what was copied is what counts. Many at once, and never all. */
async function gather(dir, files, to = '', go = () => {}) {
  const rows = new Array(files.length), away = [], inner = []; let next = 0;
  const one = async i => {
    const f = files[i], k = kindOf(dir, f); if (k.kind === 'inner') inner.push(f); if (k.kind === 'away') away.push(f); if (!['file', 'link'].includes(k.kind)) { rows[i] = `${f}\0${k.kind}`; return; }
    if (to) await fs.promises.mkdir(path.dirname(path.join(to, f)), { recursive: true }); if (k.kind === 'link') { if (to) await fs.promises.symlink(k.to, path.join(to, f)).catch(() => {}); rows[i] = `${f}\0link\0${k.to}`; return; }
    if (to) await fs.promises.copyFile(path.join(dir, f), path.join(to, f), fs.constants.COPYFILE_FICLONE); const h = createHash('sha256');
    await new Promise((ok, no) => fs.createReadStream(path.join(to || dir, f)).on('data', d => h.update(d)).on('end', ok).on('error', no)); rows[i] = `${f}\0${!WIN && k.s.mode & 0o100 ? 'x' : ''}\0${h.digest('hex')}`;
  };
  /* all of them end before the first error counts, or one could still write into a copy that is taken away */
  const bad = (await Promise.allSettled(Array.from({ length: 16 }, async () => { while (next < files.length) { go(); await one(next++); } }))).find(r => r.reason); if (bad) throw bad.reason; return { sum: sum(rows.join('\n')), away, inner };
}

/* ---- the settings a new computer needs: names, never values ---- */
const OWN = new Set(['PORT', 'NODE_ENV', 'HOST']);
export function settingsOf(dir, files) {
  const has = new Set(files), examples = files.filter(f => EXAMPLE.test(f)), dirs = [...new Set(['.', ...examples.map(f => path.posix.dirname(f))])].slice(0, 20), named = new Set(), bare = new Set(), only = new Set();
  for (const d of dirs) {
    const here = examples.filter(f => path.posix.dirname(f) === d), told = new Set(here.flatMap(f => namesIn(path.join(dir, f)))), full = new Set(SETTINGS.map(f => path.posix.join(d, f)).filter(f => has.has(f)).flatMap(f => namesIn(path.join(dir, f))));
    for (const n of told) if (!full.has(n)) named.add(n); for (const n of here.flatMap(f => namesIn(path.join(dir, f), true))) if (!full.has(n)) bare.add(n);
    for (const f of SETTINGS.map(f => path.posix.join(d, f)).filter(f => !has.has(f))) for (const n of namesIn(path.join(dir, f))) if (!told.has(n) && !full.has(n) && !OWN.has(n)) only.add(n);
  }
  return { examples, named: [...named], bare: [...bare], only: [...only] };
}

/* ---- what went wrong, from the words of the command ---- */
const ENDS = ['', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.json', '.css', '/index.js', '/index.ts'], WANTS = /missing|requir|not set|not defined|undefined|must|invalid|empty|provide|need|expected/i;
/* copy: where it ran; real: the project of the owner; has: the files that Git gives */
export function reason(text, { copy, real, has, names = [], code = 1, install = false }) {
  const t = unpaint(text), rel = f => path.relative(copy, path.resolve(copy, f)).replaceAll('\\', '/'), outside = f => !f || /^\.\.(\/|$)/.test(f) || path.isAbsolute(f);
  if (/ENOSPC|No space left on device|not enough space on the disk/i.test(t)) return { why: 'disk' }; if (install && /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|ENETDOWN|getaddrinfo|ERR_PNPM_META_FETCH_FAIL|network (connectivity|connection)|ECONNRESET/.test(t)) return { why: 'net' };
  /* in Git or not: the owner sees the file, and nobody else has it */
  const file = f => { for (const e of ENDS) { const n = f + e; if (has.has(n)) return null; if (look(path.join(real, n))?.isFile()) return { why: 'ignored', name: n }; } return { why: 'file', name: f }; };
  let m; const from = [...t.matchAll(/(?:imported from|Require stack:\s*-|from) ['"]?([^\s'"]+\.\w+)|(?:^|\n)([\w./-]+\.\w+)[(:]\d+/g)].map(x => path.posix.dirname(rel(x[1] || x[2]))).concat([...t.matchAll(/ in ['"]([^'"\n]+)['"]/g)].map(x => rel(x[1])));
  if (install) for (const [f] of LOCKS) if (!has.has(f) && there(real, f) && /lock ?file|package-lock|EUSAGE|frozen/i.test(t)) return { why: 'ignored', name: f };
  if (install && /can only install (packages )?(when|with)|ERR_PNPM_OUTDATED_LOCKFILE|ERR_PNPM_NO_LOCKFILE|lockfile needs to be updated|YN0028|lockfile (had changes|would have been)|Missing: .+ from lock file/i.test(t)) return { why: 'lock' };
  for (const n of names) if (n.length > 3 && t.split('\n').some(l => WANTS.test(l) && new RegExp(`(^|\\W)${n}(\\W|$)`).test(l))) return { why: 'setting', name: n };
  if ((m = /(?:Cannot find (?:module|package)|Can't resolve|Could not resolve|Failed to resolve import|cannot load) ['"]([^'"\n]+)['"]/i.exec(t))) {
    const n = m[1]; if (/^[./\\]|^[a-z]:[\\/]/i.test(n) || n.includes('/') && there(real, n.split('/')[0])) { const starts = /^\./.test(n) ? [...from, '.'] : ['.'], all = starts.map(d => rel(path.join(copy, d, /^\./.test(n) ? n : rel(n)))).filter(f => !outside(f)), found = all.map(file); const r = found.find(x => x?.why === 'ignored') || found.find(Boolean); if (r) return r; }
    else if (/^(@[\w.-]+\/)?[\w.-]+(\/|$)/.test(n) && !n.startsWith('node:')) { const name = n.split('/').slice(0, n[0] === '@' ? 2 : 1).join('/'); if (!needsOf(safe(copy)).includes(name)) return { why: 'package', name }; }
  }
  if ((m = /ENOENT: no such file or directory, \w+ ['"]([^'"\n]+)['"]/.exec(t)) && !outside(rel(m[1]))) { const r = file(rel(m[1])); if (r) return r; }
  if ((m = /(?:^|\n)[^\n]*?(?:sh|bash|zsh|\d+): (?:line \d+: |\d+: )?([\w@.-]+): (?:command )?not found|'([^'\n]+)' is not recognized as an internal/.exec(t)) || (m = /spawn ([\w@.-]+) ENOENT/.exec(t))) return { why: 'program', name: m[1] || m[2] };
  return { why: 'code', n: code };
}

/* A database that runs here already can hide that a new computer has none. Seen in the connections of the program itself, where the system can tell. */
const KNOWN = { 5432: 'PostgreSQL', 3306: 'MySQL', 27017: 'MongoDB', 6379: 'Redis', 5672: 'RabbitMQ', 1433: 'SQL Server', 9200: 'Elasticsearch', 11211: 'Memcached', 9092: 'Kafka' };
const talksTo = pid => WIN || !pid ? [] : new Promise(r => execFile(MAC ? '/usr/sbin/lsof' : 'lsof', ['-nP', '-a', '-g', String(pid), '-iTCP', '-sTCP:ESTABLISHED', '-Fn'], { timeout: 5000, maxBuffer: 4 << 20 }, (e, out) => r([...new Set([...String(out || '').matchAll(/->\S*:(\d+)$/gm)].filter(m => KNOWN[m[1]]).map(m => `${KNOWN[m[1]]} (${m[1]})`))])));
const ask = url => new Promise(ok => { const q = (url.startsWith('https') ? https : http).get(url, { rejectUnauthorized: false, timeout: MINUTE, headers: { Accept: 'text/html,*/*' } }, r => { r.resume(); ok({ status: r.statusCode, page: /html/i.test(r.headers['content-type'] || '') }); }); q.on('timeout', () => q.destroy()); q.on('error', () => ok(null)); });
const wait = ms => new Promise(r => setTimeout(r, ms)), version = env => new Promise(r => execFile('node', ['--version'], { env, timeout: 10000, windowsHide: true }, (e, out) => r(/^v[\d.]+/.exec(String(out || ''))?.[0] || '')));
/* nobody points at anything in an app that is only looked at */
class Starts extends Previews { async pointAt() {} }

export class Fresh {
  constructor({ store, desk, leftovers, env = childEnv, changed = () => {}, watched = () => true, limit = 10 * MINUTE, patience = 2 * MINUTE, rest = 15000 }) { Object.assign(this, { store, desk, leftovers, env, changed, watched, limit, patience, rest }); this.jobs = new Map(); this.looked = new Map(); this.tidy(); }
  get root() { return this.desk.copies.root; }
  /* what a BotMates that was killed has left, where its helper could not take it away (platform.js, clearAfter) */
  tidy() { for (const d of ownerless(this.root, 'fresh')) fs.promises.rm(d, { recursive: true, force: true, maxRetries: 3 }).catch(e => console.error('An old copy of a check could not be removed:', e.message)); }
  project(id) { const p = this.store.project(id); if (p.linked) throw new UserError('This does not work for linked projects yet.'); if (p.personal || p.studio) throw new UserError('This works only for a project with a folder of its own.'); if (!fs.existsSync(p.path)) throw new UserError('The folder of this project is gone.'); return p; }

  /* What would be done, for the owner to read before anything runs */
  async plan(id) {
    /* before Git or anything else looks into it */
    let p = this.project(id); await mustTrust(p); p = this.project(id); const at = p.path, pack = packOf(at), is = commandsFor(at, p.tryWith, pack), seen = seenAs(at, pack, is.test), list = await listing(at), set = settingsOf(at, list.files), { lock, known, ...usual } = is, commands = { ...usual, ...p.checkWith, test: usual.test };
    /* npm starts these by itself while it installs */
    const own = Object.keys(pack?.scripts || {}).filter(n => SELF.includes(n)), { starts, files } = startsOf([...(commands.install ? own.map(n => `npm run ${n}`) : []), commands.build, commands.test, commands.start].filter(Boolean).join('; '), at, null, at, pack?.scripts || {});
    return { commands, known, page: !!pageIn(at), starts, files, example: set.examples.filter(f => !list.files.includes(path.posix.join(path.posix.dirname(f), '.env'))), seen };
  }
  async start({ projectId: id, commands = {}, tests, example, seen }) {
    let p = this.project(id); const c = Object.fromEntries(['install', 'build', 'start'].map(k => [k, command(commands[k])])), busy = () => { if (this.jobs.has(id)) throw new UserError('This project is being checked already.'); }; busy();
    await mustTrust(p); p = this.project(id); const at = p.path, pack = packOf(at), usual = commandsFor(at, p.tryWith, pack); if (seen !== seenAs(at, pack, usual.test)) throw new UserError('The commands of this project changed since you opened this window. Close it and look at them again.');
    c.test = tests === true ? usual.test : ''; if (!Object.values(c).some(Boolean) && !pageIn(at)) throw new UserError('Write at least one command. BotMates does not know how this project is started.');
    fs.mkdirSync(this.root, { recursive: true }); const why = await tooFull(at, this.root, { shares: false, what: 'a check of a fresh start' }); if (why) throw new UserError(why); p = this.project(id); busy(); if (p.path !== at) throw new UserError('The project was moved to another folder. Open this window again.');
    const own = Object.fromEntries(['install', 'build', 'start'].filter(k => c[k] !== usual[k]).map(k => [k, c[k]])); if (Object.keys(own).length) p.checkWith = own; else delete p.checkWith; this.store.save();
    const job = { at: Date.now(), path: at, scripts: readAs(pack), commands: c, example: example === true, steps: STEPS.filter(s => ['copy', 'start'].includes(s) || c[s]).map(what => ({ what, command: c[what] || '', state: '' })) }; this.jobs.set(id, job); this.changed(id);
    job.over = this.work(job, p).catch(e => console.error(e)).finally(() => { if (this.jobs.get(id) === job) this.jobs.delete(id); this.changed(id); });
  }
  async stop(id) { const job = this.jobs.get(id); if (!job) return; job.stopped = true; await Promise.all([job.run?.end(), job.starts?.stop('it')]); await job.over; }
  /* the owner has read it */
  close(id) { const p = this.store.project(id); delete p.check; this.store.save(); this.changed(id); }
  closeAll() { for (const j of this.jobs.values()) { j.stopped = true; j.run?.kill(); j.starts?.closeAll(); } }

  async work(job, p) {
    const out = { at: job.at, state: 'ok', notes: {} }, from = job.path, going = () => { if (job.stopped) fault('stopped'); }; let base = '', cleared = () => {}, place = null, now = null, mark = null, last = 0;
    const step = async (what, f) => { now = job.steps.find(s => s.what === what); if (!now) return; going(); now.state = 'now'; const t = Date.now(); this.changed(p.id); try { await f(now); going(); if (now.state === 'now') now.state = 'ok'; } finally { now.secs = Math.round((Date.now() - t) / 1000); } };
    try {
      base = fs.mkdtempSync(path.join(fs.realpathSync.native(this.root), `fresh-${process.pid}-`)); cleared = clearAfter(base); mark = this.leftovers?.begin(base); const dir = path.join(base, plainName(path.basename(from))); fs.mkdirSync(dir); let list, set;
      await step('copy', async () => {
        /* Not in the middle of a task that is being added. That can take a while, so everything the owner said yes to is asked again here. */
        const same = () => { going(); if (this.store.data.projects.find(x => x.id === p.id)?.path !== from) fault('moved'); };
        const got = await this.desk.copies.lock(p.id, async () => { same(); await mustTrust(p, from); same(); list = await listing(from); same(); out.quick = quick(from, list.files); set = settingsOf(from, list.files); const got = await gather(from, list.files, dir, going); same(); return got; });
        /* The copy is what runs, so the copy is what must say the same as the window. Without its package.json npm would look for one in the folders above. */
        if (!there(dir, 'package.json') && there(from, 'package.json')) fault('ignored', { name: 'package.json' }); if (readAs(packOf(dir)) !== job.scripts) fault('changed');
        Object.assign(out, { sum: got.sum }); this.tell(out.notes, list, { ...got, inner: [...list.inner, ...got.inner] }, set); out.notes.lock = !!job.commands.install && needsOf(safe(dir)).length > 0 && !LOCKS.some(([f]) => there(dir, f));
        if (job.example) for (const f of set.examples) { const to = path.posix.join(path.posix.dirname(f), '.env'); if (!there(dir, to)) { fs.copyFileSync(path.join(dir, f), path.join(dir, to)); out.notes.example = true; } }
        /* who gets it from Git has a Git folder too, and some scripts ask it something */
        const own = alone({ GIT_CONFIG_GLOBAL: path.join(dir, '..', 'no-settings') /* a file that is not there. Git on Windows cannot read the empty device that Node names, and then made no repository at all */, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'BotMates', GIT_AUTHOR_EMAIL: 'botmates@localhost', GIT_COMMITTER_NAME: 'BotMates', GIT_COMMITTER_EMAIL: 'botmates@localhost' }); for (const a of [['init', '-q', '-b', 'main', '--template='], ['add', '-A'], ['commit', '-q', '--allow-empty', '-m', 'BotMates']]) await start(program(), ['-c', 'gc.auto=0', '-c', 'core.safecrlf=false', ...a], { cwd: dir, env: own }).then(r => { if (r.code) console.error(`The copy for a check has no Git of its own (${a[0]}): ${line(r.err, 300)}`); });
        /* Node also looks for packages in every folder above */
        for (let d = base; path.dirname(d) !== d; d = path.dirname(d)) if (there(d, 'node_modules')) { out.notes.above = path.join(d, 'node_modules'); break; }
      });
      place = makePlace(path.join(base, 'home')); const env = { ...ownEnv(newEnv(this.env()), place.root, place.tmp), ...mark?.env }; out.node = await version(env);
      const about = { copy: dir, real: from, has: new Set(list.files), names: [...new Set([...set.named, ...set.only])] }, words = t => lastWords(t.replaceAll(dir + path.sep, '').replaceAll(base, '').split('\n').filter(l => !/A complete log of this run|_logs[\\/]|^npm (error|ERR!)\s*$|^node:internal\/|^\s+throw new ERR_/.test(l)).join('\n'), 14, 1500);
      for (const what of ['install', 'build', 'test']) await step(what, async s => {
        const r = job.run = launch(s.command, dir, { ...env, ...(what === 'test' ? { CI: '1' } : {}) }); last = r.child.pid; let late = false; const t = setTimeout(() => { late = true; r.end(); }, this.limit);
        /* Something that it left running would hold its output for ever, and would be in the way of the next step. */
        r.child.once('exit', () => { if (!WIN) try { process.kill(-r.child.pid, 'SIGKILL'); } catch { /* nobody is left */ } setTimeout(() => { r.child.stdout.destroy(); r.child.stderr.destroy(); }, 3000).unref(); });
        await r.over; clearTimeout(t); delete job.run; going(); if (late) fault('late', { n: Math.round(this.limit / MINUTE), out: words(r.said) }); if (r.child.exitCode !== 0) fault('', { ...reason(r.said, { ...about, code: r.child.exitCode ?? 1, install: what === 'install' }), out: words(r.said) });
      });
      await step('start', async s => {
        if (!s.command && !pageIn(dir)) { s.state = 'none'; return; }
        const all = job.starts = new Starts({ env: () => env, patience: this.patience }); await all.start('it', dir, s.command); while (all.view('it')?.state === 'starting') { going(); await wait(100); } going();
        const a = all.view('it'), run = all.all.get('it')?.run; last = run?.child.pid || last; const said = run?.said || '', bad = why => fault('', { ...why, out: words(said) });
        if (a.state !== 'open') { if (portWords(said)) bad({ why: 'port' }); if (!run) bad({ why: 'odd', name: a.error }); const r = reason(said, { ...about, code: run.child.exitCode ?? 1 }); bad(r.why !== 'code' ? r : run.gone && run.child.exitCode === 0 ? { why: 'ended' } : all.all.get('it').stopped ? { why: 'silent' } : r); }
        let got; for (let i = 0; i < 5 && !(got = await ask(a.url)) && all.view('it')?.state === 'open'; i++) { going(); await wait(700); } going();
        if (!got || got.status >= 500) { await wait(200); const t = run?.said || '', r = reason(t, about); fault('', { ...(r.why === 'code' ? { why: got ? 'broken' : 'silent', n: got?.status || 0 } : r), out: words(t) }); }
        out.answer = got.status >= 400 ? 'bare' : got.page ? 'page' : 'address'; out.notes.used = await talksTo(run?.child.pid); if (!out.notes.used.length) out.notes.leads = [...new Set(shared(dir).filter(x => x.name && !/^a link to/.test(x.to) && / on |not shown/.test(x.to)).map(x => x.to))].slice(0, 4);
      });
    } catch (e) {
      const f = job.stopped ? { why: 'stopped' } : e.fault || { why: /ENOSPC/.test(e.message) ? 'disk' : 'odd', name: line(e.message, 300) }; if (!e.fault && !(e instanceof UserError)) console.error(e);
      if (now) now.state = f.why === 'stopped' ? '' : 'failed'; out.state = f.why === 'stopped' ? 'stopped' : UNSURE.has(f.why) ? 'unsure' : 'failed'; out.fault = { ...f, step: now?.what || 'copy' };
    } finally {
      await job.run?.end(); await job.starts?.stop('it'); place?.clean();
      /* A program that made itself a stranger to the command that started it, as some build helpers do. The same proof counts as for what agents leave running (leftovers.js). */
      await mark?.end(last); if (base) try { await fs.promises.rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); cleared(); } catch (e) { console.error('The copy of a check could not be removed yet:', e.message); }
    }
    /* A check that the owner stopped says nothing, and what was known before stays. */
    const o = this.store.data.projects.find(x => x.id === p.id); if (!o || out.state === 'stopped' || this.desk.closing || o.path !== from && out.fault?.why !== 'moved') return; o.check = { ...out, done: Date.now(), steps: job.steps }; this.looked.delete(p.id); this.store.save();
  }
  tell(notes, list, got, set) { Object.assign(notes, { git: list.git, part: list.part, loose: { n: list.loose.length, files: list.loose.slice(0, 5) }, away: got.away.slice(0, 5), inner: [...new Set(got.inner)].slice(0, 5), bare: set.bare.slice(0, 20), only: set.only.slice(0, 20), named: set.named.slice(0, 20) }); }

  /* ---- what the card shows ---- */
  view(p) {
    const j = this.jobs.get(p.id); if (j) return { running: true, at: j.at, steps: j.steps, stopping: !!j.stopped }; if (!p.check) return null;
    if (this.watched() && Date.now() - (this.looked.get(p.id) || 0) > this.rest) { this.looked.set(p.id, Date.now()); this.again(p.id).catch(e => console.error('The files could not be compared with the last check:', e.message)); }
    const { sum, quick, ...r } = p.check; return r;
  }
  /* Is it still about these files? First only sizes and times are compared, and what is in them only when one is different: a file that was written again with the same words changes nothing. */
  async again(id) {
    const p = this.store.project(id), r = p.check; if (!r?.sum || !fs.existsSync(p.path)) return; const was = JSON.stringify([!!r.old, r.notes]), list = await listing(p.path), q = quick(p.path, list.files), old = q === r.quick ? false : (await gather(p.path, list.files)).sum !== r.sum;
    if (p.check !== r) return; if (!old) { r.quick = q; delete r.old; } else r.old = true; r.notes.loose = { n: list.loose.length, files: list.loose.slice(0, 5) }; r.notes.git = list.git;
    if (JSON.stringify([!!r.old, r.notes]) !== was) { this.store.save(); this.changed(id); }
  }
}
