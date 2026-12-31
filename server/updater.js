/* Updates of the downloaded app. It asks GitHub for the newest version at most once a day, and gets and installs it only when the owner says so.
   This replaces the program itself, so every step is strict: only https and only GitHub's own hosts, also after a redirect; only a higher version; names that are made here and never taken from the network;
   the right size and checksum; a private folder; and one more check by the helper right before the swap (server/swap.js). */
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './store.js';
import { VERSION, later, newer } from './update.js';
import { startSwap } from './swap.js';

/* The checksums come from the same place as the files, so alone they protect against damage, not against somebody who has taken over the GitHub account.
   With a public key here every release must also carry SHA256SUMS.txt.sig, made with the private key. npm run release-key makes the pair and says what to do. */
export const PUBLIC_KEY = '';
/* The version is part of what is signed, so old signed files cannot be passed off as a new version. */
export const signedText = (version, sums) => Buffer.concat([Buffer.from(`botmates-release ${version}\n`), Buffer.from(sums)]);
export function signatureOk(key, version, sums, sig) {
  try { const s = String(sig).trim(); return /^[A-Za-z0-9+/]{86}==$/.test(s) && verify(null, signedText(version, sums), createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(s, 'base64')); } catch { return false; }
}

const REPO = '/codewithowais/botmates/', SITE = 'https://github.com' + REPO, PAGE = SITE + 'releases/latest', NEWEST = 'https://api.github.com/repos/codewithowais/botmates/releases/latest';
const API = ['api.github.com'], FILES = ['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'], MAX = 600e6, DAY = 86400000, AGAIN = 3 * 3600000, SILENT = 60000, ID = 'io.github.codewithowais.botmates';
const wrong = t => new UserError(t), damaged = () => wrong('The download is damaged or was changed on its way. Nothing was installed.');

/* Every address is checked before it is asked, the ones a redirect leads to as well. */
export async function get(url, hosts, { look = fetch, signal, accept, method = 'GET', stay = false } = {}) {
  for (let i = 0; i < 5; i++) {
    let u; try { u = new URL(url); } catch { throw wrong('GitHub gave an address that cannot be read. Nothing was installed.'); }
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !hosts.includes(u.hostname) || (u.hostname === 'github.com' && !u.pathname.startsWith(REPO))) throw wrong(`The download leads to ${u.hostname || 'an unknown place'}, which is not where BotMates is published. Nothing was installed.`);
    const r = await look(u.href, { method, redirect: 'manual', signal, headers: { 'User-Agent': 'BotMates', 'Accept-Encoding': 'identity', ...(accept ? { Accept: accept } : {}) } });
    if ([301, 302, 303, 307, 308].includes(r.status)) { await r.body?.cancel(); url = new URL(r.headers.get('location') || '', u).href; if (stay) return url; continue; }
    if (!r.ok) { await r.body?.cancel(); throw Object.assign(wrong(`GitHub answered with ${r.status}. Try again later.`), { status: r.status }); } return r;
  }
  throw wrong('GitHub sent BotMates in a circle. Try again later.');
}
async function text(r, max) { const all = []; let n = 0; for await (const c of r.body) { if ((n += c.length) > max) throw wrong('GitHub\u2019s answer is larger than it should be. Nothing was installed.'); all.push(c); } return Buffer.concat(all); }
/* the one line for this file */
export function sumOf(sums, name) { const all = String(sums).split(/\r?\n/).map(l => l.match(/^([0-9a-f]{64}) [ *]([A-Za-z0-9._-]+)$/)).filter(m => m?.[2] === name); return all.length === 1 ? all[0][1] : null; }

/* Most of a download is Node, which stays the same from version to version. So a release also has a small file without it for Mac and Windows. Its name ends with the first half of the checksum of the Node it was built with:
   it is taken only when this BotMates has exactly that one. Everything else is checked as for the whole file, and when anything is wrong the whole file is used. */
const SMALL = { mac: n => n.replace(/^BotMates-(.*)\.dmg$/, 'BotMates-update-$1'), windows: n => n.replace(/^BotMates-(.*)\.exe$/, 'BotMates-update-$1') };
export const smallName = (place, hash) => SMALL[place.kind] && hash ? `${SMALL[place.kind](place.file)}-${hash.slice(0, 32)}.${place.kind === 'mac' ? 'txz' : 'exe'}` : '';
export const nodeOf = place => place.kind === 'mac' ? path.join(place.app, 'Contents/Resources/node') : place.kind === 'windows' ? path.win32.join(path.win32.dirname(place.app), 'resources', 'node.exe') : '';
export async function hashOf(file) { const h = createHash('sha256'); for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) h.update(c); return h.digest('hex'); }

