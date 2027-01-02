/* Several tasks from one list, tasks that wait for the one before them, and "Put first". */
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
import { tasksIn, without } from '../web/tasklist.js';
import { says } from '../web/board.js';
import { fields } from '../server/shape.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const until = async (f, what = '') => { for (const end = Date.now() + 60000; Date.now() < end;) { if (await f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out ' + what); }, rest = () => new Promise(r => setTimeout(r, 120));
/* the stand-in writes the file its task names, "nothing" changes none, "HOLD" works until it is let go or stopped */
function office(t, { atOnce = 3 } = {}) {
  const dir = temp(), store = new Store(path.join(dir, 'data')), free = []; fs.mkdirSync(path.join(dir, 'app')); const project = store.addProject(path.join(dir, 'app')); fs.writeFileSync(path.join(project.path, 'a.txt'), 'a\n');
  const make = (store, desks = []) => {
    const runner = new Runner(store, e => { if (e.type === 'status') desks[0]?.status(e.chatId, e.status); }, { elsewhere: () => null, query: ({ prompt, options }) => { let stop; const stopped = new Promise(r => { stop = r; }); return Object.assign((async function* () {
      for await (const m of prompt) { const said = m.message.content; yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; if (/HOLD/.test(said)) await Promise.race([stopped, new Promise(r => free.push(r))]); const f = /file (\w+)/.exec(said)?.[1]; if (f) fs.writeFileSync(path.join(options.cwd, `${f}.txt`), fs.readdirSync(options.cwd).filter(x => x.endsWith('.txt')).sort().join()); yield { type: 'result', subtype: 'success' }; }
    })(), { interrupt: async () => stop(), setPermissionMode: async () => {}, close() {} }); } });
    const desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, atOnce, copies: new Copies(path.join(dir, 'copies')), awake: false }); desk.order.pause = 20; desks[0] = desk; runner.over = (c, why) => { if (why === 'stopped') desk.halted(c); }; t.after(() => { desk.closing = true; runner.closeAll(); }); return { desk, runner, store };
  };
  const o = { ...make(store), dir, project, free, again: () => { store.save(true); return make(new Store(path.join(dir, 'data'))); } };
  o.many = async (texts, chain, more) => (await o.desk.order.many({ projectId: project.id, texts, mode: 'default', chain, ...more })).ids.map(id => store.chat(id));
  o.state = c => o.desk.view(c).state; o.why = c => o.desk.view(c).behind?.why || ''; o.ends = c => until(() => o.state(c) === 'ready' && c.work.files > 0, c.title); return o;
}

