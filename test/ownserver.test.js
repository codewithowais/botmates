/* QA looks at an app that has a server of its own: the agent starts it inside its sandbox, BotMates only opens the locked browser on it (server/listens.js, server/pictures.js). */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { listener, under } from '../server/listens.js';
import { Pictures } from '../server/pictures.js';
import { stepsOf } from '../server/hands.js';
import { findBrowser, gate } from '../server/camera.js';
import { managerPrompt, rulesFor } from '../server/standards.js';
import { SHELF, codeRules } from '../server/skills.js';

const MAC = process.platform === 'darwin', PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(8)]), SHOT = { png: PNG, status: 200, at: '/', refused: [] };
const place = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-srv-')), dir = path.join(root, 'task', 'app'); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(root, 'proof')); fs.writeFileSync(path.join(dir, 'package.json'), '{"scripts":{"dev":"node x.js"}}'); return { root, dir, job: { id: 'c1', dir, root: path.join(root, 'proof'), project: 'p1', pid: 10 } }; };
const away = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
/* a server in a program of its own; through: started by a shell in between, as an agent does it */
const app = async (code, host = '127.0.0.1') => { const c = spawn('/bin/sh', ['-c', '"$0" -e "$1"; true', process.execPath, `require('http').createServer((q,a)=>{${code}}).listen(0,'${host}',function(){console.log(this.address().port)})`], { stdio: ['ignore', 'pipe', 'inherit'], detached: true }); const port = Number(await new Promise(r => c.stdout.once('data', d => r(String(d))))); return { pid: c.pid, port, end: () => { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* it has ended */ } } }; };

test('a program belongs to a task when the task started it, also through others', () => {
  const all = new Map([[30, 20], [20, 10], [10, 1], [40, 1], [50, 50]]); assert.ok(under(30, 10, all)); assert.ok(under(20, 10, all));
  for (const [pid, root] of [[40, 10], [10, 30], [99, 10], [50, 10], [30, 1], [30, 0], [30, undefined]]) assert.ok(!under(pid, root, all), `${pid} ${root}`);
});

test('only a server this task started is shown', { skip: !MAC && 'looks at ports the way a Mac does' }, async () => {
  const own = await app("a.end('own')"), six = await app("a.end('six')", '::1'), s = http.createServer((q, a) => a.end('BotMates')); await new Promise(r => s.listen(0, '127.0.0.1', r));
  try {
    assert.equal((await listener(own.port, own.pid)).host, '127.0.0.1'); assert.equal((await listener(six.port, six.pid)).host, '::1');
    await assert.rejects(listener(s.address().port, own.pid), /not started by this task/); await assert.rejects(listener(own.port, six.pid), /not started by this task/);
    own.end(); await new Promise(r => setTimeout(r, 300)); await assert.rejects(listener(own.port, own.pid), /Nothing listens/);
  } finally { own.end(); six.end(); s.close(); }
});

test('the picture tool never starts the app, checks whose server it is, and checks again after the picture', async () => {
  const p = place(); let shots = 0, who = [{ host: '127.0.0.1', key: 'a' }, { host: '127.0.0.1', key: 'a' }], asked = [];
  const pics = new Pictures(path.join(p.root, 'room'), { browser: () => 'b', shoot: async o => { shots++; assert.equal(o.port, 4100); assert.equal(o.url, 'http://localhost:4100/orders'); assert.equal(o.host, '127.0.0.1'); assert.equal(o.first, undefined); return SHOT; }, whose: async (port, pid) => { asked.push([port, pid]); const w = who.shift(); if (w instanceof Error) throw w; return w; } });
  try {
    const r = await pics.take(p.job, { port: 4100, path: '/orders' }); assert.ok(fs.existsSync(r.file)); assert.deepEqual(asked, [[4100, 10], [4100, 10]]); assert.deepEqual(fs.readdirSync(path.join(p.root, 'room')), []);
    who = [{ host: '127.0.0.1', key: 'a' }, { host: '127.0.0.1', key: 'b' }]; await assert.rejects(pics.take(p.job, { port: 4100, path: '/orders' }), /another program/);
    who = [new Error('not started by this task')]; await assert.rejects(pics.take(p.job, { port: 4100 }), /not started/); assert.equal(shots, 2);
    for (const port of [0, 80, 1023, 65536, 4100.5, '4100', null, -1]) await assert.rejects(pics.take(p.job, { port }), /port/, String(port)); assert.equal(shots, 2);
    await assert.rejects(pics.take(p.job, {}), /start command[\s\S]*runs none for a picture[\s\S]*"port"/);
  } finally { away(p.root); }
});