/* How this BotMates came to this computer, and which file belongs to it. */
export function placeOf({ root, env = process.env, platform = process.platform, arch = process.arch, exec = process.execPath }) {
  if (!env.BOTMATES_PACKED || env.BOTMATES_DEV) return { kind: 'code' };   /* a build from source never becomes a downloaded one */
  if (platform === 'darwin') { const end = '/Contents/Resources/app'; return root.endsWith(`.app${end}`) && ['arm64', 'x64'].includes(arch) ? { kind: 'mac', app: root.slice(0, -end.length), file: `BotMates-mac-${arch === 'x64' ? 'intel' : 'apple-silicon'}.dmg` } : { kind: 'other' }; }
  if (platform === 'win32') return arch === 'x64' ? { kind: 'windows', app: /[\\/]node\.exe$/i.test(exec) ? path.win32.join(root, '..', '..', 'BotMates.exe') : exec, file: 'BotMates-windows-x64.exe' } : { kind: 'other' };
  if (platform === 'linux' && ['arm64', 'x64'].includes(arch)) {
    /* another app's AppImage may have started this one, so the mounted folder must be ours */
    if (env.APPIMAGE && env.APPDIR && root.startsWith(env.APPDIR + '/')) { let app = env.APPIMAGE; try { app = fs.realpathSync(app); } catch { /* moved away since */ } return { kind: 'appimage', app, file: `BotMates-linux-${arch === 'x64' ? 'x86_64' : arch}.AppImage` }; }
    if (root.startsWith('/opt/BotMates/')) return { kind: 'deb', file: `BotMates-linux-${arch === 'x64' ? 'amd64' : arch}.deb` };
  }
  return { kind: 'other' };
}
const may = d => { try { fs.accessSync(d, fs.constants.W_OK); return true; } catch { return false; } }, room = d => { try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { return Infinity; } };
/* Why this BotMates cannot replace itself; empty when it can. */
export function hindrance(place, need = 0, { writable = may, free = room, there = fs.existsSync } = {}) {
  const { kind, app } = place; if (kind === 'code' || kind === 'deb') return '';
  if (kind === 'other') return 'This copy of BotMates cannot replace itself. Get the new version from the download page.';
  if (kind === 'mac' && app.includes('/AppTranslocation/')) return 'macOS runs this BotMates from a temporary place. Quit it, move BotMates into Applications in Finder, open it there, then update.';
  if (kind === 'mac' && app.startsWith('/Volumes/') && !writable(path.dirname(app))) return 'BotMates runs from its disk image. Drag it into Applications, open it there, then update.';
  if (kind === 'windows' && !there(path.win32.join(path.win32.dirname(app), 'Uninstall BotMates.exe'))) return 'This BotMates was not installed with its installer. Get the new version from the download page.';
  const dir = (kind === 'windows' ? path.win32 : path).dirname(app);
  if (kind !== 'windows' && (!writable(dir) || !writable(app))) return `BotMates may not change the folder ${dir}. Get the new version from the download page, or ask the person who looks after this computer.`;
  if (need && free(dir) < need) return `There is not enough space on the disk. The update needs about ${Math.ceil(need / 1e6)} MB.`;
  return '';
}

