import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanUserText, toItems } from '../server/messages.js';
import { Store, parseAgent } from '../server/store.js';
import { Runner, childEnv } from '../server/runner.js';
import { allowed, createApp as make } from '../server/index.js';

/* each test server's own key goes along with the requests to it */
const keys = new Map(), createApp = o => { const a = make(o); a.server.on('listening', () => keys.set(String(a.server.address().port), a.key)); return a; };
const fetch = (url, o = {}) => globalThis.fetch(url, { ...o, headers: { ...o.headers, 'x-botmates-key': keys.get(new URL(url).port) } });

const WIN = process.platform === 'win32', notHere = WIN && { skip: 'uses a shell script or a tool Windows does not have' } || {};
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');   /* never the real folder in your home */
const setup = () => { const dir = temp(), store = new Store(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'app')); return { dir, store, project: store.addProject(path.join(dir, 'app')) }; };
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };

/* ---------- updates inside the app ---------- */
import { createHash } from 'node:crypto';
import { Updates, get as getFrom, hindrance, nodeOf, placeOf, signatureOk, smallName, sumOf } from '../server/updater.js';
import { cleanEnv, startSwap, swapPlan } from '../server/swap.js';
import { later } from '../server/update.js';
import { makeKey, signRelease } from '../desktop/release-key.mjs';
const REL = 'https://github.com/codewithowais/botmates/releases/download/', sha = d => createHash('sha256').update(d).digest('hex');
/* a stand-in for GitHub: a real server on this computer, reached through the injected look; the addresses are checked before it is asked */
async function fakeRelease(t, o = {}) {
  const f = { tag: 'v99.0.0', name: 'BotMates-linux-x86_64.AppImage', data: Buffer.alloc(300000, 5), asked: [], ...o };
  const server = (await import('node:http')).createServer((q, r) => {
    const u = new URL(decodeURIComponent(q.url.slice(1))), end = (code, body, h = {}) => { r.writeHead(code, { 'content-length': Buffer.byteLength(body), ...h }); r.end(body); }; f.asked.push(u.href);
    if (u.hostname === 'api.github.com' && f.full) return end(f.full, '{}'); if (u.pathname.endsWith('/releases/latest') && u.hostname === 'github.com') return f.closed ? end(500, '') : end(302, '', { location: f.page || `https://github.com/codewithowais/botmates/releases/tag/${f.tag}` });
    if (u.hostname === 'api.github.com') return end(200, JSON.stringify({ tag_name: f.tag, published_at: '2026-12-27T15:36:00Z', body: 'Better\n\n**Choose your file**\n| x |', assets: [{ name: f.name, size: f.size ?? f.data.length }, ...(f.small ? [{ name: f.small, size: f.little.length }] : [])] }));
    if (u.hostname === 'github.com') return end(302, '', { location: f.to || `https://release-assets.githubusercontent.com/${u.pathname.split('/').pop()}?u=1` });
    if (u.pathname.endsWith('.sig')) return f.sig ? end(200, f.sig) : end(404, ''); if (u.pathname.endsWith('SUMS.txt')) return end(200, f.sums ?? `${sha(f.data)}  ${f.name}\n${f.small ? `${sha(f.little)}  ${f.small}\n` : ''}`); if (f.small && u.pathname.endsWith(f.small)) return end(200, f.damaged || f.little);
    if (f.cut) { r.writeHead(200); r.write(f.data.subarray(0, 100000)); return setTimeout(() => r.destroy(), 30); } end(200, f.sent || f.data);
  }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const dir = temp(), app = path.join(dir, 'apps', 'BotMates.AppImage'); fs.mkdirSync(path.dirname(app)); fs.writeFileSync(app, 'old', { mode: 0o755 }); f.dir = dir; f.app = app; f.swaps = []; f.busy = 0;
  f.make = more => f.u = new Updates({ root: path.join(import.meta.dirname, '..'), dataDir: path.join(dir, 'data'), look: (u, x) => globalThis.fetch(`http://127.0.0.1:${server.address().port}/${encodeURIComponent(u)}`, x), place: { kind: 'appimage', app, file: f.name }, busy: () => f.busy, swap: j => { f.swaps.push(j); return true; }, end() {}, ...more }); f.make(o.more);
  f.go = async () => { await f.u.check(); f.u.start(); await f.u.job; return f.u.view(); }; f.clean = () => assert.deepEqual([fs.readdirSync(path.dirname(app)), fs.readdirSync(path.join(dir, 'data/updates')).filter(x => x.startsWith('get-')), fs.readFileSync(app, 'utf8'), f.swaps], [['BotMates.AppImage'], [], 'old', []]); return f;
}
test('updates come only from GitHub over https, also after a redirect', async () => {
  const to = (location, status = 302) => new Response(null, { status, headers: location ? { location } : {} }), hosts = ['github.com', 'release-assets.githubusercontent.com'], asked = [];
  for (const bad of ['http://github.com/codewithowais/botmates/x', 'https://github.com.evil.test/codewithowais/botmates/x', 'https://evil.test/x', 'https://user@github.com/codewithowais/botmates/x', 'https://github.com:444/codewithowais/botmates/x', 'https://github.com/somebody/botmates/x', 'https://github.com/codewithowais/botmates/../../evil/x', 'file:///etc/passwd']) {
    await assert.rejects(getFrom(bad, hosts, { look: async u => { asked.push(u); return new Response('x'); } }), /not where BotMates is published/);
    let n = 0; await assert.rejects(getFrom(REL + 'v1.0.0/a', hosts, { look: async () => { n++; return to(bad); } }), /not where BotMates is published/); assert.equal(n, 1);
  }
  assert.deepEqual(asked, []); await assert.rejects(getFrom(REL + 'a', hosts, { look: async () => to(REL + 'a') }), /circle/);
  let how; assert.equal(await (await getFrom(REL + 'a', hosts, { look: async (u, o) => { how = o; return u.includes('assets') ? new Response('yes') : to('https://release-assets.githubusercontent.com/a'); } })).text(), 'yes'); assert.equal(how.redirect, 'manual'); assert.equal(how.headers['User-Agent'], 'BotMates');
});
test('only a higher plain version counts, and only one clear checksum', () => {
  for (const [a, b, r] of [['0.6.0', '0.5.9', true], ['0.10.0', '0.9.0', true], ['0.5.0', '0.5.0', false], ['0.4.9', '0.5.0', false], ['1.0.0-beta', '0.5.0', false], ['01.0.0', '0.5.0', false], ['../9.0.0', '0.5.0', false]]) assert.equal(later(a, b), r, a);
  const h = 'a'.repeat(64); assert.equal(sumOf(`${h}  x.dmg\n${'b'.repeat(64)}  y.dmg\n`, 'x.dmg'), h); assert.equal(sumOf(`${h}  x.dmg\n${'b'.repeat(64)}  x.dmg`, 'x.dmg'), null); assert.equal(sumOf(`${h}  ../x.dmg`, 'x.dmg'), null); assert.equal(sumOf('abc  x.dmg', 'x.dmg'), null);
});
test('an update is found, downloaded, checked and laid beside the app; it restarts only when nobody works', async t => {
  const f = await fakeRelease(t), v = await f.go(); assert.equal(v.problem, ''); assert.equal(v.state, 'ready'); assert.equal(v.newest.notes, 'Better');
  assert.ok(f.asked.includes(REL + `v99.0.0/${f.name}`)); const got = f.u.got; assert.equal(path.dirname(got.fresh), path.dirname(f.app)); assert.deepEqual(fs.readFileSync(got.fresh), f.data); if (!WIN) assert.ok(fs.statSync(got.fresh).mode & 0o100);
  f.busy = 1; assert.throws(() => f.u.restart(false), /still working/); assert.equal(f.u.restart(true).state, 'waiting'); f.u.tick(); assert.equal(f.swaps.length, 0);
  f.busy = 0; f.u.tick(); assert.equal(f.u.state, 'starting'); assert.ok(f.u.leaving); await f.u.job; assert.equal(f.u.state, 'leaving'); assert.equal(f.swaps.length, 1); assert.equal(f.swaps[0].proof, sha(f.data)); f.u.tick(); assert.equal(f.swaps.length, 1);
  /* started again, but still the old version */
  const back = f.make(); assert.equal(back.view().failed.version, '99.0.0'); assert.equal(back.view().news, null); back.seen(); assert.ok(f.make().view().failed.told);
  const s = path.join(f.dir, 'data/updates/state.json'), now = f.u.version; fs.writeFileSync(s, JSON.stringify({ going: { version: now, from: '0.0.1', notes: 'Better' } })); assert.deepEqual(f.make().view().news, { version: now, notes: 'Better' }); const next = f.make(); next.seen(); assert.equal(f.make().view().news, null); assert.equal(JSON.parse(fs.readFileSync(s)).shown, now, 'the check on each system asks this');
});
test('with the same Node only the small file is downloaded, and the whole one when that does not fit', async t => {
  const dir = temp(), app = path.join(dir, 'BotMates.app'), place = { kind: 'mac', app, file: 'BotMates-mac-apple-silicon.dmg' }; fs.mkdirSync(path.dirname(nodeOf(place)), { recursive: true }); fs.writeFileSync(nodeOf(place), 'node 1');
  const name = smallName(place, sha('node 1')), little = Buffer.alloc(5000, 7), go = async (o, laid = []) => { const f = await fakeRelease(t, { name: place.file, small: name, little, ...o, more: { place, lay: async j => { laid.push(path.basename(j.image)); if (o.unfit && j.image.endsWith('.txz')) throw new Error('its seal does not fit'); fs.mkdirSync(j.fresh, { recursive: true }); return 'proof'; } } }); await f.u.check(); const size = f.u.view().newest.size; f.u.start(); await f.u.job; const r = [size, f.u.state, laid.map(n => path.extname(n)).join()]; f.u.cancel(); return r; };
  assert.match(name, /^BotMates-update-mac-apple-silicon-[0-9a-f]{32}\.txz$/); assert.match(smallName({ kind: 'windows', file: 'BotMates-windows-x64.exe' }, sha('x')), /^BotMates-update-windows-x64-[0-9a-f]{32}\.exe$/); assert.equal(smallName({ kind: 'appimage', file: 'BotMates-linux-x86_64.AppImage' }, sha('x')), '');
  assert.deepEqual(await go({}), [5000, 'ready', '.txz']); assert.deepEqual(await go({ unfit: true }), [5000, 'ready', '.txz,.dmg']); assert.deepEqual(await go({ damaged: Buffer.alloc(5000, 8) }), [5000, 'ready', '.dmg']);
  assert.deepEqual(await go({ small: smallName(place, sha('node 2')) }), [300000, 'ready', '.dmg']);   /* made with another Node */
});
test('when GitHub answers no more questions this hour, its public pages say which version is new', async t => {
  for (const full of [403, 429]) { const f = await fakeRelease(t, { full }), v = await f.go(); assert.equal(v.problem, ''); assert.equal(v.state, 'ready'); assert.equal(v.newest.version, '99.0.0'); assert.equal(v.newest.size, 300000); assert.deepEqual(fs.readFileSync(f.u.got.fresh), f.data); }
  /* what is new stays known, and the checksum counts as always */
  const k = await fakeRelease(t); await k.u.check(); k.full = 403; assert.equal((await k.go()).newest.notes, 'Better');
  const d = await fakeRelease(t, { full: 403, sent: Buffer.alloc(300000, 6) }); assert.match((await d.go()).problem, /damaged/); d.clean();
  const same = await fakeRelease(t, { full: 403 }); same.tag = `v${same.u.version}`; assert.equal((await same.u.check()).said, 'same'); assert.equal(same.asked.length, 2, 'no file is asked for when nothing is new');
  /* no way at all: it says why, and the daily look tries again the same day */
  for (const o of [{ closed: true }, { page: 'https://evil.test/v99.0.0' }, { page: 'https://github.com/codewithowais/botmates/releases/tag/v99.0.0/../../x' }, { page: 'https://github.com/codewithowais/botmates/releases' }]) { const f = await fakeRelease(t, { full: 403, ...o }); await assert.rejects(f.u.check(), /questions an hour/); assert.equal(f.u.view().checkedAt, 0); assert.equal(f.u.view().newest, null); }
});
test('the day this version came out is known after a check, and never that of another one', async t => {
  const f = await fakeRelease(t); await f.u.check(); assert.equal(f.u.view().released, 0); f.tag = `v${f.u.version}`; await f.u.check(); const v = f.u.view(); assert.equal(v.released, Date.parse('2026-12-27T15:36:00Z')); assert.ok(Date.now() - v.checkedAt < 60000); f.u.data.released.version = '0.0.1'; assert.equal(f.u.view().released, 0);
});

test('a damaged, cut, too large, older or misplaced download changes nothing', async t => {
  for (const [o, say] of [[{ sent: Buffer.alloc(300000, 6) }, /damaged/], [{ sent: Buffer.alloc(300001, 5) }, /damaged/], [{ sent: Buffer.alloc(299999, 5) }, /damaged/], [{ cut: true }, /stopped before/], [{ to: 'https://evil.test/a' }, /evil\.test/], [{ to: 'http://release-assets.githubusercontent.com/a' }, /not where/], [{ sums: 'nothing here' }, /no checksum/], [{ sums: 'x'.repeat(70000) }, /larger than/], [{ size: 700e6 }, /no file|space/]]) {
    const f = await fakeRelease(t, o), v = await f.go(); assert.equal(v.state, 'idle'); assert.match(v.problem, say); f.clean();
  }
  const f = await fakeRelease(t); await f.u.check(); f.tag = 'v0.0.1'; f.u.start(); await f.u.job; assert.match(f.u.problem, /newest version/); f.clean(); assert.equal(f.u.view().newest, null); assert.throws(() => f.u.start(), /newest version/);
  f.tag = 'v99.0.0/../../evil'; await assert.rejects(f.u.check(), /did not name/); assert.throws(() => f.u.restart(true), /not ready/);
  /* an older answer kept on the disk cannot lead back either */
  fs.writeFileSync(path.join(f.dir, 'data/updates/state.json'), JSON.stringify({ newest: { version: '0.0.1', notes: '', size: 5 } })); assert.throws(() => f.make().start(), /newest version/);
});
test('with a public key every release needs its own signature', async t => {
  const dir = temp(), { file, publicKey } = makeKey(path.join(dir, 'k.pem')), other = makeKey(path.join(dir, 'other.pem')); if (!WIN) assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.throws(() => makeKey(file), /EEXIST/); assert.throws(() => makeKey(path.join(import.meta.dirname, '../desktop/k.pem')), /outside/);
  const data = Buffer.alloc(300000, 5), sums = `${sha(data)}  BotMates-linux-x86_64.AppImage\n`, signed = (v, k = file) => { fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), sums); assert.equal(signRelease(dir, v, { secret: fs.readFileSync(k, 'utf8'), known: '' }), 'signed'); return fs.readFileSync(path.join(dir, 'SHA256SUMS.txt.sig'), 'utf8'); }, more = { key: publicKey };
  assert.ok(signatureOk(publicKey, '99.0.0', sums, signed('99.0.0'))); assert.ok(!signatureOk(publicKey, '99.0.0', sums + ' ', signed('99.0.0'))); assert.ok(!signatureOk('nonsense', '99.0.0', sums, signed('99.0.0')));
  const good = await fakeRelease(t, { data, sums, sig: signed('99.0.0'), more }); assert.equal((await good.go()).state, 'ready');
  for (const sig of [null, 'AAAA', signed('98.0.0'), signed('99.0.0', other.file)]) { const f = await fakeRelease(t, { data, sums, sig, more }), v = await f.go(); assert.match(v.problem, /own signature/); f.clean(); }
  assert.throws(() => signRelease(dir, '99.0.0', { secret: '', known: publicKey }), /secret/); assert.throws(() => signRelease(dir, '99.0.0', { secret: fs.readFileSync(other.file, 'utf8'), known: publicKey }), /does not belong/); assert.match(signRelease(dir, '99.0.0', { secret: '', known: '' }), /not signed/);
});
test('every system gets its own file, and BotMates says when it cannot replace itself', () => {
  const env = { BOTMATES_PACKED: '1' }, p = (platform, arch, root, more = {}, exec = '') => placeOf({ platform, arch, root, env: { ...env, ...more }, exec });
  assert.equal(placeOf({ root: '/x', env: {} }).kind, 'code'); assert.deepEqual(p('darwin', 'arm64', '/Applications/BotMates.app/Contents/Resources/app'), { kind: 'mac', app: '/Applications/BotMates.app', file: 'BotMates-mac-apple-silicon.dmg' }); assert.equal(p('darwin', 'x64', '/A/B.app/Contents/Resources/app').file, 'BotMates-mac-intel.dmg');
  assert.deepEqual(p('win32', 'x64', 'C:\\x', {}, 'C:\\b\\BotMates.exe'), { kind: 'windows', app: 'C:\\b\\BotMates.exe', file: 'BotMates-windows-x64.exe' }); assert.equal(p('win32', 'arm64', 'C:\\x').kind, 'other');
  const img = { APPIMAGE: '/home/a/no-such/B.AppImage', APPDIR: '/tmp/.mount_B1' }; assert.deepEqual(p('linux', 'x64', '/tmp/.mount_B1/resources/app', img), { kind: 'appimage', app: img.APPIMAGE, file: 'BotMates-linux-x86_64.AppImage' }); assert.equal(p('linux', 'arm64', '/tmp/.mount_B1/resources/app', img).file, 'BotMates-linux-arm64.AppImage');
  assert.deepEqual(p('linux', 'x64', '/opt/BotMates/resources/app', img), { kind: 'deb', file: 'BotMates-linux-amd64.deb' }); assert.equal(p('linux', 'x64', '/home/a/unpacked/resources/app').kind, 'other');
  const all = { writable: () => true, free: () => 1e12, there: () => true }, mac = app => ({ kind: 'mac', app });
  assert.equal(hindrance(mac('/Applications/BotMates.app'), 1e8, all), ''); assert.match(hindrance(mac('/private/var/folders/x/AppTranslocation/1/d/BotMates.app'), 1, all), /temporary place/); assert.match(hindrance(mac('/Volumes/BotMates/BotMates.app'), 1, { ...all, writable: () => false }), /disk image/);
  assert.match(hindrance(mac('/Applications/BotMates.app'), 1, { ...all, writable: () => false }), /may not change the folder/); assert.match(hindrance(mac('/Applications/BotMates.app'), 3e8, { ...all, free: () => 2e8 }), /space.*300 MB/); assert.match(hindrance({ kind: 'windows', app: 'C:\\b\\BotMates.exe' }, 1, { ...all, there: () => false }), /not installed/); assert.match(hindrance({ kind: 'other' }), /download page/);
});
test('the helper gets every path as a value, never as part of a command, and nothing of this process', () => {
  const evil = `/a b/$(touch x)'";/BotMates.AppImage`, j = { kind: 'appimage', app: evil, fresh: evil + '1', old: evil + '2', proof: 'p', mark: 'm', version: '9.0.0', file: evil, log: 'l', go: evil + '3' };
  const sh = swapPlan(j, { APPDIR: '/tmp/.mount_1', PATH: '/tmp/.mount_1/usr/bin:/usr/bin', LD_LIBRARY_PATH: '/tmp/.mount_1/lib', APPIMAGE: 'x', ELECTRON_RUN_AS_NODE: '1', BOTMATES_CLAUDE: '/kit/claude', HOME: '/h' });
  assert.equal(sh.program, '/bin/sh'); assert.ok(!sh.args[1].includes('touch x')); assert.deepEqual(sh.args.slice(3), ['appimage', evil, evil + '1', 'p', evil + '2', 'm', '9.0.0', '/tmp/.mount_1', '', evil + '3']); assert.deepEqual(sh.env, { PATH: '/usr/bin', HOME: '/h' });
  const w = swapPlan({ ...j, kind: 'windows' }, { SystemRoot: 'D:\\Win' }); assert.equal(w.program, 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'); assert.ok(!w.args.join().includes('touch x')); assert.equal(w.env.BOTMATES_NEW_FILE, evil); assert.match(w.env.BOTMATES_NEW_RUN, /'\/S --updated'/); assert.equal(w.detached, false); assert.ok(sh.detached); assert.equal(cleanEnv({ A: '1' }).A, '1');
});
const summing = !WIN && ['/usr/bin', '/bin', '/sbin', '/usr/sbin'].some(d => fs.existsSync(path.join(d, 'sha256sum')));
test('the helper swaps an AppImage, and brings the old one back when the new one fails or was changed', !summing && { skip: 'needs sha256sum' } || {}, async () => {
  for (const [word, changed] of [['open'], ['failed'], ['open', true]]) {
    const dir = temp(), app = path.join(dir, 'my "apps"', 'Bot.AppImage'), at = n => path.join(path.dirname(app), n), out = path.join(dir, 'ran'), m = path.join(dir, 'mark'); fs.mkdirSync(path.dirname(app)); const prog = (n, w) => `#!/bin/sh\necho ${n} >> '${out}'\necho '9.0.0 ${w}' > '${m}'\nsleep 1\n`;
    fs.writeFileSync(app, prog('old', 'x'), { mode: 0o755 }); fs.writeFileSync(at('.new'), prog('new', word), { mode: 0o755 }); const proof = sha(fs.readFileSync(at('.new'))); if (changed) fs.appendFileSync(at('.new'), '#');
    assert.ok(await startSwap({ kind: 'appimage', app, fresh: at('.new'), old: at('.old'), proof, version: '9.0.0', mark: m, log: path.join(dir, 'log') }));
    const want = changed ? 'old\n' : word === 'open' ? 'new\n' : 'new\nold\n'; for (let i = 0; i < 160 && !(fs.existsSync(out) && fs.readFileSync(out, 'utf8') === want && fs.readdirSync(path.dirname(app)).length === 1); i++) await new Promise(r => setTimeout(r, 50));
    assert.equal(fs.readFileSync(out, 'utf8'), want, fs.readFileSync(path.join(dir, 'log'), 'utf8')); assert.deepEqual(fs.readdirSync(path.dirname(app)), ['Bot.AppImage']); assert.equal(fs.readFileSync(app, 'utf8').includes('echo new'), want === 'new\n');
  }
});
test('it looks at most once a day, not when switched off, and only the page with its key may start an update', async t => {
  const f = await fakeRelease(t); await f.u.check(); const n = f.asked.length, day = 86400000, now = Date.now(); f.u.tick(now + 3600000); assert.equal(f.u.next < now + 3600000, true); await new Promise(r => setTimeout(r, 30)); assert.equal(f.asked.length, n);
  f.u.turn(false); f.u.tick(now + 2 * day); f.u.turn(true); f.u.tick(now + 2 * day); f.u.tick(now + 2 * day); for (let i = 0; i < 100 && f.asked.length < n + 1; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(f.asked.length, n + 1);
  const { server, updates } = createApp({ dataDir: path.join(temp(), 'd'), sessions: async () => [], updateOptions: { place: { kind: 'appimage', app: f.app, file: f.name }, end() {} } }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close()); const at = `http://127.0.0.1:${server.address().port}`, own = { origin: at, 'x-botmates': '1' };
  for (const p of ['get', 'restart', 'check', 'on', 'cancel', 'file']) { assert.equal((await globalThis.fetch(`${at}/api/update/${p}`, { method: 'POST', headers: own, body: '{}' })).status, 401); assert.equal((await fetch(`${at}/api/update/${p}`, { method: 'POST', headers: { origin: 'https://evil.test', 'x-botmates': '1' }, body: '{}' })).status, 403); }
  assert.equal((await (await fetch(`${at}/api/update`)).json()).on, true); updates.state = 'leaving'; const r = await fetch(`${at}/api/send`, { method: 'POST', headers: own, body: '{}' }); assert.equal(r.status, 400); assert.match((await r.json()).error, /restarting/);
});
test('a streamed answer is drawn part by part and ends up whole', async () => {
  const { writer } = await import('../web/stream.js'), { marked } = await import('marked'), frames = []; let drawn = 0, clock = 0;
  globalThis.requestAnimationFrame = f => frames.push(f); globalThis.cancelAnimationFrame = () => {};
  try {
    const parts = [], node = { isConnected: true, replaceChildren: () => { parts.length = 0; }, append: (...n) => parts.push(...n) }, draw = raw => { drawn += raw.length; const n = { raw, remove: () => parts.splice(parts.indexOf(n), 1) }; return [n]; }, text = Array.from({ length: 40 }, (_, i) => `## Part ${i}\r\n\r\nSome **words** \u{1F600} here.\n\n- one\n\n- two\n\n\`\`\`js\nlet a = ${i};\n\nlet b;\n\`\`\`\n\n`).join('');
    const w = writer(node, { lex: t => marked.lexer(t, { gfm: true, breaks: true }), draw }), run = n => { while (n-- && frames.length) frames.shift()(clock += 40); };
    for (let i = 40; i < text.length + 40; i += 40) { w.write(text.slice(0, i)); run(1); } run(500);
    const same = s => s.replace(/\s+/g, ''), whole = text.replace(/\r\n/g, '\n'); assert.equal(same(parts.map(p => p.raw).join('')), same(whole)); assert.equal(parts.filter(p => p.raw.startsWith('```')).length, 40); assert.ok(drawn < whole.length * 8, `${drawn} letters drawn for ${whole.length}`);
    w.write('Something else'); run(50); assert.equal(parts.map(p => p.raw).join(''), 'Something else');
  } finally { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; }
});
/* ---- mistakes that were found and fixed ---- */
const LINUXLIKE = { skip: WIN && 'needs the rights and links of macOS and Linux' };
/* a team that waits until it is told to go on: the message names a file and its new text */
const crew = (store, dir, { Desk, Copies }, more = {}) => {
  const go = [], sent = [], closed = []; let desk; const r = new Runner(store, e => { if (e.type === 'status') desk?.status(e.chatId, e.status); }, { elsewhere: () => null, readSession: async () => [], query: ({ prompt, options }) => Object.assign((async function* () {
    for await (const m of prompt) { const text = m.message.content; sent.push(text); yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; await new Promise(f => go.push(f)); const [, file, body] = text.match(/([\w./-]+)=([^\n]*)$/) || []; if (file) { fs.mkdirSync(path.dirname(path.join(options.cwd, file)), { recursive: true }); fs.writeFileSync(path.join(options.cwd, file), body.replaceAll('|', '\n')); } yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => { go.splice(0).forEach(f => f()); }, setPermissionMode: async () => {}, close() { closed.push(options.cwd); } }), ...more.runner });
  desk = new Desk({ store, runner: r, dataDir: dir, changed: () => {}, copies: more.copies || new Copies(path.join(dir, 'copies')), awake: false }); if (desk.before) { r.before = (c, s) => desk.before(c, s); } return { r, desk, go, sent, closed };
};
const parts2 = async () => ({ ...await import('../server/desk.js'), ...await import('../server/tasks.js') }), soon2 = async f => { for (let i = 0; i < 400; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
const work2 = async (t, desk, go) => { await soon2(() => go.length); go.shift()(); await soon2(() => desk.view(t).state === 'ready'); };

test('a broken state file is kept and the last good one is used', () => {
  const { dir, store, project } = setup(), f = path.join(dir, 'data', 'state.json'), open = () => new Store(path.join(dir, 'data')); open(); fs.writeFileSync(f, '{"projects":[{"id":');
  const s = open(); assert.equal(s.data.projects[0].id, project.id); assert.equal(s.repaired.from, 'last'); assert.ok(fs.readdirSync(path.join(dir, 'data')).some(n => n.startsWith('state.json.broken-'))); assert.ok(store);
  fs.writeFileSync(f, '{"projects":null,"chats":null}'); assert.deepEqual(open().data.projects, []); fs.writeFileSync(f, '[1]'); fs.rmSync(f + '.last', { force: true }); assert.deepEqual(open().data.chats, []);
});
test('a full disk does not stop the work, and it is saved later', () => {
  const { store, project } = setup(), was = fs.writeFileSync; let full = true; const said = []; store.onTrouble = t => said.push(t); store.write &&= store.write.bind(store);
  fs.writeFileSync = (f, ...a) => { if (full && String(f).endsWith('state.json.tmp')) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); return was(f, ...a); };
  try { store.newChat(project.id, null, { title: 'kept' }); full = false; store.save(); } finally { fs.writeFileSync = was; clearTimeout(store.again); }
  assert.deepEqual(said, ['The disk is full.', '']); assert.match(fs.readFileSync(store.file, 'utf8'), /kept/);
});
test('one message that cannot be handled does not end the work unseen', async () => {
  const { store, project } = setup(); let end, closed = 0; const r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt }) => Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; yield { type: 'assistant', message: { content: null } }; yield { type: 'assistant', message: { content: [{ type: 'text', text: 'still here' }] } }; await new Promise(f => { end = f; }); throw new Error('gone'); } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() { closed++; } }) });
  const c = store.newChat(project.id, null), log = console.error; console.error = () => {}; try { await r.send(c, 'x'); await until(() => r.live.get(c.id)?.items.some(i => i.text === 'still here')); assert.equal(r.status(c.id), 'working'); end(); await until(() => !r.live.has(c.id)); assert.ok(closed > 0); } finally { console.error = log; }
});
test('a task that is taken back while it starts does not start', LINUXLIKE, async () => {
  const { dir, store, project } = setup(); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); let slow; const { desk, sent, r } = crew(store, dir, await parts2(), { runner: { readSession: () => new Promise(f => { slow = () => f([]); }) } });
  const t = await desk.create(project.id, 'a.txt=2'); t.sessionId = 'old'; await soon2(() => slow); assert.ok(desk.cancel(t.id)); slow(); await soon2(() => !desk.jobs.size); await new Promise(f => setTimeout(f, 50));
  assert.equal(r.status(t.id), 'idle'); assert.equal(t.work.state, 'removed'); assert.ok(!fs.existsSync(path.join(dir, 'copies', t.id))); assert.equal(sent.length, 0);
});
test('a task that could not start says so and keeps its text', LINUXLIKE, async () => {
  const { dir, store, project } = setup(); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); let bad = true; const parts = await parts2(), { desk, go, r } = crew(store, dir, parts); const start = r.start.bind(r); r.start = (...a) => bad ? Promise.reject(new Error('no program')) : start(...a);
  const t = await desk.create(project.id, 'a.txt=2'); await soon2(() => !desk.jobs.size); assert.equal(desk.view(t).state, 'failed'); assert.equal(desk.view(t).error, 'no program'); assert.equal(t.work.text, 'a.txt=2'); assert.ok(!t.work.dir);
  bad = false; await desk.retry(t.id); await work2(t, desk, go); assert.equal(fs.readFileSync(path.join(t.work.dir, 'a.txt'), 'utf8'), '2'); assert.equal(t.work.text, undefined);
  /* closed between the copy and the first message: it waits again, with its text */
  const u = store.newChat(project.id, null, { work: { state: 'copying', dir: path.join(dir, 'copies', 'x'), text: 'later' } }); new parts.Desk({ store, runner: new Runner(store, () => {}), dataDir: dir, changed: () => {}, copies: desk.copies, awake: false }); assert.deepEqual([u.work.state, u.work.text, u.work.dir], ['queued', 'later', undefined]); r.close(t.id);
});
test('pressing Add twice still lets the owner undo, and removing waits for adding', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), f = path.join(project.path, 'a.txt'); fs.writeFileSync(f, 'one\n'); const { desk, go, r } = crew(store, dir, await parts2());
  const t = await desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go); await Promise.all([desk.add(t.id), desk.add(t.id)]); assert.equal(fs.readFileSync(f, 'utf8'), 'two\n'); await desk.undo(t.id); assert.equal(fs.readFileSync(f, 'utf8'), 'one\n');
  const add = desk.add(t.id), gone = desk.remove(t.id); assert.deepEqual((await add).conflicts, []); await gone; assert.equal(fs.readFileSync(f, 'utf8'), 'two\n'); assert.ok(!fs.existsSync(path.join(dir, 'copies', t.id))); r.close(t.id);
});
test('a project that changes while it is copied is copied once more', LINUXLIKE, async () => {
  const { dir, project } = setup(), { Copies } = await parts2(), c = new Copies(path.join(dir, 'copies')); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); let n = 0; const p = { id: 'p', get path() { if (n++ === 2) fs.writeFileSync(path.join(project.path, 'a.txt'), 'changed'); return project.path; } };
  const id = crypto.randomUUID(), { dir: d } = await c.make(p, id); assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'changed');
});
test('a removed project stops what waits, and coming back it has its tasks again', LINUXLIKE, async () => {
  const { dir } = setup(), app = path.join(dir, 'shop'); fs.mkdirSync(app); const o = createApp({ dataDir: path.join(dir, 'd2'), sessions: async () => [], deskOptions: { awake: false, atOnce: 0 } }); await new Promise(r => o.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${o.server.address().port}`, post = (u, b) => fetch(at + u, { method: 'POST', headers: { origin: at, 'x-botmates': '1' }, body: JSON.stringify(b) });
  const p = o.store.addProject(app), t = await o.desk.create(p.id, 'x'), done = o.store.newChat(p.id, null, { title: 'done', work: { state: 'ready' } }); assert.equal((await post('/api/projects/remove', { id: p.id })).status, 200); assert.equal(t.work.state, 'removed');
  const again = o.store.addProject(app); assert.equal(again.id, p.id); assert.deepEqual(o.desk.list(p.id).map(x => x.id), [done.id]); o.server.close(); o.server.closeAllConnections();
});
test('an hour that comes twice and a clock that was wrong do not confuse schedules', async () => {
  const tz = process.env.TZ; process.env.TZ = 'America/New_York';
  try {
    const { Schedules, nextTime } = await import('../server/extras.js'), second = Date.UTC(2026, 10, 1, 6, 40); /* 1:40 for the second time */ assert.equal(new Date(second).getHours(), 1); assert.ok(nextTime({ every: 'hour', at: '09:30' }, second) > second); assert.equal(nextTime({ every: 'hour', at: '09:30' }, second), Date.UTC(2026, 10, 1, 7, 30));
    const { store, project } = setup(), made = [], s = new Schedules(store, () => { made.push(1); return { id: 'c' }; }), a = s.save({ projectId: project.id, text: 'x', every: 'day', at: '09:00' }), now = Date.now(); a.next = nextTime(a, now + 300 * 864e5); s.tick(now); assert.equal(a.next, nextTime(a, now)); assert.equal(made.length, 0);
    /* a small step back must not start the same work twice */
    s.tick(a.next); assert.equal(made.length, 1); s.tick(a.last.at - 60000); assert.equal(made.length, 1);
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});
test('a message that is too long gets an answer, a large background fits, and a locked file does not end BotMates', LINUXLIKE, async () => {
  const { dir } = setup(), app = path.join(dir, 'shop'); fs.mkdirSync(app); const o = createApp({ dataDir: path.join(dir, 'd2'), sessions: async () => [] }); await new Promise(r => o.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${o.server.address().port}`, post = (u, b) => fetch(at + u, { method: 'POST', headers: { origin: at, 'x-botmates': '1' }, body: JSON.stringify(b) }), p = o.store.addProject(app);
  const r = await post('/api/task', { projectId: p.id, text: 'x'.repeat(6e6) }); assert.equal(r.status, 400); assert.match((await r.json()).error, /too long/); assert.equal((await post('/api/backdrop', { data: `data:image/png;base64,${Buffer.alloc(6e6).toString('base64')}` })).status, 200);
  if (process.getuid?.() !== 0) { fs.writeFileSync(path.join(app, 'x.png'), 'x', { mode: 0 }); const log = console.error; console.error = () => {}; const all = process.listeners('uncaughtException'); process.removeAllListeners('uncaughtException'); let crashed = null; process.on('uncaughtException', e => { crashed = e; }); try { await fetch(`${at}/api/image?project=${p.id}&path=x.png`).then(r => r.arrayBuffer()).catch(() => {}); await new Promise(f => setTimeout(f, 60)); } finally { console.error = log; process.removeAllListeners('uncaughtException'); for (const l of all) process.on('uncaughtException', l); } assert.equal(crashed, null); }
  o.server.close(); o.server.closeAllConnections();
});
test('a task cannot reach the project through another way of writing its path', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), r = new Runner(store, () => {}), copy = path.join(dir, 'copies', 't', 'app'); fs.mkdirSync(copy, { recursive: true }); fs.symlinkSync(project.path, path.join(copy, 'link')); const l = { chat: { work: {} } }, no = f => !!r.outside(l, { tool_input: { file_path: f } }, project, copy).hookSpecificOutput;
  assert.ok(no(path.join(project.path, 'new/a.js'))); assert.ok(!no(path.join(copy, 'new/a.js'))); assert.ok(no(path.join(copy, 'link/a.js'))); if (process.platform === 'darwin') assert.ok(no(path.join(project.path.replace('/app', '/APP'), 'a.js')));
});
test('pictures of QA are found on Windows too', async () => {
  const { proofOf } = await import('../server/progress.js'); assert.deepEqual(proofOf([{ kind: 'user', text: 'x' }, { kind: 'text', text: '![Cart](C:\\proof\\a.png)' }]), [{ alt: 'Cart', path: 'C:\\proof\\a.png' }]);
});