test('the gate goes to the one address that was checked', async () => {
  const s = http.createServer((q, a) => a.end('six')); if (!await new Promise(ok => { s.on('error', () => ok(false)); s.listen(0, '::1', () => ok(true)); })) return;
  const { port } = s.address(), ask = door => new Promise((ok, no) => http.get({ host: '127.0.0.1', port: door.port, path: `http://localhost:${port}/`, agent: false }, a => { a.resume(); a.on('end', () => ok(a.statusCode)); }).on('error', no)), a = await gate(port, '::1'), b = await gate(port);
  try { assert.equal(await ask(a), 200); assert.equal(await ask(b), 502); } finally { a.end(); b.end(); s.close(); s.closeAllConnections(); }
});

test('a step can open another page of the app, and no other address', () => {
  assert.deepEqual(stepsOf([{ do: 'open', text: '/projects/7?x=1' }])[0], { do: 'open', on: '', text: '/projects/7?x=1', ok: true });
  for (const text of ['', 'projects', '//example.com', 'http://example.com', '/\\example.com', '/a b', '/\t/x']) assert.throws(() => stepsOf([{ do: 'open', text }]), /path of a page/, text);
});

test('a real browser signs in to an app with a server, and opens a page there', { skip: (!MAC || !findBrowser()) && 'needs a Mac with a browser' }, async t => {
  const p = place(), s = await app(`const u=q.url;if(u==='/in'){a.writeHead(302,{'Set-Cookie':'who=ada; HttpOnly; SameSite=Strict; Path=/',Location:'/'});return a.end()}a.setHeader('Content-Type','text/html');const me=/who=ada/.test(q.headers.cookie||'');a.statusCode=u.startsWith('/theirs')?404:200;a.end(me?(a.statusCode===404?'<h1>Not here</h1>':'<h1>Hello Ada</h1>'):'<form method=post action=/in><button>Sign in</button></form>')`, 'localhost');
  try {
    let r; try { r = await new Pictures(path.join(p.root, 'room')).take({ ...p.job, pid: s.pid }, { port: s.port, steps: [{ do: 'click', on: 'Sign in' }, { do: 'read' }, { do: 'open', text: '/theirs/9' }] }); } catch (e) { if (/ended before|in time/.test(e.message)) return t.skip('no browser can start here'); throw e; }
    assert.equal(r.did.failed, false); assert.match(r.did.lines.join('\n'), /Hello Ada/); assert.match(r.did.words, /Not here/); assert.equal(r.status, 404); assert.equal(r.at, '/theirs/9');
  } finally { s.end(); away(p.root); }
});

test('an app for several customers is kept apart by rule, by review and by test', () => {
  const file = path.join(SHELF, 'keep-customers-apart.md'); assert.ok(fs.existsSync(file));
  for (const n of ['backend-engineer', 'database-engineer', 'reviewer', 'security-reviewer']) assert.ok(codeRules(n, os.tmpdir()).includes(file), n);
  for (const r of ['architect', 'reviewer']) assert.match(rulesFor(r), /customers?/i, r); assert.match(rulesFor('qa', '/p'), /customer A[\s\S]*customer B/);
  const m = managerPrompt([{ name: 'qa' }, { name: 'reviewer' }, { name: 'security-reviewer' }], false), short = m.slice(m.indexOf('SHORT WAY'), m.indexOf('FULL WAY')), full = m.slice(m.indexOf('FULL WAY'));
  assert.match(short, /keeps the data of one customer from another/); assert.match(full, /security-reviewer as well as reviewer/); assert.doesNotMatch(managerPrompt([{ name: 'qa' }, { name: 'reviewer' }], false), /security-reviewer as well/);
});
