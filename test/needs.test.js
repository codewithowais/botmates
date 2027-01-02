/* "Needs you": what waits for the owner in all projects, "Later", and urgent tasks. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { Desk } from '../server/desk.js';
import { Copies } from '../server/tasks.js';
import { inOrder, laterAt, split } from '../web/needs.js';

const HOUR = 36e5, temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const until = async (f, what = '') => { for (const end = Date.now() + 60000; Date.now() < end;) { if (await f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out ' + (typeof what === 'function' ? what() : what)); };
/* the stand-in: "ASK" asks a question, "MAY" asks for a yes, "TWICE" asks for a second yes after the first, "HOLD" works until it is stopped, "file x" writes a file */
function office(t, { atOnce = 9 } = {}) {
  const dir = temp(), ran = [], began = Date.now(); fs.mkdirSync(path.join(dir, 'app')); fs.writeFileSync(path.join(dir, 'app', 'a.txt'), 'a\n');
  const make = store => {
    let desk; const runner = new Runner(store, e => { if (e.type === 'status') desk?.status(e.chatId, e.status); }, { elsewhere: () => null, query: ({ prompt, options }) => { let stop; const stopped = new Promise(r => { stop = r; }); return Object.assign((async function* () {
      for await (const m of prompt) {
        const said = m.message.content, may = (tool, input) => Promise.race([stopped, options.canUseTool(tool, input, { signal: new AbortController().signal, toolUseID: crypto.randomUUID() })]); yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() };
        if (/ASK/.test(said)) await may('AskUserQuestion', { questions: [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Red' }, { label: 'Blue' }] }] }); for (let n = /TWICE/.test(said) ? 2 : /MAY/.test(said) ? 1 : 0; n; n--) { ran.push('asked'); await may('Bash', { command: `rm -rf old${n}` }); }
        if (/HOLD/.test(said)) await stopped; const f = /file (\w+)/.exec(said)?.[1]; if (f) fs.writeFileSync(path.join(options.cwd, `${f}.txt`), f); yield { type: 'result', subtype: 'success' };
      }
    })(), { interrupt: async () => stop(), setPermissionMode: async () => {}, close() { stop(); } }); } });
    desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, atOnce, copies: new Copies(path.join(dir, 'copies')), awake: false }); desk.order.pause = 20; runner.over = (c, why) => { if (why === 'stopped') desk.halted(c); }; t.after(() => { desk.closing = true; runner.closeAll(); clearTimeout(desk.needs.timer); }); return { desk, runner, store };
  };
  const o = { ...make(new Store(path.join(dir, 'data'))), dir, ran }; o.project = o.store.addProject(path.join(dir, 'app')); o.again = () => { o.store.save(true); return make(new Store(path.join(dir, 'data'))); };
  o.task = async (text, project = o.project) => o.desk.create(project.id, text, 'default'); o.need = c => o.desk.view(c).need; o.kind = (c, k) => until(() => o.need(c)?.kind === k, () => `${k}: ${c.title}; it is ${JSON.stringify({ state: o.desk.view(c).state, work: c.work, runs: o.runner.status(c.id), need: o.need(c), asked: ran.length, since: Date.now() - began })}`); o.later = (c, when = 'hour', seen = o.need(c)?.seen) => o.desk.needs.put({ id: c.id, when, seen }); return o;
}

test('each kind of waiting is found, with what it needs and since when; work that goes on needs nobody', async t => {
  const o = office(t), ask = await o.task('ASK me'), may = await o.task('MAY I'), held = await o.task('HOLD on'), done = await o.task('file one'), none = await o.task('just look'), before = Date.now() - 60000;
  await o.kind(ask, 'question'); await o.kind(may, 'yes'); await o.kind(done, 'finished'); assert.equal(o.need(ask).ask.text, 'Which colour?'); assert.ok(o.need(may).ask.title); await until(() => o.desk.view(none).state === 'ready', 'the one without files');
  await until(() => o.runner.status(held.id) === 'working', 'it works'); assert.equal(o.need(held), null); assert.equal(o.need(none), null, 'there is nothing to add'); await o.runner.stop(held.id); await o.kind(held, 'stopped');
  for (const c of [ask, may, held, done]) { const { at } = o.need(c); assert.ok(at > before && at <= Date.now()); assert.equal('is' in o.need(c), false); }
  held.goOnAt = Date.now() + HOUR; assert.equal(o.need(held), null, 'it goes on by itself');
});

