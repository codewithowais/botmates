/* Pictures for QA, and everything an agent or a page could try with them (server/pictures.js, server/camera.js). */
import './tidy.mjs';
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
import { Pictures, keep, pathOf, sizeOf } from '../server/pictures.js';
import { stepsOf } from '../server/hands.js';
import { findBrowser, flags, gate, others, snap } from '../server/camera.js';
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

/* A browser that answers as it is told: say(method, params) gives the answer, or sends whatever it likes. */
const acted = act => () => { const c = new EventEmitter(), out = new PassThrough(), inn = new PassThrough(); Object.assign(c, { pid: 1, exitCode: null, stdio: [null, null, null, out, inn], killed2: 0, kill() { c.killed2++; if (c.exitCode === null) { c.exitCode = 1; setImmediate(() => { inn.end(); c.emit('close'); }); } } }); acted.last = c;
  let rest = ''; out.on('data', d => { rest += d; const all = rest.split('\0'); rest = all.pop(); for (const t of all) { const m = JSON.parse(t), send = o => inn.write((typeof o === 'string' ? o : JSON.stringify(o)) + '\0'), url = `http://localhost:${acted.port}/`; act(m, send, c);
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
const browser = findBrowser(), start = async (page, more = {}) => { const app = await serve(page), home = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-cam-')); try { return await snap({ browser, home, port: app.port, url: `http://localhost:${app.port}/`, width: 390, height: 500, patience: 60000, settle: 400, ...more }); } finally { app.end(); try { away(home); } catch { /* a closing browser may still write there. The system clears its temporary folder */ } } };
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
  for (const bad of ['x', [null], [{ do: 'run', text: 'alert(1)' }], [{ do: 'click' }], [{ do: 'click', on: 5 }], [{ do: 'press', text: 'F12' }], [{ do: 'write', on: 'a', text: 'x'.repeat(2001) }], Array(21).fill({ do: 'read' })]) assert.throws(() => stepsOf(bad), /step/i);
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
