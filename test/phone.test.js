/* The phone: its lock, its square, what it may ask for, and everything that must be refused. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createApp } from '../server/index.js';
import { addresses, near } from '../server/phone.js';
import { qr } from '../server/qr.js';
import { bytes64, hmac, mark, sha256, shut, text64, unlock } from '../web/locks.js';

const room = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-phone-'))), HOME = [{ name: 'en0', ip: '192.168.1.5', far: false }];
async function office() {
  const dir = room(), folder = path.join(dir, 'shop'); fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'a.js'), 'a'); const app = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [], phoneOptions: { host: '127.0.0.1', port: 0, here: () => HOME } }), p = app.store.addProject(folder);
  const words = async (id, secret, w, sent = shut(bytes64(secret), 'ask', id, { at: Date.now(), ...w })) => { const r = await fetch(`http://127.0.0.1:${app.phones.port}/phone`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone)' }, body: JSON.stringify({ id, words: sent }) }), j = await r.json(); return j.words ? unlock(bytes64(secret), 'say', mark(sent), j.words) : { code: r.status, ...j }; };
  const connect = async () => { const made = app.phones.add(), [id, first] = made.link.split('#')[1].split('.'), secret = text64(randomBytes(32)); assert.equal((await words(id, first, { what: 'join', next: secret })).ok, true); return { id, first, secret, ask: (what, more) => words(id, secret, { what, ...more }) }; };
  return { ...app, dir, p, words, connect };
}

test('the lock is the known one: the same sums as Node, and no changed letter, other way or other owner passes', () => {
  for (let i = 0; i < 200; i++) { const a = randomBytes(i), k = randomBytes(i % 90); assert.equal(Buffer.from(sha256(a)).toString('hex'), createHash('sha256').update(a).digest('hex')); assert.equal(Buffer.from(hmac(k, a)).toString('hex'), createHmac('sha256', k).update(a).digest('hex')); }
  const s = randomBytes(32), t = shut(s, 'ask', 'me', { a: 'سلام \u{1F600}' }); assert.deepEqual(unlock(s, 'ask', 'me', t), { a: 'سلام \u{1F600}' }); assert.notEqual(shut(s, 'ask', 'me', 1), shut(s, 'ask', 'me', 1)); assert.doesNotMatch(Buffer.from(bytes64(shut(s, 'ask', 'me', 'plain words'))).toString('latin1'), /plain/);
  for (const [a, b, c, d] of [[randomBytes(32), 'ask', 'me', t], [s, 'say', 'me', t], [s, 'ask', 'you', t], [s, 'ask', 'me', ''], [s, 'ask', 'me', '!'], [s, 'ask', 'me', t.slice(0, -4)]]) assert.equal(unlock(a, b, c, d), null); for (let i = 0; i < t.length; i++) { const x = bytes64(t); if (i >= x.length) break; x[i] ^= 1; assert.equal(unlock(s, 'ask', 'me', text64(x)), null, String(i)); }
});
test('the square is the one that a camera read on 1 January 2027', () => {
  const sum = t => createHash('sha256').update(qr(t).map(r => r.join('')).join('\n')).digest('hex').slice(0, 16); assert.equal(qr('x').length, 37); assert.equal(sum('http://10.0.0.5:4749/#x'), '58c5e3a603524a44'); assert.throws(() => qr('x'.repeat(107)));
});
test('only addresses of a home network or Tailscale are offered, and none of a container', () => {
  for (const ip of ['192.168.1.5', '10.0.0.2', '172.16.0.1', '172.31.9.9', '100.64.0.1', '100.127.1.1', '::ffff:192.168.1.9']) assert.ok(near(ip), ip); for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '100.63.1.1', '127.0.0.1', '169.254.1.1', '1.10.0.0', '', undefined]) assert.ok(!near(ip), String(ip));
  const a = (address, internal = false) => [{ address, family: 'IPv4', internal }]; assert.deepEqual(addresses({ lo0: a('127.0.0.1', true), utun4: a('100.80.1.1'), docker0: a('172.17.0.1'), en1: a('10.1.1.1'), en0: a('192.168.1.5'), bridge100: a('192.168.64.1'), ppp0: a('81.2.3.4') }).map(x => x.ip), ['192.168.1.5', '10.1.1.1', '100.80.1.1']);
});
test('it is off until the owner switches it on, and off means that nobody answers', async () => {
  const o = await office(); try {
    await o.phones.start(); assert.equal(o.phones.server, null); assert.throws(() => o.phones.add(), /Switch the phone on/); assert.equal((await o.phones.turn(true)).on, true); const at = `http://127.0.0.1:${o.phones.port}`;
    assert.match(await (await fetch(at)).text(), /phone\.js/); assert.equal((await fetch(`${at}/locks.js`)).status, 200); for (const u of ['/app.js', '/api/state', '/api/phone', '/phone', '/index.html', '/..%2fkey', '/constructor', '/phones.js']) assert.equal((await fetch(at + u)).status, 404, u); assert.equal((await fetch(`${at}/api/stop`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 404);
    const r = await fetch(at); assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.equal(fs.statSync(o.phones.file).mode & 0o077, process.platform === 'win32' ? fs.statSync(o.phones.file).mode & 0o077 : 0);
    await o.phones.turn(false); await assert.rejects(fetch(at));
  } finally { o.phones.close(); }
});
test('a square works once: the phone takes a secret of its own, and nobody gets in with the old one', async () => {
  const o = await office(); try {
    await o.phones.turn(true); const made = o.phones.add({ language: 'ur-Latn' }); assert.match(made.link, /^http:\/\/192\.168\.1\.5:\d+\/#[0-9a-f]{8}\.[\w-]{43}\.ur-Latn$/); assert.ok(made.link.length <= 106); const [id, first] = made.link.split('#')[1].split('.'), next = text64(randomBytes(32));
    assert.match((await o.words(id, first, { what: 'look' })).error, /QR code was used/); assert.equal((await o.words(id, first, { what: 'join', next: 'short' })).ok, undefined);
    assert.equal((await o.words(id, first, { what: 'join', next })).ok, true); assert.equal((await o.words(id, first, { what: 'join', next })).ok, true, 'the answer was lost, so it asks once more'); assert.equal((await o.words(id, first, { what: 'join', next: text64(randomBytes(32)) })).code, 401); assert.equal((await o.words(id, next, { what: 'look' })).ok, true);
    assert.equal((await o.words(id, first, { what: 'join', next })).code, 401, 'from now on the square is worth nothing'); assert.equal(o.phones.view().phones[0].name, 'iPhone'); assert.doesNotMatch(JSON.stringify(o.phones.view()), /secret/);
    const old = o.phones.add().link, two = o.phones.add().link; assert.equal((await o.words(old.split('#')[1].split('.')[0], old.split('.').at(-2), { what: 'join', next })).code, 401); const late = o.phones.data.phones.at(-1); late.at -= 11 * 60000; assert.equal((await o.words(late.id, two.split('.').at(-2), { what: 'join', next })).code, 401, 'after ten minutes');
  } finally { o.phones.close(); }
});
test('what was heard in the network cannot be sent again, is not old, and a phone that was taken off is out at once', async () => {
  const o = await office(); try {
    await o.phones.turn(true); const a = await o.connect(), b = await o.connect(), sent = shut(bytes64(a.secret), 'ask', a.id, { what: 'look', at: Date.now() }); assert.equal((await o.words(a.id, a.secret, {}, sent)).ok, true); assert.equal((await o.words(a.id, a.secret, {}, sent)).again, true);
    /* the same in other letters is still the same */
    for (const s of [` ${sent}`, sent.replace(/^(.{5})/, '$1 '), `${sent.slice(0, 9)}\n${sent.slice(9)}`, `${sent}=`]) assert.equal((await o.words(a.id, a.secret, {}, s)).ok, undefined, JSON.stringify(s));
    for (const at of [Date.now() - 400000, Date.now() + 400000, 'x', null, o.phones.born - 1]) { const old = shut(bytes64(a.secret), 'ask', a.id, { what: 'look', at }), r = await o.words(a.id, a.secret, {}, old); assert.equal(r.code, 401); assert.ok(Math.abs(unlock(bytes64(a.secret), 'say', mark(old), r.clock).at - Date.now()) < 5000, 'it is told the right time'); } assert.equal((await o.words(a.id, b.secret, { what: 'look' })).code, 401);
    for (const what of ['add', 'constructor', '__proto__', undefined]) assert.match((await a.ask(what)).error, /cannot be done from the phone/); o.phones.remove(a.id); assert.equal((await a.ask('look')).gone, true); assert.equal((await b.ask('look')).ok, true);
  } finally { o.phones.close(); }
});
test('the phone sees tasks of projects only, answers one step at a time, and never allows more than it can show', async () => {
  const o = await office(); try {
    await o.phones.turn(true); const a = await o.connect(), c = o.store.newChat(o.p.id, null, { title: 'Repair the total', work: { state: 'ready', text: 'x' } }), lone = o.store.newChat(o.p.id, null), asked = []; c.sessionId = null; o.runner.items = async () => [{ kind: 'user', text: 'Repair the total' }, { kind: 'tool', name: 'Bash', summary: 'secret command' }, { kind: 'tool', who: 'engineer', job: 'Repair', status: 'done', result: 'long' }, { kind: 'text', text: 'Done.' }];
    const r = await a.ask('look'); assert.deepEqual(r.projects, [{ id: o.p.id, name: o.p.name }]); assert.deepEqual(r.tasks.map(t => t.title), ['Repair the total']); assert.doesNotMatch(JSON.stringify(r), /shop"?,?"?path|\/shop/);
    const t = await a.ask('task', { id: c.id }); assert.deepEqual(t.items.map(i => i.text || i.who), ['Repair the total', 'engineer', 'Done.']); for (const id of [lone.id, 'x', null]) for (const what of ['task', 'say', 'answer', 'stop']) assert.match((await a.ask(what, { id, text: 'x' })).error, /not there any more/);
    const open = (id, view) => ({ id, title: 'Run', tool: 'Bash', detail: 'npm test', ...view }), list = [open('1'), open('2', { detail: 'x'.repeat(7000) }), open('3', { question: true, questions: [{ question: 'Which?', options: [] }] })]; o.runner.requests = id => id === c.id ? list : []; o.runner.answer = (...x) => asked.push(x);
    const say = more => a.ask('answer', { id: c.id, decision: 'allow', ...more }); assert.equal((await say({ request: '1' })).ok, true); for (const decision of ['auto', 'remember', undefined]) assert.match((await say({ request: '1', decision })).error, /Allow or Deny/); assert.match((await say({ request: '2' })).error, /too long to read/); assert.equal((await say({ request: '2', decision: 'deny' })).ok, true);
    assert.match((await say({ request: '3' })).error, /each question/); assert.equal((await say({ request: '3', answers: { 'Which?': 'Blue', other: 'x' } })).ok, true); assert.match((await say({ request: '9' })).error, /already answered/); assert.deepEqual(asked.map(x => [x[1], x[2].decision, x[2].answers]), [['1', 'allow', {}], ['2', 'deny', {}], ['3', 'allow', { 'Which?': 'Blue' }]]);
    o.runner.send = async () => ({ elsewhere: { busy: true } }); assert.match((await a.ask('say', { id: c.id, text: 'x' })).error, /another program/); const made = []; o.desk.create = async (...x) => { made.push(x); return { id: 'new', projectId: o.p.id, agent: null }; }; assert.equal((await a.ask('begin', { projectId: o.p.id, text: 'A new page' })).id, 'new'); assert.equal(made[0][2], 'default', 'the owner is asked first'); assert.match((await a.ask('begin', { projectId: 'x', text: 'y' })).error, /Choose a project/); assert.match((await a.ask('begin', { projectId: o.p.id, text: ' ' })).error, /Write a message/);
  } finally { o.phones.close(); }
});
