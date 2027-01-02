/* The door from the sandbox to npm (server/npmdoor.js), and who may use it. Nothing here asks the real npm. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NpmDoor, doorEnv, doorNote, freshCache, throughDoor, leadsToNpm, ownRegistry } from '../server/npmdoor.js';
import { withoutKeys } from '../server/walls.js';
import { DONE, place, phase, plans, PLAN, GOOD, put } from './crew.mjs';

const ask = (at, url, method = 'GET', headers = {}) => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: new URL(at).port, path: url.startsWith('!') ? url.slice(1) : new URL(at).pathname.slice(0, -1) + url, method, headers }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => ok({ status: r.statusCode, text: t, type: r.headers['content-type'] })); }); q.on('error', no); q.end(); });

test('only packages and their files are fetched, and nothing goes out', async () => {
  for (const ok of ['/react', '/@types%2fnode', '/@types/node', '/react/latest', '/react/19.0.0', '/react/-/react-19.0.0.tgz', '/@hono/node-server/-/node-server-2.2.0.tgz']) assert.equal(leadsToNpm(ok), true, ok);
  for (const no of ['/', '/-/whoami', '/-/npm/v1/security/advisories/bulk', '/-/user/org.couchdb.user:x', '/react?x=secret', '/a/b/c/d', '/../etc', '/react/-/../x.tgz', '//evil.test/a', 'http://evil.test/a', '/a%00', '/a b', `/${'a'.repeat(600)}`, undefined]) assert.equal(leadsToNpm(no), false, String(no));
  const went = [], door = new NpmDoor({ get: async (url, o) => { went.push([url, o]); return new Response('{"name":"react"}', { status: 200, headers: { 'content-type': 'application/json', 'set-cookie': 'a=b' } }); } }), at = await door.open('a');
  try {
    const r = await ask(at, '/react', 'GET', { authorization: 'Bearer secret', accept: 'application/vnd.npm.install-v1+json; q=1.0', 'x-data': 'private' }); assert.deepEqual([r.status, r.text], [200, '{"name":"react"}']);
    assert.equal(went[0][0], 'https://registry.npmjs.org/react'); assert.deepEqual(Object.keys(went[0][1].headers), ['accept']); assert.equal(went[0][1].redirect, 'error'); assert.doesNotMatch(JSON.stringify(went), /secret|private/);
    for (const m of ['PUT', 'POST', 'DELETE']) assert.equal((await ask(at, '/react', m)).status, 403, m); assert.equal((await ask(at, '/-/whoami')).status, 403); assert.equal(went.length, 1);
    /* another program, or a task whose owner took the yes back */
    for (const url of ['!/react', `!/${'0'.repeat(48)}/react`]) assert.equal((await ask(at, url)).status, 403); let may = true; const b = await door.open('b', () => may); assert.equal((await ask(b, '/react')).status, 200); may = false; assert.equal((await ask(b, '/react')).status, 403);
    const again = await door.open('a'); assert.notEqual(again, at); assert.equal((await ask(at, '/react')).status, 403); assert.equal((await ask(again, '/react')).status, 200); door.shut('a'); assert.equal((await ask(again, '/react')).status, 403);
  } finally { door.close(); }
  const off = new NpmDoor({ get: async () => { throw new TypeError('fetch failed'); } }), a = await off.open('a'); try { assert.equal((await ask(a, '/react')).status, 502); } finally { off.close(); }
});

test('a team that asks for many names npm does not know is stopped, others go on', async () => {
  const door = new NpmDoor({ misses: 3, get: async url => new Response('{}', { status: url.includes('no-') ? 404 : 200 }) }), a = await door.open('a'), b = await door.open('b');
  try { for (let i = 0; i < 3; i++) assert.equal((await ask(a, `/no-${i}`)).status, 404); assert.equal((await ask(a, '/react')).status, 403); assert.equal((await ask(b, '/react')).status, 200); } finally { door.close(); }
  /* many at once count before they go out, one that gives up early counts too, and a computer without internet owes nothing */
  const m = new NpmDoor({ misses: 3, get: async () => { await new Promise(r => setTimeout(r, 20)); return new Response('{}', { status: 404 }); } }), c = await m.open('c');
  try { const all = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(c, `/no-${i}`))); assert.equal(all.filter(r => r.status === 404).length, 3); assert.equal(all.filter(r => r.status === 403).length, 9); } finally { m.close(); }
  const off = new NpmDoor({ misses: 2, get: async () => { throw new TypeError('fetch failed'); } }), f = await off.open('f'); try { for (let i = 0; i < 4; i++) assert.equal((await ask(f, '/react')).status, 502); } finally { off.close(); }
  let may = true, sent = 0; const w = new NpmDoor({ most: 1, get: async () => { sent++; may = false; await new Promise(r => setTimeout(r, 20)); return new Response('{}'); } }), q = await w.open('q', () => may);
  try { const all = await Promise.all([ask(q, '/a'), ask(q, '/b'), ask(q, '/c')]); assert.deepEqual(all.map(r => r.status).sort(), [200, 403, 403]); assert.equal(sent, 1); } finally { w.close(); }
});

test('many at once wait for their turn, and one that fails gives its place back', async () => {
  let now = 0, top = 0, n = 0; const door = new NpmDoor({ most: 3, get: async () => { top = Math.max(top, ++now); await new Promise(r => setTimeout(r, 10)); now--; if (++n % 4 === 0) throw new Error('x'); return new Response('{}'); } }), at = await door.open('a');
  try { const all = await Promise.all(Array.from({ length: 20 }, (_, i) => ask(at, `/p${i}`))); assert.equal(all.filter(r => r.status === 502).length, 5); assert.equal(all.filter(r => r.status === 200).length, 15); assert.equal(top, 3); assert.equal(door.busy, 0); } finally { door.close(); }
});

