/* "Tell me elsewhere": what is told, when, to whom, and above all what is never said. Every message goes to a stand-in on this computer, never to a real service. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { createApp } from '../server/index.js';
import { near, post, wordsOf } from '../server/alerts.js';
import { Backup } from '../server/backup.js';

const pause = ms => new Promise(r => setTimeout(r, ms)), until = async (what, f) => { for (let i = 0; i < 300; i++) { if (await f()) return; await pause(10); } assert.fail(`It did not come: ${what}`); };
/* the other side: it keeps what it gets and answers what it is told to */
async function service() {
  const got = [], s = { got, status: 200, headers: {}, words: 'ok' }, server = http.createServer((q, a) => { let t = ''; q.on('data', d => { t += d; }); q.on('end', () => { got.push({ url: q.url, headers: q.headers, text: t, body: JSON.parse(t), at: Date.now() }); if (s.status) { a.writeHead(s.status, s.headers); a.end(s.words); } }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); return Object.assign(s, { at: `http://127.0.0.1:${server.address().port}`, port: server.address().port });
}
const QUICK = { wait: 60, gather: 20, gap: 40, pauses: [20, 20], soon: 1 }, SLACK = 'https://hooks.slack.com/services/T000/B000/abcSECRETwxyz', DISCORD = 'https://discord.com/api/webhooks/123/tokenSECRETefgh';
/* a BotMates whose team is moved by hand. Addresses of real services are turned to the stand-in, and anything else is refused. */
async function office(more = {}, dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-alerts-')))) {
  const s = await service(), went = [], send = (url, o) => { went.push(url); const u = new URL(url); return post(/^(hooks\.slack\.com|discord\.com|ntfy\.sh)$/.test(u.host) ? s.at + u.pathname : u.hostname === '127.0.0.1' ? url : 'http://127.0.0.1:1/', o); };
  const folder = path.join(dir, 'shop'); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'a.js'), 'a'); const app = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [], alertOptions: { ...QUICK, send, ...more } }), p = app.store.addProject(folder), now = new Map(), asks = new Map();
  app.runner.status = id => asks.get(id)?.length ? 'waiting' : now.get(id) || 'idle'; app.runner.requests = id => asks.get(id) || [];
  const poke = id => app.runner.emit({ type: 'status', chatId: id, status: app.runner.status(id) }), task = (title = 'Repair the SECRET total') => app.store.newChat(p.id, null, { title, work: { state: 'ready' } });
  return { ...app, s, went, dir, p, task, poke, set: (c, state) => { now.set(c.id, state); poke(c.id); }, /* who got an answer goes on working */ ask: (c, ...list) => { asks.set(c.id, list); now.set(c.id, 'working'); poke(c.id); }, close: () => { app.alerts.close(); app.store.save(true); } };
}
const question = (id = 'q1') => ({ id, question: true, title: 'SECRET question', questions: [{ question: 'SECRET?' }], detail: 'src/SECRET.js' }), yes = (id = 'y1') => ({ id, title: 'Run', tool: 'Bash', detail: 'rm -rf SECRET' });

