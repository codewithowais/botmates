/* Defects found in review: each one failed before its repair. */
import './tidy.mjs';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createApp } from '../server/index.js'; import { pages } from '../server/preview.js'; import { builders } from '../server/crew.js'; import { HELPER_WIN } from '../server/swap.js';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));

test('a page that cannot be read does not end BotMates', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const d = temp(); fs.writeFileSync(path.join(d, 'index.html'), 'hello'); fs.writeFileSync(path.join(d, 'a.txt'), 'x', { mode: 0 }); const p = await pages(d);
  try { const first = await fetch(p.url, { redirect: 'manual' }), cookie = (first.headers.getSetCookie()[0] || '').split(';')[0], at = n => fetch(`http://localhost:${p.port}/${n}`, { headers: { cookie } }); assert.equal((await at('a.txt')).status, 404); assert.equal(await (await at('index.html')).text(), 'hello'); } finally { p.end(); }
});
test('a large folder does not hide the project beside it', () => {
  const d = temp(), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }; fs.mkdirSync(path.join(d, 'assets/icons'), { recursive: true }); for (let i = 0; i < 4100; i++) fs.writeFileSync(path.join(d, 'assets/icons', `${i}.svg`), '');
  put('web/package.json', '{"dependencies":{"react-dom":"1"}}'); put('server/package.json', '{"dependencies":{"express":"1"}}'); assert.deepEqual(builders(d), ['frontend-engineer', 'backend-engineer']);
});
test('undoing a restore leaves what the owner has done since, and a full backup can be read again', () => {
  const dir = temp(), a = createApp({ dataDir: path.join(dir, 'data') }), folder = path.join(dir, 'p'); fs.mkdirSync(folder); const p = a.store.addProject(folder), d = a.store.data;
  const app = a.studio.make('Notes'), file = n => path.join(app.dir, n), id = '11111111-1111-4111-8111-111111111111'; fs.writeFileSync(file('app.html'), '<h1>1</h1>'); fs.writeFileSync(file('saved.json'), '{"n":1}');
  d.workflows = [{ id, projectId: p.id, name: 'Old', steps: [{ who: '', text: 'go', ask: false }], mode: 'default' }]; const raw = JSON.stringify(a.backup.make().file);
  const back = () => { fs.writeFileSync(file('saved.json'), '{"n":2}'); d.workflows.find(w => w.id === id).name = 'Before'; a.backup.restore(raw, ['apps', 'workflows']); assert.equal(fs.readFileSync(file('saved.json'), 'utf8'), '{"n":1}'); assert.equal(d.workflows[0].name, 'Old'); };
  back(); a.backup.undo(); assert.equal(fs.readFileSync(file('saved.json'), 'utf8'), '{"n":2}'); assert.equal(d.workflows[0].name, 'Before');
  back(); fs.writeFileSync(file('saved.json'), '{"n":3}'); d.workflows[0].name = 'Mine'; a.backup.undo(); assert.equal(fs.readFileSync(file('saved.json'), 'utf8'), '{"n":3}'); assert.equal(d.workflows[0].name, 'Mine');
  const one = a.studio.chats()[0]; a.studio.chats = () => Array.from({ length: 310 }, () => one); const full = a.backup.make(); assert.equal(full.file.parts.apps.length, 300); assert.equal(full.left.length, 10); a.backup.parse(JSON.stringify(full.file)); a.previews.closeAll();
});
test('on Windows Node is kept aside while the installer works', () => { const at = t => HELPER_WIN.indexOf(t); assert.ok(at('Copy-Item -LiteralPath $node') > 0 && at('Copy-Item -LiteralPath $node') < at('WaitForExit') && at('WaitForExit') < at('Copy-Item -LiteralPath $spare') && at('Copy-Item -LiteralPath $spare') < at('Remove-Item -LiteralPath $spare')); });
test('a task is not copied into the project, usage goes on after a change of service, and schedules come back with their project', async () => {
  const { countUse, Schedules } = await import('../server/extras.js'), dir = temp(), a = createApp({ dataDir: path.join(dir, 'data') }), folder = path.join(dir, 'p'); fs.mkdirSync(folder); const p = a.store.addProject(folder), d = a.store.data;
  const c = a.store.newChat(p.id, null), use = (i, o) => countUse(a.store, c, { total_cost_usd: i / 1e6, modelUsage: { m: { inputTokens: i, outputTokens: o } } }); c.sessionId = '11111111-1111-4111-8111-111111111111';
  use(20000, 500); await a.runner.setModel(c, ''); use(30000, 900); c.anew = true; use(60000, 2000); const day = Object.values(d.usage)[0][p.id]; assert.deepEqual([day.input, day.output, c.anew], [90000, 2900, undefined]);
  c.work = { state: 'ready' }; await new Promise(r => a.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${a.server.address().port}`, no = await fetch(`${at}/api/copy`, { method: 'POST', headers: { 'x-botmates-key': a.key, 'x-botmates': '1', origin: at, 'content-type': 'application/json' }, body: JSON.stringify({ chatId: c.id }) }); assert.match((await no.json()).error, /folder of its own/); a.server.close(); a.server.closeAllConnections(); delete c.work;
  const s = new Schedules(a.store, () => ({ id: 'x' })), x = s.save({ projectId: p.id, text: 'Report', every: 'day', at: '09:00' }), next = x.next; a.store.removeProject(p.id); assert.equal(s.list().length, 0); await s.tick(next + 1); assert.equal(x.last, null); assert.ok(x.next > next); a.store.addProject(folder); assert.equal(s.list().length, 1); a.previews.closeAll();
});
test('a schedule or a check-in that could not start is told, and the next answer of the assistant does not pass for the check-in', async () => {
  const { Schedules } = await import('../server/extras.js'), { CheckIn } = await import('../server/checkin.js'), { UserError } = await import('../server/store.js'), { ensurePersonal } = await import('../server/personal.js'), { reader, flat } = await import('../web/lang.js'), dir = temp(), a = createApp({ dataDir: path.join(dir, 'data') }), folder = path.join(dir, 'p'), told = []; fs.mkdirSync(folder); const p = a.store.addProject(folder);
  const why = 'p brings its own commands or permissions. Look at them and allow them first.', s = new Schedules(a.store, () => { throw new UserError(why); }, () => {}, (x, w) => told.push([x.text, w])), x = s.save({ projectId: p.id, text: 'Nightly tests', every: 'day', at: '02:00' });
  await s.tick(x.next + 1000); assert.deepEqual(told, [['Nightly tests', why]]); await s.run(x); assert.equal(told.length, 1, 'who pressed the button sees it there');
  const said = [], c = new CheckIn({ store: a.store, facts: () => ({ waiting: [], ready: [], stuck: [], last: '' }), say: n => said.push(n), send: async () => { if (!ok) throw new UserError('Your assistant was busy at that time.'); } }); let ok = false; c.save({ on: true, every: 'day', at: '09:00', topics: ['answers'], reminders: false }); await c.tick(c.now.next + 1000);
  assert.deepEqual(said.map(n => n.title), ['Your daily check-in did not come: Your assistant was busy at that time.']); ok = true; await c.tick(c.now.next + 1000); assert.equal(said.length, 1); assert.equal(c.now.error, undefined, 'an old fault is not kept');
  const look = reader(flat(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../web/lang/ur-Latn.json'), 'utf8')))); for (const t of [said[0].title, 'A schedule could not start: Your assistant was busy at that time.']) assert.ok(!/check-in did|could not|busy/.test(look(t)), look(t));
  /* in the whole program: the limit in dollars, for example, keeps the message from going out */
  ensurePersonal(a.store, path.join(dir, 'data')); const heard = []; a.checkin.say = n => heard.push(n); a.runner.send = async () => { throw new UserError('The limit is reached.'); }; await assert.rejects(a.checkin.send('x'), /limit/); const chat = a.store.data.chats.find(c => c.agent); assert.ok(chat); a.checkin.done(chat.id); assert.deepEqual(heard, []); a.previews.closeAll();
});
test('after a journey to another time zone a schedule and the check-in come at the same time of the day there', async () => {
  const { Schedules } = await import('../server/extras.js'), { CheckIn } = await import('../server/checkin.js'), dir = temp(), a = createApp({ dataDir: path.join(dir, 'data') }), folder = path.join(dir, 'p'), was = process.env.TZ, ran = []; fs.mkdirSync(folder); const p = a.store.addProject(folder), zone = z => { process.env.TZ = z; }, at = ms => new Date(ms).toTimeString().slice(0, 5);
  try {
    zone('Asia/Karachi'); const s = new Schedules(a.store, x => { ran.push(x.text); return { id: 'x' }; }), x = s.save({ projectId: p.id, text: 'Tests', every: 'day', at: '09:00' }), sent = [], c = new CheckIn({ store: a.store, facts: () => ({ waiting: [], ready: [], stuck: [], last: '' }), say: () => {}, send: async () => { sent.push(1); } }); c.save({ on: true, every: 'day', at: '09:00', topics: ['answers'], reminders: false });
    const early = x.next - 6 * 36e5; await s.tick(early); await c.tick(early); assert.equal(at(x.next), '09:00'); const first = x.next; zone('Europe/London'); assert.notEqual(at(x.next), '09:00');
    await s.tick(early + 20000); await c.tick(early + 20000); assert.deepEqual([at(x.next), at(c.now.next)], ['09:00', '09:00']); await s.tick(first + 1000); await c.tick(first + 1000); assert.deepEqual([ran, sent], [[], []], 'not in the middle of the night'); await s.tick(x.next + 1000); await c.tick(c.now.next + 1000); assert.deepEqual([ran.length, sent.length], [1, 1]);
    /* a time that passed meanwhile is not lost */
    zone('Asia/Karachi'); await s.tick(x.next + 1000); assert.equal(ran.length, 2);
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } a.previews.closeAll();
});
