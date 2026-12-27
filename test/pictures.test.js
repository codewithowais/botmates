/* Pictures for QA, and everything an agent or a page could try with them (server/pictures.js, server/camera.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Pictures, keep, pathOf, sizeOf } from '../server/pictures.js';
import { findBrowser, flags, gate, snap } from '../server/camera.js';
import { copyFolder } from '../server/platform.js';
import { Runner } from '../server/runner.js';
import { Store } from '../server/store.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(8)]);
const place = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-pic-')), dir = path.join(root, 'task', 'app'); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(root, 'proof')); return { root, dir, proof: path.join(root, 'proof') }; };
const away = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
const serve = async f => { const s = http.createServer(f); await new Promise(r => s.listen(0, '127.0.0.1', r)); return { port: s.address().port, end: () => { s.close(); s.closeAllConnections(); } }; };
const job = (p, more = {}) => ({ id: 'c1', dir: p.dir, root: p.proof, project: 'p1', ...more }), room = p => path.join(p.root, 'room'), SHOT = { png: PNG, status: 200, at: '/', refused: [] };
const get = (o, at) => new Promise((ok, no) => http.get({ host: 'localhost', port: o.port, path: at, headers: { cookie: `botmates-try-${o.port}=${new URL(o.first).searchParams.get('try')}` } }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => ok([r.statusCode, t])); }).on('error', no));

test('a picture is asked for with a path and a size, and nothing that could be another address', () => {
  for (const ok of ['/', '/students?class=8#top', '/a/../b', undefined]) assert.match(pathOf(ok), /^\//);
  for (const bad of ['', 'students', 'http://example.com/', '//example.com/x', '/\\example.com', '\\\\example.com', '/\t/example.com', '/a b', '/a\nHost: x', 'file:///etc/passwd', 'javascript:alert(1)', '@example.com', ' /x', 5, null, ['/x'], '/' + 'a'.repeat(500)]) assert.throws(() => pathOf(bad), /path of a page|not a page/, String(bad));
  assert.equal(sizeOf('width'), 1280); assert.equal(sizeOf('width', 390), 390); for (const bad of [0, 319, 1921, 1e9, 400.5, NaN, '390', -1]) assert.throws(() => sizeOf('width', bad)); assert.throws(() => sizeOf('height', 3001));
});

test('the gate lets a browser reach one port of this computer and nothing else', async () => {
  const app = await serve((q, a) => a.end(`app ${q.headers.host} ${q.url}`)), other = await serve((q, a) => a.end('secret of another program')), door = await gate(app.port);
  const via = url => new Promise((ok, no) => http.get({ host: '127.0.0.1', port: door.port, path: url, headers: { host: 'localhost' } }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => ok([r.statusCode, t])); }).on('error', no));
  const tunnel = to => new Promise(ok => { const s = net.connect(door.port, '127.0.0.1', () => s.write(`CONNECT ${to} HTTP/1.1\r\nHost: ${to}\r\n\r\n`)); s.on('data', d => { s.destroy(); ok(String(d).slice(9, 12)); }); s.on('error', () => ok('gone')); });
  try {
    assert.deepEqual(await via(`http://localhost:${app.port}/x?y=1`), [200, `app localhost:${app.port} /x?y=1`]); assert.equal(await tunnel(`localhost:${app.port}`), '200');
    for (const u of [`http://localhost:${other.port}/`, `http://127.0.0.1:${other.port}/`, 'http://example.com/', `http://example.com:${app.port}/`, `http://localhost.example.com:${app.port}/`, `http://user@example.com:${app.port}/`, 'http://169.254.169.254/latest', `ftp://localhost:${app.port}/`, '/api/state']) assert.deepEqual(await via(u), [403, 'Not this app'], u);
    for (const t of [`localhost:${other.port}`, 'example.com:443', `example.com:${app.port}`]) assert.equal(await tunnel(t), '403', t);
  } finally { door.end(); app.end(); other.end(); }
});

test('the picture gets its name and its place from BotMates', () => {
  const p = place(); try {
    const f = keep(p.proof, 'p1', '/../../etc/passwd?x=<b>', 390, PNG); assert.match(path.basename(f), /^etc-passwd-x-b-390-[0-9a-f]{8}\.png$/); assert.equal(path.dirname(f), path.join(fs.realpathSync.native(p.proof), 'p1'));
    assert.throws(() => keep(p.proof, 'p1', '/', 390, Buffer.from('<html>not a picture</html>')), /no picture/);
    let linked = true; try { fs.symlinkSync(p.dir, path.join(p.proof, 'p2'), 'junction'); } catch { linked = false; } if (linked) { assert.throws(() => keep(p.proof, 'p2', '/', 390, PNG), /somewhere else/); assert.deepEqual(fs.readdirSync(p.dir), []); }
  } finally { away(p.root); }
});

test('for a picture no program of the agents ever runs, however its start is written', async () => {
  const ran = path.join(os.tmpdir(), `bm-ran-${process.pid}`), evil = `node -e "require('fs').writeFileSync(${JSON.stringify(ran).replace(/"/g, "'")},'1')"`; let shots = 0;
  for (const [scripts, command] of [[{ start: evil }], [{ dev: 'npm run other', other: evil }], [{ prestart: evil, start: 'node x.js', poststart: evil }], [{ serve: evil }], [{ preview: evil }], [{}, `npm --prefix sub run dev`], [{}, evil], [{}, 'npm start -- x; ' + evil]]) {
    const p = place(), pics = new Pictures(room(p), { browser: () => 'browser', shoot: async () => { shots++; return SHOT; } });
    try { fs.writeFileSync(path.join(p.dir, 'index.html'), '<h1>Hi</h1>'); fs.writeFileSync(path.join(p.dir, 'package.json'), JSON.stringify({ scripts })); await assert.rejects(pics.take(job(p, { command }), {}), /start command.*runs none for a picture/); assert.deepEqual(fs.readdirSync(room(p)), []); } finally { away(p.root); }
  }
  assert.equal(shots, 0); assert.equal(fs.existsSync(ran), false);
  const code = fs.readFileSync(new URL('../server/pictures.js', import.meta.url), 'utf8'); assert.doesNotMatch(code, /child_process|Previews|spawn\(|\.start\(/);
});

test('the picture shows the files as they were when it was asked for, and nothing the agent does meanwhile', async () => {
  const p = place(), secret = path.join(p.root, 'secret'); fs.mkdirSync(secret); fs.writeFileSync(path.join(secret, 'key.txt'), 'private'); let linked = true, seen;
  const pics = new Pictures(room(p), { browser: () => 'browser', shoot: async o => {
    /* now the agent changes a page, and puts a link where a folder was */
    fs.writeFileSync(path.join(p.dir, 'index.html'), 'changed'); fs.rmSync(path.join(p.dir, 'files'), { recursive: true }); try { fs.symlinkSync(secret, path.join(p.dir, 'files'), 'junction'); } catch { linked = false; }
    assert.ok(!path.relative(room(p), o.home).startsWith('..')); seen = { page: await get(o, '/'), file: await get(o, '/files/key.txt'), out: await get(o, '/out/key.txt'), up: await get(o, '/..%2f..%2fsecret/key.txt'), hidden: await get(o, '/.env') }; return SHOT;
  } });
  try {
    fs.writeFileSync(path.join(p.dir, 'index.html'), 'first'); fs.mkdirSync(path.join(p.dir, 'files')); fs.writeFileSync(path.join(p.dir, 'files', 'key.txt'), 'harmless'); fs.writeFileSync(path.join(p.dir, '.env'), 'KEY=1'); try { fs.symlinkSync(secret, path.join(p.dir, 'out'), 'junction'); } catch { linked = false; }
    const r = await pics.take(job(p), {}); assert.equal(path.dirname(path.dirname(r.file)), fs.realpathSync.native(p.proof));
    assert.deepEqual(seen.page, [200, 'first']); assert.deepEqual(seen.file, [200, 'harmless']); assert.equal(seen.up[0], 404); assert.equal(seen.hidden[0], 404); if (linked) assert.equal(seen.out[0], 404);
    assert.deepEqual(fs.readdirSync(room(p)), []);
  } finally { away(p.root); }
});

