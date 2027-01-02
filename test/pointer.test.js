/* Pointing at a thing in the running app of a task (server/pointer.js) */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { placeOf, pointer } from '../server/pointer.js';

const ask = (url, o = {}, body) => new Promise((ok, no) => { const u = new URL(url), r = http.request({ host: '127.0.0.1', port: u.port, path: u.pathname + u.search, method: 'GET', ...o, headers: { host: u.host, ...o.headers } }, a => { let t = ''; a.on('data', d => { t += d; }); a.on('end', () => ok({ status: a.statusCode, headers: a.headers, text: t })); }); r.on('error', no); r.end(body); });
const PAGE = { accept: 'text/html' }, SCRIPT = /^<h1>Hi<\/h1><script src="\/__botmates\/point\.js" nonce="[\w-]+"><\/script>$/;
async function app(t, heard) {
  const got = []; const s = http.createServer((q, a) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { got.push({ url: q.url, method: q.method, headers: q.headers, body: b }); if (q.url === '/go') { a.writeHead(302, { Location: `http://localhost:${s.address().port}/in` }); return a.end(); } if (q.url === '/data') { a.writeHead(200, { 'Content-Type': 'application/json' }); return a.end('{"a":1}'); } a.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': 11, 'Set-Cookie': 'x=1', ...(got.csp ? { 'Content-Security-Policy': got.csp } : {}) }); a.end('<h1>Hi</h1>'); }); });
  s.on('upgrade', (q, sock) => { sock.on('error', () => {}); sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n${q.headers.origin || ''}`); sock.on('data', d => sock.write(d)); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); const port = s.address().port, p = await pointer({ port, url: `http://localhost:${port}/` }, heard); t.after(() => { p.end(); s.close(); s.closeAllConnections(); }); return { port, p, got, at: new URL(p.url).origin };
}

test('the app is the same behind its second address, and only a page gets the script', async t => {
  const { port, p, got, at } = await app(t); const page = await ask(p.url, { headers: PAGE }); assert.match(page.text, SCRIPT); assert.equal(page.headers['content-length'], undefined); assert.deepEqual(page.headers['set-cookie'], ['x=1']);
  assert.equal((await ask(`${at}/data`, { headers: PAGE })).text, '{"a":1}'); assert.equal((await ask(`${at}/`, { headers: { ...PAGE, 'sec-fetch-dest': 'empty' } })).text, '<h1>Hi</h1>', 'a piece of a page that the app loads itself'); assert.equal((await ask(`${at}/go`, { headers: PAGE })).headers.location, `${at}/in`);
  await ask(`${at}/save?a=b`, { method: 'POST', headers: { origin: at, referer: `${at}/x`, 'content-type': 'text/plain' } }, 'hello'); const last = got.at(-1); assert.deepEqual([last.method, last.url, last.body, last.headers.host, last.headers.origin, last.headers.referer], ['POST', '/save?a=b', 'hello', `localhost:${port}`, `http://localhost:${port}`, `http://localhost:${port}/x`]);
  const said = await new Promise((ok, no) => { const c = net.connect(new URL(at).port, '127.0.0.1', () => c.write(`GET /live HTTP/1.1\r\nHost: ${new URL(at).host}\r\nOrigin: ${at}\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n`)); let all = ''; c.on('error', no); c.on('data', d => { all += d; if (/101/.test(all) && !/ping/.test(all)) c.write('ping'); if (/ping/.test(all)) { c.destroy(); ok(all); } }); }); assert.match(said, new RegExp(`http://localhost:${port}`));
});
test('an app with a strict policy lets in this one script, and nothing else more than before', async t => {
  const { got, p, at } = await app(t), policy = async csp => { got.csp = csp; const r = await ask(p.url, { headers: PAGE }), nonce = /<script src="\/__botmates\/point\.js" nonce="([\w-]{20,})"><\/script>$/.exec(r.text)?.[1]; assert.ok(nonce, r.text); return String(r.headers['content-security-policy']).replaceAll(nonce, 'OURS').replaceAll(at, 'HERE'); };
  assert.equal(await policy("default-src 'self'; script-src 'nonce-abc' 'strict-dynamic'; connect-src 'self'"), "default-src 'self'; script-src 'nonce-abc' 'strict-dynamic' 'nonce-OURS'; connect-src 'self' HERE/__botmates/");
  assert.equal(await policy("default-src 'none'; img-src *"), "default-src 'none'; img-src *; script-src HERE/__botmates/; connect-src HERE/__botmates/"); assert.equal(await policy("script-src 'self' 'unsafe-inline'; script-src-elem 'sha256-x'"), "script-src 'self' 'unsafe-inline'; script-src-elem 'sha256-x' 'nonce-OURS'", 'a nonce would switch off what the app allows itself');
  assert.equal(await policy("default-src https: 'unsafe-inline', script-src 'self'"), "default-src https: 'unsafe-inline'; script-src https: 'unsafe-inline' HERE/__botmates/; connect-src https: 'unsafe-inline' HERE/__botmates/, script-src 'self' HERE/__botmates/"); assert.equal(await policy('frame-ancestors *'), 'frame-ancestors *');
  got.csp = "default-src 'none'"; assert.equal((await ask(`${at}/`, { headers: { ...PAGE, 'sec-fetch-dest': 'empty' } })).headers['content-security-policy'], "default-src 'none'");
});
test('a place is only data, and nobody else may say one', async t => {
  const heard = [], { p, at } = await app(t, x => heard.push(x)), host = new URL(at).host, say = (body, headers = {}) => ask(`${at}/__botmates/point`, { method: 'POST', headers: { origin: at, 'content-type': 'application/json', ...headers } }, typeof body === 'string' ? body : JSON.stringify(body)).then(r => r.status, () => 0);
  assert.equal(await say({ page: '/cart', where: '#pay', what: 'button', text: 'Pay\nnow `rm`', width: 90.4, height: 44, across: 1280, down: 800, more: 'x' }), 204); assert.deepEqual(heard, [{ page: '/cart', where: '#pay', what: 'button', text: 'Pay now rm', size: [90, 44], window: [1280, 800] }]);
  for (const [b, h] of [[{ where: 'a' }, { origin: 'https://evil.example' }], [{ where: 'a' }, { origin: '' }], [{ where: 'a' }, { 'content-type': 'text/plain' }], [{ where: 'a' }, { host: 'evil.example' }], ['no json'], [{ page: '/x' }], ['x'.repeat(20000)]]) assert.notEqual(await say(b, h), 204, JSON.stringify(h)); assert.equal(heard.length, 1);
  assert.equal((await ask(p.url, { headers: { ...PAGE, host: 'evil.example' } })).status, 403); assert.equal((await ask(`${at}/__botmates/point.js`, { headers: { host } })).status, 200); assert.equal(placeOf(null), null); assert.deepEqual(placeOf({ where: { a: 1 }, width: 'x' }).size, [0, 0]);
});
test('an app that has stopped is said in words', async t => {
  const p = await pointer({ port: 1, url: 'http://localhost:1/' }); t.after(() => p.end()); const r = await ask(p.url, { headers: PAGE }); assert.equal(r.status, 502); assert.match(r.text, /does not answer/);
});

test('a changed file opens in an editor that is installed, and nothing outside of the copy does', async () => {
  const { editorEnv, findEditor, openFile } = await import('../server/editor.js'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-'))), dir = path.join(d, 'copy'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, '-a.js'), ''); fs.writeFileSync(path.join(d, 'out.txt'), '');
  const find = (o, ...there) => findEditor({ home: '/h', env: { PATH: '/usr/bin:bin', LOCALAPPDATA: '/l', ProgramFiles: '/p' }, has: f => there.includes(f.split(path.sep).join('/')), mac: false, win: false, ...o }); assert.equal(find({ mac: true }), null); assert.equal(find({ mac: true }, '/Applications/Zed.app').name, 'Zed'); assert.deepEqual(find({}, '/usr/bin/code').run('/x/a.js', 4), [path.join('/usr/bin', 'code'), ['--goto', '/x/a.js:4']]); assert.equal(find({}, 'bin/code'), null, 'never from the folder one is in'); assert.equal(find({ win: true }, '/l/Programs/Microsoft VS Code/Code.exe').name, 'VS Code');
  const went = [], editor = { name: 'X', run: f => ['x', [f]] }, start = (...a) => went.push(a); openFile(dir, '-a.js', { editor, start }); assert.deepEqual(went, [['x', [path.join(dir, '-a.js')]]]); if (process.platform !== 'win32') fs.symlinkSync(path.join(d, 'out.txt'), path.join(dir, 'l'));
  for (const f of ['../out.txt', 'l', '', '.', 'none', null]) assert.throws(() => openFile(dir, f, { editor, start }), /not there any more/, String(f)); assert.equal(went.length, 1); assert.throws(() => openFile(dir, '-a.js', { editor: null, start }), /No editor/);
  for (const f of ['x.code-workspace', 'X.CODE-WORKSPACE', 'a.command', 'p.sublime-project', 'b.sublime-build']) { fs.writeFileSync(path.join(dir, f), ''); assert.throws(() => openFile(dir, f, { editor, start }), /load this file/, f); } assert.equal(went.length, 1); const env = editorEnv({ PATH: '/bin', ELECTRON_RUN_AS_NODE: '1', BOTMATES_DATA: 'x', NODE_OPTIONS: '--require x', HOME: '/h' }); assert.deepEqual([env.ELECTRON_RUN_AS_NODE, env.BOTMATES_DATA, env.NODE_OPTIONS, env.HOME], [undefined, undefined, undefined, '/h']);
});
