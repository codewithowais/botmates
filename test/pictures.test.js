/* Pictures for QA, and everything an agent or a page could try with them (server/pictures.js, server/camera.js). */
import './tidy.mjs';
import { away } from './room.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { Pictures, browsers, keep, pathOf, pictureServer, sizeOf } from '../server/pictures.js';
import { describeTool } from '../server/messages.js';
import { PICTURES, keyOf, stepsOf, waitsIn } from '../server/hands.js';
import { openBrowser } from './browser/chrome.mjs';
import { findBrowser, flags, gate, others, snap, tempFor } from '../server/camera.js';
import { copyFolder } from '../server/platform.js';
import { Runner } from '../server/runner.js';
import { kit } from '../server/kit.js';
import { clearAfter, ownerless } from '../server/platform.js';
import { makePlace } from '../server/owndata.js';
import { Store } from '../server/store.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(8)]);
const place = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-pic-')), dir = path.join(root, 'task', 'app'); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(root, 'proof')); return { root, dir, proof: path.join(root, 'proof') }; };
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

test('one page by its name is shown without a program, also where no index.html is, and nothing hidden or outside', async () => {
  const p = place(), at = [], pics = new Pictures(room(p), { browser: () => 'x', shoot: async o => { at.push([o.url, await (await fetch(o.first, { redirect: 'manual' })).status]); return SHOT; } });
  try {
    fs.mkdirSync(path.join(p.dir, 'docs')); fs.writeFileSync(path.join(p.dir, 'docs', 'looks.html'), '<h1>Looks</h1>'); fs.writeFileSync(path.join(p.dir, '.env.html'), 'x'); fs.writeFileSync(path.join(p.dir, 'package.json'), JSON.stringify({ scripts: { dev: 'node x' } }));
    await pics.take(job(p), { path: '/docs/looks.html' }); assert.match(at[0][0], /docs\/looks\.html$/); assert.equal(at[0][1], 200);
    for (const no of ['/docs/none.html', '/.env.html', '/docs/../../x.html', '/']) await assert.rejects(pics.take(job(p), { path: no }), no); assert.equal(at.length, 1); assert.ok(!fs.existsSync(path.join(p.dir, 'index.html')));
  } finally { away(p.root); }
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

/* A browser that answers as it is told: say(method, params) gives the answer, or sends whatever it likes. */
const acted = act => () => { const c = new EventEmitter(), out = new PassThrough(), inn = new PassThrough(); Object.assign(c, { pid: 1, exitCode: null, stdio: [null, null, null, out, inn], killed2: 0, kill() { c.killed2++; if (c.exitCode === null) { c.exitCode = 1; setImmediate(() => { inn.end(); c.emit('close'); }); } } }); acted.last = c;
  let rest = ''; out.on('data', d => { rest += d; const all = rest.split('\0'); rest = all.pop(); for (const t of all) { const m = JSON.parse(t), send = o => inn.write((typeof o === 'string' ? o : JSON.stringify(o)) + '\0'), url = `http://localhost:${acted.port}/`; act(m, send, c); if (m.method === 'Browser.close') { c.kill(); continue; }
    if (m.method === 'Page.navigate') send({ sessionId: 's', method: 'Page.loadEventFired', params: {} });
    send({ id: m.id, result: { targetId: 't', sessionId: 's', frameTree: { frame: { id: 'f', url, securityOrigin: url.slice(0, -1) } }, data: PNG.toString('base64') } }); } }); return c; };
test('nothing that a page or a browser says can end the server, only this picture', async () => {
  const app = await serve((q, a) => a.end('still here')), alive = async () => { const r = await fetch(`http://127.0.0.1:${app.port}/`); assert.equal(await r.text(), 'still here'); }, loose = []; acted.port = app.port;
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-own-')), heard = e => loose.push(e), shoot = act => snap({ browser: 'x', home: own, port: app.port, url: `http://localhost:${app.port}/`, width: 390, height: 500, patience: 4000, settle: 20, run: acted(act) }), at = (m, what) => m.method === 'Page.navigate' && what(), asks = (send, url) => send({ sessionId: 's', method: 'Network.requestWillBeSent', params: { request: { url } } });
  process.on('uncaughtException', heard); process.on('unhandledRejection', heard);
  try {
    /* addresses Node cannot read, and thousands of them */
    const odd = await shoot((m, send) => at(m, () => { for (const u of ['http://[bad', 'https://a b/', 'http://%zz/', 'http:', `http://localhost:${app.port}/own`, `ws://localhost:${app.port}/own`, 'data:,x']) asks(send, u); })); assert.deepEqual(odd.refused, ['an address that cannot be read']); await alive();
    const many = await shoot((m, send) => at(m, () => { for (let i = 0; i < 5000; i++) asks(send, `https://x${i}.${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(40)}.com/`); })); assert.equal(many.refused.length, 20); assert.ok(many.refused.every(x => x.length <= 200)); await alive();
    /* messages that are no messages */
    for (const t of ['{"id":', 'null', '[]x', '{"sessionId":"s","method":"Network.requestWillBeSent"}', '{"sessionId":"s","method":"Network.responseReceived","params":{"type":"Document","frameId":"f"}}', '\u0001\u0002']) { await assert.rejects(shoot((m, send) => at(m, () => send(t))), /could not be read/, t); assert.ok(acted.last.killed2, 'closed'); await alive(); }
    /* gone in the middle, in several ways */
    for (const what of [c => c.kill(), c => c.emit('error', new Error('x')), c => c.stdio[4].destroy(new Error('x')), c => c.stdio[3].destroy(new Error('x'))]) { await assert.rejects(shoot((m, send, c) => at(m, () => what(c))), /ended before/); await alive(); }
    /* one that does not exist */
    await assert.rejects(snap({ browser: path.join(os.tmpdir(), 'no-such-browser'), home: own, port: app.port, url: `http://localhost:${app.port}/`, width: 390, height: 500, patience: 4000 }), /ended before|in time/); await alive();
    const o = others(() => false); for (const x of [null, 5, {}, undefined, 'javascript:1']) o.add(x); assert.deepEqual(o.list(), []);
    await new Promise(r => setTimeout(r, 100)); assert.deepEqual(loose, []);
  } finally { process.off('uncaughtException', heard); process.off('unhandledRejection', heard); app.end(); }
});

/* The rest needs a real browser, and one that may start here. */
test('another program with the same port number on ::1 is never shown', async t => {
  const app = await serve((q, a) => a.end('mine')), s = http.createServer((q, a) => { a.writeHead(404); a.end(); }); if (!await new Promise(ok => { s.on('error', () => ok(false)); s.listen(app.port, '::1', () => ok(true)); })) { app.end(); return t.skip('no ::1 here'); }
  const door = await gate(app.port); try { for (const name of ['localhost', '127.0.0.1']) assert.equal(await new Promise((ok, no) => http.get({ host: '127.0.0.1', port: door.port, path: `http://${name}:${app.port}/`, agent: false }, a => { let x = ''; a.on('data', d => { x += d; }).on('end', () => ok(`${a.statusCode} ${x}`)); }).on('error', no)), '200 mine'); } finally { door.end(); app.end(); s.close(); s.closeAllConnections(); }
});
const browser = findBrowser(), start = async (page, more = {}) => { const app = await serve(page), home = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-cam-')); try { return await snap({ browser, home, port: app.port, url: `http://localhost:${app.port}/`, width: 390, height: 500, patience: 60000, settle: 400, ...more }); } finally { app.end(); /* Windows holds the files of a browser that has just ended for some seconds on a busy computer */ for (let i = 0; i < (process.platform === 'win32' ? 30 : 1); i++) { try { away(home); } catch { /* a closing browser may still write there. The system clears its temporary folder */ } if (!fs.existsSync(home)) break; if (process.platform === 'win32') await new Promise(r => setTimeout(r, 500)); } } };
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
    /* a page that asks for thousands of places and odd addresses, and a browser that is killed while it works */
    const wild = await start(page(`<h1>x</h1><script>for (let i = 0; i < 2000; i++) new Image().src = 'http://h' + i + '.test/'; for (const u of ['http://[::1%25a]/', 'http://xn--a/', 'http://a..b/', 'http://0x7f.1:${other.port}/', 'http://%6c/']) { try { new Image().src = u; fetch(u).catch(() => {}); } catch {} }</script>`)); assert.equal(wild.status, 200); assert.equal(wild.refused.length, 20);
    await assert.rejects(start(() => {}, { run: (...a) => { const c = spawn(...a); setTimeout(() => c.kill('SIGKILL'), 1200); return c; } }), /ended before/);
    assert.deepEqual(hits, []);
  } finally { other.end(); }
});

