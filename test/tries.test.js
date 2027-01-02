/* One request tried in several ways: they belong together also after a restart, each goes its own way, one is kept, and nothing is removed by itself. */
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
import { Tries, approachIn, wayNote, workedFor } from '../server/tries.js';
import { comparable, others, reviewed, tested } from '../web/tries.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-tries-')));
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
/* each team writes the file its own way; the one named in "broken" cannot begin */
function place(broken = 0) {
  const dir = temp(), app = path.join(dir, 'app'); fs.mkdirSync(app); fs.writeFileSync(path.join(app, 'a.txt'), 'one\n'); const store = new Store(path.join(dir, 'data')), project = store.addProject(app), heard = [], kept = new Map(), copies = new Copies(path.join(dir, 'copies')); let desk;
  const query = ({ prompt, options }) => Object.assign((async function* () {
    for await (const m of prompt) { const note = options.systemPrompt.append, n = Number(/you are way (\d)/.exec(note)?.[1] || 0), id = crypto.randomUUID(), says = `Approach: **plan ${n}**\n\nIt is done.`; heard.push({ n, note, text: m.message.content }); if (n === broken && n) throw new Error('Claude Code did not start.');
      fs.writeFileSync(path.join(options.cwd, 'a.txt'), `one\n${`way ${n}\n`.repeat(n || 1)}`); kept.set(id, [{ type: 'user', uuid: crypto.randomUUID(), timestamp: '2026-01-01T10:00:00Z', message: { role: 'user', content: m.message.content } }, { type: 'assistant', uuid: crypto.randomUUID(), timestamp: '2026-01-01T10:12:00Z', message: { content: [{ type: 'text', text: says }] } }]);
      yield { type: 'system', subtype: 'init', session_id: id }; yield { type: 'assistant', message: { content: [{ type: 'text', text: says }] } }; yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} });
  const open = s => { const r = new Runner(s, e => { if (e.type === 'status') desk.status(e.chatId, e.status); }, { elsewhere: () => null, readSession: async id => kept.get(id) || [], query }); desk = new Desk({ store: s, runner: r, dataDir: path.join(dir, 'data'), changed: () => {}, atOnce: 2, copies, awake: false }); return { r, desk, tries: new Tries(desk) }; };
  return { dir, app, store, project, heard, open, ...open(store) };
}
const rests = (desk, l) => l.every(c => !['queued', 'copying', 'working'].includes(desk.view(c).state) && !desk.jobs.size);

test('two ways get one request, know that they belong together after a restart, and one of them is kept', async () => {
  const s = place(), { desk, tries, store, project, app, heard } = s, [a, b] = await tries.create(project.id, 'Add a line', 'auto', '', 2); await until(() => rests(desk, [a, b]) && a.work.files && b.work.files);
  assert.deepEqual(heard.map(h => h.text), ['Add a line', 'Add a line'], 'the owner\u2019s own words are not changed'); const notes = heard.toSorted((x, y) => x.n - y.n); assert.match(notes[0].note, /way 1 of 2\. Choose the approach/); assert.match(notes[1].note, /way 2 of 2\. .*clearly different/); assert.notEqual(a.work.dir, b.work.dir);
  assert.deepEqual([desk.view(a).way.n, desk.view(b).way.of, desk.view(a).way.id === desk.view(b).way.id], [1, 2, true]); assert.equal(fs.readFileSync(path.join(app, 'a.txt'), 'utf8'), 'one\n');
  s.r.closeAll(); store.save(true); const again = new Store(path.join(s.dir, 'data')), later = s.open(again), r = await later.tries.compare(b.id);
  assert.deepEqual(r.map(x => [x.id, x.n, x.approach, x.files, x.add, x.del, x.ms]), [[a.id, 1, 'plan 1', 1, 1, 0, 720000], [b.id, 2, 'plan 2', 1, 2, 0, 720000]]);
  /* the same door as for every other task: what was not looked at is not added */
  assert.equal((await later.desk.add(b.id, 'something else')).moved, true); assert.deepEqual(await later.desk.add(b.id, (await later.desk.look(b.id)).tree), { conflicts: [] }); assert.equal(fs.readFileSync(path.join(app, 'a.txt'), 'utf8'), 'one\nway 2\nway 2\n');
  assert.deepEqual(later.desk.list(project.id).map(t => [t.way.n, t.state]).sort(), [[1, 'ready'], [2, 'added']], 'the other way stays'); assert.ok(fs.existsSync(a.work.dir));
  await later.desk.remove(a.id); assert.deepEqual((await later.tries.compare(b.id)).map(x => x.n), [2]); later.r.closeAll();
});
test('a way that fails leaves the others to be compared', async () => {
  const s = place(2), l = await s.tries.create(s.project.id, 'Add a line', 'auto', '', 3); await until(() => rests(s.desk, l) && l[0].work.files && l[2].work.files); const r = await s.tries.compare(l[1].id), t = s.desk.list(s.project.id);
  assert.deepEqual(r.map(x => [x.n, x.approach, x.add]), [[1, 'plan 1', 1], [2, '', 0], [3, 'plan 3', 3]]); assert.equal(comparable(t[0], t), true); assert.notEqual(t.find(x => x.way.n === 2).state, 'ready'); s.r.closeAll();
});
test('all ways begin or none, and an ordinary task is told nothing of it', async () => {
  const s = place(), real = s.desk.create.bind(s.desk); for (const n of [1, 4, 2.5, 'x']) await assert.rejects(s.tries.create(s.project.id, 'x', 'auto', '', n), /two or three ways/); let n = 0; s.desk.create = (...a) => ++n === 2 ? Promise.reject(new Error('no room')) : real(...a);
  await assert.rejects(s.tries.create(s.project.id, 'x', 'auto', '', 2), /no room/); await until(() => !s.desk.jobs.size); assert.deepEqual(s.desk.list(s.project.id), []); s.desk.create = real;
  const c = await real(s.project.id, 'plain', 'auto'); await until(() => rests(s.desk, [c]) && c.work.files); assert.equal(s.heard.at(-1).n, 0); assert.equal(s.desk.view(c).way, undefined); await assert.rejects(s.tries.compare(c.id), /not tried in several ways/); assert.equal(wayNote(undefined), ''); s.r.closeAll();
});
test('the approach is the newest one that was named, and nights do not count as work', () => {
  const say = text => ({ kind: 'text', text }); assert.equal(approachIn([say('Approach: old'), say('**Approach:** A list on the server.\n\nMore'), say('Tested.')]), 'A list on the server.'); assert.equal(approachIn([{ ...say('Approach: of an agent'), who: 'qa' }, say('My approach is good')]), ''); assert.equal(approachIn([say(`> Approach: ${'x'.repeat(400)}`)]).length, 301);
  assert.equal(workedFor([{ kind: 'user', text: 'a', at: 1000 }, { kind: 'text', text: 'b', at: 5000 }, { kind: 'user', text: 'c', at: 900000 }, { kind: 'text', text: 'd', at: 901000 }]), 5000); assert.equal(workedFor([]), 0);
});
test('the comparison says only what was done', () => {
  const t = (state, n, steps = []) => ({ id: `${n}`, state, way: { id: 'w', n, of: 2 }, steps }), a = t('ready', 1), b = t('working', 2); assert.equal(comparable(a, [a, b]), false); b.state = 'interrupted'; assert.equal(comparable(a, [a, b]), true); assert.deepEqual(others(a, [a, b, { id: 'x' }]), [b]); assert.equal(comparable({ id: 'x', state: 'ready' }, [a, b]), false);
  const d = { state: 'done' }, at = (r, q) => { const x = t('ready', 1, [null, null, d, r, q]); return [reviewed(x), tested(x)]; }; assert.deepEqual(at(d, d), ['Done', 'Done']); assert.deepEqual(at(null, { ...d, tried: 'none' }), ['Not done', 'Not done']); assert.deepEqual(at({ ...d, old: true }, { ...d, tried: 'part' }), ['Before the last change', 'Only partly']); assert.deepEqual(at({ state: 'failed' }, { ...d, old: true }), ['Not done', 'Before the last change']);
});