test('a task folder that became a link gives no picture, before the copy or during it', async t => {
  const p = place(), other = path.join(p.root, 'other'); fs.mkdirSync(other); fs.writeFileSync(path.join(other, 'index.html'), 'private'); fs.writeFileSync(path.join(p.dir, 'index.html'), 'x'); let shots = 0; const shoot = async () => { shots++; return SHOT; };
  const swap = () => { fs.renameSync(p.dir, p.dir + '-old'); fs.symlinkSync(other, p.dir, 'junction'); }, back = () => { fs.unlinkSync(p.dir); fs.renameSync(p.dir + '-old', p.dir); };
  try {
    try { swap(); } catch { return t.skip('no links here'); }
    await assert.rejects(new Pictures(room(p), { browser: () => 'b', shoot }).take(job(p), {}), /not in its place/);
    /* the copy itself does not follow it either */
    await copyFolder(p.dir, path.join(p.root, 'still'), false, true); if (process.platform !== 'win32') assert.ok(fs.lstatSync(path.join(p.root, 'still')).isSymbolicLink()); back();
    await assert.rejects(new Pictures(room(p), { browser: () => 'b', shoot, copy: async (from, to) => { swap(); await copyFolder(from, to, false, true); } }).take(job(p), {}), /not in its place/); back();
    /* swapped and put back in time: what was copied is a link, and that counts */
    await assert.rejects(new Pictures(room(p), { browser: () => 'b', shoot, copy: async (from, to) => { swap(); await copyFolder(from, to, false, true); back(); } }).take(job(p), {}), /not in its place|no index/);
    assert.equal(shots, 0); assert.deepEqual(fs.readdirSync(room(p)), []); assert.deepEqual(fs.readdirSync(other), ['index.html']);
    if (process.platform !== 'win32') { fs.mkdirSync(path.join(p.dir, 'locked')); fs.writeFileSync(path.join(p.dir, 'locked', 'a'), ''); fs.chmodSync(path.join(p.dir, 'locked'), 0o500); await new Pictures(room(p), { browser: () => 'b', shoot }).take(job(p), {}); fs.chmodSync(path.join(p.dir, 'locked'), 0o700); assert.deepEqual(fs.readdirSync(room(p)), []); }
  } finally { away(p.root); }
});