test('steps are plain words, and only the known ones', () => {
  assert.deepEqual(stepsOf(undefined), []); assert.deepEqual(stepsOf([{ do: 'click', on: 'Add' }, { do: 'press', on: 'Enter', ok: false }]), [{ do: 'click', on: 'Add', text: '', ok: true }, { do: 'press', on: '', text: 'Enter', ok: false }]);
  for (const bad of ['x', [null], [{ do: 'run', text: 'alert(1)' }], [{ do: 'click' }], [{ do: 'click', on: 5 }], [{ do: 'press', text: 'F13' }], [{ do: 'write', on: 'a', text: 'x'.repeat(2001) }], Array(61).fill({ do: 'read' })]) assert.throws(() => stepsOf(bad), /step/i);
});
test('keys are single ones and shortcuts, the way people write them', () => {
  const is = (t, key, code, modifiers, text) => assert.deepEqual([keyOf(t)?.key, keyOf(t)?.code, keyOf(t)?.modifiers, keyOf(t)?.text], [key, code, modifiers, text], t);
  is('k', 'k', 'KeyK', 0, 'k'); is('K', 'K', 'KeyK', 8, 'K'); is('Ctrl+K', 'k', 'KeyK', 2); is('cmd+shift+p', 'P', 'KeyP', 12); is('?', '?', 'Slash', 8, '?'); is('Shift+/', '?', 'Slash', 8, '?'); is('Ctrl+/', '/', 'Slash', 2); is('7', '7', 'Digit7', 0, '7'); is('Shift+Tab', 'Tab', 'Tab', 8); is('Cmd+Enter', 'Enter', 'Enter', 4); is('Space', ' ', 'Space', 0, ' ');
  for (const bad of ['F13', 'Ctrl+', 'ab', 'Hyper+k', 'constructor', 'toString+k', '', '\u00e9']) assert.equal(keyOf(bad), null, bad); assert.equal(stepsOf([{ do: 'press', text: 'Ctrl+K' }])[0].text, 'Ctrl+K');
});
test('a real browser: shortcuts reach the page, and a letter is written where the cursor is', async t => {
  if (!browser) return t.skip('no browser'); const PAGE = `<label>Search <input id="s"></label><p id="log">Keys:</p><script>addEventListener('keydown', e => { log.append(' [' + (e.ctrlKey ? 'ctrl ' : '') + (e.metaKey ? 'meta ' : '') + (e.shiftKey ? 'shift ' : '') + e.key + ' ' + e.code + ']'); if (e.ctrlKey && e.key === 'k') { e.preventDefault(); s.focus(); } })</script>`, press = text => ({ do: 'press', text }); let r;
  try { r = await start((q, a) => { a.setHeader('Content-Type', 'text/html'); a.end(PAGE); }, { steps: stepsOf([press('?'), press('j'), press('Cmd+Enter'), press('Ctrl+K'), press('a'), press('B'), press('7'), { do: 'read' }]) }); } catch (e) { if (/ended before/.test(e.message)) return t.skip(e.message); throw e; }
  assert.equal(r.did.failed, false, r.did.lines.join('\n')); for (const k of ['[shift ? Slash]', '[j KeyJ]', '[meta Enter Enter]', '[ctrl k KeyK]']) assert.ok(r.did.words.includes(k), `${k} in ${r.did.words}`); assert.match(r.did.words, /\[Search: aB7\]/);
});
test('a real browser: Ctrl+K and Cmd+K belong to the page, also while somebody writes in a field', async t => {
  if (!browser) return t.skip('no browser'); const PAGE = `<label>Note <textarea id="n"></textarea></label><p id="log"></p><script>addEventListener('keydown', e => { log.append('[' + (e.ctrlKey ? 'ctrl ' : e.metaKey ? 'meta ' : '') + e.key + ' ' + (e.isTrusted ? 'real' : 'made') + ' in ' + document.activeElement.tagName + ']'); if (e.key === 'k' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); log.append(' Search is open '); } })</script>`;
  let hits = 0; const press = text => ({ do: 'press', text }), read = { do: 'read' }, r = await start((q, a) => { hits++; a.setHeader('Content-Type', 'text/html'); a.end(PAGE); }, { steps: stepsOf([press('Ctrl+K'), press('Cmd+K'), read, { do: 'write', on: 'Note', text: 'ab' }, press('c'), press('Ctrl+K'), press('Cmd+K'), press('d'), read]) });
  assert.equal(r.did.failed, false, r.did.lines.join('\n')); assert.equal(r.did.lines[2].match(/\[(ctrl|meta) k real in BODY\] Search is open/g)?.length, 2, r.did.lines[2]); assert.equal(r.did.words.match(/\[(ctrl|meta) k real in TEXTAREA\] Search is open/g)?.length, 2, r.did.words);
  assert.match(r.did.words, /\[Note: abcd\]/, 'nothing of the shortcut is written, and the field keeps the cursor'); assert.equal(r.at, '/'); assert.ok(hits <= 2, 'the page stayed');
});
test('a step can belong to a second person, and there are three at most', () => {
  assert.deepEqual(stepsOf([{ do: 'read', as: ' Omar ' }, { do: 'read' }, { do: 'picture', as: 'Omar', widths: [390] }]).map(s => s.as), ['Omar', undefined, 'Omar']); assert.equal('as' in stepsOf([{ do: 'read' }])[0], false);
  for (const as of ['', '  ', 5, 'x'.repeat(41), 'a\nb']) assert.throws(() => stepsOf([{ do: 'read', as }]), /Step 1: "as" is a short name/, String(as)); assert.equal(stepsOf([{ do: 'read' }, { do: 'read', as: 'b' }, { do: 'read', as: 'c' }]).length, 3); assert.throws(() => stepsOf([{ do: 'read' }, ...['b', 'c', 'd'].map(as => ({ do: 'read', as }))]), /up to 3 people/);
});
test('a real browser: two people are signed in at the same time, each in a browser of their own, and one sees what the other does', async t => {
  if (!browser) return t.skip('no browser'); const open = new Set(), out = [], other = await serve((q, a) => { out.push(q.url); a.end('x'); }), who = q => /who=(\w+)/.exec(q.headers.cookie || '')?.[1];
  const PAGE = me => me ? `<h1>Ticket of ${me}</h1><p id="other"></p><p id="kept"></p><p id="on"></p><label>Answer <input id="t" oninput="fetch('/typing',{method:'POST'})"></label><script>localStorage.me ||= '${me}'; kept.textContent = 'Kept ' + localStorage.me + ', seen ' + document.visibilityState; new EventSource('/live').onmessage = e => { if (e.data !== '${me}') other.textContent = e.data + ' is typing'; }; fetch('http://127.0.0.1:${other.port}/${me}').catch(() => {}); let n = 0; setInterval(() => { on.textContent = 'Beat ' + ++n; }, 50)</script>` : `<form method="post" action="/in"><label>Name <input name="who"></label><button>Sign in</button></form>`;
  const page = (q, a) => { if (q.url === '/live') { a.writeHead(200, { 'Content-Type': 'text/event-stream' }); a.write(':\n\n'); open.add(a); return void a.on('close', () => open.delete(a)); } if (q.url === '/typing') { for (const o of open) o.write(`data: ${who(q)}\n\n`); return a.end(); }
    if (q.url === '/in') { let b = ''; q.on('data', d => { b += d; }); return void q.on('end', () => { a.writeHead(302, { 'Set-Cookie': `${b}; Path=/`, Location: '/' }); a.end(); }); } a.setHeader('Content-Type', 'text/html'); a.end(PAGE(who(q))); };
  const w = (on, text, as) => ({ do: 'write', on, text, ...(as ? { as } : {}) }), c = (on, as) => ({ do: 'click', on, ...(as ? { as } : {}) }), read = as => ({ do: 'read', ...(as ? { as } : {}) }), wait = (on, as) => ({ do: 'wait', on, ...(as ? { as } : {}) }), sign = [w('Name', 'sara'), c('Sign in'), w('Name', 'omar', 'Omar'), c('Sign in', 'Omar'), wait('Ticket of omar', 'Omar'), wait('Ticket of sara')]; let homes = [];
  const go = (steps, more = {}) => start(page, { width: 500, steps: stepsOf(steps, { width: 500, height: 500 }), run: (cmd, args, o) => { homes.push(args.find(x => x.startsWith('--user-data-dir=')).slice(16)); return spawn(cmd, args, o); }, ...more });
  try {
    const r = await go([...sign, w('Answer', 'Hello'), wait('sara is typing', 'Omar'), { do: 'picture', as: 'Omar' }, w('Answer', 'No, I do it', 'Omar'), wait('omar is typing'), { do: 'picture', widths: [390] }, { do: 'reload' }, read(), read('Omar')]); assert.equal(r.did.failed, false, r.did.lines.join('\n'));
    assert.deepEqual(r.pictures.map(p => [p.as || '', p.width]), [['Omar', 500], ['', 390]]); assert.match(r.did.lines[7], /^8\. wait "sara is typing" as Omar - done$/); const [sara, omar] = r.did.lines.slice(-2); assert.match(sara, /Ticket of sara[\s\S]*Kept sara, seen visible/); assert.match(omar, /as Omar:\nTicket of omar[\s\S]*sara is typing[\s\S]*Kept omar, seen visible/); assert.match(omar, /\[Answer: No, I do it\]/);
    assert.ok(Number(/Beat (\d+)/.exec(omar)[1]) > 20, 'the page of the one who waits goes on'); assert.deepEqual(out, [], 'no way out of the app for the second one either'); assert.ok(r.refused.includes(`http://127.0.0.1:${other.port}`)); await assert.rejects(go([...sign, { do: 'press', text: 'Tab', as: 'Omar' }, { do: 'open', text: '/slow', as: 'Omar' }], { patience: 1 }), /in time/);
    /* no other program is opened for the second one either */
    await assert.rejects(start((q, a) => { a.setHeader('Content-Type', 'text/html'); a.end(`<button onclick="location.href='bmtest:x'">Go</button>`); }, { steps: stepsOf([c('Go', 'Omar')]) }), /outside this app/);
    /* a page of its own that cannot be shown is not called a place outside */
    await assert.rejects(start((q, a) => { if (q.url !== '/') { a.writeHead(302, { Location: '/round' }); return a.end(); } a.setHeader('Content-Type', 'text/html'); a.end('<a href="/round">Round</a>'); }, { steps: stepsOf([{ do: 'click', on: 'Round' }]) }), /could not show \/round of this app: it sends the visitor round in a circle/);
    /* one step of the second person fails: the picture shows that person's page */
    const no = await go([...sign, c('Nowhere', 'Omar'), read()]); assert.equal(no.did.failed, true); assert.equal(no.pictures.at(-1).as, 'Omar'); assert.match(no.did.words, /Ticket of omar/);
    const cut = new AbortController(); setTimeout(() => cut.abort(), 2500); await assert.rejects(go([...sign, { do: 'wait', text: '9', as: 'Omar' }], { signal: cut.signal }), /stopped/); assert.equal(homes.length, 4); assert.equal(open.size, 0, 'nobody is connected any more'); for (const h of homes) assert.equal(fs.existsSync(h), false, h);
  } finally { other.end(); }
});
test('a real browser: the page is used like a person uses it, and what cannot be pressed is said', async t => {
  if (!browser) return t.skip('no browser'); const TODO = `<h1>Todos</h1><form id="f"><label>New todo <input id="t"></label><button>Add</button></form><ul id="l"></ul><button id="wipe">Clear all</button><button disabled>Off</button><button style="display:none">Secret</button><div style="position:relative;width:200px;height:40px"><button style="width:200px;height:40px">Under</button><div id="veil" style="position:absolute;inset:0"></div></div>
<select aria-label="Colour"><option>Red<option>Blue</select><input type="date" aria-label="Day"><input type="password" aria-label="Pass" value="hush"><a href="mailto:a@example.com">Write us</a><a href="/two">Second</a><button onclick="document.title='x';this.textContent='Menu is open'">Menu</button><menu>x</menu><a href="http://example.com/">Away</a><button onclick="nothing.here()">Broken</button>
<script>let all = JSON.parse(localStorage.todos || '[]'); const draw = () => { l.replaceChildren(...all.map((x, i) => { const n = document.createElement('li'), b = document.createElement('button'); n.append(x + ' '); b.textContent = 'Delete ' + x; b.onclick = () => { all.splice(i, 1); keep(); }; n.append(b); return n; })); }, keep = () => { localStorage.todos = JSON.stringify(all); draw(); }; f.onsubmit = e => { e.preventDefault(); all.push(document.getElementById('t').value); keep(); }; wipe.onclick = () => { if (confirm('Really?')) { all = []; keep(); } }; draw();</script>`;
  const go = steps => start((q, a) => { a.setHeader('Content-Type', 'text/html'); a.end(q.url === '/two' ? '<h1>Page two</h1>' : TODO); }, { steps: stepsOf(steps) }), say = (d, on, text) => ({ do: d, ...(on ? { on } : {}), ...(text === undefined ? {} : { text }) }); let r;
  try { r = await go([say('write', 'New todo', 'Milk'), say('click', 'Add'), say('write', '#t', 'Bread'), say('press', '', 'Enter'), say('click', 'Delete Milk'), say('reload'), say('read'), say('choose', 'Colour', 'Blue'), say('write', 'Day', '2027-02-03')]); } catch (e) { if (/ended before/.test(e.message)) return t.skip(e.message); throw e; }
  assert.equal(r.did.failed, false, r.did.lines.join('\n')); assert.match(r.did.words, /Bread/); assert.doesNotMatch(r.did.words, /Milk|hush|Secret/); assert.match(r.did.words, /\[Colour: Blue\].*\[Day: 2027-02-03\]/); assert.equal(r.at, '/');
  const [all, no, two] = await Promise.all([go([say('write', 'New todo', 'A'), say('click', 'Add'), { do: 'click', on: 'Clear all', ok: false }, say('read'), say('click', 'Clear all'), say('click', 'Broken')]), Promise.all([['click', 'Off', /switched off/], ['click', 'Secret', /cannot be seen/], ['click', 'Under', /covered by <div id="veil">/], ['click', 'Nowhere', /not found/], ['click', 'Write us', /another program/], ['choose', 'Colour', /no choice "Green".*Red, Blue/]].map(async ([d, on, why]) => { const x = await go([say(d, on, d === 'choose' ? 'Green' : undefined), say('click', 'Add')]); assert.equal(x.did.failed, true, on); assert.equal(x.did.lines.length, 1); assert.match(x.did.lines[0], why); })), go([say('click', 'Menu'), say('read'), say('click', 'Second')])]);
  assert.match(all.did.lines[3], /Delete A/); assert.doesNotMatch(all.did.words, /Delete A/); assert.match(all.said.join('\n'), /"Really\?", and the answer was Cancel[\s\S]*"Really\?", and the answer was OK[\s\S]*Error in the page: ReferenceError/); assert.match(two.did.lines[1], /Menu is open/); assert.equal(two.at, '/two'); assert.match(two.did.words, /Page two/);
  await assert.rejects(go([say('click', 'Away')]), /outside this app/);
  /* no other program and no file is opened, by a script, a key or in a frame either. A made-up kind of address: nothing on this computer answers to it, and without the lock the page would just stay */
  const to = (js, steps) => start((q, a) => { a.setHeader('Content-Type', 'text/html'); a.end(`<a id="a" href="bmtest:x">x</a><button onclick="${js}">Go</button>`); }, { steps: stepsOf(steps) }), press = [say('click', 'Go')];
  await Promise.all([to("location.href='bmtest:x'", press), to("document.getElementById('a').click()", press), to("document.getElementById('a').focus()", [...press, say('press', '', 'Enter')])].map(p => assert.rejects(p, /outside this app/)));
});