test('later: the row is aside, the task is as it was, and a restart keeps it', async t => {
  const o = office(t), may = await o.task('MAY I'), done = await o.task('file one'); await o.kind(may, 'yes'); await o.kind(done, 'finished'); const was = JSON.stringify([o.desk.view(done).state, done.work, o.runner.requests(may.id)]);
  const { until: back } = o.later(may); o.later(done, 'morning'); assert.ok(Math.abs(back - Date.now() - HOUR) < 5000); assert.equal(o.desk.view(may).later, back); assert.equal(o.runner.requests(may.id).length, 1, 'nothing was answered'); assert.equal(JSON.stringify([o.desk.view(done).state, done.work, o.runner.requests(may.id)]), was);
  const b = o.again(), c = b.store.chat(done.id); assert.equal(b.desk.view(c).later, laterAt('morning')); assert.ok(b.desk.view(c).need);
  o.desk.needs.put({ id: may.id, when: '' }); assert.equal(o.desk.view(may).later, 0); assert.ok(o.need(may), 'it still waits');
});

test('it comes back by itself when the time is over, and at once when something new waits there', async t => {
  const o = office(t), two = await o.task('TWICE'), done = await o.task('file one'); await o.kind(two, 'yes'); await o.kind(done, 'finished'); o.later(two); o.later(done);
  const first = o.runner.requests(two.id)[0].id; o.runner.answer(two.id, first, { decision: 'allow' }); await until(() => o.runner.requests(two.id)[0]?.id && o.runner.requests(two.id)[0].id !== first, 'the second request'); assert.equal(o.desk.view(two).later, 0, 'a new request');
  done.later.until = Date.now() - 1; assert.equal(o.desk.view(done).later, 0); const told = []; o.desk.changed = id => told.push(id); o.desk.needs.back(); assert.equal(done.later, undefined); assert.deepEqual(told, [o.project.id]);
  o.later(done); assert.ok(o.desk.view(done).later); await o.runner.send(done, 'file two', 'default'); await until(() => !done.later, 'somebody wrote there'); await until(() => o.runner.status(done.id) === 'idle' && done.work.files === 2, 'the second file');
});

test('what has changed since the owner looked is not put aside, and neither is what waits for nobody', async t => {
  const o = office(t), may = await o.task('MAY I'), none = await o.task('just look'); await o.kind(may, 'yes'); await until(() => o.desk.view(none).state === 'ready');
  assert.throws(() => o.later(may, 'hour', 'yes something-else'), /Something new has happened here/); assert.throws(() => o.later(none, 'hour', ''), /does not wait for you/); for (const when of ['year', 'constructor', 5]) assert.throws(() => o.later(may, when), /Choose another time/); assert.equal(may.later, undefined);
});

test('urgent tasks start before the others, also before one that was put first', async t => {
  const o = office(t, { atOnce: 1 }), run = await o.task('HOLD on'), a = await o.task('file a'), b = await o.task('file b'), c = await o.task('file c'), order = () => o.desk.order.list().map(x => x.id); await until(() => o.runner.status(run.id) === 'working');
  assert.deepEqual(order(), [a.id, b.id, c.id]); o.desk.order.urgent(c.id, true); assert.deepEqual(order(), [c.id, a.id, b.id]); assert.equal(o.desk.view(c).urgent, true);
  assert.deepEqual(o.desk.order.first(b.id), { urgent: true }, 'the owner is told that urgent ones are still before it'); assert.deepEqual(order(), [c.id, b.id, a.id]); assert.equal(o.desk.view(b).canFirst, undefined, 'it is the first of the others already');
  o.desk.order.urgent(c.id, false); assert.deepEqual(order(), [b.id, a.id, c.id]); o.desk.order.urgent(c.id, true); await o.runner.stop(run.id); await until(() => c.work.state === 'ready'); assert.ok(o.again().store.chat(c.id).urgent);
});