test('a command that names npm as its address needs no question, and any other address does', () => {
  assert.deepEqual(throughDoor({ command: 'npm ci', allowed_domains: ['registry.npmjs.org'] }), { command: 'npm ci' }); assert.deepEqual(throughDoor({ command: 'npm ci' }), { command: 'npm ci' });
  for (const to of [['registry.npmjs.org', 'evil.test'], ['registry.npmjs.org.evil.test'], ['*.npmjs.org'], 'registry.npmjs.org', [1]]) { const i = { command: 'npm ci', allowed_domains: to }; assert.equal(throughDoor(i), i); }
});

test('who has a registry of their own keeps it', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), home = path.join(d, 'home'), dir = path.join(d, 'app'), rc = (at, t) => fs.writeFileSync(path.join(at, '.npmrc'), t); fs.mkdirSync(home); fs.mkdirSync(dir);
  assert.equal(ownRegistry(dir, home, {}), false); rc(dir, 'save-exact=true\n# registry=https://x.test\nregistry=https://registry.npmjs.org/\n'); assert.equal(ownRegistry(dir, home, {}), false);
  rc(home, '@firm:registry=https://npm.firm.test/\n'); assert.equal(ownRegistry(dir, home, {}), true); fs.rmSync(path.join(home, '.npmrc')); rc(dir, 'registry = https://npm.firm.test'); assert.equal(ownRegistry(dir, home, {}), true);
  rc(dir, ''); for (const [f, t] of [['.config/pnpm/rc', 'registry=https://x.test'], ['.yarnrc.yml', 'npmRegistryServer: "https://x.test"'], ['.yarnrc', 'registry "https://x.test"'], ['own', '@firm:registry=https://x.test']]) { const at = path.join(home, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, t); assert.equal(ownRegistry(dir, home, f === 'own' ? { NPM_CONFIG_USERCONFIG: at } : {}), true, f); fs.rmSync(at); }
  assert.ok(withoutKeys({ filesystem: { denyRead: ['/data'] } }, [], '/h').filesystem.denyRead.includes(path.join('/h', '.ssh'))); assert.deepEqual(withoutKeys({ filesystem: { denyRead: [] } }, ['/c']).filesystem.allowWrite, ['/c']);
  if (process.platform !== 'win32') { execFileSync('mkfifo', [path.join(dir, 'yarn.lock')]); assert.equal(ownRegistry(dir, home, {}), true); fs.rmSync(path.join(dir, 'yarn.lock')); fs.symlinkSync('/etc/hosts', path.join(dir, 'yarn.lock')); assert.equal(ownRegistry(dir, home, {}), true); fs.rmSync(path.join(dir, 'yarn.lock')); }
  const one = freshCache(d), two = (fs.rmSync(one, { recursive: true }), fs.symlinkSync(home, one), freshCache(d)); assert.notEqual(one, two); assert.ok(!fs.existsSync(one) && fs.existsSync(home) && fs.lstatSync(two).isDirectory());
  const part = path.join(dir, 'packages', 'a'); fs.mkdirSync(part, { recursive: true }); fs.writeFileSync(path.join(part, '.npmrc'), '@firm:registry=https://x.test'); assert.equal(ownRegistry(dir, home, {}), true); fs.rmSync(path.join(part, '.npmrc')); const lock = (f, t) => { fs.writeFileSync(path.join(dir, f), t); const r = ownRegistry(dir, home, {}); fs.rmSync(path.join(dir, f)); return r; };
  assert.equal(lock('package-lock.json', '{"a": {"resolved": "https://registry.npmjs.org/a/-/a-1.0.0.tgz"}}'), false); assert.equal(lock('package-lock.json', '{"a": {"resolved": "https://npm.firm.test/a/-/a-1.0.0.tgz"}}'), true); assert.equal(lock('yarn.lock', '  resolved "https://npm.firm.test/a.tgz"'), true); assert.equal(ownRegistry(dir, home, { npm_config_registry: 'https://npm.firm.test/' }), true); assert.equal(ownRegistry(dir, home, { npm_config_registry: 'https://registry.npmjs.org/' }), false);
  assert.deepEqual(doorEnv(''), {}); assert.equal(doorNote(''), '');
});

test('only the tasks of a product whose owner said so have the door, and a yes later wakes a team that waits for packages', async () => {
  let n = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One', 'Two')); if (/lets this team fetch packages/.test(t)) { put(dir, 'src/b.js', ''); return GOOD; } if (phase(t) === 1 && !n++) { put(dir, 'package.json', '{}'); return { build: true, review: true, test: true, say: 'x\nPHASE: waits: the packages, `npm install`' }; } put(dir, `src/p${phase(t)}.js`, ''); return GOOD; });
  try {
    await o.begin({ alone: true }); await o.wait('the packages', j => j.why === 'waits'); const { id } = o.j(), chats = () => o.store.data.chats.filter(c => c.work); assert.equal(o.j().npm, false); assert.ok(chats().every(c => !c.work.npm));
    await o.post('journey/npm', { id, on: 'yes' }); assert.equal(o.j().npm, false); await o.post('journey/npm', { id, on: true }); await o.wait('the end', j => j.phases.every(p => p.done));
    assert.equal(o.j().npm, true); assert.equal(o.team.heard.filter(t => /lets this team fetch packages/.test(t)).length, 1); assert.ok(!o.team.heard.some(t => /runs now/.test(t))); assert.ok(chats().find(c => c.id === o.store.data.journeys[0].phases[1].chatId).work.npm);
    /* a no works also when all is built, and for every task */
    await o.post('journey/npm', { id, on: false }); assert.ok(chats().every(c => !c.work.npm));
  } finally { await o.close(); }
});