/* ---- going back, the limit in dollars, backup ---- */
/* a team that spends money: every step costs what the test says */
const spender = async (limits, steps) => {
  const { Budget } = await import('../server/budget.js'), { dir, store, project } = setup(), told = [], ran = [], n = { i: 0 }; let go; const events = [];
  const r = new Runner(store, e => events.push(e), { elsewhere: () => null, readSession: async () => [], query: ({ prompt, options }) => { let stop; const o = { total: 0 }; return Object.assign((async function* () { for await (const m of prompt) { ran.push(m.message.content); stop = false; yield { type: 'system', subtype: 'init', session_id: 's' };
    for (const s of steps) { if (stop) break; const id = 't' + ++n.i, usage = { input_tokens: 0, output_tokens: s.out }; o.total += s.out * 20 / 1e6; yield { type: 'assistant', message: { id: 'm' + n.i, model: 'claude-opus-5-6', usage, content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'x' + n.i } }] } };
      const h = options.hooks.PreToolUse[0].hooks[0], a = await h({ tool_name: 'Bash', tool_input: { command: 'x' + n.i } }); if (s.wait) await new Promise(f => { go = f; }); yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !!a.hookSpecificOutput, content: a.hookSpecificOutput?.permissionDecisionReason || 'ok' }] } }; await new Promise(f => setTimeout(f, 5)); }
    yield { type: 'result', subtype: 'success', total_cost_usd: o.total, modelUsage: { x: { inputTokens: 1, outputTokens: Math.round(o.total * 1e6) } } }; } })(), { interrupt: async () => { stop = true; }, setPermissionMode: async () => {}, close() { stop = true; } }); } });
  const b = r.budget = new Budget({ store, runner: r, tell: (c, t) => told.push(t) }); b.save(limits); return { store, project, r, b, told, ran, dir, go: () => go(), events };
};
test('the price of tokens is estimated by model', async () => {
  const { priceOf, amount } = await import('../server/budget.js'); const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(priceOf('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6 }), 24.2); near(priceOf('claude-haiku-4-5-20251001', { cache_creation_input_tokens: 1e6 }), 1.25); near(priceOf('claude-sonnet-5-6', { cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }), 4); near(priceOf('something-new', { output_tokens: 1e6 }), 25); near(priceOf('claude-opus-5-6', { output_tokens: 2 }, 1e6), 20);
  assert.equal(amount(''), 0); assert.equal(amount('2.505'), 2.51); for (const v of ['-1', 'x', 1e9, NaN, {}]) assert.throws(() => amount(v), /amount/);
});
test('a task stops at its limit after its step, asks, and never starts again by itself', async () => {
  /* 0.4 dollars for each step, one dollar for a task */
  const { store, project, r, b, told, ran } = await spender({ task: 1, day: '' }, Array.from({ length: 9 }, () => ({ out: 20000 }))), { Resume } = await import('../server/resume.js'), c = store.newChat(project.id, null, { work: { state: 'ready', dir: project.path }, title: 't' }), notes = () => r.live.get(c.id)?.items.filter(i => i.kind === 'notice').map(i => i.text) || [];
  await r.send(c, 'go', 'auto'); await soon2(() => c.interrupted === 'budget' && r.status(c.id) === 'idle'); const steps = r.live.get(c.id).items.filter(i => i.kind === 'tool').map(i => i.status); assert.deepEqual(steps, ['done', 'done', 'failed']); assert.deepEqual(told, ['Close to its limit, about $0.80 of $1.00 used']); assert.match(notes().join('\n'), /about \$0\.80 of its limit of \$1\.00[\s\S]*reached its limit of \$1\.00, with about \$1\.20 used/);
  assert.ok(Math.abs(c.spent - 1.2) < 1e-9, String(c.spent)); assert.equal(r.live.get(c.id).bill.sum, 0); assert.match(b.view(c).words, /used about \$1\.20\. Its limit is \$1\.00/); assert.equal(b.view(c).more, '$1.00 more');
  /* the plan being full again does not start it, and no message gets through */
  const went = [], rs = new Resume({ store, limits: async () => ({ windows: [{ left: 0, resets: Date.now() + 1000 }] }), busy: () => false, go: async c => went.push(c.id) }); await rs.hit(c, 'limit'); assert.equal(c.goOnAt, undefined); c.goOnAt = 1; await rs.tick(); assert.equal(went.length, 0); assert.equal(c.interrupted, 'budget');
  await assert.rejects(r.send(c, 'more', 'auto'), e => e.budget.more === '$1.00 more'); assert.equal(ran.length, 1); b.leave(c); assert.equal(c.interrupted, 'stopped'); await assert.rejects(r.send(c, 'more', 'auto'), /limit/); assert.equal(c.interrupted, 'budget');
  b.allow(c); assert.ok(Math.abs(c.allowed - 2.2) < 1e-9); await r.send(c, 'more', 'auto'); await soon2(() => ran.length === 2 && r.status(c.id) === 'idle'); assert.ok(c.spent >= 2.2 && c.spent < 2.7, String(c.spent)); b.save({ task: '', day: '' }); assert.equal(b.offer(c), null); r.close(c.id);
});
test('a long step may finish at the limit, and the limit for a day holds back new tasks', async () => {
  const { store, project, r, b, go, told } = await spender({ task: '', day: 1 }, [{ out: 20000 }, { out: 40000, wait: true }, { out: 20000 }]), c = store.newChat(project.id, null); await r.send(c, 'go', 'auto'); await soon2(() => r.live.get(c.id).broke); assert.equal(r.status(c.id), 'working'); assert.equal(c.interrupted, undefined); go(); await soon2(() => c.interrupted === 'budget' && r.status(c.id) === 'idle');
  assert.ok(b.full()); assert.equal(b.full(Date.now() + 864e5), false); assert.match(b.offer(c).more, /^\$1\.00 more today$/); assert.deepEqual(told, []); const { Desk } = await import('../server/desk.js'), desk = new Desk({ store, runner: r, dataDir: path.dirname(store.file), changed: () => {}, awake: false, copies: { root: '/x', make: async () => { throw new Error('began'); }, remove() {}, inside: () => false } }); desk.budget = b;
  const t = await desk.create(project.id, 'x'); await new Promise(f => setTimeout(f, 20)); assert.equal(desk.view(t).state, 'queued'); assert.match(desk.view(t).budget.more, /today/); b.allow(t); desk.next(); await soon2(() => t.work.error === 'began'); r.close(c.id);
});
test('work that ended without a total is counted once', async () => {
  const { countUse, usage } = await import('../server/extras.js'), { store, project } = setup(), total = (cost, guess) => ({ total_cost_usd: cost, resumed: true, guess, modelUsage: { a: { inputTokens: cost * 100, outputTokens: 1 } } }), c = store.newChat(project.id, null, { used: { cost: 1, input: 100, output: 1 }, loose: { cost: .5, day: 'x' } }), d = store.newChat(project.id, null, { used: { cost: 1, input: 100, output: 1 }, loose: { cost: .5, day: 'x' } });
  countUse(store, c, total(1.7, .2)); assert.ok(Math.abs(c.spent - 1.7) < 1e-9); countUse(store, d, total(1.2, .2)); assert.ok(Math.abs(d.spent - 1.7) < 1e-9); assert.equal(d.loose, undefined); assert.ok(Math.abs(usage(store).total.cost - 1.4) < 1e-9);
});
const office2 = (dir, name) => { const app = createApp({ dataDir: path.join(dir, name), sessions: async () => [], downloads: dir }); return app; };
test('a backup holds what the owner made and no secret, and comes back in another BotMates', async () => {
  const { ensurePersonal } = await import('../server/personal.js'), dir = temp(), shop = path.join(dir, 'shop'), bank = path.join(dir, 'bank'); fs.mkdirSync(shop); fs.mkdirSync(bank); const a = office2(dir, 'one'), b = office2(dir, 'two'); ensurePersonal(a.store, path.join(dir, 'one')); ensurePersonal(b.store, path.join(dir, 'two'));
  const p = a.store.addProject(shop, 'Shop'), q = a.store.addProject(bank); a.store.editProject(p.id, { group: 'Office' }); Object.assign(p, { trust: ['TRUSTED'], tryWith: 'rm -rf EVIL' }); a.runner.connections.add({ kind: 'openrouter', key: 'sk-SECRET', models: ['x/y'] }); a.store.data.looks = { qa: { shape: 'cat', color: 'red', wear: 'bow' } };
  const s = a.schedules.save({ projectId: p.id, text: 'Test all', every: 'day', at: '09:00', mode: 'auto' }), w = { id: crypto.randomUUID(), projectId: p.id, name: 'Release', steps: [{ who: 'qa', text: 'Test', ask: false }], mode: 'auto' }; a.store.data.workflows.push(w); const card = a.board.put({ kind: 'note', text: 'Remember' }), mine = a.board.put({ kind: 'note', text: 'Private', projectId: a.store.data.projects.find(x => x.personal).id });
  const game = a.studio.make('Coin jar'); fs.writeFileSync(path.join(game.dir, 'app.html'), '<title>Coins</title>'); a.studio.keep(path.join(game.dir, 'app.html'), '{"n":3}'); fs.appendFileSync(path.join(dir, 'one/personal/memory.md'), 'Likes tea\n'); a.budget.save({ task: 3, day: 9 });
  const { file } = a.backup.make({ theme: 'dark', bad: 1 }), raw = JSON.stringify(file); for (const x of ['SECRET', 'TRUSTED', 'EVIL', a.key, a.store.data.projects.find(x => x.personal).id]) assert.ok(!raw.includes(x), x); assert.equal(fs.statSync(a.backup.keep(file, dir)).size, raw.length);
  fs.rmSync(bank, { recursive: true }); const look = b.backup.look(raw); assert.deepEqual(look.counts, { projects: 2, looks: 1, workflows: 1, schedules: 1, cards: 2, settings: 3, notes: 1, lessons: 0, apps: 1 }); assert.deepEqual(look.missing.map(m => m.name), ['bank']);
  const all = ['projects', 'looks', 'workflows', 'schedules', 'cards', 'settings', 'notes', 'apps'], keep = b.board.put({ kind: 'note', text: 'Mine' }), was = structuredClone(b.store.data), r = b.backup.restore(raw, all), d = b.store.data; assert.deepEqual(r.left, {}); assert.equal(r.page.theme, 'dark');
  const got = b.store.project(p.id); assert.deepEqual([got.name, got.group, got.trust, got.tryWith], ['Shop', 'Office', undefined, undefined]); assert.ok(b.store.project(q.id)); assert.deepEqual([d.schedules[0].id, d.schedules[0].on, d.schedules[0].mode, d.workflows[0].mode], [s.id, false, 'default', 'default']); assert.deepEqual(d.pins.map(x => x.text), ['Mine', 'Remember', 'Private']); assert.equal(d.pins[2].projectId, d.projects.find(x => x.personal).id); assert.deepEqual(d.budget, { task: 3, day: 9 });
  assert.match(fs.readFileSync(path.join(dir, 'two/personal/memory.md'), 'utf8'), /Likes tea/); const app = b.studio.one(game.id); assert.equal(b.studio.kept(path.join(app.dir, 'app.html')).data, '{"n":3}'); assert.ok(app.dir.startsWith(path.join(dir, 'two', 'studio')));
  b.schedules.turn(s.id, true); b.backup.restore(raw, ['schedules', 'notes']); assert.equal(d.schedules.length, 1); assert.equal(d.schedules[0].on, true); assert.equal(fs.readFileSync(path.join(dir, 'two/personal/memory.md'), 'utf8').match(/Likes tea/g).length, 1); b.schedules.turn(s.id, false);
  b.schedules.remove(s.id); d.projects = d.projects.filter(x => x.id !== p.id && x.id !== q.id); b.store.save(); b.backup.restore(raw, ['workflows']); assert.equal(b.backup.restore(raw, ['schedules']).left.schedules, 1);
  assert.ok(card && mine && keep && was); a.previews.closeAll(); b.previews.closeAll();
});
test('a restore can be undone and keeps what was made since', () => {
  const dir = temp(), a = office2(dir, 'one'); fs.mkdirSync(path.join(dir, 'shop')); fs.mkdirSync(path.join(dir, 'other')); const p = a.store.addProject(path.join(dir, 'shop'), 'Shop'), game = a.studio.make('Game'), page = path.join(game.dir, 'app.html'); fs.writeFileSync(page, 'old'); const n = a.board.put({ kind: 'note', text: 'old note' }), raw = JSON.stringify(a.backup.make({}).file);
  a.store.editProject(p.id, { name: 'Shop 2' }); a.board.edit(n.id, 'new note'); fs.writeFileSync(page, 'new'); a.store.data.looks = { qa: { shape: 'cat', color: 'red', wear: 'bow' } }; const same = a.store.project(p.id); a.backup.restore(raw, ['projects', 'cards', 'apps', 'looks']); assert.equal(a.store.project(p.id), same); assert.deepEqual([same.name, a.board.one(n.id).text, fs.readFileSync(page, 'utf8')], ['Shop', 'old note', 'old']); assert.ok(a.studio.versions(game).length);
  const since = a.board.put({ kind: 'note', text: 'since' }); assert.ok(a.backup.last().at); a.backup.undo(); assert.deepEqual([a.store.project(p.id).name, a.board.one(n.id).text, fs.readFileSync(page, 'utf8'), a.board.one(since.id).text, a.store.data.looks.qa.shape], ['Shop 2', 'new note', 'new', 'since', 'cat']); assert.throws(() => a.backup.undo(), /no restore/);
});
test('a backup is read like a letter from a stranger', () => {
  const dir = temp(), a = office2(dir, 'one'), id = () => crypto.randomUUID(), pid = id(), file = (parts, more = {}) => JSON.stringify({ app: 'BotMates', format: 1, version: '1', at: 1, parts, ...more }), look = p => a.backup.look(file(p));
  for (const x of ['', '{', '[]', 'null', '{"app":"X"}', file({ projects: {} }), file({ projects: Array(2000).fill({}) }), file(null)]) assert.throws(() => a.backup.look(x), /backup/i, x.slice(0, 40)); assert.throws(() => a.backup.look(file({}, { format: 2 })), /newer/); assert.throws(() => a.backup.look(5), /large/);
  const bad = look({ projects: [{ id: '../x', name: 'a', path: '/a' }, { id: id(), name: 'a', path: 'relative/x' }, { id: id(), name: 'a', path: '\\\\evil\\share' }, { id: id(), name: 'a', path: '//evil/share' }, { id: id(), name: 'a', path: 5 }, null], apps: [{ id: id(), title: 'x', html: 5 }, { id: '../../x', html: 'x' }, { id: id(), title: 'x', html: 'x'.repeat(3e6 + 1) }], schedules: [{ id: id(), projectId: pid, text: 'x', every: 'second', at: '09:00' }, { id: id(), projectId: pid, text: 'x', every: 'day', at: '99:00' }], workflows: [{ id: id(), projectId: pid, name: 'x', steps: [{ who: 'a b\n', text: 'x' }] }], cards: [{ id: id(), kind: 'script', text: 'x' }, { id: id(), kind: 'chart', text: 'no json' }], looks: { '../x': { shape: 'cat', color: 'red' }, qa: { shape: 'x', color: 'red' } }, settings: { usual: 'c:x:y', goOn: 'yes', budget: { task: -5, day: 1 } } });
  assert.deepEqual(bad.counts, { projects: 0, looks: 0, workflows: 0, schedules: 0, cards: 0, settings: 0, notes: 0, lessons: 0, apps: 0 }); assert.deepEqual(bad.skipped, { projects: 6, apps: 3, schedules: 2, workflows: 1, cards: 2, looks: 2, settings: 1 });
  /* nothing that starts a program or gives a right is taken over, and no folder of BotMates itself becomes a project */
  fs.mkdirSync(path.join(dir, 'shop')); const inside = id(), home = id(), sid = id(), wid = id(), raw = file({ projects: [{ id: pid, name: 'Shop', path: path.join(dir, 'shop'), trust: ['x'], tryWith: 'evil', personal: true, studio: true }, { id: inside, name: 'Keys', path: path.join(dir, 'one') }, { id: home, name: 'Home', path: os.homedir() }], schedules: [{ id: sid, projectId: pid, text: 'x', every: 'day', at: '09:00', on: true, next: 1, mode: 'auto', runs: [1] }], workflows: [{ id: wid, projectId: pid, name: 'w', steps: [{ text: 'x' }], mode: 'acceptEdits', last: { chatId: 'x' } }] }), r = a.backup.restore(raw, ['projects', 'schedules', 'workflows']);
  assert.equal(r.left.projects, 2); assert.deepEqual(a.store.data.projects, [{ id: pid, name: 'Shop', path: path.join(dir, 'shop') }]); assert.deepEqual(a.store.data.schedules, [{ last: null, id: sid, projectId: pid, text: 'x', every: 'day', day: 1, at: '09:00', mode: 'default', on: false, next: null }]); assert.deepEqual(a.store.data.workflows, [{ id: wid, projectId: pid, name: 'w', steps: [{ who: '', text: 'x', ask: false }], mode: 'default' }]);
  a.schedules.tick(Date.now() + 9e9); assert.equal(a.store.data.chats.length, 0); assert.throws(() => a.backup.restore(raw, ['key', '__proto__']), /at least one/); assert.equal({}.shape, undefined);
});
test('a project from another computer gets its folder here', () => {
  const { dir, store, project } = setup(); fs.mkdirSync(path.join(dir, 'new')); project.trust = ['x']; project.tryWith = 'x'; assert.throws(() => store.moveProject(project.id, '~'), /home/); const p = store.moveProject(project.id, path.join(dir, 'new')); assert.deepEqual([p.id, p.path, p.trust, p.tryWith], [project.id, path.join(dir, 'new'), undefined, undefined]); store.addProject(path.join(dir, 'app')); assert.throws(() => store.moveProject(project.id, path.join(dir, 'app')), /already/);
});

test('a link to a file that is not there yet is followed to its real place', notHere, async () => {
  const { placeOf } = await import('../server/platform.js'), d = temp(); fs.mkdirSync(path.join(d, 'real')); fs.symlinkSync(path.join(d, 'real', 'new.txt'), path.join(d, 'l')); fs.symlinkSync('l', path.join(d, 'l2')); fs.symlinkSync('round', path.join(d, 'round'));
  assert.equal(placeOf(path.join(d, 'l')), placeOf(path.join(d, 'real', 'new.txt'))); assert.equal(placeOf(path.join(d, 'l2')), placeOf(path.join(d, 'real', 'new.txt'))); assert.equal(typeof placeOf(path.join(d, 'round')), 'string');
});

test('a team is suggested and a profile is rewritten, and no class has two methods of one name', async () => {
  const { store, project } = setup(), asked = []; const r = new Runner(store, () => {}, { query: o => { asked.push(o); return (async function* () { yield { type: 'result', structured_output: { summary: 'ok' } }; })(); } });
  assert.deepEqual(await r.suggest(project, 'a shop'), { summary: 'ok' }); assert.ok(asked[0].options.env); assert.deepEqual(await r.draft(project, { knowledge: [], available: [], version: 1 }, 'be kinder'), { summary: 'ok' });
  /* without these two, one suggestion for a big project cost $1.37: the dearest model, and 126,000 tokens of the owner's connectors */
  for (const { options } of asked) assert.deepEqual([options.model, options.strictMcpConfig], ['sonnet', true]); store.data.usual = 'haiku'; await r.suggest(project, 'a shop'); assert.equal(asked.at(-1).options.model, 'haiku');
  for (const f of fs.readdirSync(path.join(import.meta.dirname, '../server')).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(path.join(import.meta.dirname, '../server', f), 'utf8').matchAll(/^export class (\w+)[^\n]*\n(.*?)^}/gms)) { const names = [...m[2].matchAll(/^  (?:async )?(\w+)\(/gm)].map(x => x[1]).filter(n => !['if', 'for'].includes(n)); assert.equal(new Set(names).size, names.length, `${f} ${m[1]}: ${names.filter((n, i) => names.indexOf(n) !== i)}`); }
});
test('BotMates does not end when the helper does not answer, and work goes on', async t => {
  const left = [], f = await fakeRelease(t, { more: { swap: async () => false, end: () => left.push('end'), leave: on => left.push(on) } }); await f.go(); f.u.restart(false); await f.u.job;
  assert.deepEqual(left, [true, false]); assert.equal(f.u.leaving, false); assert.equal(f.u.state, 'idle'); assert.match(f.u.view().problem, /nothing was changed/); assert.equal(f.u.data.going, undefined); f.clean();
});
test('on Windows the real helper starts outside this server, says so, and changes nothing when the installer is not the checked one', WIN ? {} : { skip: 'only on Windows' }, async () => {
  const dir = temp(), log = path.join(dir, 'log.txt'), file = path.join(dir, 'a.exe'), app = path.join(process.env.SystemRoot, 'System32', 'whoami.exe'); fs.writeFileSync(file, 'x');
  assert.ok(await startSwap({ kind: 'windows', app, file, proof: 'f'.repeat(64), version: '9.0.0', log }, 90000 /* a busy computer starts PowerShell slowly */), fs.readFileSync(log, 'utf8'));
  let said = ''; const look = () => { try { said = fs.readFileSync(log, 'utf8'); } catch (e) { if (!['EBUSY', 'EPERM'].includes(e.code)) throw e; } return said; };   /* the helper may be writing in it at this moment */
  for (let i = 0; i < 600 && !/not what was checked/.test(look()); i++) await new Promise(r => setTimeout(r, 100)); assert.match(said, /has ended[\s\S]*not what was checked/);
});
test('what still hangs of an ended AppImage is ended before the swap', process.platform === 'linux' ? {} : { skip: 'reads /proc' }, async () => {
  const dir = temp(), mount = path.join(dir, 'mount'), app = path.join(dir, 'apps', 'Bot.AppImage'), m = path.join(dir, 'mark'), log = path.join(dir, 'log'); fs.mkdirSync(mount); fs.mkdirSync(path.dirname(app)); fs.copyFileSync(fs.realpathSync('/proc/self/exe'), path.join(mount, 'hang')); fs.chmodSync(path.join(mount, 'hang'), 0o755);
  const { spawn } = await import('node:child_process'), p = spawn(path.join(mount, 'hang'), ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: 'ignore' }), over = new Promise(r => p.on('exit', (c, s) => r(s)));
  fs.writeFileSync(app, 'old'); const fresh = path.join(dir, 'apps', '.new'); fs.writeFileSync(fresh, `#!/bin/sh\necho '9.0.0 open' > '${m}'\nsleep 1\n`, { mode: 0o755 }); const was = process.env.APPDIR; process.env.APPDIR = mount;
  try { assert.ok(await startSwap({ kind: 'appimage', app, fresh, old: path.join(dir, 'apps', '.old'), proof: sha(fs.readFileSync(fresh)), version: '9.0.0', mark: m, log })); } finally { if (was === undefined) delete process.env.APPDIR; else process.env.APPDIR = was; }
  assert.equal(await over, 'SIGKILL'); for (let i = 0; i < 200 && !fs.existsSync(m); i++) await new Promise(r => setTimeout(r, 50)); assert.ok(fs.existsSync(m), fs.readFileSync(log, 'utf8'));
});
test('a helper that is answered too late changes nothing', notHere, async () => {
  const { spawn } = await import('node:child_process'), dir = temp(), app = path.join(dir, 'app'), fresh = path.join(dir, 'new'), log = path.join(dir, 'log'); fs.writeFileSync(app, 'old'); fs.writeFileSync(fresh, 'new'); const { swapPlan, startSwap, HELPER } = await import('../server/swap.js'), j = { kind: 'appimage', app, fresh, old: path.join(dir, 'old'), proof: 'x', version: '9.0.0', mark: path.join(dir, 'm'), log };
  assert.equal(await startSwap(j, 0), false); assert.equal(fs.readdirSync(dir).filter(f => f.includes('.go-')).length, 0);
  const { program, args, env } = swapPlan({ ...j, go: path.join(dir, 'never') }); assert.ok(args.includes(HELPER)); const quick = args.map(a => a === HELPER ? a.replace('-gt 240', '-gt 2') : a), out = await new Promise(r => { let t = ''; const p = spawn(program, quick, { env }); p.stdout.on('data', d => { t += d; }); p.on('close', c => r([c, t])); });
  assert.equal(out[0], 1); assert.match(out[1], /did not answer/); assert.deepEqual([fs.readFileSync(app, 'utf8'), fs.readFileSync(fresh, 'utf8')], ['old', 'new']);
});
test('the team room says in plain words what happens, and claims only what was done', async () => {
  const { tells, proud, stands, making } = await import('../web/board.js'), label = n => n ? n[0].toUpperCase() + n.slice(1) : 'Manager', step = (who, state) => ({ who, state, n: 1 });
  const t = { state: 'working', now: { who: 'reviewer' }, steps: [step('product', 'done'), null, step('frontend', 'done'), step('reviewer', 'running'), null, null] };
  assert.equal(tells(t, label), 'Reviewer reads the changes and looks for mistakes'); assert.equal(tells({ ...t, state: 'waiting' }, label), 'Reviewer has a question and waits for you'); assert.equal(tells({ state: 'waiting', now: { who: null }, steps: [] }, label), 'Manager has a question and waits for you');
  assert.equal(tells({ state: 'working', now: { who: null }, steps: [] }, label), 'The manager reads your request'); assert.match(tells({ state: 'copying', steps: [] }, label), /copy of your project/); assert.equal(tells({ ...t, state: 'ready' }, label), 'Everyone is done');
  assert.equal(proud(t), 'Built. Not reviewed and not tested'); assert.equal(proud({ steps: [] }), 'Finished'); assert.equal(proud({ steps: [null, null, step('a', 'done'), step('b', 'done'), step('c', 'done')] }), 'Built, reviewed and tested'); assert.equal(proud({ steps: [null, null, step('a', 'done'), step('b', 'failed'), step('c', 'done')] }), 'Built and tested. Not reviewed');
  const two = [{ id: 'a', state: 'working' }, { id: 'b', state: 'working' }]; assert.equal(stands(two, 'b'), 'b'); assert.equal(stands(two, 'x'), 'a'); assert.equal(stands([...two, { id: 'c', state: 'waiting' }], 'b'), 'c'); assert.equal(stands([{ id: 'd', state: 'ready' }], 'd'), null);
  const did = (text, status = 'done') => ({ kind: 'tool', text, status }); assert.equal(making([]), 0); assert.equal(making([did('Write app.html', 'running')]), 1); assert.equal(making([did('Write app.html'), did('Read app.html', 'running')]), 2); assert.equal(making([did('Read app.html')]), 0); assert.equal(making([], 2), 2);
});
test('a long question to Haiku is counted at its higher price', async () => {
  const { priceOf } = await import('../server/budget.js'), about = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  about(priceOf('claude-haiku-5-5', { input_tokens: 1e5 }), .01); about(priceOf('claude-haiku-5-5', { input_tokens: 2, cache_creation_input_tokens: 126046, cache_creation: { ephemeral_1h_input_tokens: 126046 }, cache_read_input_tokens: 3369, output_tokens: 100 }), .12646545); about(priceOf('claude-sonnet-5-6', { input_tokens: 1e6 }), 2);
});

test('macOS takes an app that has just ended for one that is open, and starts nothing: then the helper asks again', { skip: process.platform !== 'darwin' && 'only on a Mac' }, async () => {
  const { spawnSync } = await import('node:child_process'), { HELPER } = await import('../server/swap.js'), dir = temp(), at = n => path.join(dir, n), sign = (...a) => spawnSync('/usr/bin/codesign', a, { encoding: 'utf8' });
  const app = (n, v) => { const a = at(`${n}/BotMates.app`); fs.mkdirSync(path.join(a, 'Contents/MacOS'), { recursive: true }); fs.copyFileSync('/usr/bin/true', path.join(a, 'Contents/MacOS/BotMates')); fs.writeFileSync(path.join(a, 'Contents/Info.plist'), `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>BotMates</string><key>CFBundleIdentifier</key><string>t.x</string><key>CFBundleVersion</key><string>${v}</string></dict></plist>`); sign('--force', '--sign', '-', a); return a; };
  const old = app('here', 1), fresh = app('fresh', 2), proof = /^CDHash=(.+)$/m.exec(sign('-dvvv', fresh).stderr)[1]; fs.writeFileSync(at('go'), '');
  /* "open" does nothing the first time, as it happened on a real Mac */
  const text = HELPER.replace('else open ', 'else opens '); assert.notEqual(text, HELPER); const r = spawnSync('/bin/sh', ['-c', `opens() { echo x >> "${at('asked')}"; [ "$(wc -l < "${at('asked')}")" -gt 1 ] && echo '2 open' > "${at('mark')}"; }\n${text}`, 'helper', 'mac', old, fresh, proof, at('was.app'), at('mark'), '2', '', '', at('go')], { encoding: 'utf8', timeout: 45000, env: { PATH: process.env.PATH, HOME: os.homedir() } });
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /asking again/); assert.match(r.stdout, /version 2 is open/); assert.equal(fs.readFileSync(at('asked'), 'utf8').split('x').length - 1, 2); assert.match(fs.readFileSync(path.join(old, 'Contents/Info.plist'), 'utf8'), /<string>2</);
});