test('an urgent task that waits for another one takes that one with it', async t => {
  const o = office(t, { atOnce: 1 }), run = await o.task('HOLD on'), other = await o.task('file other'), { ids } = await o.desk.order.many({ projectId: o.project.id, texts: ['file a', 'file b'], mode: 'default', chain: true }); await until(() => o.runner.status(run.id) === 'working');
  o.desk.order.urgent(ids[1], true); assert.deepEqual(o.desk.order.list().map(c => c.id), [...ids, other.id]); assert.equal(o.desk.view(o.store.chat(ids[1])).behind.why, 'works', 'it still waits for the work before it');
});

test('the times of later', () => {
  const at = (h, m = 0, d = 10) => new Date(2026, 4, d, h, m).getTime(); assert.equal(laterAt('hour', at(9)), at(10)); assert.equal(laterAt('evening', at(9, 20)), at(18)); assert.equal(laterAt('evening', at(17)), 0); assert.equal(laterAt('evening', at(3)), 0);
  assert.equal(laterAt('morning', at(9)), at(8, 0, 11)); assert.equal(laterAt('morning', at(23, 59)), at(8, 0, 11)); assert.equal(laterAt('morning', at(2)), at(8), 'the morning that comes next'); assert.equal(laterAt('', at(9)), 0);
});

test('one list of all projects: urgent first, then by kind, the oldest first; plans and agents\' own chats are in it', () => {
  const row = (id, kind, at, more) => ({ id, need: kind && { kind, at }, later: 0, ...more }), now = 1000;
  const r = split([{ id: 'p', tasks: [row('done', 'finished', 1), row('q2', 'question', 9), row('works', null), row('away', 'yes', 2, { later: 2000 })], asking: [row('chat', 'yes', 3)], journey: { id: 'j', name: 'Shop', need: { kind: 'plan', at: 1 }, later: 0 } }, { id: 'z', tasks: [row('q1', 'question', 4), row('stop', 'stopped', 1), row('fast', 'finished', 8, { urgent: true }), row('over', 'yes', 1, { later: 999 })], journey: null }], now);
  assert.deepEqual(r.now.map(x => x.id), ['fast', 'q1', 'q2', 'over', 'chat', 'stop', 'done', 'plan:j']); assert.deepEqual(r.later.map(x => x.id), ['away']); assert.deepEqual(inOrder([]), []);
});

test('a product plan that waits can be put aside too, and comes back when it says something else', async t => {
  const o = office(t), j = { id: 'plan1', projectId: o.project.id, state: 'running', why: 'money', since: 5, plan: null, phases: [] }; o.store.data.journeys = [j]; o.desk.journeys = { idle: () => true };
  const seen = o.desk.needs.view(j, o.desk.needs.ofPlan(j, true)).need.seen; o.desk.needs.put({ plan: 'plan1', when: 'hour', seen }); const now = () => o.desk.needs.view(j, o.desk.needs.ofPlan(j, true)); assert.ok(now().later); j.why = 'look'; j.since = 6; assert.equal(now().later, 0); assert.equal(o.desk.needs.view(j, o.desk.needs.ofPlan(j, false)).need, null); assert.throws(() => o.desk.needs.put({ plan: 'gone', when: 'hour', seen }), /not there any more/);
});
test('a step that stands aside is no finished work to add: the plan speaks for each step that it has begun', t => {
  const o = office(t), step = more => o.store.newChat(o.project.id, null, { work: { state: 'ready', files: 3 }, ...more }), first = step(), second = step(), now = step({ interrupted: 'limit' }), own = step(), of = c => o.desk.needs.of(c, o.desk.view(c))?.kind || '';
  o.store.data.journeys = [{ id: 'plan1', projectId: o.project.id, state: 'running', plan: null, phases: [{ title: 'Phone', chatId: first.id, aside: { why: 'waits' } }, { title: 'Mail', chatId: second.id, aside: { why: 'open' } }, { title: 'Reports', chatId: now.id }, { title: 'Last' }] }];
  assert.deepEqual([first, second, now, own].map(of), ['', '', '', 'finished']);
});
