/* What a beginner met who started with an empty folder. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Copies, taskNote } from '../server/tasks.js';

const place = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bm-new-')), away = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
/* the very commands that the team is given */
const told = (project, dir) => [...taskNote(project, dir).matchAll(/git (--no-optional-locks .+)$/gm)].map(m => execFileSync('git', m[1].split(' '), { cwd: dir, encoding: 'utf8' }).replace(/\r/g, ''));
test('the team sees what its task changed, also when nothing in the project was ever committed', async () => {
  const root = place(), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')); fs.mkdirSync(project.path); const put = (d, f, t) => fs.writeFileSync(path.join(d, f), t);
  try {
    put(project.path, 'app.js', 'one\n'); put(project.path, 'page.html', 'page\n'); put(project.path, '.env', 'KEY=1\n');
    const a = (await c.make(project, randomUUID())).dir, b = (await c.make(project, randomUUID())).dir; assert.deepEqual(told(project, a), ['', '']);
    put(a, 'app.js', 'two\n'); put(a, 'new.js', 'new\n'); const [diff, fresh] = told(project, a); assert.match(diff, /-one\n\+two/); assert.doesNotMatch(diff, /page\.html|deleted/); assert.equal(fresh, 'new.js\n');
    /* it goes on after it was added, and the other task gets the new file */
    assert.deepEqual((await c.add(project, a)).conflicts, []); assert.deepEqual(told(project, a), ['', '']); put(b, 'page.html', 'better\n'); assert.deepEqual((await c.refresh(project, b)).conflicts, []);
    const [mine, others] = told(project, b); assert.match(mine, /\+better/); assert.doesNotMatch(mine, /app\.js|new\.js/); assert.equal(others, '');
    fs.rmSync(path.join(b, 'new.js')); assert.match(told(project, b)[0], /deleted file mode/); assert.deepEqual((await c.add(project, b)).conflicts, []); assert.deepEqual(fs.readdirSync(project.path).sort(), ['.env', 'app.js', 'page.html']); assert.equal(fs.readFileSync(path.join(project.path, 'page.html'), 'utf8').trim(), 'better');
    /* a file that the task tells Git to ignore is not a deleted file: it stays in the project */
    const d = (await c.make(project, randomUUID())).dir; put(d, '.gitignore', 'page.html\n'); assert.deepEqual((await c.add(project, d)).conflicts, []); assert.equal(fs.readFileSync(path.join(project.path, 'page.html'), 'utf8').trim(), 'better');
  } finally { away(root); }
});

