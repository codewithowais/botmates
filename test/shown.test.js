/* What the owner was not shown is not added, nothing is lost on a full disk or with a project that comes back, and Stop counts from the first moment. Each one failed before its repair. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');
const { createApp } = await import('../server/index.js'), { Store } = await import('../server/store.js'), { Resume } = await import('../server/resume.js'), { Updates } = await import('../server/updater.js'), { Tickets } = await import('../server/access.js');
const root = path.join(import.meta.dirname, '..'), until = async (what, f) => { for (let i = 0; i < 3000; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 5)); } throw new Error(`timed out: ${what}`); };
const put = (dir, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); } }, read = f => fs.readFileSync(f, 'utf8');

/* BotMates with a stand-in for Claude Code: act does what the team would do with a message */
async function office(t, act = () => {}, dir = temp()) {
  const got = [], query = ({ prompt, options }) => Object.assign((async function* () { for await (const m of prompt) { got.push(m.message.content); yield { type: 'system', subtype: 'init', session_id: '11111111-1111-4111-8111-111111111111' }; const said = await act(m.message.content, options); yield { type: 'assistant', message: { content: [{ type: 'text', text: said || 'Done' }] } }; yield { type: 'result', subtype: 'success', is_error: false }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, setModel: async () => {}, close() {} });
  const a = createApp({ dataDir: path.join(dir, 'data'), sessions: async () => [], deskOptions: { awake: false }, limits: { get: async () => ({}), stale() {} }, runnerOptions: { query, readSession: async () => [], readHelper: async () => [], elsewhere: () => null } });
  await new Promise(r => a.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${a.server.address().port}`, headers = { 'x-botmates-key': a.key, 'x-botmates': '1', origin: at, 'content-type': 'application/json' };
  const ask = async (url, body) => { const r = await fetch(at + url, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers }); return { ...await r.json(), status: r.status }; };
  t.after(() => { a.runner.closeAll(); a.previews.closeAll(); a.server.close(); a.server.closeAllConnections(); });
  const project = (name, files) => { const d = path.join(dir, name); put(d, files); return a.store.addProject(d); }, idle = c => until('the end of the work', () => ['ready', 'added'].includes(a.store.chat(c.id).work?.state ?? 'ready') && a.runner.status(c.id) === 'idle' && !a.desk.jobs.size);
  return { ...a, dir, got, ask, project, idle };
}

test('Add writes only what the window has shown, in one project and in linked ones', async t => {
  const o = await office(t, (text, options) => { for (const [, f, v] of String(text).matchAll(/(\S+)=(\S+)/g)) put(options.cwd, { [f]: v + '\n' }); }), p = o.project('app', { 'a.txt': '1\n', 'b.txt': '1\n' });
  const c = await o.ask('/api/task', { projectId: p.id, text: 'a.txt=2', mode: 'default' }); await o.idle(c); const seen = await o.ask(`/api/task?id=${c.id}`); assert.deepEqual(seen.files.map(f => f.file), ['a.txt']); assert.ok(seen.tree);
  /* the team goes on while the window is open */
  await o.ask('/api/send', { chatId: c.id, text: 'b.txt=UNSEEN', mode: 'default' }); await o.idle(c); const no = await o.ask('/api/task/add', { id: c.id, seen: seen.tree }); assert.equal(no.moved, true); assert.deepEqual(['a.txt', 'b.txt'].map(f => read(path.join(p.path, f))), ['1\n', '1\n']);
  assert.match((await o.ask('/api/task/add', { id: c.id })).error, /Look at them again/, 'without a look nothing is added');
  const now = await o.ask(`/api/task?id=${c.id}`); assert.deepEqual(now.files.map(f => f.file), ['a.txt', 'b.txt']); assert.deepEqual((await o.ask('/api/task/add', { id: c.id, seen: now.tree })).conflicts, []); assert.equal(read(path.join(p.path, 'b.txt')), 'UNSEEN\n');
  /* pressed on two pages: it is there already, and that is no mistake */ assert.deepEqual((await o.ask('/api/task/add', { id: c.id, seen: now.tree })).conflicts, []);
  const [api, web] = ['api', 'web'].map(n => o.project(n, { 'index.js': '1\n' })), g = o.desk.linked.save({ name: 'Shop', members: [api, web].map(x => ({ id: x.id })) }), l = o.store.newChat(g.id, null, { work: { state: 'ready', copies: [] } });
  for (const x of [api, web]) l.work.copies.push({ id: x.id, key: x.name, name: x.name, dir: (await o.desk.copies.make(x, `${l.id}`.slice(0, -1) + l.work.copies.length)).dir }); l.work.dir = path.dirname(l.work.copies[0].dir);
  put(l.work.copies[0].dir, { 'index.js': '2\n' }); const both = await o.ask(`/api/task?id=${l.id}`); assert.equal(both.files.length, 1); put(l.work.copies[1].dir, { 'new.js': 'UNSEEN\n' });
  assert.equal((await o.ask('/api/task/add', { id: l.id, seen: both.tree })).moved, true); assert.equal(read(path.join(api.path, 'index.js')), '1\n'); assert.ok(!fs.existsSync(path.join(web.path, 'new.js'))); assert.ok(!fs.existsSync(o.desk.linked.file(l.id)));
  const again = await o.ask(`/api/task?id=${l.id}`); assert.equal(again.files.length, 2); assert.deepEqual((await o.ask('/api/task/add', { id: l.id, seen: again.tree })).conflicts, []); assert.equal(read(path.join(web.path, 'new.js')), 'UNSEEN\n');
});

test('with a full disk BotMates starts and lets the owner in', () => {
  const dir = temp(), was = fs.writeFileSync, log = console.error, version = JSON.parse(read(path.join(root, 'package.json'))).version, state = path.join(dir, 'updates', 'state.json'), place = { kind: 'mac', app: '/none' };
  const full = f => { fs.writeFileSync = () => { throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }); }; console.error = () => {}; try { return f(); } finally { fs.writeFileSync = was; console.error = log; } };
  const tickets = new Tickets(dir), t = full(() => tickets.make()); assert.ok(tickets.has(t.ticket, t.page)); assert.ok(tickets.sees(t.ticket, t.view)); tickets.make(); assert.ok(new Tickets(dir).has(t.ticket, t.page), 'kept as soon as there is room');
  assert.throws(() => full(() => tickets.clear()), /ENOSPC/, 'signing out everywhere must not only seem to work');
  for (const [data, check] of [[{ going: { version, from: '0.1.0', notes: 'New' } }, u => assert.equal(u.view().news.version, version)], [{ failed: { version: '0.0.1' } }, u => assert.equal(u.view().failed, null)]]) { put(dir, { 'updates/state.json': JSON.stringify(data) }); check(full(() => new Updates({ root, dataDir: dir, place }))); assert.deepEqual(JSON.parse(read(state)), data); check(new Updates({ root, dataDir: dir, place })); }
});

test('work of a removed project stays reachable when another project took its folder', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), at = n => { fs.mkdirSync(path.join(dir, n), { recursive: true }); return path.join(dir, n); }, first = store.addProject(at('place')), task = store.newChat(first.id, null, { title: 'old work', work: { state: 'ready' } });
  const take = (name, work) => { const p = store.addProject(at(name)), c = work && store.newChat(p.id, null, { title: name, work: { state: 'ready' } }); store.moveProject(p.id, at('place')); store.removeProject(p.id); return { p, c }; };
  store.removeProject(first.id); take('empty', false); const back = store.addProject(at('place')); assert.equal(back.id, first.id); assert.equal(task.projectId, back.id);
  /* both have work: the last one comes back, and brings the work of the other along */
  store.removeProject(back.id); const { p, c } = take('second', true); const both = store.addProject(at('place')); assert.equal(both.id, p.id); assert.deepEqual([task.projectId, c.projectId], [p.id, p.id]);
  store.removeProject(both.id); assert.equal(store.addProject(at('place')).id, p.id); assert.equal(task.projectId, p.id);
});

test('work that goes on by itself tries again after a failed start, not for ever, and says why', async t => {
  const min = 60000, store = { data: { chats: [] }, save() {} }, went = []; let fail = new Error('This chat is open in Terminal.'); const r = new Resume({ store, busy: () => false, limits: async () => ({}), go: async c => { went.push(c.id); if (fail) throw fail; delete c.interrupted; } }), log = console.error; console.error = () => {}; t.after(() => { console.error = log; });
  const c = { id: 'a', interrupted: 'limit', goOnAt: 1e12 }; store.data.chats.push(c); let now = 1e12; await r.tick(now); assert.equal(c.goOnAt, now + min); assert.equal(c.goOnWhy, 'This chat is open in Terminal.'); assert.ok(!c.goOnTries, 'a start that failed is not one of the times it went on');
  fail = null; await r.tick(now += min); assert.equal(went.length, 2); assert.equal(c.goOnTries, 1); assert.equal(c.goOnMissed, undefined);
  fail = new Error('open'); Object.assign(c, { interrupted: 'limit', goOnAt: now }); for (const m of [1, 5, 15]) { await r.tick(now); assert.equal(c.goOnAt, now + m * min); now += m * min; } await r.tick(now); assert.equal(c.goOnAt, undefined); assert.equal(c.goOnWhy, 'open', 'the reason stays when it gave up'); assert.equal(went.length, 6);
  /* what only the owner can change is not tried again, and a Stop is a Stop */
  for (const [more, is] of [[{ trust: {} }, 'limit'], [{ budget: true }, 'limit'], [{ halted: true }, 'stopped']]) { fail = Object.assign(new Error('no'), more); Object.assign(c, { interrupted: 'limit', goOnAt: now, goOnMissed: 0 }); await r.tick(now); assert.equal(c.goOnAt, undefined); assert.equal(c.interrupted, is); }
  const o = await office(t), p = o.project('app', { 'a.txt': '1' }), x = await o.ask('/api/task', { projectId: p.id, text: 'go', mode: 'default' }); await o.idle(x); const chat = o.store.chat(x.id); Object.assign(chat, { interrupted: 'limit', goOnAt: 1 }); o.runner.elsewhere = () => ({ busy: false, app: 'another BotMates' }); await o.resume.tick();
  const seen = (await o.ask(`/api/chat?id=${x.id}`)).task; assert.ok(seen.goOnAt > Date.now()); assert.equal(seen.goOnWhy, 'The earlier run of this chat is still closing.'); o.runner.elsewhere = () => null; await o.resume.tick(chat.goOnAt); await until('it goes on', () => o.got.length === 2); await o.idle(x); assert.equal(chat.goOnWhy, undefined); assert.equal(chat.interrupted, undefined);
});

test('a clock that was ahead does not stop the daily look for a new version', async () => {
  const dir = temp(), day = 86400000; put(dir, { 'updates/state.json': JSON.stringify({ checkedAt: Date.now() + 400 * day }) }); let asked = 0; const u = new Updates({ root, dataDir: dir, place: { kind: 'mac', app: '/none' }, look: async () => { asked++; throw new Error('no net'); } });
  u.tick(Date.now() + 2 * 60000); await new Promise(r => setTimeout(r, 20)); assert.ok(asked > 0); const n = asked; u.state = 'idle'; u.tick(Date.now() + 5 * 60000); await new Promise(r => setTimeout(r, 20)); assert.equal(asked, n, 'and then it waits as always');
  /* the clock is put right while BotMates runs */ u.data.checkedAt = 0; u.next = Date.now() + 90 * day; u.tick(Date.now()); await new Promise(r => setTimeout(r, 20)); assert.ok(asked > n);
});

test('Stop counts while a message is still starting, and the page is told that it starts', async t => {
  const o = await office(t), p = o.project('app', { 'a.txt': '1' }), c = o.store.newChat(p.id, null), start = o.runner.start.bind(o.runner); let go; o.runner.start = async (...a) => { await new Promise(r => { go = r; }); return start(...a); };
  const news = [], emit = o.runner.emit; o.runner.emit = e => { if (e.type === 'starting') news.push(e.on); emit(e); };
  const sent = o.ask('/api/send', { chatId: c.id, text: 'delete everything', mode: 'default' }); await until('the start', () => go); assert.equal((await o.ask(`/api/chat?id=${c.id}`)).starting, true); await o.ask('/api/stop', { chatId: c.id }); go();
  const r = await sent; assert.equal(r.status, 400); assert.match(r.error, /You stopped this before the team got it/); await new Promise(r => setTimeout(r, 50)); assert.equal(o.got.length, 0); assert.equal(o.runner.status(c.id), 'idle'); assert.deepEqual(news, [true, false]); assert.equal((await o.ask(`/api/chat?id=${c.id}`)).starting, false);
  /* the next message goes out as always */ o.runner.start = start; assert.equal((await o.ask('/api/send', { chatId: c.id, text: 'hello', mode: 'default' })).status, 200); await until('the message', () => o.got.length === 1); await o.idle(c);
  /* a message that waited in line stays in line */
  const x = await o.ask('/api/task', { projectId: p.id, text: 'go', mode: 'default' }); await o.idle(x); const chat = o.store.chat(x.id); o.runner.close(x.id); go = null; o.runner.start = async (...a) => { await new Promise(r => { go = r; }); return start(...a); }; await o.ask('/api/line/add', { chatId: x.id, text: 'later' }); await until('the line', () => go); await o.ask('/api/stop', { chatId: x.id }); go(); await until('the end', () => !o.line.going.size); assert.equal(chat.line?.[0].text, 'later'); assert.equal(chat.lineHeld, 'stopped'); assert.equal(o.got.length, 2);
});