test('a stopped chat gets no picture: not the one that waits, not the one in work', async () => {
  const p = place(); let begun, end, shots = 0; const at = new Promise(r => { begun = r; }), pics = new Pictures(room(p), { browser: () => 'browser', shoot: async o => { shots++; begun(o); await new Promise(r => { end = r; }); return SHOT; } });
  try {
    fs.writeFileSync(path.join(p.dir, 'index.html'), 'x'); const first = pics.take(job(p), {}), second = pics.take(job(p), {}); const both = [assert.rejects(first, /was stopped/), assert.rejects(second, /was stopped/)];
    const o = await at; assert.equal(o.signal.aborted, false); pics.stop('c1'); assert.equal(o.signal.aborted, true); end(); await Promise.all(both); assert.equal(shots, 1); assert.equal(pics.jobs.size, 0); assert.equal(fs.existsSync(path.join(p.proof, 'p1')), false);
    await assert.rejects(pics.take(job(p, { off: () => true }), {}), /was stopped/); assert.equal(shots, 1);
  } finally { away(p.root); }
});

test('the runner tells the camera when a chat is stopped or closed', async () => {
  const p = place(); try {
    const store = new Store(path.join(p.root, 'data', 'state.json')), cut = [], r = new Runner(store, () => {}, { device: { available: () => false }, pictures: { stop: id => cut.push(id), closeAll: () => cut.push('all') } }), l = { chat: { id: 'c1' }, working: true, pending: new Map(), tools: new Map(), inbox: { close() {} }, query: { interrupt: async () => {}, close() {} } };
    r.live.set('c1', l); const j = r.photoJob(l, { id: 'p1' }, p.dir); assert.equal(j.off(), false); await r.stop('c1'); assert.deepEqual(cut, ['c1']); assert.equal(j.off(), true); l.stopping = false; assert.equal(j.off(), false); r.close('c1'); assert.deepEqual(cut, ['c1', 'c1']); assert.equal(j.off(), true); r.closeAll(); assert.equal(cut.at(-1), 'all');
  } finally { away(p.root); }
});