/* The copy belongs to the agent. What BotMates does in it later, outside the sandbox, may not follow a link that was put there. */
test('a planted link in a copy leads BotMates nowhere when it updates what Git knows there', async t => {
  const root = place(), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), out = path.join(root, 'private'); fs.mkdirSync(project.path); fs.mkdirSync(out); fs.writeFileSync(path.join(project.path, 'app.js'), 'one\n'); fs.writeFileSync(path.join(out, 'mine.txt'), 'the owner\n');
  const quiet = console.error; console.error = () => {};
  try {
    try { fs.symlinkSync(path.join(out, 'mine.txt'), path.join(root, 'try')); } catch { return t.skip('no links here'); }
    const whole = () => { assert.deepEqual(fs.readdirSync(out), ['mine.txt']); assert.equal(fs.readFileSync(path.join(out, 'mine.txt'), 'utf8'), 'the owner\n'); };
    for (const plant of [
      g => { fs.rmSync(path.join(g, 'index')); fs.symlinkSync(path.join(out, 'mine.txt'), path.join(g, 'index')); },
      g => { fs.rmSync(path.join(g, 'index')); fs.symlinkSync(path.join(out, 'new'), path.join(g, 'index')); },
      g => fs.symlinkSync(path.join(out, 'mine.txt'), path.join(g, 'index.lock')),
    ]) {
      const { dir } = await c.make(project, randomUUID()); fs.writeFileSync(path.join(dir, 'app.js'), `${Math.random()}\n`); plant(path.join(dir, '.git')); try { await c.add(project, dir); } catch { /* it may refuse */ } whole();
      try { await c.refresh(project, dir); } catch { /* it may refuse */ } whole(); assert.deepEqual(fs.readdirSync(path.dirname(dir)).filter(f => f.startsWith('.index')), []);
    }
    /* the change of another task is written under a name nobody can know; a Git folder that became a link is left alone */
    { const { dir } = await c.make(project, randomUUID()), g = path.join(dir, '.git'), far = path.join(out, 'git'); fs.symlinkSync(path.join(out, 'mine.txt'), path.join(g, 'botmates.patch')); await assert.rejects(c.apply(dir, Buffer.from('')), /leads to another place/); whole(); fs.rmSync(path.join(g, 'botmates.patch'));
      fs.renameSync(g, far); fs.symlinkSync(far, g, 'junction'); const list = d => fs.readdirSync(d, { recursive: true }).sort(), was = list(far); for (const f of [() => c.changes(dir), () => c.add(project, dir), () => c.refresh(project, dir), () => c.apply(dir, Buffer.from(''))]) await assert.rejects(f(), /leads to another place/); assert.deepEqual(list(far), was); fs.rmSync(far, { recursive: true }); }
    /* a project whose Git folder is a link gets no copy, and nothing is written there */
    const g = path.join(root, 'elsewhere'); execFileSync('git', ['init', '-q', g]); const before = fs.readdirSync(path.join(g, '.git')).sort(); fs.symlinkSync(path.join(g, '.git'), path.join(project.path, '.git'), 'junction');
    await assert.rejects(c.make(project, randomUUID()), /is a link to another place/); assert.deepEqual(fs.readdirSync(path.join(g, '.git')).sort(), before);
  } finally { console.error = quiet; away(root); }
});