test('a gate that is cut ends live connections too, lets nothing through, and opens again', async () => {
  const app = await serve((q, a) => a.end('app')), door = await gate(app.port), ask = () => new Promise(ok => http.get({ host: '127.0.0.1', port: door.port, path: `http://localhost:${app.port}/`, agent: false }, a => { a.resume(); ok(a.statusCode); }).on('error', () => ok('gone')));
  const tunnel = () => new Promise(ok => { const c = net.connect(door.port, '127.0.0.1', () => c.write(`CONNECT localhost:${app.port} HTTP/1.1\r\nHost: x\r\n\r\n`)); c.on('error', () => {}); c.once('data', d => ok({ c, said: String(d) })); c.once('close', () => ok({ c, said: '' })); });
  try { const t = await tunnel(); assert.match(t.said, /^HTTP\/1\.1 200/); assert.equal(await ask(), 200); const ended = new Promise(r => t.c.once('close', r)); door.cut(true); await ended; assert.equal(await ask(), 'gone'); assert.equal((await tunnel()).said, ''); door.cut(false); assert.equal(await ask(), 200); const u = await tunnel(); assert.match(u.said, /200/); u.c.destroy(); } finally { door.end(); app.end(); }
});
test('a real browser: one page is cut off from its server and connected again, and the page of somebody else goes on', async t => {
  if (!browser) return t.skip('no browser'); const live = new Set(), saved = []; let asked = 0;
  const PAGE = `<h1>Calendar</h1><label>Title <input id="t"></label><button onclick="fetch('/save',{method:'POST',body:t.value}).then(r=>r.text()).then(x=>{said.textContent=x},e=>{said.textContent='Not saved, no server'})">Save</button><p id="said"></p><p id="line"></p><p id="net"></p><script>const show = () => { net.textContent = 'Net ' + navigator.onLine; }; show(); addEventListener('offline', show); addEventListener('online', show); const s = new EventSource('/live'); s.onopen = () => { line.textContent = 'Line open'; }; s.onerror = () => { line.textContent = 'Line cut'; };</script>`;
  const page = (q, a) => { if (q.url === '/live') { a.writeHead(200, { 'Content-Type': 'text/event-stream' }); a.write('retry: 200\n\n'); live.add(a); return void a.on('close', () => live.delete(a)); } if (q.url === '/save') { asked++; let b = ''; q.on('data', d => { b += d; }); return void q.on('end', () => { saved.push(b); a.end(`Saved ${b}`); }); } a.setHeader('Content-Type', 'text/html'); a.end(PAGE); };
  const s = (d, on, text, as) => ({ do: d, ...(on ? { on } : {}), ...(text ? { text } : {}), ...(as ? { as } : {}) }), homes = [], go = steps => { let checked = 0; return start(page, { width: 500, steps: stepsOf(steps, { width: 500, height: 500 }), still: () => { checked++; }, run: (cmd, args, o) => { homes.push(args.find(x => x.startsWith('--user-data-dir=')).slice(16)); return spawn(cmd, args, o); } }).then(r => ({ ...r, checked })); };
  const t0 = Date.now(), r = await go([s('wait', 'Line open'), s('write', 'Title', 'Lunch'), s('offline'), s('wait', 'Line cut', '3'), s('click', 'Save'), s('wait', 'Not saved, no server', '3'), s('read'), s('picture'), s('write', 'Title', 'Tea', 'Omar'), s('click', 'Save', '', 'Omar'), s('wait', 'Saved Tea', '', 'Omar'), s('read', '', '', 'Omar'), s('online'), s('wait', 'Line open'), s('click', 'Save'), s('wait', 'Saved Lunch'), s('read')]);
  assert.equal(r.did.failed, false, r.did.lines.join('\n')); assert.match(r.did.lines[2], /^3\. offline - done$/); assert.match(r.did.lines[6], /Not saved, no server\nLine cut\nNet false\n\[Title: Lunch\]/); assert.match(r.did.lines[11], /Saved Tea\nLine open\nNet true/, 'only one page was cut off'); assert.match(r.did.words, /Saved Lunch\nLine open\nNet true\n\[Title: Lunch\]/);
  assert.deepEqual(saved, ['Tea', 'Lunch']); assert.equal(asked, 2, 'nothing came through meanwhile'); assert.equal(r.checked, 1, 'the port is still looked at for the picture'); assert.ok(Date.now() - t0 < 20000);
  /* it may end like that, and another page cannot be loaded without the server */
  const end = await go([s('write', 'Title', 'Dinner'), s('offline')]); assert.equal(end.did.failed, false); assert.match(end.did.words, /Net false\n\[Title: Dinner\]/); assert.equal(end.pictures.length, 1);
  for (const d of [s('reload'), s('open', '', '/two')]) await assert.rejects(go([s('offline'), d]), /cut off from its server.*"online".*It was at step 2/);
  assert.equal(live.size, 0); assert.equal(homes.length, 4); for (const h of homes) assert.equal(fs.existsSync(h), false, h);
});
/* ---------- several pictures in one call ---------- */
test('a picture step takes the size of the call unless it names its own, and there is a limit', () => {
  assert.deepEqual(stepsOf([{ do: 'picture' }], { width: 390, height: 700, dark: true }), [{ do: 'picture', on: '', text: '', ok: true, widths: [390], height: 700, from: 0, dark: true }]);
  assert.deepEqual(stepsOf([{ do: 'picture', widths: [1280, 390, 390], height: 900, from: 50, dark: false }], { dark: true })[0], { do: 'picture', on: '', text: '', ok: true, widths: [1280, 390], height: 900, from: 50, dark: false });
  for (const bad of [{ widths: [] }, { widths: 390 }, { widths: [100] }, { widths: ['390'] }, { widths: [null] }, { widths: [5000] }, { height: 4000 }, { from: -1 }, { widths: Array.from({ length: PICTURES + 1 }, (_, i) => 400 + i) }]) assert.throws(() => stepsOf([{ do: 'read' }, { do: 'picture', ...bad }]), /Step 2: /, JSON.stringify(bad));
  assert.equal(stepsOf(Array(4).fill({ do: 'picture', widths: [1280, 768, 390] })).length, 4); assert.throws(() => stepsOf(Array(5).fill({ do: 'picture', widths: [1280, 768, 390] })), /up to 12 pictures/);
  assert.equal(describeTool('mcp__app__picture', { path: '/a' }), 'Take a picture of /a'); assert.equal(describeTool('mcp__app__picture', { steps: [{ do: 'click', on: 'x' }] }), 'Take a picture of the start page'); assert.equal(describeTool('mcp__app__picture', { steps: [{ do: 'picture', widths: [1280, 390] }, { do: 'picture' }] }), 'Take 3 pictures of the app');
});
test('the tool names every picture of a call, and an old call is answered as before', async () => {
  await kit(); const p = place(), said = async (shot, args) => { const pics = new Pictures(room(p), { browser: () => 'b', shoot: async () => shot }), r = await pictureServer(pics, () => job(p)).instance._registeredTools.picture.handler(args, {}); return r.content[0].text; };
  try {
    fs.writeFileSync(path.join(p.dir, 'index.html'), 'x');
    assert.match(await said(SHOT, { width: 390, dark: true }), /^Saved: .*start-390-[0-9a-f]{8}\.png\n390 x 800, dark$/);
    const one = (at, width, more) => ({ png: PNG, status: 200, at, width, height: 800, dark: false, from: 0, ...more }), did = { lines: ['1. picture - done'], failed: false, words: 'Hello' }, t = await said({ ...SHOT, did, pictures: [one('/students?key=secret', 1280), one('/fees', 390, { status: 500, dark: true })] }, { steps: [{ do: 'picture' }] });
    assert.match(t, /^Saved: .*[\\/]students-1280-[0-9a-f]{8}\.png\n\/students\?key=secret, 1280 x 800\nSaved: .*[\\/]fees-390-[0-9a-f]{8}\.png\n\/fees, 390 x 800, dark, answered with 500/); assert.match(t, /Hello$/); assert.deepEqual(fs.readdirSync(room(p)), []);
  } finally { away(p.root); }
});
test('between two pictures it is asked again whose program answers, and then none is kept', async () => {
  const p = place(); let asked = 0, off = 3; const pics = new Pictures(room(p), { browser: () => 'b', whose: async () => ({ host: '127.0.0.1', key: ++asked < off ? 'a' : 'b' }), shoot: async o => { await o.still(); await o.still(); return SHOT; } });
  try { await assert.rejects(pics.take(job(p), { port: 4100, steps: [{ do: 'picture', widths: [1280, 390] }] }), /another program/); assert.equal(asked, 3); assert.deepEqual(fs.readdirSync(p.proof), []); off = 99; asked = 0; await pics.take(job(p), { port: 4100 }); assert.equal(asked, 4); } finally { away(p.root); }
});
test('a real browser: one call signs in once and takes all pages and sizes, the same as single calls do', async t => {
  if (!browser) return t.skip('no browser'); let ins = 0; const size = r => [r.png.readUInt32BE(16), r.png.readUInt32BE(20)];
  const page = (q, a) => { if (q.url === '/in') { ins++; a.writeHead(302, { 'Set-Cookie': 'who=ada; Path=/', Location: '/' }); return a.end(); } a.setHeader('Content-Type', 'text/html'); if (q.url === '/slow') return; a.end(/who=ada/.test(q.headers.cookie || '') ? `<meta name=viewport content="width=device-width"><style>body{background:#fff}@media(max-width:600px){body{background:#cde}}@media(prefers-color-scheme:dark){body{background:#123}}p{height:3000px}</style><h1>${q.url}</h1><b id=w></b><button onclick="w.textContent=innerWidth">Wide?</button><p>x</p>` : '<form method=post action=/in><button>Sign in</button></form>'); };
  const go = (steps, more = {}) => start(page, { width: 1280, steps: stepsOf(steps, { width: 1280, height: 500, ...more }), ...more }), sign = { do: 'click', on: 'Sign in' }; let r;
  try { r = await go([sign, { do: 'open', text: '/a' }, { do: 'picture', widths: [1280, 390] }, { do: 'click', on: 'Wide?' }, { do: 'read' }, { do: 'open', text: '/b?x=1' }, { do: 'picture', widths: [390], dark: true, height: 700 }, { do: 'picture', from: 400 }]); } catch (e) { if (/ended before/.test(e.message)) return t.skip(e.message); throw e; }
  assert.equal(ins, 1); assert.equal(r.did.failed, false, r.did.lines.join('\n')); assert.deepEqual(r.pictures.map(x => [x.at, ...size(x)]), [['/a', 1280, 500], ['/a', 390, 500], ['/b?x=1', 390, 700], ['/b?x=1', 1280, 500]]);
  assert.match(r.did.lines[4], /1280/); /* what is pressed after a picture of a phone is pressed in the size of the call */ assert.match(r.did.lines[2], /picture of \/a, 1280, 390 wide - done/);
  const [wide, phone, dark, stuck] = await Promise.all([go([sign, { do: 'open', text: '/a' }]), go([sign, { do: 'open', text: '/a' }], { width: 390 }), go([sign, { do: 'open', text: '/b?x=1' }], { width: 390, height: 700, dark: true }), go([sign, { do: 'picture' }, { do: 'click', on: 'Nowhere' }, { do: 'picture' }])]);
  for (const [one, many] of [[wide, 0], [phone, 1], [dark, 2]]) assert.ok(one.pictures.length === 1 && one.png.equals(r.pictures[many].png), `picture ${many + 1} differs from its single call`);
  assert.equal(stuck.did.failed, true); assert.equal(stuck.pictures.length, 2);   /* the second shows where it stopped */
  await assert.rejects(go([sign, { do: 'picture' }, { do: 'open', text: '/slow' }], { patience: process.platform === 'win32' ? 30000 : 6000 } /* the steps before it need their time too */), /in time\. It was at step 3 \(open\), and the pictures before it were not kept/);
});
test('a real browser: nothing sleeps longer than the page needs, and what comes late is still in the picture', async t => {
  if (!browser) return t.skip('no browser'); const hits = [];
  /* a search that begins when the writing stops, a list that loads slowly, a box that fades in, a drawing that answers to another size after a moment, and words that come after a second */
  const PAGE = `<input aria-label="Name"><input aria-label="City"><input aria-label="Search" oninput="clearTimeout(window.t);t=setTimeout(()=>{found.textContent='Found '+this.value},200)"><b id="found"></b><button onclick="fetch('/slow').then(r=>r.text()).then(x=>{list.innerHTML='<button onclick=\\'n.textContent=1\\'>'+x+'</button>'})">Load</button><div id="list"></div><i id="n"></i><button onclick="setTimeout(()=>{late.textContent='All saved'},1000)">Save</button><p id="late"></p><p id="wide"></p><script>onresize=()=>setTimeout(()=>{wide.textContent='Width '+innerWidth},150)</script>`;
  const go = steps => start((q, a) => { hits.push(q.url); if (q.url === '/slow') return void setTimeout(() => a.end('Row one'), 700); a.setHeader('Content-Type', 'text/html'); a.end(PAGE); }, { steps: stepsOf(steps) }), w = (on, text) => ({ do: 'write', on, text }), c = on => ({ do: 'click', on }), read = { do: 'read' };
  const r = await go([w('Name', 'Ada'), w('City', 'Bern'), w('Search', 'tea'), read, c('Load'), c('Row one'), c('Save'), { do: 'wait', on: 'all saved' }, read, { do: 'picture', widths: [600] }, { do: 'wait', text: '0.2' }]); assert.equal(r.did.failed, false, r.did.lines.join('\n'));
  assert.match(r.did.lines[3], /Found tea/); assert.match(r.did.lines[3], /\[Name: Ada\] \[City: Bern\]/); assert.match(r.did.lines[8], /Row one[\s\S]*1[\s\S]*All saved/); assert.match(r.did.lines[10], /0\.2 seconds - done/);
  const no = await go([{ do: 'wait', on: '#never' }]); assert.match(no.did.lines[0], /FAILED, it did not appear within 10 seconds/);
  assert.equal(stepsOf(Array(60).fill({ do: 'wait', on: 'x' })).length, 60); assert.throws(() => stepsOf(Array(61).fill({ do: 'read' })), /These are 61 steps, and one call takes up to 60\. Nothing was done\. Divide them/); assert.throws(() => stepsOf(Array(2).fill({ do: 'wait', text: '80' })), /more than 120 seconds/); assert.equal(stepsOf([{ do: 'wait', on: 'x', text: '30' }])[0].for, 30);
  for (const bad of [{}, { text: '91' }, { text: '0' }, { on: 'x', text: 'long' }]) assert.throws(() => stepsOf([{ do: 'wait', ...bad }]), /Step 1: /); assert.equal(waitsIn(stepsOf([{ do: 'wait', on: 'x' }, { do: 'wait', text: '3' }, read])), 13);
});
test('a real browser: what real teams ran into works or says what to do', async t => {
  if (!browser) return t.skip('no browser'); const long = Array.from({ length: 96 }, (_, i) => `<option>Time ${i}</option>`).join('');
  const PAGE = `<nav>Menu bar</nav><label>Day <input type="date" id="day" value="2027-01-05" onchange="said.textContent='Day: '+(value||'none')"></label><label>Room <select id="room"></select></label><label>From <select>${long}</select></label><p id="said"></p><form onsubmit="event.preventDefault();said.textContent='Sent'"><label>Title <input required></label><button>Book</button></form><b id="where"></b><script>setTimeout(()=>{room.innerHTML='<option>Attic<option>Library'},500);addEventListener('focusin',e=>{where.textContent='on '+(e.target.id||e.target.tagName)})</script>`;
  const go = steps => start((q, a) => { a.setHeader('Content-Type', 'text/html'); a.end(PAGE); }, { steps: stepsOf(steps) }), wait = (on, text) => ({ do: 'wait', on, ...(text ? { text } : {}) }), fails = async (steps, why) => { const r = await go(steps); assert.equal(r.did.failed, true); assert.match(r.did.lines.at(-1), why); return r; };
  const r = await go([wait('nav'), { do: 'choose', on: 'Room', text: 'Library' }, { do: 'write', on: '#day', text: '' }, wait('Day: none'), { do: 'click', on: 'Title' }, { do: 'press', text: 'Shift+Tab' }, { do: 'read' }]); assert.equal(r.did.failed, false, r.did.lines.join('\n'));
  assert.match(r.did.words, /on SELECT/, 'one back from the title'); assert.match(r.did.words, /\[Room: Library\]/); assert.match(r.did.words, /\[From: Time 0\]/); assert.doesNotMatch(r.did.words, /Time 50/, 'the choices push nothing out');
  await fails([{ do: 'click', on: 'Book' }, wait('Sent', '1')], /did not appear within 1 seconds\. The browser itself stopped the form at "Title": ./);
  await fails([{ do: 'write', on: 'input[name=x] >> nth=0', text: 'a' }], /was not found\. Give the words on it or a plain CSS selector, nothing of Playwright\. There is: day, room, from, title/);
  await fails([{ do: 'choose', on: 'Room', text: 'Cellar' }], /has no choice "Cellar"\. It has: Attic, Library/);
});
test('a server that was started a moment ago is waited for, and nobody waits when it is somebody else\'s', async () => {
  const p = place(); let asked = 0, why = Object.assign(new Error('Nothing listens'), { nobody: true }), from = 3; const pics = new Pictures(room(p), { browser: () => 'b', whose: async () => { if (++asked < from) throw why; return { host: '127.0.0.1', key: 'a' }; }, shoot: async () => SHOT });
  try { await pics.take(job(p), { port: 4100 }); asked = 0; from = 99; await assert.rejects(pics.take(job(p), { port: 4100 }), /Nothing listens/); assert.ok(asked > 5); asked = 0; why = new Error('not started by this task'); await assert.rejects(pics.take(job(p), { port: 4100 }), /not started/); assert.equal(asked, 1); } finally { away(p.root); }
});
test('two testers take pictures side by side; calls for one server keep their order, and no more browsers run than allowed', async () => {
  const p = place(), log = []; let on = 0, most = 0; const pics = new Pictures(room(p), { browser: () => 'b', many: 2, whose: async () => ({ host: '127.0.0.1', key: 'a' }), shoot: async o => { log.push(`${o.port}+`); most = Math.max(most, ++on); await new Promise(r => setTimeout(r, 60)); on--; log.push(`${o.port}-`); if (o.width === 666) throw new Error('broken'); return SHOT; } });
  try {
    const all = [pics.take(job(p), { port: 4101, width: 666 }), pics.take(job(p), { port: 4101 }), pics.take(job(p), { port: 4102 }), pics.take(job(p), { port: 4103 }), pics.take(job(p, { id: 'c2' }), { port: 4101 })]; const said = await Promise.allSettled(all); assert.deepEqual(said.map(s => s.status), ['rejected', ...Array(4).fill('fulfilled')]);
    assert.equal(most, 2); assert.deepEqual(log.slice(0, 2), ['4101+', '4102+']); assert.equal(pics.free, 2); assert.equal(pics.lines.size, 0); assert.deepEqual(fs.readdirSync(room(p)), []);
    /* stopped while it waits: the ones after it still get their turn */
    const a = pics.take(job(p, { id: 'x' }), { port: 4101 }), b = pics.take(job(p, { id: 'y' }), { port: 4101 }), c = pics.take(job(p, { id: 'z' }), { port: 4101 }), d = pics.take(job(p, { id: 'w' }), { port: 4101 }); pics.stop('z'); await assert.rejects(c, /stopped/); await Promise.all([a, b, d]); assert.equal(pics.free, 2);
    assert.deepEqual([[8e9, 8], [16e9, 4], [16e9, 8], [32e9, 10]].map(x => browsers(...x)), [1, 1, 2, 3]);
  } finally { away(p.root); }
});