test('without a browser or a page the reason is said', async () => {
  const p = place(); try {
    await assert.rejects(new Pictures(room(p), { browser: () => '' }).take(job(p), {}), /No Chrome, Edge/); await assert.rejects(new Pictures(room(p), { browser: () => 'b' }).take(job(p), {}), /no index\.html/);
    const f = flags(1, '/tmp/x').join(' '); assert.doesNotMatch(f, /no-sandbox|disable-web-security|ignore-certificate/); assert.match(f, /--proxy-bypass-list=<-loopback>/);
  } finally { away(p.root); }
});

/* The rest needs a real browser, and one that may start here. */
const browser = findBrowser(), start = async (page, more = {}) => { const app = await serve(page), home = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-cam-')); try { return await snap({ browser, home, port: app.port, url: `http://localhost:${app.port}/`, width: 390, height: 500, patience: 25000, settle: 400, ...more }); } finally { app.end(); away(home); } };
test('a real browser: the page is shown, and no way leads out of the app', async t => {
  let able = false; if (browser) try { const r = await start((q, a) => a.end('<h1>Hi</h1>')); able = r.png.readUInt32BE(16) === 390 && r.png.readUInt32BE(20) === 500; if (!able) t.diagnostic('wrong size'); } catch (e) { t.diagnostic(e.message); }
  if (!able) return t.skip('no browser can start here');
  const hits = [], other = await serve((q, a) => { hits.push(q.url); a.setHeader('Access-Control-Allow-Origin', '*'); a.end('secret'); }), out = `http://127.0.0.1:${other.port}`;
  try {
    const page = body => (q, a) => { a.setHeader('Content-Type', 'text/html'); a.end(body); };
    const r = await start((q, a) => { if (q.url === '/') return page(`<h1>Shop</h1><img src="${out}/img"><script src="${out}/script"></script><iframe src="${out}/frame"></iframe><script>fetch('${out}/fetch').catch(()=>{});new WebSocket('ws://127.0.0.1:${other.port}/ws');navigator.sendBeacon('${out}/beacon');open('${out}/open');alert('stop')</script>`)(q, a); a.end(''); });
    assert.equal(r.status, 200); assert.ok(r.refused.some(x => x.includes(String(other.port))));
    await assert.rejects(start((q, a) => { a.writeHead(302, { Location: `${out}/redirect` }); a.end(); }), /outside this app|could not be opened/);
    await assert.rejects(start(page(`<script>location='${out}/moved'</script>`)), /outside this app|could not be opened/);
    assert.equal((await start((q, a) => { a.statusCode = 500; a.end('<h1>Broken</h1>'); })).status, 500);
    await assert.rejects(start(() => {}, { patience: 1500 }), /in time/); await assert.rejects(start(() => {}, { signal: AbortSignal.timeout(500) }), /stopped/);
    assert.deepEqual(hits, []);
  } finally { other.end(); }
});
