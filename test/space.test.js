/* Making room: only what is over goes, and nothing else. */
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
import { Space, OLD, weigh } from '../server/space.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const soon = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (await f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
function office() {
  const dir = temp(), data = path.join(dir, 'data'), store = new Store(data), P = path.join(dir, 'app'); fs.mkdirSync(P); fs.writeFileSync(path.join(P, 'a.txt'), 'one\n'); let desk;
  const r = new Runner(store, e => { if (e.type === 'status') desk?.status(e.chatId, e.status); }, { elsewhere: () => null, readSession: async () => [], query: ({ prompt, options }) => Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; const [, f, body] = m.message.content.match(/([\w.]+)=(\w+)/); fs.writeFileSync(path.join(options.cwd, f), body); yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => {}, close() {} }) });
  desk = new Desk({ store, runner: r, dataDir: data, changed: () => {}, copies: new Copies(path.join(dir, 'copies')), awake: false }); return { dir, data, store, desk, r, P, project: store.addProject(P), space: new Space({ store, desk, dataDir: data }) };
}
test('making room takes only copies whose work is in the project, and only old pictures', async () => {
  const o = office(), { desk, space, P, project } = o, done = async t => { await soon(() => desk.view(t).state === 'ready'); return t; };
  const a = await done(await desk.create(project.id, 'new1.txt=aa')); await desk.add(a.id);
  const b = await done(await desk.create(project.id, 'new2.txt=bb'));                                  /* not added yet */
  const c = await done(await desk.create(project.id, 'new3.txt=cc')); await desk.add(c.id); fs.writeFileSync(path.join(c.work.dir, 'later.txt'), 'made after it was added');
  const d = await done(await desk.create(project.id, 'new4.txt=dd')); await desk.add(d.id); d.work.pr = { number: 4, state: 'open' };
  const shots = path.join(o.data, 'proof', project.id); fs.mkdirSync(shots, { recursive: true }); for (const [f, age] of [['old.png', OLD + 1e6], ['new.png', 0], ['old-notes.md', OLD * 2]]) { fs.writeFileSync(path.join(shots, f), 'x'.repeat(9000)); const t = new Date(Date.now() - age); fs.utimesSync(path.join(shots, f), t, t); }
  const v = await space.view(); assert.deepEqual(v.done.map(x => x.id).sort(), [a.id, c.id].sort()); assert.equal(v.pictures.files, 1); assert.ok(v.open > 0 && v.spared > 0 && v.data > 0);
  assert.equal((await space.free({})).n, 0); assert.equal((await space.free({ tasks: 'all', pictures: 'yes' })).n, 0);
  const r = await space.free({ tasks: [a.id, b.id, c.id, d.id, '../../app', a.id], pictures: true }); assert.equal(r.n, 2); assert.ok(r.size > 0);
  assert.deepEqual([a, b, c, d].map(t => fs.existsSync(t.work.dir)), [false, true, true, true], 'work that is nowhere else stays'); assert.deepEqual(fs.readdirSync(shots).sort(), ['new.png', 'old-notes.md']);
  assert.deepEqual(['a.txt', 'new1.txt', 'new3.txt', 'new4.txt'].map(f => fs.existsSync(path.join(P, f))), [true, true, true, true]);
  const now = desk.view(a); assert.deepEqual([now.state, now.light, now.undo, now.canTry], ['added', true, false, false]); assert.ok(desk.list(project.id).some(t => t.id === a.id), 'the task and its chat stay in the list');
  await assert.rejects(o.r.send(a, 'more.txt=1', 'default'), /removed to make room/); await assert.rejects(desk.undo(a.id), /no copy/); assert.equal((await space.view()).done.some(x => x.id === a.id), false);
  await desk.remove(a.id); for (const t of [b, c, d]) o.r.close(t.id);
});
test('a copy stays when the project was set back to a time before the task, because then the work is nowhere else', async () => {
  const o = office(), { desk, space, P, project } = o, task = async text => { const t = await desk.create(project.id, text); await soon(() => desk.view(t).state === 'ready'); await desk.add(t.id); return t; };
  const gone = await task('new1.txt=aa'), back = await task('a.txt=two'), later = await task('new2.txt=bb'), twice = await task('new3.txt=cc'); assert.equal((await space.view()).done.length, 4);
  fs.rmSync(path.join(P, 'new1.txt')); fs.writeFileSync(path.join(P, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(P, 'new2.txt'), 'the owner wrote on');
  /* added a second time with something else: what counts is what went in last */
  await o.r.send(twice, 'new3.txt=dd', 'default'); await soon(() => o.r.status(twice.id) === 'idle' && desk.view(twice).files > 0); await desk.add(twice.id);
  assert.deepEqual((await space.view()).done.map(x => x.id).sort(), [later.id, twice.id].sort()); const all = [gone, back, later, twice]; assert.equal((await space.free({ tasks: all.map(t => t.id) })).n, 2); assert.deepEqual(all.map(t => fs.existsSync(t.work.dir)), [true, true, false, false]);
  /* and from there it can be brought back */
  assert.equal(fs.readFileSync(path.join(gone.work.dir, 'new1.txt'), 'utf8'), 'aa'); assert.equal(fs.readFileSync(path.join(back.work.dir, 'a.txt'), 'utf8'), 'two'); for (const t of all) o.r.close(t.id);
});
test('links are weighed but never followed, and several names count once', { skip: process.platform === 'win32' && 'needs links' }, async () => {
  const d = temp(), big = temp(); fs.writeFileSync(path.join(big, 'x'), Buffer.alloc(3e6, 1)); fs.symlinkSync(big, path.join(d, 'away')); fs.writeFileSync(path.join(d, 'y'), Buffer.alloc(1e6, 1)); fs.linkSync(path.join(d, 'y'), path.join(d, 'z')); const { size } = await weigh(d); assert.ok(size >= 1e6 && size < 1.3e6, String(size));
});
test('a project whose folder is away, for example on a disk that was pulled out, is said in words, and the task keeps its work', async () => {
  const o = office(), { desk, P, project } = o, t = await desk.create(project.id, 'new1.txt=aa'), away = `${P}-away`, words = /^The folder of app is gone\. Move it back/; await soon(() => desk.view(t).state === 'ready'); await desk.add(t.id);
  const u = await desk.create(project.id, 'new2.txt=bb'); await soon(() => desk.view(u).state === 'ready'); fs.renameSync(P, away);
  for (const go of [() => desk.look(u.id), () => desk.add(u.id), () => desk.undo(t.id), () => desk.refresh(u.id)]) await assert.rejects(go, e => { assert.match(e.message, words); return true; });
  const v = await desk.create(project.id, 'new3.txt=cc'); await soon(() => desk.view(v).state === 'failed'); assert.match(desk.view(v).error, words); assert.ok(!fs.existsSync(P));
  fs.renameSync(away, P); assert.deepEqual((await desk.add(u.id)).conflicts, []); assert.ok(fs.existsSync(path.join(P, 'new2.txt'))); await desk.retry(v.id); await soon(() => desk.view(v).state === 'ready'); for (const c of [t, u, v]) o.r.close(c.id);
});
