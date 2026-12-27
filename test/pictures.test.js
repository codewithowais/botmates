/* Pictures for QA, and everything an agent or a page could try with them (server/pictures.js, server/camera.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Pictures, keep, newest, pathOf, runs, sizeOf } from '../server/pictures.js';
import { findBrowser, flags, gate, snap } from '../server/camera.js';
import { askTitle, toolDetail } from '../server/messages.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(8)]);
const place = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-pic-')), dir = path.join(root, 'task', 'app'); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(root, 'proof')); return { root, dir, proof: path.join(root, 'proof') }; };
const away = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
const serve = async f => { const s = http.createServer(f); await new Promise(r => s.listen(0, '127.0.0.1', r)); return { port: s.address().port, end: () => { s.close(); s.closeAllConnections(); } }; };
const APP = `require('http').createServer((q, a) => a.end('<h1>Shop</h1>')).listen(process.env.PORT, '127.0.0.1')`;
const job = (p, more = {}) => ({ id: 'c1', dir: p.dir, root: p.proof, project: 'p1', command: '', alone: false, allow: async () => true, ...more });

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

test('plain pages need no question, a program does, and a no is a no', async () => {
  const p = place(), seen = [], asked = [], pics = new Pictures({ env: () => process.env, browser: () => 'browser', patience: 15000, shoot: async o => { seen.push(o); return { png: PNG, status: 200, at: '/', refused: [] }; } });
  try {
    fs.writeFileSync(path.join(p.dir, 'index.html'), '<h1>Hi</h1>'); const r = await pics.take(job(p, { allow: async () => { throw new Error('nobody is asked here'); } }), { path: '/', width: 390 });
    assert.equal(path.dirname(path.dirname(r.file)), fs.realpathSync.native(p.proof)); assert.equal(seen[0].port, Number(new URL(seen[0].url).port)); assert.match(seen[0].first, /\?try=/);
    /* the project gets a server: what runs is shown whole, and it is not started before the yes */
    fs.writeFileSync(path.join(p.dir, 'package.json'), JSON.stringify({ scripts: { prestart: 'node prepare.js', start: 'node server.js' } })); fs.writeFileSync(path.join(p.dir, 'server.js'), `require('fs').writeFileSync('started', '1');${APP}`); fs.writeFileSync(path.join(p.dir, 'prepare.js'), '');
    await assert.rejects(pics.take(job(p, { allow: async (c, s) => { asked.push([c, s]); return 'the owner said no.'; } }), {}), /not started.*the owner said no/); assert.deepEqual(asked, [['npm run start', 'node prepare.js\nnode server.js']]); assert.equal(fs.existsSync(path.join(p.dir, 'started')), false);
    await assert.rejects(pics.take(job(p, { allow: async () => { fs.writeFileSync(path.join(p.dir, 'package.json'), JSON.stringify({ scripts: { start: 'node other.js' } })); return true; } }), {}), /changed while the owner was asked/); assert.equal(fs.existsSync(path.join(p.dir, 'started')), false);
    assert.equal(seen.length, 1);
  } finally { pics.closeAll(); away(p.root); }
});

test('an app is started once for several pictures, again after its code changed, and only its given port counts', async () => {
  const p = place(), seen = []; let asked = 0; const pics = new Pictures({ env: () => process.env, browser: () => 'browser', patience: 15000, shoot: async o => { seen.push(o.port); return { png: PNG, status: 200, at: '/', refused: [] }; } }), go = () => pics.take(job(p, { command: 'node server.js', allow: async () => { asked++; return true; } }), {});
  const other = await serve((q, a) => a.end('another program of the owner'));
  try {
    fs.writeFileSync(path.join(p.dir, 'server.js'), APP); await go(); fs.writeFileSync(path.join(p.dir, 'data.json'), '{}'); await go(); assert.equal(asked, 1); assert.equal(seen[0], seen[1]);
    fs.utimesSync(path.join(p.dir, 'server.js'), new Date(), new Date(Date.now() + 5000)); await go(); assert.equal(asked, 2);
    /* it says that it runs where another program answers */
    fs.writeFileSync(path.join(p.dir, 'server.js'), `console.log('ready on http://localhost:${other.port}/'); setInterval(() => {}, 1000)`); fs.utimesSync(path.join(p.dir, 'server.js'), new Date(), new Date(Date.now() + 9000));
    await assert.rejects(go(), /did not use the port it was given/); assert.equal(seen.length, 3);
    await pics.stop('c1'); assert.equal(pics.previews.all.size, 0);
  } finally { other.end(); pics.closeAll(); away(p.root); }
});

test('work without asking does not wait for ever for a yes, and without a browser the reason is said', async () => {
  const p = place(), pics = new Pictures({ browser: () => 'browser', answerIn: 40 }); let gone = false;
  try {
    await assert.rejects(pics.take(job(p, { command: 'node x.js', alone: true, allow: (c, s, signal) => new Promise(() => signal.addEventListener('abort', () => { gone = true; })) }), {}), /did not answer in time/); assert.equal(gone, true);
    await assert.rejects(new Pictures({ browser: () => '' }).take(job(p), {}), /No Chrome, Edge/); await assert.rejects(pics.take(job(p), {}), /does not know how this app starts/);
    assert.equal(askTitle('Start app', { command: 'x' }), ''); assert.equal(toolDetail('Start app', { command: 'npm run dev\nnode a.js' }, Infinity), 'npm run dev\nnode a.js'); assert.equal(runs(p.dir, 'npm run dev'), ''); assert.equal(newest(p.dir), 0);
    const f = flags(1, '/tmp/x').join(' '); assert.doesNotMatch(f, /no-sandbox|disable-web-security|ignore-certificate/); assert.match(f, /--proxy-bypass-list=<-loopback>/);
  } finally { pics.closeAll(); away(p.root); }
});

/* The rest needs a real browser, and one that may start here. */
const browser = findBrowser(), start = async (page, more = {}) => { const app = await serve(page); try { return await snap({ browser, port: app.port, url: `http://localhost:${app.port}/`, width: 390, height: 500, patience: 25000, settle: 400, ...more }); } finally { app.end(); } };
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
    await assert.rejects(start(page(`<meta http-equiv="refresh" content="0;url=${out}/meta">`)), /outside this app|could not be opened/);
    await assert.rejects(start(page('<script>location="https://example.com/"</script>')), /outside this app|could not be opened/);
    assert.equal((await start((q, a) => { a.statusCode = 500; a.end('<h1>Broken</h1>'); })).status, 500);
    await assert.rejects(start(() => {}, { patience: 1500 }), /in time/);
    assert.deepEqual(hits, []);
  } finally { other.end(); }
});