/* ---------- no browser and no profile stays behind ---------- */
const WINDOWS = process.platform === 'win32', lives = pid => { try { process.kill(pid, 0); return true; } catch { return false; } }, within = async (f, ms = 60000) => { for (const end = Date.now() + ms; !f() && Date.now() < end;) await new Promise(r => setTimeout(r, 50)); return f(); };
/* a program that has ended for certain, so its number belongs to nobody */
const ended = async () => { const c = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' }); await new Promise(r => c.once('close', r)); return c.pid; };
test('what a killed BotMates left of a picture goes at the next start, and never what another one is using', async () => {
  const p = place(), r = room(p), dead = await ended(), other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }), secret = path.join(p.root, 'secret'); fs.mkdirSync(r); fs.mkdirSync(secret); fs.writeFileSync(path.join(secret, 'a'), '');
  const make = (n, old) => { fs.mkdirSync(path.join(r, n, 'browser', 'Default'), { recursive: true }); fs.writeFileSync(path.join(r, n, 'browser', 'Default', 'Cookies'), 'x'); if (old) fs.utimesSync(path.join(r, n), 1, 1); };
  try {
    make(`shot-${dead}-aB3dE6`); make(`shot-${other.pid}-aB3dE6`); make(`shot-${other.pid}-aB3dE7`, true); make('shot-oldOne', true); make('shot-newOne'); make('something else', true); let link = `shot-${dead}-linked`; try { fs.symlinkSync(secret, path.join(r, link), 'junction'); } catch { link = ''; }
    new Pictures(r).tidy(); assert.deepEqual(fs.readdirSync(r).sort(), [`shot-${other.pid}-aB3dE6`, `shot-${other.pid}-aB3dE7`, 'shot-newOne', 'something else', ...(link ? [link] : [])].sort()); assert.deepEqual(fs.readdirSync(secret), ['a']);
    assert.deepEqual(ownerless(path.join(p.root, 'not there'), 'shot'), []);
  } finally { other.kill('SIGKILL'); away(p.root); }
});
test('a folder that must not outlive BotMates is deleted when that is killed, and only that one', { skip: WINDOWS && 'Windows does it at the next start' }, async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bm-gone-'))), mine = path.join(root, "it's mine $(touch x)"), near = path.join(root, "it's mine"), out = path.join(root, 'out'); for (const d of [path.join(mine, 'locked', 'deep'), near, out]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(out, 'a'), ''); fs.symlinkSync(out, path.join(mine, 'link')); fs.writeFileSync(path.join(mine, 'locked', 'deep', 'a'), ''); fs.chmodSync(path.join(mine, 'locked'), 0o500);
  const begin = () => spawn(process.execPath, ['--input-type=module', '-e', `import { clearAfter } from ${JSON.stringify(new URL('../server/platform.js', import.meta.url).href)}; clearAfter(process.argv[1]); console.log('on'); setInterval(() => {}, 1000);`, mine], { stdio: ['ignore', 'pipe', 'inherit'] }), p = begin();
  try {
    await new Promise(r => p.stdout.once('data', r)); assert.ok(fs.existsSync(mine)); p.kill('SIGKILL'); assert.ok(await within(() => !fs.existsSync(mine))); assert.deepEqual(fs.readdirSync(root).sort(), ["it's mine", 'out']); assert.deepEqual(fs.readdirSync(out), ['a']);
    /* whoever swaps the name for another folder or a link gains nothing: the shell empties the folder it was given */
    for (const link of [false, true]) {
      const was = path.join(root, 'was'), other = path.join(root, 'other'); fs.mkdirSync(mine); fs.writeFileSync(path.join(mine, 'Cookies'), 'x'); fs.mkdirSync(other, { recursive: true }); fs.writeFileSync(path.join(other, 'a'), 'dear'); const q = begin(); await new Promise(r => q.stdout.once('data', r)); await new Promise(r => setTimeout(r, 300));
      fs.renameSync(mine, was); if (link) fs.symlinkSync(other, mine); else fs.renameSync(other, mine); q.kill('SIGKILL'); assert.ok(await within(() => !fs.readdirSync(was).length)); await new Promise(r => setTimeout(r, 700)); assert.equal(fs.readFileSync(path.join(mine, 'a'), 'utf8'), 'dear'); fs.rmSync(mine, { recursive: true }); fs.rmSync(was, { recursive: true });
    }
    /* a browser that takes long to end makes its folder again when it writes for the last time: the shell waits for it */
    fs.mkdirSync(mine); const q = begin(); await new Promise(r => q.stdout.once('data', r)); const late = spawn(process.execPath, ['-e', "setTimeout(() => { fs.mkdirSync(process.argv[1], { recursive: true }); fs.writeFileSync(process.argv[1] + '/Cookies', 'x'); }, 5000)", '--', mine, `--user-data-dir=${mine}`], { stdio: 'ignore' }), over = new Promise(r => late.once('close', r)); q.kill('SIGKILL'); await over; assert.ok(await within(() => !fs.existsSync(mine)), 'the last writing stays');
    /* a tried app has its temporary files, and with them the profile of a browser it opens, in such a folder */
    const own = makePlace(path.join(root, 'try')); fs.writeFileSync(path.join(own.tmp, 'Cookies'), 'x'); own.clean(); assert.equal(fs.existsSync(own.tmp), false);
  } finally { p.kill('SIGKILL'); away(root); }
});
test('a browser gets a place of its own for its temporary files on every system', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-t-')), room = path.join(root, 'temp'), env = { PATH: 'p', Temp: 'old', TMPDIR: 'old', MAC_CHROMIUM_TMPDIR: 'old' }, home = path.join(root, 'home'), t = path.join(home, 't'); fs.mkdirSync(room);
  try {
    assert.deepEqual(tempFor(home, { env, platform: 'darwin', room }).env, { PATH: 'p', Temp: 'old', MAC_CHROMIUM_TMPDIR: t, TMPDIR: t }); assert.deepEqual(tempFor(home, { env, platform: 'win32', room }).env, { PATH: 'p', TMPDIR: 'old', MAC_CHROMIUM_TMPDIR: 'old', TEMP: t, TMP: t }); assert.ok(fs.statSync(t).isDirectory()); assert.deepEqual(fs.readdirSync(room), []);
    /* too deep for the path of a socket: a short one, which goes too */
    for (const [platform, name, long] of [['linux', 'TMPDIR', 60], ['darwin', 'MAC_CHROMIUM_TMPDIR', 200]]) { const deep = path.join(root, 'd'.repeat(long)), x = tempFor(deep, { env, platform, room }); assert.equal(x.env[name], x.at); assert.equal(path.dirname(x.at), room); assert.ok(fs.statSync(x.at).isDirectory()); assert.equal(fs.existsSync(path.join(deep, 't')), false); fs.writeFileSync(path.join(x.at, 'a'), ''); x.clean(); assert.deepEqual(fs.readdirSync(room), [], platform); }
  } finally { away(root); }
});
test('no browser leaves anything among the temporary files, however it ends', async t => {
  const ok = (q, a) => a.end('<h1>Hi</h1>'), all = () => fs.readdirSync(os.tmpdir()).sort(), kill = (...a) => { const c = spawn(...a); setTimeout(() => c.kill('SIGKILL'), 1500); return c; }, never = () => {}; if (browser) try { await start(ok); } catch (e) { return t.skip(`no browser can start here: ${e.message}`); } else return t.skip('no browser');
  const before = all(), same = what => assert.deepEqual(all(), before, what); for (let i = 0; i < 3; i++) await start(ok); same('three pictures');
  const cut = new AbortController(); setTimeout(() => cut.abort(), 1500); await assert.rejects(start(never, { signal: cut.signal }), /stopped/); same('one that was stopped');
  await assert.rejects(start(never, { run: kill }), /ended before/); same('one whose browser was killed');
  /* a home that lies very deep */
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-deep-')), home = path.join(root, 'd'.repeat(180)); fs.mkdirSync(home); if (!WINDOWS) { await start(ok, { home }); await assert.rejects(start(never, { home, run: kill }), /ended before/); } away(root); same('a deep home');
});
test('a browser and its profile go with the program that started it, also when that is killed', async t => {
  if (!browser) return t.skip('no browser'); let b; try { b = await openBrowser(browser); } catch (e) { return t.skip(`no browser can start here: ${e.message.slice(0, 200)}`); }
  assert.ok(fs.existsSync(b.home)); await b.close(); assert.equal(lives(b.pid), false); assert.equal(fs.existsSync(b.home), false);
  /* one that crashed: closing neither waits for ever nor leaves its folder */
  b = await openBrowser(browser); process.kill(b.pid, 'SIGKILL'); await b.close(); assert.equal(fs.existsSync(b.home), false);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bm-kill-'))), at = f => JSON.stringify(new URL(f, import.meta.url).href), app = await serve(() => {});   /* a page that never comes: the camera is in the middle of its work */
  const camera = guarded => `import { spawn } from 'node:child_process'; import { snap } from ${at('../server/camera.js')}; import { clearAfter, guard } from ${at('../server/platform.js')}; clearAfter(process.argv[1]); snap({ browser: ${JSON.stringify(browser)}, home: process.argv[1], port: ${app.port}, url: 'http://localhost:${app.port}/', width: 390, height: 500, run: (...a) => { const c = spawn(...a); ${guarded ? 'guard(c, false, 3);' : ''} setTimeout(() => console.log(c.pid + ' ' + process.argv[1]), 1500); return c; } }).catch(() => {});`;
  try {
    for (const [name, code] of [['the camera', camera(true)], ['the camera without its guard', camera(false)], ['the checks in a browser', `import { openBrowser } from ${at('./browser/chrome.mjs')}; const b = await openBrowser(${JSON.stringify(browser)}); console.log(b.pid + ' ' + b.home); setInterval(() => {}, 1000);`]]) {
      const beside = () => fs.readdirSync(os.tmpdir()).sort(), were = beside(), home = fs.mkdtempSync(path.join(root, 'home-')), p = spawn(process.execPath, ['--input-type=module', '-e', code, home], { stdio: ['ignore', 'pipe', 'inherit'] }), [, id, folder] = /^(\d+) (.+)/.exec(String(await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', () => no(new Error(`${name} ended too early`))); }))), pid = Number(id);
      assert.ok(pid > 1 && lives(pid), name); assert.ok(fs.readdirSync(folder).length, name); p.kill('SIGKILL'); const over = await within(() => !lives(pid)); if (!over) process.kill(pid, 'SIGKILL'); assert.ok(over, `${name} left its browser running`);
      if (!WINDOWS) { assert.ok(await within(() => !fs.existsSync(folder)), `${name} left its profile`); if (folder === home) assert.deepEqual(beside(), were, `${name} left something among the temporary files`); } else if (folder !== home) { await (await openBrowser(browser)).close(); assert.equal(fs.existsSync(folder), false, 'the next run deletes it'); }
    }
  } finally { app.end(); try { away(root); } catch { /* a closing browser may still write there */ } }
});
test('words to wait for may stand in the field for the text, and the keys F1 to F12 are known', () => {
  const [a, b, c] = stepsOf([{ do: 'wait', text: 'sahi backup' }, { do: 'wait', text: '2' }, { do: 'press', text: 'F8' }]); assert.deepEqual([a.on, a.text, a.for], ['sahi backup', '', 10]); assert.deepEqual([b.on, b.for], ['', 2]); assert.equal(c.do, 'press'); assert.equal(keyOf('F8').windowsVirtualKeyCode, 119); assert.equal(keyOf('F13'), null);
});