/* Everything in .git that could send Git into another repository. That other one stays as it is, byte for byte. */
const bytes = (d, at = '') => fs.readdirSync(path.join(d, at), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).flatMap(e => { const f = path.join(at, e.name); return e.isDirectory() ? [f, ...bytes(d, f)] : [`${f} ${fs.readFileSync(path.join(d, f)).toString('base64')}`]; });
test('nothing planted in the Git folder of a copy leads Git into another repository', async t => {
  const root = place(), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), other = path.join(root, 'other'), G = path.join(other, '.git'), git = (d, ...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', ...a], { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), quiet = console.error; console.error = () => {};
  const link = (to, at) => { fs.rmSync(at, { recursive: true, force: true }); fs.symlinkSync(to, at, fs.statSync(to).isDirectory() ? 'junction' : 'file'); };
  try {
    fs.mkdirSync(project.path); fs.writeFileSync(path.join(project.path, 'app.js'), 'one\n'); try { fs.symlinkSync(project.path, path.join(root, 'try')); } catch { return t.skip('no links here'); }
    fs.mkdirSync(other); git(other, 'init', '-q'); fs.writeFileSync(path.join(other, 'b.txt'), 'the owner\n'); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'x'); for (const r of ['base', 'point/1', 'undo']) git(other, 'update-ref', `refs/botmates/${r}`, 'HEAD'); fs.writeFileSync(path.join(G, 'packed-refs'), '# pack-refs with: peeled fully-peeled sorted \n'); fs.mkdirSync(path.join(G, 'logs', 'refs', 'botmates'), { recursive: true });
    const was = bytes(other), same = () => assert.deepEqual(bytes(other), was);
    const plants = { commondir: g => fs.writeFileSync(path.join(g, 'commondir'), G + '\n'), alternates: g => fs.writeFileSync(path.join(g, 'objects', 'info', 'alternates'), path.join(G, 'objects') + '\n'), 'refs in another folder': g => fs.appendFileSync(path.join(g, 'config'), `[core]\n\trepositoryformatversion = 1\n[extensions]\n\trefStorage = "files://${G.replaceAll('\\', '/')}"\n`) };
    for (const f of ['refs', 'refs/botmates', 'refs/botmates/point', 'objects', 'packed-refs', 'HEAD', 'logs', 'config']) plants[f] = g => link(path.join(G, f), path.join(g, f));
    plants['one folder of objects'] = g => { for (let i = 0; i < 256; i++) link(path.join(G, 'objects', 'info'), path.join(g, 'objects', i.toString(16).padStart(2, '0'))); };
    for (const [name, plant] of Object.entries(plants)) {
      const { dir } = await c.make(project, randomUUID()); await c.point(dir, 'point/1'); fs.writeFileSync(path.join(dir, 'app.js'), `${name}\n`); plant(path.join(dir, '.git'));
      for (const [what, f] of Object.entries({ changes: () => c.changes(dir), diff: () => c.diff(dir, 'app.js'), point: () => c.point(dir, 'point/2'), forget: () => c.forget(dir, 'point/1'), behind: () => c.behind(dir, 'point/1'), span: () => c.span(project, dir), refresh: () => c.refresh(project, dir), add: () => c.add(project, dir), apply: () => c.apply(dir, Buffer.from('')) })) { await assert.rejects(f(), undefined, `${name}: ${what}`); same(); }
      assert.equal(fs.readFileSync(path.join(project.path, 'app.js'), 'utf8'), 'one\n');
    }
    /* a project that borrows by its own will still works, but only from there */
    const lent = path.join(root, 'lent'); git(root, 'clone', '-q', '--shared', other, lent); const l = { id: 'l', path: lent }, { dir } = await c.make(l, randomUUID()); fs.writeFileSync(path.join(dir, 'b.txt'), 'new\n'); assert.equal((await c.changes(dir)).length, 1); fs.appendFileSync(path.join(dir, '.git', 'objects', 'info', 'alternates'), path.join(project.path, '.git', 'objects') + '\n'); await assert.rejects(c.changes(dir), /leads to another place/); same();
  } finally { console.error = quiet; away(root); }
});
/* Between the look and the command there is a moment. Git is told its place, so files and commits stay at home even then. The names of commits (update-ref, rev-parse) do not:
   Git 2.47 reads "commondir" for them all the same. There only the look before each command protects, see shut(). */
test('a commondir that appears after the look does not move files or commits', () => {
  const root = place(), a = path.join(root, 'a'), b = path.join(root, 'b'), g = path.join(a, '.git'), env = { ...process.env, GIT_DIR: g, GIT_COMMON_DIR: g, GIT_WORK_TREE: a, GIT_INDEX_FILE: path.join(g, 'mine'), GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@localhost', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@localhost' }, git = (args, input) => execFileSync('git', args, { cwd: a, env, input, encoding: 'utf8' }).trim();
  try {
    for (const d of [a, b]) { execFileSync('git', ['init', '-q', d]); fs.writeFileSync(path.join(d, 'f'), d); } const was = bytes(b); fs.writeFileSync(path.join(g, 'commondir'), path.join(b, '.git') + '\n');
    git(['add', '-A']); const tree = git(['write-tree']), one = git(['commit-tree', tree, '-m', 'x']); fs.writeFileSync(path.join(a, 'f'), 'two'); git(['add', '-A']); const two = git(['commit-tree', git(['write-tree']), '-m', 'y']);
    assert.equal(git(['diff', '--name-only', one, two]), 'f'); git(['merge-tree', '--write-tree', `--merge-base=${one}`, one, two]); git(['read-tree', '-m', '-u', two, one]); assert.equal(fs.readFileSync(path.join(a, 'f'), 'utf8'), a); git(['ls-tree', '-r', one]); git(['ls-files', '-c']); git(['config', '--list']); assert.deepEqual(bytes(b), was);
  } finally { away(root); }
});
