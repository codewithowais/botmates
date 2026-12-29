/* What the owner wrote is never lost when a task is added, taken out and added again. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Store } from '../server/store.js';
import { Desk } from '../server/desk.js';
import { Copies, ruleBelow, codedIn } from '../server/tasks.js';
import { readNote } from '../server/together.js';

const WIN = process.platform === 'win32', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const put = (d, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } }, read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8'), has = (d, f) => fs.existsSync(path.join(d, f));
const git = (d, ...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const LINES = n => Array.from({ length: n }, (_, i) => `line ${i}\n`).join('');
async function place(files, { repo = true, at = '', before } = {}) {
  const root = temp(), top = path.join(root, 'shop'), folder = path.join(top, at); fs.mkdirSync(folder, { recursive: true }); put(top, files); if (repo) { git(top, 'init', '-q', '-b', 'main'); git(top, 'config', 'core.autocrlf', 'false'); before?.(top); git(top, 'add', '-A'); git(top, 'commit', '-qm', 'one'); }
  const copies = new Copies(path.join(root, 'copies')), project = { id: randomUUID(), path: folder }, { dir } = await copies.make(project, randomUUID()); return { root, top, folder, copies, project, dir, names: async () => (await copies.changes(dir)).map(f => f.file).sort() };
}
/* the same with the desk around it, and a team that only hears */
async function desk(files) {
  const s = await place(files), store = new Store(path.join(s.root, 'data')), p = store.addProject(s.folder), sent = [], runner = { live: new Map(), status: () => 'idle', requests: () => [], close() {}, send: async (c, t) => { sent.push(t); if (runner.bad) throw runner.bad; return runner.says; } };
  const make = () => new Desk({ store, runner, dataDir: path.join(s.root, 'data'), changed: () => {}, copies: s.copies, awake: false }), c = store.newChat(p.id, null, { title: 'T', work: { state: 'ready', dir: s.dir } }); return { ...s, store, runner, sent, c, make, d: make(), id: c.id };
}