const tool = (f, ...a) => new Promise((ok, no) => execFile(f, a, { timeout: 240000, maxBuffer: 8 << 20 }, (e, out, err) => e ? no(new Error((err || e.message).trim().slice(0, 300))) : ok(`${out}${err}`)).stdin.end());
const signs = async app => { const t = await tool('/usr/bin/codesign', '-dvvv', app), of = k => t.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] || ''; return { id: of('Identifier'), hash: of('CDHash'), team: of('TeamIdentifier') }; };
const plist = async (app, key) => (await tool('/usr/bin/plutil', '-extract', key, 'raw', '-o', '-', path.join(app, 'Contents/Info.plist'))).trim();
/* The new app comes out of its disk image, is checked, and is laid beside the running one. */
export async function layMac({ image, work, app, fresh, version }) {
  const small = image.endsWith('.txz'), mount = path.join(work, small ? 'parts' : 'image'), from = path.join(mount, 'BotMates.app'); fs.mkdirSync(mount, { mode: 0o700 });
  /* the small file gets the Node of this BotMates. The seal of the new app was made with its Node inside, so a wrong one does not pass below. */
  if (small) { await tool('/usr/bin/tar', '-xJf', image, '-C', mount); await tool('/bin/cp', '-c', nodeOf({ kind: 'mac', app }), nodeOf({ kind: 'mac', app: from })).catch(() => tool('/bin/cp', nodeOf({ kind: 'mac', app }), nodeOf({ kind: 'mac', app: from }))); }
  else await tool('/usr/bin/hdiutil', 'attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, image);
  try {
    if (!fs.lstatSync(from, { throwIfNoEntry: false })?.isDirectory()) throw new Error('no app in it');
    await tool('/usr/bin/codesign', '--verify', '--deep', '--strict', from); const is = await signs(from), was = await signs(app).catch(() => ({}));
    if (is.id !== ID || !is.hash || await plist(from, 'CFBundleIdentifier') !== ID || await plist(from, 'CFBundleShortVersionString') !== version) throw new Error('not this version of BotMates');
    if (/^[A-Z0-9]{10}$/.test(was.team || '') && was.team !== is.team) throw new Error('signed by somebody else');
    await tool('/usr/bin/ditto', from, fresh); if ((await signs(fresh)).hash !== is.hash) throw new Error('the copy differs'); return is.hash;
  } catch (e) { fs.rmSync(fresh, { recursive: true, force: true }); throw e; } finally { if (small) fs.rmSync(mount, { recursive: true, force: true }); else await tool('/usr/bin/hdiutil', 'detach', mount).catch(() => tool('/usr/bin/hdiutil', 'detach', '-force', mount)).catch(() => {}); }
}

/* idle, getting, checking, ready, waiting (for agents to finish), starting (the helper), leaving */
export class Updates {
  constructor({ root, dataDir, send = () => {}, busy = () => 0, leave = () => {}, end = () => process.emit('SIGTERM'), look = fetch, place, key = PUBLIC_KEY, lay = layMac, swap = startSwap, check = newer }) {
    Object.assign(this, { root, send, busy, onLeave: leave, end, look, key, lay, swap, git: check }); this.version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
    this.place = place || placeOf({ root }); this.dir = path.join(dataDir, 'updates'); this.file = path.join(this.dir, 'state.json'); this.state = 'idle'; this.problem = ''; this.have = this.all = 0; this.next = Date.now() + 60000;
    let d; try { d = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* the first time */ } this.data = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    /* after a restart: is it the new version, or did the old one come back? */
    const g = this.data.going; if (g) { delete this.data.going; if (g.version === this.version) this.data.news = { version: g.version, notes: g.notes || '' }; else if (g.from === this.version && !g.byHand) this.data.failed = { version: g.version }; else if (g.byHand) this.data.going = g; this.keep(); }
    if (this.data.failed && !later(this.data.failed.version, this.version)) { delete this.data.failed; this.keep(); }
    this.tidy();
    this.sweepAt = Date.now() + 600000;
  }
  /* what an earlier download left; its disk image may still be open */
  tidy() {
    let all = []; try { all = fs.readdirSync(this.dir).filter(f => f.startsWith('get-')).map(f => path.join(this.dir, f)); } catch { /* nothing there */ }
    for (const d of all) { const gone = () => { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* tried again at the next start */ } }; if (this.place.kind === 'mac' && fs.existsSync(path.join(d, 'image'))) tool('/usr/bin/hdiutil', 'detach', '-force', path.join(d, 'image')).then(gone, gone); else gone(); }
  }
  save() { fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(this.file + '.new', JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(this.file + '.new', this.file); }
  /* at the start a full disk must not keep BotMates closed: the old note stays, and the next start reads it again */
  keep() { try { this.save(); } catch (e) { console.error('Could not save the state of the updates:', e.message); } }
  get newest() { const n = this.data.newest; return n && later(n.version, this.version) ? n : null; }
  get leaving() { return this.state === 'leaving' || this.state === 'starting'; }
  view() {
    const n = this.newest, { state, have, all, problem } = this;
    return { version: this.version, kind: this.place.kind, on: this.data.off !== true, checkedAt: this.data.checkedAt || 0, released: this.data.released?.version === this.version ? this.data.released.at : 0, newest: n && { version: n.version, notes: n.notes, size: n.size }, state, have, all, problem, cannot: n ? hindrance(this.place, this.need(n)) : '', page: PAGE, busy: ['ready', 'waiting'].includes(state) ? this.busy() : 0, command: this.command || '', news: this.data.news || null, failed: this.data.failed || null };
  }
  tell(state, more = {}) { Object.assign(this, { state }, more); this.send(this.view()); }
  /* the old and the new one lie side by side for a moment */
  need(n) { return n.small ? 300e6 : (n.size || 0) * (this.place.kind === 'mac' || this.place.kind === 'windows' ? 6 : 2) + 50e6; }
  turn(on) { if (on) delete this.data.off; else this.data.off = true; this.next = Date.now() + 1000; this.save(); return this.view(); }
  seen() { if (this.data.news) this.data.shown = this.data.news.version; delete this.data.news; if (this.data.failed) this.data.failed.told = true; this.save(); return this.view(); }
  /* GitHub answers its programs' address only 60 times an hour for everybody behind one internet address, an office for example. Its public pages have no such limit: the newest release's page names the version, the list of checksums its files, and each file its size. */
  async askPages(signal) {
    const o = { look: this.look, signal }, to = await get(PAGE, FILES, { ...o, method: 'HEAD', stay: true }), tag = typeof to === 'string' && to.startsWith(`${SITE}releases/tag/`) ? to.slice(`${SITE}releases/tag/`.length) : '', version = tag.replace(/^v/, ''), known = this.data.newest?.version === version ? this.data.newest.notes : '', assets = [];
    if (!VERSION.test(version)) throw wrong('GitHub did not name a version that can be used.');
    if (this.place.file && later(version, this.version)) {
      const base = `${SITE}releases/download/v${version}/`, start = smallName(this.place, 'x').slice(0, -5), sums = String(await text(await get(base + 'SHA256SUMS.txt', FILES, o), 65536));
      for (const name of [...sums.matchAll(/^[0-9a-f]{64} [ *]([A-Za-z0-9._-]+)$/gm)].map(m => m[1]).filter(n => n === this.place.file || start && n.startsWith(start)).slice(0, 5)) assets.push({ name, size: Number((await get(base + name, FILES, { ...o, method: 'HEAD' })).headers.get('content-length')) });
    }
    return { tag_name: tag, body: known, assets };
  }
  /* Asks for the newest version. Nothing about the owner goes along, only the name BotMates. */
  async ask(whole = false) {
    const signal = AbortSignal.timeout(20000); let j; try { j = JSON.parse(await text(await get(NEWEST, API, { look: this.look, signal, accept: 'application/vnd.github+json' }), 3e6)); } catch (e) {
      if (!e.status) throw e; const full = e.status === 403 || e.status === 429; try { j = await this.askPages(signal); } catch { if (!full) { this.data.checkedAt = Date.now(); this.save(); } throw full ? wrong('GitHub answers only so many questions an hour from one internet address, and they are used up. Try again in an hour, or use the download page.') : e; }
    }
    this.data.checkedAt = Date.now(); const version = String(j?.tag_name || '').replace(/^v/, ''); if (!VERSION.test(version) || j.draft || j.prerelease) { this.save(); throw wrong('GitHub did not name a version that can be used.'); }
    const out = Date.parse(j.published_at); if (version === this.version && out) this.data.released = { version, at: out };
    const files = Array.isArray(j.assets) ? j.assets : [], sizeOf = name => { const s = name && files.find(a => a?.name === name)?.size; return Number.isSafeInteger(s) && s > 0 ? s : 0; }, small = whole || this.data.failed?.version === version || !later(version, this.version) ? '' : await this.small(files), size = sizeOf(small) || sizeOf(this.place.file), was = this.newest?.version;
    /* the part about choosing a file is for the download page */
    if (later(version, this.version)) this.data.newest = { version, notes: String(j.body || '').split(/^\*\*Choose your file\*\*/m)[0].trim().slice(0, 20000), size, ...(small ? { small } : {}) }; else delete this.data.newest;
    this.save(); if (this.newest?.version !== was) this.tell(this.state); return this.data.newest;
  }
  /* the small file of this release that fits the Node here, if there is one */
  async small(files) {
    const start = smallName(this.place, 'x').slice(0, -5); if (!start || !files.some(a => String(a?.name).startsWith(start))) return '';
    try { this.nodeHash ||= await hashOf(nodeOf(this.place)); } catch { return ''; } const name = smallName(this.place, this.nodeHash); return files.some(a => a?.name === name) ? name : '';
  }
  tick(now = Date.now()) {
    /* times that cannot be yet: the clock of this computer was ahead once */
    if (this.next - now > AGAIN) this.next = now; if (this.data.checkedAt > now) this.data.checkedAt = 0;
    if (this.sweepAt && now > this.sweepAt) { this.sweepAt = 0; this.sweep(); }
    if (this.state === 'waiting' && !this.busy()) this.go();
    if (this.data.off || now < this.next || this.state !== 'idle' || now - (this.data.checkedAt || 0) < DAY) return;
    this.next = now + AGAIN;   /* without the internet it tries again later the same day */
    this.ask().catch(() => {});
  }
  /* what an update that was never finished left beside the app */
  sweep() { if (!['mac', 'appimage'].includes(this.place.kind)) return; const d = path.dirname(this.place.app); try { for (const f of fs.readdirSync(d)) if (/^\.BotMates-(new|old)-[0-9a-f]{12}\.(app|AppImage)$/.test(f) && f !== this.fresh?.name) fs.rmSync(path.join(d, f), { recursive: true, force: true }); } catch { /* another user's */ } }
  async check() {
    const done = said => ({ ...this.view(), said }); if (this.state !== 'idle') return done('');
    if (this.place.kind === 'code') { const git = await this.git(this.root); await this.ask().catch(() => {}); return done(git.state); }
    try { return done(await this.ask() ? 'newer' : 'same'); } catch (e) { if (!(e instanceof UserError)) return done('unknown'); throw e; }
  }

  /* ---- getting it ---- */
  start() {
    if (this.state !== 'idle') return this.view(); const { kind } = this.place; if (kind === 'code') throw wrong('This copy was made with Git. Update it in Terminal.'); if (!this.newest) throw wrong('You have the newest version.');
    const why = hindrance(this.place, this.need(this.newest)); if (why) throw wrong(why);
    this.stopper = new AbortController(); this.tell('getting', { problem: '', have: 0, all: this.newest.size });
    this.job = this.fetch(this.stopper.signal).then(() => this.tell('ready')).catch(e => { const off = this.stopper.signal.reason === 'owner'; this.drop(); if (!off && !(e instanceof UserError)) console.error(e); this.tell('idle', { problem: off ? '' : e instanceof UserError ? e.message : 'The download stopped before it was complete. Check the internet and try again.' }); });
    return this.view();
  }
  async fetch(signal) {
    try { await this.take(signal); } catch (e) { if (signal.aborted || !this.newest?.small) throw e; console.error('The small update did not fit, so the whole file is used:', e.message); this.drop(); this.tell('getting', { have: 0 }); await this.take(signal, true); }
  }
  async take(signal, whole) {
    /* asked again, so an old answer cannot choose the version */
    const n = await this.ask(whole); if (!n) throw wrong('You have the newest version.'); const name = n.small || this.place.file, { version, size } = n, look = this.look, base = `${SITE}releases/download/v${version}/`;
    if (!size || size > MAX) throw wrong('This version has no file for this computer yet. Try again later.'); if (room(this.dir) < size * 1.2) throw wrong(`There is not enough space on the disk. The update needs about ${Math.ceil(this.need(n) / 1e6)} MB.`);
    const sums = await text(await get(base + 'SHA256SUMS.txt', FILES, { look, signal }), 65536);
    if (this.key) { let sig; try { sig = await text(await get(base + 'SHA256SUMS.txt.sig', FILES, { look, signal }), 1024); } catch (e) { if (e.status !== 404) throw e; } if (!sig || !signatureOk(this.key, version, sums, sig)) throw wrong('This version does not carry BotMates\u2019s own signature. Nothing was installed.'); }
    const want = sumOf(sums, name); if (!want) throw wrong('This version has no checksum for its file. Nothing was installed.');
    this.work = fs.mkdtempSync(path.join(this.dir, 'get-')); const file = path.join(this.work, name), hash = createHash('sha256'), f = fs.openSync(file, 'wx', 0o600); let quiet, shown = 0, have = 0;
    /* a connection that says nothing for a minute is over */
    const still = new AbortController(), alive = () => { clearTimeout(quiet); quiet = setTimeout(() => still.abort(new Error('silent')), SILENT); };
    try {
      alive(); const r = await get(base + name, FILES, { look, signal: AbortSignal.any([signal, still.signal]) }); this.all = size;
      for await (const c of r.body) { alive(); if ((have += c.length) > size) throw damaged(); hash.update(c); for (let at = 0; at < c.length;) at += fs.writeSync(f, c, at); this.have = have; if (Date.now() - shown > 250) { shown = Date.now(); this.send(this.view()); } }
      fs.fsyncSync(f);
    } finally { clearTimeout(quiet); fs.closeSync(f); }
    if (have !== size || hash.digest('hex') !== want) throw damaged();
    signal.throwIfAborted(); this.tell('checking'); this.got = { version, notes: n.notes, file, sum: want }; await this.prepare(); signal.throwIfAborted();
  }
  async prepare() {
    const { kind, app } = this.place, { file, sum, version } = this.got, side = w => path.join(path.dirname(app), `.BotMates-${w}-${id}.${kind === 'mac' ? 'app' : 'AppImage'}`), id = randomBytes(6).toString('hex');
    if (kind === 'mac') { const fresh = side('new'); this.fresh = { name: path.basename(fresh), path: fresh }; try { Object.assign(this.got, { fresh, old: side('old'), proof: await this.lay({ image: file, work: this.work, app, fresh, version }) }); } catch (e) { console.error(e); throw wrong(/not permitted|denied|EACCES|EPERM/i.test(e.message) ? 'macOS did not let BotMates put the new version beside this one. Get it from the download page.' : /no space/i.test(e.message) ? 'There is not enough space on the disk for the update.' : 'The new version did not pass its check, so nothing was installed.'); } fs.rmSync(file, { force: true }); }
    if (kind === 'appimage') { const fresh = side('new'); this.fresh = { name: path.basename(fresh), path: fresh }; fs.copyFileSync(file, fresh, fs.constants.COPYFILE_EXCL); fs.chmodSync(fresh, (fs.statSync(app).mode & 0o777) | 0o700); Object.assign(this.got, { fresh, old: side('old'), proof: sum }); fs.rmSync(file, { force: true }); }
    if (kind === 'windows') this.got.proof = sum;
    if (kind === 'deb') { const q = `'${file.replace(/'/g, `'\\''`)}'`; this.command = `echo '${sum}  '${q} | sha256sum -c - && sudo apt-get install -y --reinstall ${q}`; this.data.going = { version, from: this.version, notes: this.got.notes, byHand: true }; this.save(); }
  }
  drop() { if (this.fresh) fs.rmSync(this.fresh.path, { recursive: true, force: true }); if (this.work) try { fs.rmSync(this.work, { recursive: true, force: true }); } catch { /* removed at the next start */ } this.work = this.fresh = this.got = null; this.command = ''; }
  cancel() {
    if (this.state === 'waiting') this.tell('ready'); else if (this.state === 'getting' || this.state === 'checking') this.stopper.abort('owner'); else if (this.state === 'ready') { this.drop(); if (this.data.going) { delete this.data.going; this.save(); } this.tell('idle'); } return this.view();
  }

  /* ---- the restart: never while somebody works ---- */
  restart(wait) {
    if (this.state !== 'ready' && this.state !== 'waiting') throw wrong('The new version is not ready yet.'); if (this.place.kind === 'deb') throw wrong('Install the downloaded file first.');
    const n = this.busy(); if (n && !wait) throw wrong(`${n === 1 ? 'An agent is' : `${n} agents are`} still working. BotMates can restart when they are done.`);
    if (n) this.tell('waiting'); else this.go(); return this.view();
  }
  /* The state changes at once, so nothing can start between the look at the agents and the end. BotMates ends only when the helper has said that it is there. */
  go() {
    const { kind, app } = this.place, { version, notes, fresh, old, proof, file } = this.got; this.data.going = { version, from: this.version, notes }; delete this.data.failed; this.save(); this.onLeave(true); this.tell('starting', { problem: '' });
    this.job = (async () => this.swap({ kind, app, fresh, old, proof, file, version, mark: path.join(this.dir, 'started'), log: path.join(this.dir, 'log.txt') }))().catch(e => { console.error(e); return false; }).then(ok => {
      if (ok) { this.tell('leaving'); setTimeout(() => this.end(), 1500); return; }
      delete this.data.going; this.save(); this.drop(); this.onLeave(false); this.tell('idle', { problem: 'The update could not be started, so nothing was changed. Try again, or use the download page.' });
    });
  }
}
