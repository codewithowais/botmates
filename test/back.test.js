/* Going back to before a message. These start Git many times, so they have a file of their own. */
import './tidy.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanUserText } from '../server/messages.js';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';

const WIN = process.platform === 'win32';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');   /* never the real folder in your home */
const setup = () => { const dir = temp(), store = new Store(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'app')); return { dir, store, project: store.addProject(path.join(dir, 'app')) }; };
const LINUXLIKE = { skip: WIN && 'needs the rights and links of macOS and Linux' };
/* a team that waits until it is told to go on: the message names a file and its new text */
const crew = (store, dir, { Desk, Copies }, more = {}) => {
  const go = [], sent = [], closed = []; let desk; const r = new Runner(store, e => { if (e.type === 'status') desk?.status(e.chatId, e.status); }, { elsewhere: () => null, readSession: async () => [], query: ({ prompt, options }) => Object.assign((async function* () {
    for await (const m of prompt) { const text = m.message.content; sent.push(text); yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; await new Promise(f => go.push(f)); const [, file, body] = text.match(/([\w./-]+)=([^\n]*)$/) || []; if (file) { fs.mkdirSync(path.dirname(path.join(options.cwd, file)), { recursive: true }); fs.writeFileSync(path.join(options.cwd, file), body.replaceAll('|', '\n')); } yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => { go.splice(0).forEach(f => f()); }, setPermissionMode: async () => {}, close() { closed.push(options.cwd); } }), ...more.runner });
  desk = new Desk({ store, runner: r, dataDir: dir, changed: () => {}, copies: more.copies || new Copies(path.join(dir, 'copies')), awake: false }); if (desk.before) { r.before = (c, s) => desk.before(c, s); } return { r, desk, go, sent, closed };
};
const parts2 = async () => ({ ...await import('../server/desk.js'), ...await import('../server/tasks.js') }), soon2 = async f => { for (let i = 0; i < 400; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
const work2 = async (t, desk, go) => { await soon2(() => go.length); go.shift()(); await soon2(() => desk.view(t).state === 'ready'); };

describe('going back', { concurrency: true }, () => {
test('a task goes back to before a message, once undone, and the team is told', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), P = project.path; fs.writeFileSync(path.join(P, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(P, '.gitignore'), 'node_modules/\n.env\n'); fs.mkdirSync(path.join(P, 'node_modules')); fs.writeFileSync(path.join(P, 'node_modules/x.js'), 'x'); fs.writeFileSync(path.join(P, '.env'), 'A=1'); fs.writeFileSync(path.join(P, 'old.log'), 'log');
  const parts = await parts2(), { desk, r, go, sent } = crew(store, dir, parts), t = await desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go); const d = t.work.dir, at = f => path.join(d, f), say = async m => { await r.send(t, m, 'default'); await work2(t, desk, go); };
  await say('src/new.js=1'); await say('a.txt=three|'); assert.deepEqual(t.work.points.map(p => p.n), [1, 2, 3]);
  /* what Git ignores stays, also when the rules themselves change */
  fs.writeFileSync(at('.gitignore'), 'node_modules/\nold.log\n'); fs.writeFileSync(at('.env'), 'A=2'); fs.writeFileSync(at('node_modules/y.js'), 'y');
  const marks = desk.marked(t, await r.items(t)).filter(i => i.kind === 'user').map(i => i.point); assert.deepEqual(marks, [1, 2, 3]); assert.deepEqual(desk.marked(t, [{ kind: 'user', text: 'a.txt=two|' }, { kind: 'text', text: 'ok' }, { kind: 'user', text: 'src/new.js=1' }, { kind: 'user', text: 'never kept' }, { kind: 'user', text: 'a.txt=three|' }]).map(i => i.point || 0), [1, 0, 2, 0, 3]);
  const b = await desk.behind(t.id, 2); assert.deepEqual(b.files.filter(f => !/^\./.test(f.file)), [{ file: 'a.txt', what: 'changed' }, { file: 'src/new.js', what: 'gone' }]);   /* old.log was there from the start: a new rule does not make it look deleted */
  await assert.rejects(desk.back(t.id, 2, 'other'), /changed since you opened/); await assert.rejects(desk.back(t.id, 9, b.tree), /no way back/);
  await desk.back(t.id, 2, b.tree); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'two\n'); assert.ok(!fs.existsSync(at('src/new.js'))); assert.deepEqual([fs.readFileSync(at('.env'), 'utf8'), fs.existsSync(at('node_modules/y.js')), fs.readFileSync(at('old.log'), 'utf8'), t.work.files], ['A=2', true, 'log', 1]); assert.equal(fs.readFileSync(path.join(P, 'a.txt'), 'utf8'), 'one\n');
  await desk.ahead(t.id); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'three\n'); assert.ok(fs.existsSync(at('src/new.js'))); assert.match(fs.readFileSync(at('.gitignore'), 'utf8'), /old\.log/); await assert.rejects(desk.ahead(t.id), /nothing to undo/);
  assert.deepEqual(desk.marked(t, []).map(i => i.kind), ['notice', 'notice']);
  /* a restart in between, then the next message: the team hears of it and the undo is over */
  await desk.back(t.id, 1, (await desk.behind(t.id, 1)).tree); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'one\n'); r.close(t.id); store.save(); const two = new Store(path.join(dir, 'data')), n = crew(two, dir, parts), u = two.chat(t.id); assert.ok(n.desk.view(u).back);
  await n.r.send(u, 'b.txt=1', 'default'); await soon2(() => n.go.length); await assert.rejects(n.desk.behind(u.id, 1), /still working/); await work2(u, n.desk, n.go); assert.match(n.sent[0], /set the files in this folder back[\s\S]*b\.txt=1$/); assert.equal(cleanUserText(n.sent[0]), 'b.txt=1'); assert.ok(!n.desk.view(u).back); await assert.rejects(n.desk.ahead(u.id), /nothing to undo/);
  assert.equal(sent.some(s => /set the files/.test(s)), false); await n.desk.remove(u.id); assert.ok(!fs.existsSync(path.join(dir, 'copies', u.id))); assert.deepEqual([u.work.points, u.work.back, u.work.notes], [undefined, undefined, undefined]); n.r.close(u.id);
});
test('after a correction the owner can look at only what is new', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), P = project.path; fs.writeFileSync(path.join(P, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(P, 'z.txt'), 'z\n');
  const { desk, r, go } = crew(store, dir, await parts2()), t = await desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go); const say = async m => { await r.send(t, m, 'default'); await work2(t, desk, go); }, names = l => l && l.files.map(f => f.file);
  assert.equal((await desk.look(t.id)).latest, null, 'the first message: everything is new');
  await say('b.txt=1|2'); let d = await desk.look(t.id); assert.deepEqual(names(d), ['a.txt', 'b.txt']); assert.deepEqual(d.latest, { n: 2, files: [{ file: 'b.txt', add: 2, del: 0, binary: false }] });
  await say('a.txt=three|'); d = await desk.look(t.id); assert.deepEqual(names(d.latest), ['a.txt']); assert.match((await desk.diff(t.id, 'a.txt', null, d.latest.n)).diff, /-two\n\+three/); assert.match((await desk.diff(t.id, 'a.txt')).diff, /-one\n\+three/); assert.throws(() => desk.diff(t.id, 'a.txt', null, '9'), /no way back/);
  /* back to how the project has it: gone from the whole list, and still news */ await say('a.txt=one|'); d = await desk.look(t.id); assert.deepEqual(names(d), ['b.txt']); assert.deepEqual(names(d.latest), ['a.txt']);
  /* a message that changed nothing */ await say('thanks'); assert.equal((await desk.look(t.id)).latest, null);
  /* the newer state of the project came in after the message: that is not the work of the team */
  await say('b.txt=5|'); fs.writeFileSync(path.join(P, 'z.txt'), 'newer\n'); assert.deepEqual(names((await desk.look(t.id)).latest), ['b.txt']); await desk.copies.refresh(project, t.work.dir); assert.equal((await desk.look(t.id)).latest, null); r.close(t.id);
});
test('going back after the work was added never takes anything out of the project', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), f = path.join(project.path, 'a.txt'), other = path.join(project.path, 'b.txt'); fs.writeFileSync(f, 'one\n'); fs.writeFileSync(other, 'b\n'); const { desk, go, r } = crew(store, dir, await parts2()), t = await desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go);
  fs.writeFileSync(other, 'mine\n'); await desk.add(t.id); await desk.back(t.id, 1, (await desk.behind(t.id, 1)).tree); assert.equal(t.work.files, 0); assert.deepEqual((await desk.add(t.id)).conflicts, []); assert.deepEqual([fs.readFileSync(f, 'utf8'), fs.readFileSync(other, 'utf8')], ['two\n', 'mine\n']);
  await desk.undo(t.id); assert.deepEqual([fs.readFileSync(f, 'utf8'), fs.readFileSync(other, 'utf8')], ['one\n', 'mine\n']); r.close(t.id);
});
test('only the newest 30 points of a task are kept', LINUXLIKE, async () => {
  const { dir, store, project } = setup(); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); const { desk, go, r } = crew(store, dir, await parts2()), t = await desk.create(project.id, 'a.txt=1'); await work2(t, desk, go);
  for (let i = 0; i < 32; i++) { const k = await desk.before(t, `m${i}`); k.sent(); k.free(); } assert.equal(t.work.points.length, 30); assert.equal(t.work.points[0].n, 4);
  const { execFileSync: x } = await import('node:child_process'), names = () => x('git', ['--git-dir', path.join(path.dirname(t.work.dir), '.botmates-git'), 'for-each-ref', '--format=%(refname)', 'refs/botmates/point'], { encoding: 'utf8' }).trim().split('\n'); await soon2(() => names().length === 30); assert.ok(!names().includes('refs/botmates/point/3')); r.close(t.id);
});
});