test('undo and add again keeps what the owner wrote in between, and each adding can be taken out', async () => {
  const s = await desk({ 'own.txt': 'old\n', 'a.txt': 'a\n' }), { d, id, folder, dir, c } = s; put(dir, { 'a.txt': 'task\n' }); assert.deepEqual(await d.add(id), { conflicts: [] });
  put(folder, { 'own.txt': 'mine\n', 'new.txt': 'mine too\n' }); assert.deepEqual((await d.undo(id)).conflicts, []); assert.equal(read(folder, 'a.txt'), 'a\n'); assert.deepEqual(await s.names(), ['a.txt'], 'only the work of the task counts as its work');
  assert.deepEqual((await d.look(id)).moved.sort(), ['new.txt', 'own.txt']); assert.deepEqual(await d.add(id), { conflicts: [] }); assert.deepEqual([read(folder, 'own.txt'), read(folder, 'new.txt'), read(folder, 'a.txt')], ['mine\n', 'mine too\n', 'task\n']);
  put(dir, { 'b.txt': 'second\n' }); await d.add(id); assert.equal(d.view(c).times, 2); await d.undo(id); assert.deepEqual([has(folder, 'b.txt'), read(folder, 'a.txt')], [false, 'task\n']); assert.ok(d.view(c).undo, 'the first time can be taken out too');
  await d.undo(id); assert.deepEqual([read(folder, 'a.txt'), read(folder, 'own.txt'), d.view(c).undo], ['a\n', 'mine\n', false]); assert.deepEqual(await s.names(), ['a.txt', 'b.txt']); await d.add(id); assert.deepEqual([read(folder, 'a.txt'), read(folder, 'b.txt'), read(folder, 'own.txt')], ['task\n', 'second\n', 'mine\n']);
});
test('BotMates ends in the middle of adding: the project gets back what it had, and a finished step is written down', async () => {
  const s = await desk({ 'a.txt': 'a\n' }), { id, folder, dir, c, copies } = s, note = copies.noteOf(dir); put(dir, { 'a.txt': 'task\n', 'b.txt': 'b\n' });
  /* the folder is written, and then nothing more happens */
  let n = 0; copies.write = async (...a) => { if (n++) await new Promise(() => {}); return (await import('../server/tasks.js')).show(...a); }; s.d.add(id); while (n < 2) await new Promise(r => setTimeout(r, 5)); assert.equal(read(folder, 'a.txt'), 'task\n'); assert.equal(readNote(note).phase, 'going');
  copies.write = undefined; copies.locks.clear(); const later = s.make(); await later.mending; assert.deepEqual([read(folder, 'a.txt'), has(folder, 'b.txt'), fs.existsSync(note), c.work.state, !!c.work.undo], ['a\n', false, false, 'ready', false]); assert.match(c.work.notes.at(-1).text, /was closed while it added this task/); assert.deepEqual(await s.names(), ['a.txt', 'b.txt']);
  await later.add(id); await later.undo(id); assert.deepEqual([read(folder, 'a.txt'), has(folder, 'b.txt')], ['a\n', false]);
  /* done, but BotMates could not write it down any more */
  const rec = later.record; later.record = () => () => false; await later.add(id); assert.ok(fs.existsSync(note)); assert.equal(c.work.state, 'ready'); later.record = rec; await later.look(id); assert.deepEqual([c.work.state, fs.existsSync(note)], ['added', false]); await later.undo(id); assert.equal(read(folder, 'a.txt'), 'a\n');
});
test('conflict marks and pictures wait for a choice, also when the team could not be told', async () => {
  const s = await desk({ 'a.txt': 'a\n', 'logo.png': Buffer.from([1, 0, 2]), 'gone.txt': 'x\n' }), { d, id, folder, dir, sent, runner } = s; put(dir, { 'a.txt': 'task\n', 'logo.png': Buffer.from([1, 0, 3]), 'gone.txt': 'y\n' }); put(folder, { 'a.txt': 'owner\n', 'logo.png': Buffer.from([1, 0, 4]) }); fs.rmSync(path.join(folder, 'gone.txt'));
  assert.deepEqual((await d.add(id)).conflicts.sort(), ['a.txt', 'gone.txt', 'logo.png']); runner.bad = new Error('no money'); await assert.rejects(d.refresh(id), /no money/); assert.match(sent[0], /conflict marks: a\.txt\./); assert.match(sent[0], /logo\.png is the version of this task and logo\.from-project\.png is the one of the project/); assert.match(sent[0], /deleted or renamed on one side.*gone\.txt/);
  assert.deepEqual([...fs.readFileSync(path.join(dir, 'logo.from-project.png'))], [1, 0, 4]); await assert.rejects(d.add(id), /not finished with the files.*a\.txt, logo\.png/); assert.equal(read(folder, 'a.txt'), 'owner\n'); assert.match((await d.before(s.c, 'go on').then(x => { x.free(); return x; })).note, /conflict marks: a\.txt/);
  put(dir, { 'a.txt': 'both\n' }); await assert.rejects(s.make().add(id), /logo\.png/); fs.renameSync(path.join(dir, 'logo.from-project.png'), path.join(dir, 'logo.png')); assert.deepEqual(await d.add(id), { conflicts: [] }); assert.deepEqual([read(folder, 'a.txt'), fs.readFileSync(path.join(folder, 'logo.png'))[2], has(folder, 'logo.from-project.png')], ['both\n', 4, false]);
  runner.bad = null; runner.says = { elsewhere: { app: 'Terminal' } }; await assert.rejects(d.refresh(id), /open somewhere else/);
});
test('a file becomes a folder, a folder a file, a link a folder, and a name gets other capitals', async () => {
  const s = await place({ 'utils.d': 'x\n', 'dir/a.txt': 'a\n', 'src/button.js': 'b\n', 'secret/.keep': '', '.gitignore': '*.key\n', 'keys/a.txt': 'a\n' }, { before: d => { if (!WIN) fs.symlinkSync('dir', path.join(d, 'docs')); } }), { folder, dir, copies, project } = s;
  fs.rmSync(path.join(dir, 'utils.d')); put(dir, { 'utils.d/one.js': '1\n' }); fs.rmSync(path.join(dir, 'dir'), { recursive: true }); put(dir, { dir: 'now a file\n' }); fs.renameSync(path.join(dir, 'src/button.js'), path.join(dir, 'src/Button.js')); if (!WIN) { fs.rmSync(path.join(dir, 'docs')); put(dir, { 'docs/read.md': 'r\n' }); }
  assert.ok((await s.names()).includes('src/Button.js')); const r = await copies.add(project, dir); assert.deepEqual(r.conflicts, []); assert.deepEqual(fs.readdirSync(path.join(folder, 'src')), ['Button.js']); assert.deepEqual([read(folder, 'utils.d/one.js'), read(folder, 'dir')], ['1\n', 'now a file\n']); if (!WIN) assert.ok(fs.lstatSync(path.join(folder, 'docs')).isDirectory()); assert.deepEqual(await s.names(), []);
  assert.deepEqual((await copies.undo(project, dir, r.undo)).conflicts, []); assert.deepEqual(fs.readdirSync(path.join(folder, 'src')), ['button.js']); assert.equal(read(folder, 'dir/a.txt'), 'a\n'); if (!WIN) assert.ok(fs.lstatSync(path.join(folder, 'docs')).isSymbolicLink());
  /* an ignored file of the owner in such a folder is still in the way */
  put(folder, { 'keys/my.key': 'secret\n' }); fs.rmSync(path.join(dir, 'keys'), { recursive: true }); put(dir, { keys: 'a file\n' }); assert.deepEqual((await copies.add(project, dir)).conflicts, ['keys']); assert.equal(read(folder, 'keys/my.key'), 'secret\n');
});
test('other line ends and files that a program of the project changes stay as they are in the folder', async () => {
  const crlf = LINES(20).replaceAll('\n', '\r\n'), s = await place({ 'a.txt': crlf }, { before: d => git(d, 'config', 'core.autocrlf', 'true') }), { folder, dir, copies, project } = s; put(dir, { 'a.txt': crlf.replace('line 3', 'LINE 3') });
  assert.deepEqual(await copies.changes(dir), [{ file: 'a.txt', add: 1, del: 1, binary: false }]); put(folder, { 'a.txt': crlf.replace('line 17', 'mine') }); const { conflicts, undo } = await copies.add(project, dir); assert.deepEqual(conflicts, []); assert.equal(read(folder, 'a.txt'), crlf.replace('line 17', 'mine').replace('line 3', 'LINE 3'));
  await copies.undo(project, dir, undo); assert.equal(read(folder, 'a.txt'), crlf.replace('line 17', 'mine'));
  if (WIN) return; const t = await place({ '.gitattributes': '*.png filter=turn\n', 'a.png': 'abc\n', 'b.txt': 'b\n' }, { before: d => { git(d, 'config', 'filter.turn.clean', 'tr a-z b-za'); git(d, 'config', 'filter.turn.smudge', 'tr b-za a-z'); } }); assert.equal(git(t.folder, 'show', 'HEAD:a.png'), 'bcd\n');
  put(t.dir, { 'b.txt': 'task\n' }); assert.deepEqual(await t.names(), ['b.txt']); const r = await t.copies.add(t.project, t.dir); assert.equal(read(t.folder, 'a.png'), 'abc\n'); await t.copies.undo(t.project, t.dir, r.undo); assert.deepEqual([read(t.folder, 'a.png'), read(t.folder, 'b.txt')], ['abc\n', 'b\n']); assert.deepEqual([...codedIn(t.dir)], ['a.png']);
});
test('a part of a repository and a second working folder follow the rules of the repository', async () => {
  const s = await place({ '.gitignore': '*.sqlite\n/app/local/\n/web/x/\nbuild/cache/\n', 'app/a.txt': 'a\n', 'app/build/tool.js': 'tool\n', 'app/dev.sqlite': 'mine\n', 'app/local/x.txt': 'mine\n', 'web/b.txt': 'b\n' }, { at: 'app' }), { dir, folder, top } = s;
  put(dir, { 'build/tool.js': 'better\n', 'build/new.js': 'new\n', 'dev.sqlite': 'tests\n', 'local/x.txt': 'tests\n' }); assert.deepEqual(await s.names(), ['build/new.js', 'build/tool.js']); assert.deepEqual((await s.copies.add(s.project, dir)).conflicts, []); assert.deepEqual([read(folder, 'dev.sqlite'), read(folder, 'local/x.txt'), read(folder, 'build/tool.js')], ['mine\n', 'mine\n', 'better\n']);
  const tree = path.join(s.root, 'second'); git(top, 'worktree', 'add', '-q', tree, '-b', 'two'); const copies = new Copies(path.join(s.root, 'more')), p = { id: 'w', path: tree }, w = (await copies.make(p, randomUUID())).dir; put(w, { 'app/build/tool.js': 'better\n' }); assert.deepEqual((await copies.changes(w)).map(f => f.file), ['app/build/tool.js']);
  /* without Git: "build" is a folder like any other, unless something makes it */
  const plain = await place({ 'build/a.txt': 'a\n', 'x.txt': 'x\n' }, { repo: false }); put(plain.dir, { 'build/a.txt': 'b\n' }); assert.deepEqual(await plain.names(), ['build/a.txt']); const made = await place({ 'build/a.txt': 'a\n', 'package.json': '{}\n' }, { repo: false }); put(made.dir, { 'build/a.txt': 'b\n' }); assert.deepEqual(await made.names(), []);
  assert.deepEqual([['*.log', ['app']], ['/app/x', ['app']], ['/web/x', ['app']], ['!/app/x/', ['app']], ['app', ['app']], ['# a', ['app']], ['*/dist/', ['app']], ['a/**/b', ['a', 'c']], ['**/x', ['app']], ['/app/', ['app']]].map(([l, w]) => ruleBelow(l, w)), ['*.log', '/x', null, '!/x/', 'app', null, '/dist/', '/**/b', '**/x', null]);
});