test('nothing is sent before a place is added, and what waited already is no news', async () => {
  const o = await office(), c = o.task(); try { o.ask(c, question()); await pause(200); assert.equal(o.went.length, 0); assert.equal(fs.existsSync(o.alerts.file), false); o.alerts.add({ kind: 'other', address: `${o.s.at}/hook` }); await pause(200); assert.equal(o.s.got.length, 0); o.ask(c); await pause(20); o.ask(c, question('q2')); await until('the new question', () => o.s.got.length === 1); } finally { o.close(); }
});
test('a question, a request for a yes, and only what still waits', async () => {
  const o = await office(), c = o.task(), d = o.task(); try {
    o.alerts.add({ kind: 'slack', address: SLACK }); o.ask(c, question()); await pause(30); o.ask(c); await pause(200); assert.equal(o.s.got.length, 0, 'the owner answered at once');
    const at = Date.now(); o.ask(c, question('q2')); await until('a message', () => o.s.got.length === 1); assert.ok(o.s.got[0].at - at >= 60, 'not before the time is over'); assert.equal(o.s.got[0].body.text, 'A team in shop has a question'); await pause(200); assert.equal(o.s.got.length, 1, 'once for each question');
    o.ask(d, yes()); await until('the second', () => o.s.got.length === 2); assert.equal(o.s.got[1].body.text, 'A team in shop asks for your yes'); assert.doesNotMatch(o.s.got.map(g => g.text).join(), /SECRET|src|rm -rf|\/|q2|y1/);
  } finally { o.close(); }
});
test('a finished task is told, but not one that the owner has added, stopped or sent on', async () => {
  const o = await office(), run = async (c, end) => { o.set(c, 'working'); await pause(10); end(); await pause(200); }; try {
    o.alerts.add({ kind: 'other', address: `${o.s.at}/hook` }); const n = () => o.s.got.length, last = () => o.s.got.at(-1).body.text, c = o.task();
    await run(c, () => o.set(c, 'idle')); await until('the first', () => n() === 1); assert.equal(last(), 'A task in shop is finished'); await run(c, () => o.set(c, 'idle')); await until('finished once more after a new message', () => n() === 2);
    await run(c, () => { o.set(c, 'idle'); setTimeout(() => { c.work.state = 'added'; c.work.undo = { after: 'x' }; o.poke(c.id); }, 25); }); assert.equal(n(), 2, 'added at once');
    await run(c, () => { c.interrupted = 'stopped'; o.set(c, 'idle'); }); assert.equal(n(), 2, 'the owner stopped it'); o.set(c, 'working'); delete c.interrupted;
    const d = o.task(); await run(d, () => { d.interrupted = 'limit'; d.goOnAt = Date.now() + 1e6; o.set(d, 'idle'); }); assert.equal(n(), 2, 'it goes on by itself'); delete d.goOnAt; o.poke(d.id); await until('that it does not go on', () => n() === 3); assert.equal(last(), 'A task in shop has stopped'); delete d.interrupted;
    await run(d, () => { d.line = [{}]; o.set(d, 'idle'); }); assert.equal(n(), 3, 'the next message goes out in a moment'); o.set(d, 'working'); delete d.line;
    const e = o.task(); e.work.state = 'queued'; o.desk.changed(o.p.id); await pause(10); e.work.state = 'failed'; e.work.error = '/Users/me/SECRET is gone'; o.desk.changed(o.p.id); await until('the failed one', () => n() === 4); assert.equal(last(), 'A task in shop has stopped'); assert.doesNotMatch(o.s.got.map(g => g.text).join(), /SECRET/);
    const lone = o.store.newChat(o.p.id, null); await run(lone, () => o.set(lone, 'idle')); assert.equal(n(), 4, 'an answer in a chat is no finished task');
    /* but work of the team in that chat is */ const items = [{ kind: 'user' }, { kind: 'text' }], done = () => { o.alerts.worked.add(lone.id); return [...o.alerts.things().keys()].some(k => k.startsWith(`done ${lone.id}`)); }; o.runner.live.set(lone.id, { chat: lone, items }); assert.equal(done(), false); items.push({ who: 'qa', kind: 'tool' }); assert.equal(done(), true); o.runner.live.delete(lone.id);
  } finally { o.close(); }
});
test('each kind can be switched off, and switching it on again brings nothing old', async () => {
  const o = await office(), c = o.task(), d = o.task(); try {
    o.alerts.add({ kind: 'slack', address: SLACK }); o.alerts.set({ what: 'ask', on: false }); o.ask(c, question()); await pause(200); assert.equal(o.s.got.length, 0); o.alerts.set({ what: 'ask', on: true }); await pause(200); assert.equal(o.s.got.length, 0);
    o.alerts.set({ what: 'done', on: false }); o.set(d, 'working'); await pause(10); o.set(d, 'idle'); await pause(200); assert.equal(o.s.got.length, 0); o.alerts.set({ what: '__proto__', on: true }); assert.deepEqual(Object.keys(o.alerts.view().what), ['ask', 'done', 'stop', 'product']);
  } finally { o.close(); }
});
test('a whole product speaks for all of its steps', async () => {
  const o = await office(), c = o.task('1. SECRET step'), j = { id: 'j1', projectId: o.p.id, state: 'running', phases: [{ title: 'x', chatId: c.id }] }; o.journeys = o.alerts.journeys; try {
    o.alerts.add({ kind: 'slack', address: SLACK }); o.journeys.all.push(j); o.set(c, 'working'); await pause(10); o.set(c, 'idle'); await pause(200); assert.equal(o.s.got.length, 0, 'a step that is finished is not the product');
    j.why = 'paused'; o.desk.changed(o.p.id); await pause(200); assert.equal(o.s.got.length, 0); j.why = 'add'; o.desk.changed(o.p.id); await until('that it waits', () => o.s.got.length === 1); assert.equal(o.s.got[0].body.text, 'The whole product in shop waits for you');
    j.phases[0].done = true; delete j.why; j.state = 'done'; j.end = Date.now(); o.desk.changed(o.p.id); await until('the end', () => o.s.got.length === 2); assert.equal(o.s.got[1].body.text, 'The whole product in shop is finished'); await pause(150); assert.equal(o.s.got.length, 2);
  } finally { o.close(); }
});
test('several within a short time are one message, and a full hour holds the rest back', async () => {
  const o = await office({ gather: 400 }), all = [1, 2, 3].map(() => o.task()); try {
    o.alerts.add({ kind: 'slack', address: SLACK }); for (const c of all) { o.set(c, 'working'); } o.ask(all[2], yes()); await pause(10); o.set(all[0], 'idle'); o.set(all[1], 'idle'); await until('a message', () => o.s.got.length === 1); await pause(150); assert.equal(o.s.got.length, 1); assert.deepEqual(o.s.got[0].body.text.split('\n').sort(), ['2 tasks in shop are finished', 'A team in shop asks for your yes']);
    const p = o.alerts.data.places[0]; p.sent = Array.from({ length: 30 }, () => Date.now() - 3600000 + 1500); for (const c of all.slice(0, 2)) o.ask(c, question(c.id)); await pause(700); assert.equal(o.s.got.length, 1, '30 went there already'); await assert.rejects(o.alerts.test(p.id), /30 messages/); await until('room again', () => o.s.got.length === 2); assert.equal(o.s.got[1].body.text, '2 teams in shop have a question');
  } finally { o.close(); }
});
test('the title comes along only when it is switched on, and names from people cannot give orders', async () => {
  const o = await office(), c = o.task('Repair <!channel> & @everyone\n\u202eevil'), one = { say: 'done', project: '<!everyone> @here *x*', title: 'a' }; try {
    assert.equal(wordsOf([one]), 'A task in <!everyone> @here *x* is finished'); assert.equal(wordsOf([{ ...one, project: `a\n\u202e${'b'.repeat(99)}` }]).split('\n').length, 1); assert.doesNotMatch(wordsOf([{ ...one, project: 'a\u202eb\u2066c' }]), /[\u202e\u2066]/); assert.equal(wordsOf([{ say: 'yes', project: 'Personal', mine: true, title: 'x' }]), 'Your assistant asks for your yes');
    assert.equal(wordsOf(Array.from({ length: 9 }, (_, i) => ({ ...one, title: `t${i}` })), { title: true }).split('\n').at(-1), 'And 3 more');
    fs.renameSync(o.p.path, path.join(o.dir, 'x')); fs.mkdirSync(o.p.path); o.p.name = '<!everyone> @here'; o.alerts.set({ title: true }); o.alerts.add({ kind: 'slack', address: SLACK }); o.alerts.add({ kind: 'discord', address: DISCORD }); o.ask(c, question()); await until('both', () => o.s.got.length === 2);
    const slack = o.s.got.find(g => g.url.startsWith('/services/')).body, discord = o.s.got.find(g => g.url.startsWith('/api/webhooks/')).body; assert.equal(slack.text, 'A team in &lt;!everyone&gt; @here has a question: Repair &lt;!channel&gt; &amp; @everyone evil'); assert.equal(slack.link_names, false); assert.deepEqual(discord.allowed_mentions, { parse: [] }); assert.match(discord.content, /^A team in \\<!everyone\\> \\@here has a question/); assert.doesNotMatch(JSON.stringify([slack, discord]), /SECRET/);
  } finally { o.close(); }
});
test('ntfy gets a topic that nobody can guess, and another address a signed message', async () => {
  const o = await office(), c = o.task(); try {
    const a = o.alerts.add({ kind: 'ntfy' }), b = o.alerts.add({ kind: 'other', address: `${o.s.at}/hook?token=abcd` }), d = o.alerts.add({ kind: 'ntfy', address: o.s.at }); assert.match(a.once.topic, /^([a-km-np-z2-9]{4}-){5}[a-km-np-z2-9]{4}$/); assert.notEqual(a.once.topic, d.once.topic); assert.equal(a.once.server, 'https://ntfy.sh'); assert.ok(b.once.secret.length >= 43);
    o.ask(c, question()); await until('all three', () => o.s.got.length === 3); assert.ok(o.went.includes('https://ntfy.sh')); const n = o.s.got.filter(g => g.body.topic); assert.deepEqual(new Set(n.map(g => g.body.topic)), new Set([a.once.topic, d.once.topic])); assert.deepEqual({ ...n[0].body, topic: '' }, { topic: '', title: 'BotMates', message: 'A team in shop has a question' }); assert.equal(n[0].url, '/', 'the topic is in no address');
    const w = o.s.got.find(g => g.url.startsWith('/hook')), at = w.headers['x-botmates-time']; assert.equal(w.headers['x-botmates-signature'], `sha256=${createHmac('sha256', b.once.secret).update(`${at}.${w.text}`).digest('hex')}`); assert.ok(Math.abs(at - Date.now() / 1000) < 5); assert.deepEqual(Object.keys(w.body).sort(), ['app', 'at', 'events', 'id', 'text']); assert.deepEqual(w.body.events, [{ what: 'question', project: 'shop' }]);
  } finally { o.close(); }
});
test('only the right addresses are taken, and five at most', async () => {
  const o = await office(), no = (kind, address, why) => assert.throws(() => o.alerts.add({ kind, address }), why, `${kind} ${address}`); try {
    for (const x of ['http://hooks.slack.com/services/a/b/c', 'https://hooks.slack.com.evil.com/services/a/b/c', 'https://evil.com/services/a/b/c', 'https://hooks.slack.com/', 'https://hooks.slack.com:444/services/a/b/c', 'https://hooks.slack.com/services/a/b/c?x=1', 'https://me@hooks.slack.com/services/a/b/c', DISCORD, '', null]) no('slack', x);
    for (const x of ['https://discord.com/channels/1/2', 'https://discord.com.evil.com/api/webhooks/1/a', 'https://discord.com/api/webhooks/1/a/slack', 'http://discord.com/api/webhooks/1/a', SLACK]) no('discord', x);
    for (const x of ['http://example.com/x', 'http://8.8.8.8/', 'http://169.254.169.254/', 'http://[2001:db8::1]/', 'ftp://192.168.1.2/', 'file:///etc/passwd', 'https://a:b@example.com/', 'x']) no('other', x); no('ntfy', 'https://ntfy.sh/my-topic', /without a topic/); no('ntfy', 'http://ntfy.sh', /https/); for (const k of ['mail', '__proto__', 'constructor', undefined]) no(k, 'https://example.com');
    for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.0.9', '172.20.0.1', '100.100.1.1', '::1', '[fd00::1]', '::ffff:192.168.1.1']) assert.ok(near(ip), ip); for (const ip of ['8.8.8.8', '172.32.0.1', '169.254.169.254', '0.0.0.0', '::ffff:8.8.8.8', '2606::1', 'localhost', '']) assert.ok(!near(ip), ip);
    for (const x of ['http://192.168.1.9:8080/a', 'http://nas.local/a', 'https://example.com/a']) o.alerts.add({ kind: 'other', address: x }); no('other', 'https://example.com/a', /already/); o.alerts.add({ kind: 'slack', address: SLACK }); o.alerts.add({ kind: 'discord', address: DISCORD }); no('ntfy', '', /Five places/); assert.equal(o.went.length, 0, 'adding sends nothing');
  } finally { o.close(); }
});
test('addresses and secrets stay in one file that only the owner can read', async () => {
  const o = await office(), said = [], was = console.error; console.error = (...a) => said.push(a.join(' ')); try {
    const a = o.alerts.add({ kind: 'ntfy', address: o.s.at }), b = o.alerts.add({ kind: 'other', address: `${o.s.at}/hook?token=SECRETabcd` }); o.alerts.add({ kind: 'slack', address: SLACK }); o.alerts.add({ kind: 'discord', address: DISCORD }); o.s.status = 500; o.s.words = 'SECRETwords'; o.s.headers = { 'x-y': 'SECRETwords' }; for (const p of o.alerts.view().places) await o.alerts.test(p.id);
    const shown = JSON.stringify(o.alerts.view()), all = [a.once.topic, b.once.secret, 'SECRET', 'abcS', 'token']; for (const x of all) { assert.ok(!shown.includes(x), x); assert.ok(!said.join().includes(x), x); } assert.match(shown, /wxyz/); if (process.platform !== 'win32') assert.equal(fs.statSync(o.alerts.file).mode & 0o777, 0o600);
    o.store.save(true); const state = fs.readFileSync(o.store.file, 'utf8'), kept = JSON.stringify(new Backup({ store: o.store, studio: o.studio, connections: o.runner.connections, dataDir: path.join(o.dir, 'd') }).make({})); for (const x of [a.once.topic, b.once.secret, 'hooks.slack.com', 'discord.com', o.s.at]) { assert.ok(!kept.includes(x), x); assert.ok(!state.includes(x), x); }
    o.close(); const again = await office({}, o.dir); assert.deepEqual(again.alerts.view().places.map(p => p.kind), ['ntfy', 'other', 'slack', 'discord']); again.close();
  } finally { console.error = was; o.close(); }
});
test('a place that does not work is tried three times, then it says so, and the others go on', async () => {
  const o = await office(), c = o.task(); try {
    const bad = await service(); o.alerts.add({ kind: 'other', address: `${bad.at}/x` }); o.alerts.add({ kind: 'slack', address: SLACK }); bad.status = 404; o.ask(c, question()); await until('the third try', () => bad.got.length === 3); await until('the note', () => o.alerts.view().places[0].failing); assert.match(o.alerts.view().places[0].failing.why, /does not exist any more/); assert.equal(new Set(bad.got.map(g => g.body.id)).size, 1, 'the other side can see that it is the same one'); await pause(150); assert.equal(bad.got.length, 3); assert.equal(o.s.got.length, 1); assert.equal(o.alerts.view().places[1].failing, null);
    bad.status = 200; o.ask(c, question('q2')); await until('the next one', () => bad.got.length === 4); await until('that it works again', () => !o.alerts.view().places[0].failing);
    /* answered between two tries: it is not tried again */ bad.status = 500; o.alerts.pauses = [80, 80]; o.ask(c, question('q3')); await until('a try', () => bad.got.length === 5); o.ask(c); await pause(250); assert.equal(bad.got.length, 5);
    /* taken away in the middle */ o.ask(c, question('q4')); await until('one more', () => bad.got.length === 6); o.alerts.remove(o.alerts.view().places[0].id); await pause(250); assert.equal(bad.got.length, 6); assert.equal(o.alerts.view().places.length, 1);
  } finally { o.close(); }
});
test('the test button says in plain words what came back, and no redirect is followed', async () => {
  const o = await office({ send: (url, x) => post(url, { ...x, ms: 120 }) }), aim = await service(); try {
    o.alerts.add({ kind: 'other', address: `${o.s.at}/hook` }); const id = o.alerts.view().places[0].id, go = async (status, headers = {}) => { Object.assign(o.s, { status, headers }); return (await o.alerts.test(id)).why; }; assert.equal(await go(200), ''); assert.equal(o.s.got[0].body.text, 'This is a test from BotMates.'); assert.match(await go(302, { Location: `${aim.at}/stolen` }), /does not follow/); assert.match(await go(307, { Location: `${aim.at}/stolen` }), /does not follow/); assert.equal(aim.got.length, 0);
    assert.match(await go(403), /did not allow/); assert.match(await go(429, { 'Retry-After': '9999' }), /wants a pause/); assert.match(await go(400), /did not accept/); assert.match(await go(0), /in time/); o.alerts.data.places[0].url = 'http://127.0.0.1:1/'; assert.match((await o.alerts.test(id)).why, /cannot be reached/); o.alerts.data.places[0].url = `https://127.0.0.1:${o.s.port}/`; assert.match((await o.alerts.test(id)).why, /safe connection/);
    /* without https it has to be the own network at the moment of sending, also when the address was fine before */ o.alerts.data.places[0].url = 'http://8.8.8.8/'; assert.match((await o.alerts.test(id)).why, /not in your own network/);
  } finally { o.close(); }
});
test('the page speaks with it only with its key, and a message takes the language of the page', async () => {
  const o = await office(); await new Promise(r => o.server.listen(0, '127.0.0.1', r)); const port = o.server.address().port, call = (url, body, key = o.key) => fetch(`http://127.0.0.1:${port}${url}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-botmates': '1', origin: `http://127.0.0.1:${port}`, 'x-botmates-key': key }, body: body && JSON.stringify(body) }); try {
    assert.equal((await call('/api/alerts', null, 'x')).status, 401); assert.equal((await fetch(`http://127.0.0.1:${port}/alerts.js`)).status, 200); const r = await call('/api/alerts/add', { kind: 'slack', address: SLACK, language: 'ur-Latn' }); assert.equal(r.status, 200); await call('/api/alerts/test', { id: (await r.json()).once.id }); assert.equal(o.s.got[0].body.text, 'Ye BotMates ka test hai.');
  } finally { o.close(); }
});
