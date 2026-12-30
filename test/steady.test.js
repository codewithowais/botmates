/* What keeps the page and the server light: checks beside the server, and one tempo for what moves. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { mustTrust, readCommands, versionOf } from '../server/access.js'; import { Desk } from '../server/desk.js'; import { Store, UserError } from '../server/store.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-steady-'))), put = (dir, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); } return dir; };

test('a look at a project does not stop the server, and each look is new', async () => {
  const d = put(temp(), Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`a${i % 20}/b${i}/x.js`, '']))); let answered = false; const look = readCommands(d).finally(() => { answered = true; });
  /* What this thread works out by itself is there before the event loop goes on; the answer of another thread cannot be. That does not depend on how busy the computer is. */
  for (let i = 0; i < 1000; i++) await null; assert.equal(answered, false, 'the look was made in this thread'); assert.deepEqual(await look, []);
  put(d, { '.mcp.json': '{"a":1}' }); const one = await readCommands(d); assert.equal(one.length, 1); put(d, { '.mcp.json': '{"a":2}' }); assert.notEqual(versionOf(await readCommands(d)), versionOf(one));
  await assert.rejects(readCommands(null), e => !(e instanceof UserError)); const p = { id: 'x', name: 'x', path: d, trust: [] }; await assert.rejects(mustTrust(p), e => e instanceof UserError && e.trust.items.length === 1);
});
test('a project that is removed while it is checked gets no task, and one press starts a failed task once', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), project = store.addProject(put(path.join(dir, 'app'), { 'a.txt': '' })), runner = { status: () => 'idle', live: new Map() }, desk = new Desk({ store, runner, dataDir: path.join(dir, 'data'), changed: () => {}, awake: false }); let begun = 0; desk.next = () => { begun++; };
  const failed = store.newChat(project.id, null, { title: 'x', work: { state: 'failed', text: 'x' } }), two = await Promise.allSettled([desk.retry(failed.id), desk.retry(failed.id)]); assert.deepEqual(two.map(r => r.status).sort(), ['fulfilled', 'rejected']); assert.equal(begun, 1);
  const before = store.data.chats.length, job = desk.create(project.id, 'do it'); store.removeProject(project.id); await assert.rejects(job, UserError); assert.ok(store.data.chats.length <= before); assert.equal(begun, 1);
});
test('everything that moves while somebody writes shares one picture', async () => {
  const frames = []; globalThis.requestAnimationFrame = f => frames.push(f); const quiet = console.error; console.error = () => {};
  try {
    const { together, without } = await import('../web/stream.js'), said = [], a = () => said.push('a'), b = () => { said.push('b'); together(b); }, bad = () => { throw new Error('x'); }, c = () => said.push('c');
    together(a); together(a); together(bad); together(b); together(c); without(c); await new Promise(r => setTimeout(r, 60)); assert.equal(frames.length, 1); frames.shift()(performance.now()); assert.deepEqual(said, ['a', 'b']);
    assert.equal(frames.length, 0, 'the next picture is not asked for at once'); await new Promise(r => setTimeout(r, 60)); assert.equal(frames.length, 1); without(b); frames.shift()(performance.now()); assert.deepEqual(said, ['a', 'b']);
  } finally { delete globalThis.requestAnimationFrame; console.error = quiet; }
});

test('a night with the lid closed is told once in the chat of the task that was at work', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), project = store.addProject(put(path.join(dir, 'app'), { 'a.txt': '' })), at = new Set(), runner = { status: id => at.has(id) ? 'working' : 'idle', live: new Map() }, desk = new Desk({ store, runner, dataDir: path.join(dir, 'data'), changed: () => {}, awake: false });
  const [on, off] = ['on', 'off'].map(t => store.newChat(project.id, null, { title: t, work: { state: 'ready' } })), notes = c => (c.work.notes || []).map(n => n.text), MIN = 60000; at.add(on.id); desk.stayAwake(); assert.ok(desk.clock);
  let now = desk.nap.at; const go = (ms, n = 1) => { for (let i = 0; i < n; i++) desk.slept(now += ms); };
  go(30000, 20); go(45000); assert.deepEqual(notes(on), [], 'a slow moment is no sleep');
  /* it wakes for a moment again and again */
  for (let i = 0; i < 24; i++) { go(20 * MIN + 30000); go(30000, 2); } assert.deepEqual(notes(on), [], 'not in the middle of the night'); go(30000, 10); assert.deepEqual(notes(on), ['The computer slept for 8 hours, so nothing was done in that time.']); assert.deepEqual(notes(off), []);
  go(3 * MIN + 30000); go(30000, 10); assert.equal(notes(on).length, 1, 'a short nap is not worth a word');
  /* the work ends before the five minutes are over */
  go(50 * MIN + 30000); at.clear(); desk.stayAwake(); assert.equal(notes(on)[1], 'The computer slept for 50 minutes, so nothing was done in that time.'); assert.equal(desk.clock, null);
});