test('a list becomes tasks: signs in front go, indented lines belong to the task above, ticked ones are marked', () => {
  const titles = t => tasksIn(t).map(x => x.title);
  assert.deepEqual(titles('- one\n* two\n\u2022 three\n1. four\n12) five\n[ ] six\n- [ ] seven\n-[ ] eight\n\nnine  \r\n+ ten'), ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']);
  assert.deepEqual(titles('-5 degrees is wrong\n2026 report\n1.5 rem is too big\n[API] fix it\n- \n[ ]\n*bold* words'), ['-5 degrees is wrong', '2026 report', '1.5 rem is too big', '[API] fix it', '*bold* words']);
  assert.deepEqual(tasksIn('- Login\n  - with email\n      and a code\n\n\t- with Google\n- Logout').map(t => t.text), ['Login\n  - with email\n    and a code\n    - with Google', 'Logout']);
  /* copied with its edge from a longer text */ assert.deepEqual(titles('    - one\n      more\n    - two'), ['one', 'two']);
  assert.deepEqual(tasksIn('- [x] old\n  its note\n- [ ] new').map(t => [t.title, t.done]), [['old', true], ['new', false]]); assert.deepEqual(tasksIn(' \n\n'), []); assert.deepEqual(tasksIn(undefined), []);
  const text = '- one\n  more\n\n- two\n- three'; assert.equal(without(text, tasksIn(text).slice(0, 1)), '\n- two\n- three'); assert.equal(without(text, tasksIn(text)), '');
});

test('tasks at the same time get the usual places, with the model and the permissions of the window', async t => {
  const o = office(t, { atOnce: 2 }), all = await o.many(['HOLD one\n  with a note', 'HOLD two', 'HOLD three'], false, { mode: 'plan', model: 'opus' });
  assert.deepEqual(all.map(c => [c.title, c.mode, c.model]), [['HOLD one', 'plan', 'opus'], ['HOLD two', 'plan', 'opus'], ['HOLD three', 'plan', 'opus']]); await until(() => o.free.length === 2);
  assert.equal(o.state(all[2]), 'queued'); assert.equal(o.why(all[2]), ''); assert.equal(says(o.desk.view(all[2])), 'Waiting for a free place'); o.free.shift()(); await until(() => o.state(all[2]) === 'working');
});

test('one after the other: the next begins only when the work before it is in the project', async t => {
  const o = office(t), [a, b, c] = await o.many(['file one', 'file two', 'file three'], true); assert.equal(o.why(c), 'works'); await o.ends(a); await rest();
  assert.deepEqual([b, c].map(o.state), ['queued', 'queued']); assert.deepEqual([b, c].map(o.why), ['add', 'works']); assert.equal(says(o.desk.view(b)), 'Waits until you add the task before it'); assert.equal(o.desk.view(b).behind.of, 'file one');
  await o.desk.add(a.id); await o.ends(b); assert.equal(o.state(c), 'queued'); assert.equal(fs.readFileSync(path.join(b.work.dir, 'two.txt'), 'utf8'), 'a.txt,one.txt'); assert.equal(b.work.after, undefined);
  /* added and then tidied away before the last one had a place */ o.desk.atOnce = 0; await o.desk.add(b.id); await o.desk.remove(b.id); assert.equal(o.why(c), ''); o.desk.atOnce = 3; o.desk.next(); await o.ends(c);
});

test('a task that changed nothing has nothing to add, so the next one begins', async t => {
  const o = office(t), [a, b] = await o.many(['nothing', 'file two'], true); await o.ends(b); assert.equal(o.state(a), 'ready');
});

test('stopped, failed or removed: the next one waits and says so, and can be started now', async t => {
  const o = office(t), [a, b, c, d] = await o.many(['HOLD one', 'file two', 'file three', 'file four'], true); await until(() => o.free.length); await o.runner.stop(a.id); await until(() => a.interrupted); await rest();
  assert.equal(o.state(b), 'queued'); assert.equal(o.why(b), 'stopped'); assert.equal(says(o.desk.view(b)), 'The one before was stopped');
  /* one that never began is taken out: the next moves up */ assert.ok(o.desk.cancel(b.id)); await rest(); assert.equal(c.work.after, a.id); assert.equal(o.why(c), 'stopped');
  await o.desk.remove(a.id); await rest(); assert.equal(o.state(c), 'queued'); assert.equal(o.why(c), 'gone'); assert.deepEqual(o.desk.order.now(c.id), { began: true }); await o.ends(c); assert.equal(o.why(d), 'add'); assert.throws(() => o.desk.order.now(c.id), /does not wait any more/);
  /* could not start */ const p = office(t), make = p.desk.copies.make; p.desk.copies.make = async () => { throw new Error('The disk is full.'); }; const [x, y] = await p.many(['file one', 'file two'], true); await until(() => p.state(x) === 'failed'); assert.equal(p.why(y), 'failed');
  p.desk.copies.make = make; await p.desk.retry(x.id); await p.ends(x); assert.equal(p.why(y), 'add'); await p.desk.add(x.id); await p.ends(y);
  /* the first of the list is taken out before it began: nothing stands in the way */ const q = office(t, { atOnce: 0 }), [m, n] = await q.many(['file one', 'file two'], true); q.desk.atOnce = 1; q.desk.cancel(m.id); await q.ends(n);
});

test('a restart keeps what waits, in which order and for what', async t => {
  const o = office(t, { atOnce: 0 }), [a, b] = await o.many(['file one', 'file two'], true), [c, d] = await o.many(['file three', 'file four'], false); o.desk.order.first(d.id); o.desk.closing = true;
  const n = o.again(), titles = () => n.desk.order.list().map(c => c.title); assert.deepEqual(titles(), ['file four', 'file one', 'file two', 'file three']); assert.equal(n.desk.view(n.store.chat(b.id)).behind.why, 'works'); assert.ok(c);
  n.desk.atOnce = 1; n.desk.next(); const get = x => n.store.chat(x.id), done = x => until(() => n.desk.view(get(x)).state === 'ready' && get(x).work.files > 0); assert.equal(get(d).work.state, 'copying'); await done(d); await done(a); await done(c); assert.equal(n.desk.view(get(b)).behind.why, 'add'); await n.desk.add(a.id); await done(b);
});

test('a waiting task can be put first, also inside a list where one waits for the other', async t => {
  const o = office(t, { atOnce: 0 }), [a, b] = await o.many(['a', 'b'], false), [x, y, z] = await o.many(['x', 'y', 'z'], true), order = () => o.desk.order.list().map(c => c.title).join(''), can = c => !!o.desk.view(c).canFirst;
  assert.equal(order(), 'abxyz'); assert.deepEqual([a, b, x, y, z].map(can), [false, true, true, true, true]); assert.deepEqual([a, z].map(c => o.desk.view(c).turn), [1, 5]);
  o.desk.order.first(b.id); assert.equal(order(), 'baxyz'); o.desk.order.first(z.id); assert.equal(order(), 'zbaxy'); assert.equal(z.work.after, undefined); assert.equal(x.work.after, z.id); assert.equal(y.work.after, x.id); assert.equal(can(z), false); assert.equal(o.why(x), 'works');
  o.desk.cancel(b.id); assert.throws(() => o.desk.order.first(b.id), /does not wait any more/);
});

test('a wrong list makes nothing; when one fails on the way, the others are named and the next try goes on behind them', async t => {
  const o = office(t, { atOnce: 0 }), n = () => o.store.data.chats.length, many = b => o.desk.order.many({ projectId: o.project.id, mode: 'default', ...b }); await assert.rejects(many({ texts: [' ', ''] }), /at least one/); await assert.rejects(many({ texts: Array(21).fill('x') }), /At most 20/); await assert.rejects(many({ texts: ['x', 'y'.repeat(60001)] }), /too long/); await assert.rejects(many({ texts: 'x' }), /at least one/); assert.deepEqual(fields({ texts: ['a', ['b'], 'c'] }).texts, ['a', 'c']); assert.equal(n(), 0);
  const create = o.desk.create; let left = 2; o.desk.create = function (...a) { if (!left--) throw new Error('The disk is full.'); return create.apply(this, a); };
  const r = await many({ texts: ['one', 'two', 'three', 'four'], chain: true }); assert.equal(r.ids.length, 2); assert.equal(r.error, 'The disk is full.'); assert.equal(n(), 2); o.desk.create = create;
  const s = await many({ texts: ['three', 'four'], chain: true, after: r.ids[1] }); assert.equal(s.error, undefined); assert.equal(o.store.chat(s.ids[0]).work.after, r.ids[1]); assert.equal(o.desk.order.list().map(c => c.title).join(), 'one,two,three,four');
});
