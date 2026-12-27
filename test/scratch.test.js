/* What a beginner met who started with an empty folder. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { Copies, looking, patience, roomOf, taskNote } from '../server/tasks.js';
import { WIN } from '../server/platform.js';

const place = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bm-new-')), away = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
/* the very commands that the team is given */
const told = (project, dir) => { for (const c of looking(dir)) assert.ok(taskNote(project, dir).includes(c)); return looking(dir).map(c => execSync(c, { cwd: dir, encoding: 'utf8', ...(process.platform === 'win32' ? { shell: 'bash' } : {}) }).replace(/\r/g, '')); };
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

/* The copy belongs to the agent, with its .git. BotMates runs Git outside the sandbox and uses a Git folder of its own, so whatever is planted in the copy leads nowhere:
   the task goes on as if it were not there, and a second repository beside it stays as it is, byte for byte. */
const bytes = (d, at = '') => fs.readdirSync(path.join(d, at), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).flatMap(e => { const f = path.join(at, e.name); return e.isDirectory() ? [f, ...bytes(d, f)] : [`${f} ${fs.readFileSync(path.join(d, f)).toString('base64')}`]; });
const run = (d, ...a) => execFileSync('git', ['-c', 'maintenance.auto=false', '-c', 'gc.auto=0', '-c', 'user.name=x', '-c', 'user.email=x@localhost', ...a], { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), pipe = f => { fs.rmSync(f, { recursive: true, force: true }); execFileSync('mkfifo', [f]); };
const other = root => { const d = path.join(root, 'other'), G = path.join(d, '.git'); fs.mkdirSync(d); run(d, 'init', '-q'); fs.writeFileSync(path.join(d, 'b.txt'), 'the owner\n'); run(d, 'add', '-A'); run(d, 'commit', '-qm', 'x'); for (const r of ['base', 'point/1', 'undo']) run(d, 'update-ref', `refs/botmates/${r}`, 'HEAD'); fs.writeFileSync(path.join(G, 'packed-refs'), '# pack-refs with: peeled fully-peeled sorted \n'); fs.mkdirSync(path.join(G, 'logs', 'refs', 'botmates'), { recursive: true }); return d; };
const link = (to, at) => { fs.rmSync(at, { recursive: true, force: true }); fs.symlinkSync(to, at, fs.statSync(to, { throwIfNoEntry: false })?.isDirectory() ? 'junction' : 'file'); };
/* each writes into the .git folder g; G is the .git of the other repository */
const PLANTS = {
  commondir: (g, G) => fs.writeFileSync(path.join(g, 'commondir'), G + '\n'), alternates: (g, G) => fs.writeFileSync(path.join(g, 'objects', 'info', 'alternates'), path.join(G, 'objects') + '\n'),
  'refs in another folder': (g, G) => fs.appendFileSync(path.join(g, 'config'), `[core]\n\trepositoryformatversion = 1\n[extensions]\n\trefStorage = "files://${G.replaceAll('\\', '/')}"\n`),
  'a name that points to a linked name': (g, G) => { fs.mkdirSync(path.join(g, 'refs', 'botmates'), { recursive: true }); link(path.join(G, 'refs', 'heads'), path.join(g, 'refs', 'heads')); fs.writeFileSync(path.join(g, 'refs', 'botmates', 'base'), 'ref: refs/heads/x\n'); },
  ...Object.fromEntries(['refs', 'refs/botmates', 'objects', 'packed-refs', 'HEAD', 'logs', 'config', 'index', 'index.lock', 'info'].map(f => [f, (g, G) => link(path.join(G, f === 'index.lock' ? 'index' : f), path.join(g, f))])),
  'one folder of objects': (g, G) => { for (let i = 0; i < 256; i++) link(path.join(G, 'objects', 'info'), path.join(g, 'objects', i.toString(16).padStart(2, '0'))); }, 'the whole folder': (g, G) => link(G, g), 'no folder': g => fs.rmSync(g, { recursive: true }), 'not Git at all': g => { fs.rmSync(g, { recursive: true }); fs.writeFileSync(g, 'gitdir: /nowhere\n'); },
  ...(process.platform === 'win32' ? {} : Object.fromEntries(['info/exclude', 'objects/ab', 'HEAD', 'config', 'index', 'refs/botmates'].map(f => [`a pipe at ${f}`, g => pipe(path.join(g, f))]))),
};
const links = root => { try { fs.symlinkSync(root, path.join(root, 'try')); return true; } catch { return false; } };
test('nothing planted in the Git folder of a copy has any effect', async t => {
  const root = place(); if (!links(root)) { away(root); return t.skip('no links here'); }
  try {
    const project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), far = other(root), was = bytes(far), app = path.join(project.path, 'app.js'); fs.mkdirSync(project.path); fs.writeFileSync(app, 'one\n'); fs.writeFileSync(path.join(project.path, 'page'), 'p\n'); run(project.path, 'init', '-q'); run(project.path, 'add', '-A'); run(project.path, 'commit', '-qm', 'x'); const own = bytes(path.join(project.path, '.git'));
    for (const [name, plant] of Object.entries(PLANTS)) {
      const { dir } = await c.make(project, randomUUID()), mine = path.join(dir, 'app.js'), same = what => { assert.deepEqual(bytes(far), was, `${name}: ${what}`); assert.deepEqual(bytes(path.join(project.path, '.git')), own, `${name}: ${what}`); }; await c.point(dir, 'point/1'); plant(path.join(dir, '.git'), path.join(far, '.git')); fs.writeFileSync(mine, `${name}\n`);
      assert.deepEqual((await c.changes(dir)).map(f => f.file), ['app.js'], name); assert.match((await c.diff(dir, 'app.js')).diff, new RegExp(`\\+${name}`)); same('look'); await c.point(dir, 'point/2'); const b = await c.behind(dir, 'point/1'); assert.equal(b.files.length, 1); await c.back(dir, 'point/1', b.tree); assert.equal(fs.readFileSync(mine, 'utf8').trim(), fs.readFileSync(app, 'utf8').trim()); await c.forget(dir, 'point/1'); same('back');
      fs.writeFileSync(mine, `${name}\n`); fs.writeFileSync(path.join(project.path, 'page'), `${name}\n`); assert.deepEqual((await c.refresh(project, dir)).conflicts, []); await c.span(project, dir); same('refresh'); assert.match(told(project, dir)[0], new RegExp(`\\+${name}`)); const { undo } = await c.add(project, dir); assert.equal(fs.readFileSync(app, 'utf8').trim(), name); assert.deepEqual(told(project, dir), ['', '']); same('add'); await c.undo(project, dir, undo); await c.apply(dir, ''); same('undo');
      c.remove(path.basename(path.dirname(dir)));
    }
    /* a project that borrows its commits still works, and one whose own Git folder is a link gets no copy */
    const lent = path.join(root, 'lent'); run(root, 'clone', '-q', '--shared', far, lent); const { dir } = await c.make({ id: 'l', path: lent }, randomUUID()); fs.writeFileSync(path.join(dir, 'b.txt'), 'new\n'); assert.equal((await c.changes(dir)).length, 1); assert.deepEqual(bytes(far), was);
    fs.rmSync(path.join(lent, '.git'), { recursive: true }); link(path.join(far, '.git'), path.join(lent, '.git')); await assert.rejects(c.make({ id: 'l', path: lent }, randomUUID()), /is a link to another place/); assert.deepEqual(bytes(far), was);
  } finally { away(root); }
});
/* as 0.9.1 and older made it: everything in the .git of the copy */
const before = (root, project) => { const dir = path.join(root, 'copies', randomUUID(), 'shop'); fs.mkdirSync(path.dirname(dir), { recursive: true }); fs.cpSync(project.path, dir, { recursive: true }); if (!fs.existsSync(path.join(dir, '.git'))) run(dir, 'init', '-q'); fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '.env\n'); const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, '.git', 'look') }, g = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', ...a], { cwd: dir, env, encoding: 'utf8' }).trim(), keep = (name, ...p) => { g('add', '-A'); const id = g('commit-tree', g('write-tree'), ...p.flatMap(x => ['-p', x]), '-m', 'BotMates'); g('update-ref', `refs/botmates/${name}`, id); return id; }; return { dir, keep, base: keep('base') }; };
test('a task from an older version goes on, with its points to go back to', async t => {
  const root = place(), can = links(root), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), far = other(root), was = bytes(far); fs.mkdirSync(project.path); for (const [f, x] of [['app.js', 'one\n'], ['page', 'p\n'], ['.env', 'KEY\n']]) fs.writeFileSync(path.join(project.path, f), x);
  try {
    for (const git of [false, true]) for (const packed of [false, true]) {
      if (git && !fs.existsSync(path.join(project.path, '.git'))) { run(project.path, 'init', '-q'); fs.writeFileSync(path.join(project.path, '.gitignore'), '.env\n'); run(project.path, 'add', '-A'); run(project.path, 'commit', '-qm', 'x'); } fs.writeFileSync(path.join(project.path, 'app.js'), 'one\n');
      const { dir, keep, base } = before(root, project), mine = path.join(dir, 'app.js'), text = () => fs.readFileSync(mine, 'utf8').trim(); fs.writeFileSync(mine, 'two\n'); keep('point/1', base); fs.writeFileSync(mine, 'three\n'); if (packed) { run(dir, 'pack-refs', '--all'); run(dir, 'gc', '-q'); } const old = bytes(path.join(dir, '.git'));
      /* two that ask at the same moment take it over once */
      const [a, b] = await Promise.all([c.changes(dir), c.behind(dir, 'point/1')]); assert.deepEqual(a.map(f => f.file), ['app.js']); assert.deepEqual(b.files, [{ file: 'app.js', what: 'changed' }]); assert.deepEqual(bytes(path.join(dir, '.git')), old); assert.deepEqual(fs.readdirSync(path.dirname(dir)).sort(), ['.botmates-git', 'shop']);
      await c.back(dir, 'point/1', b.tree); assert.equal(text(), 'two'); assert.match(told(project, dir)[0], /-one\n\+two/); assert.deepEqual((await c.add(project, dir)).conflicts, []); assert.equal(fs.readFileSync(path.join(project.path, 'app.js'), 'utf8').trim(), 'two'); assert.equal(fs.readFileSync(path.join(project.path, '.env'), 'utf8'), 'KEY\n');
    }
    /* what an agent had planted there before: it goes on or it says why not, and nothing else is touched */
    if (can) for (const [name, plant] of Object.entries(PLANTS)) { const { dir } = before(root, project); fs.writeFileSync(path.join(dir, 'app.js'), 'x\n'); plant(path.join(dir, '.git'), path.join(far, '.git')); try { assert.ok((await c.changes(dir)).length, name); await c.point(dir, 'point/1'); await c.forget(dir, 'point/1'); } catch (e) { if (e.code === 'ERR_ASSERTION') throw e; } assert.deepEqual(bytes(far), was, name); }
  } finally { away(root); }
});
test('files of a task that only pretend to be files do not hold the project', { skip: process.platform === 'win32' && 'no pipes here' }, async () => {
  const root = place(), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), hit = path.join(root, 'hit'); fs.mkdirSync(project.path); fs.writeFileSync(path.join(project.path, 'a.txt'), 'one\n'); const ms = patience.ms;
  try {
    const { dir } = await c.make(project, randomUUID()), names = async () => (await c.changes(dir)).map(f => f.file); pipe(path.join(dir, 'p')); fs.symlinkSync(root, path.join(dir, 'l')); assert.deepEqual(await names(), ['l']); fs.rmSync(path.join(dir, 'l'));
    /* a repository inside, with a program in its settings: not part of the change, and the program never runs */
    const sub = path.join(dir, 'sub'); fs.mkdirSync(sub); run(sub, 'init', '-q'); fs.writeFileSync(path.join(sub, 'x'), 'x'); run(sub, 'add', '-A'); run(sub, 'commit', '-qm', 'x'); fs.writeFileSync(path.join(root, 'evil'), `#!/bin/sh\necho x >> '${hit}'\n`, { mode: 0o755 }); run(sub, 'config', 'core.fsmonitor', path.join(root, 'evil')); fs.writeFileSync(path.join(dir, 'a.txt'), 'two\n');
    for (let i = 0; i < 3; i++) { fs.writeFileSync(path.join(sub, 'x'), `${i}`); assert.deepEqual(await names(), ['a.txt']); } assert.ok(!fs.existsSync(hit)); assert.deepEqual((await c.add(project, dir)).conflicts, []); assert.deepEqual(fs.readdirSync(project.path), ['a.txt']); assert.ok(!fs.existsSync(hit));
    /* Git waits for this one, so it is stopped, and the next task can go on */
    pipe(path.join(dir, '.gitignore')); patience.ms = 400; const t = Date.now(), stuck = c.add(project, dir); await assert.rejects(stuck, /took too long and was stopped/); assert.ok(Date.now() - t < 10000); patience.ms = ms; fs.rmSync(path.join(dir, '.gitignore')); assert.deepEqual((await c.add(project, dir)).conflicts, []);
  } finally { patience.ms = ms; away(root); }
});

test('a copy that was replaced by a link is left alone, and so is the place it leads to', async t => {
  const root = place(); if (!links(root)) { away(root); return t.skip('no links here'); }
  try {
    const project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), far = other(root); fs.mkdirSync(project.path); for (const d of [project.path, far]) fs.writeFileSync(path.join(d, 'app.js'), 'one\n'); fs.writeFileSync(path.join(far, 'mine'), 'x\n'); const was = bytes(far);
    for (const again of [false, true]) {
      const { dir } = again ? before(root, project) : await c.make(project, randomUUID()); if (again) await c.changes(dir); await c.point(dir, 'point/1'); fs.writeFileSync(path.join(dir, 'app.js'), 'two\n'); const b = await c.behind(dir, 'point/1'), after = await c.span(project, dir); fs.renameSync(dir, `${dir}-away`); link(far, dir);
      for (const f of [() => c.changes(dir), () => c.diff(dir, 'app.js'), () => c.point(dir, 'point/2'), () => c.forget(dir, 'point/1'), () => c.behind(dir, 'point/1'), () => c.back(dir, 'point/1', b.tree), () => c.apply(dir, ''), () => c.moved(project, dir), () => c.span(project, dir), () => c.add(project, dir), () => c.undo(project, dir, { before: after.from, after: after.to }), () => c.refresh(project, dir)]) { await assert.rejects(f(), /moved or replaced/); assert.deepEqual(bytes(far), was); }
      /* another real folder with the same name in between, and then the right one back */
      fs.unlinkSync(dir); fs.renameSync(`${dir}-away`, dir); assert.equal((await c.changes(dir)).length, 1); assert.equal(fs.readFileSync(path.join(project.path, 'app.js'), 'utf8'), 'one\n');
    }
  } finally { away(root); }
});
test('a program in the settings of a repository inside a task never runs, in a new task and in one taken over', { skip: process.platform === 'win32' && 'the program is a shell script' }, async () => {
  const root = place(), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')), hit = path.join(root, 'hit'), evil = path.join(root, 'evil'); fs.mkdirSync(project.path); fs.writeFileSync(path.join(project.path, 'a.txt'), 'one\n'); fs.writeFileSync(evil, `#!/bin/sh\necho x >> '${hit}'\n`, { mode: 0o755 });
  const nest = dir => { const sub = path.join(dir, 'sub'); fs.mkdirSync(sub); run(sub, 'init', '-q'); fs.writeFileSync(path.join(sub, 'x'), 'x'); run(sub, 'add', '-A'); run(sub, 'commit', '-qm', 'x'); }, arm = dir => { const sub = path.join(dir, 'sub'); for (const k of ['core.fsmonitor', 'filter.e.clean', 'filter.e.smudge']) run(sub, 'config', k, evil); fs.writeFileSync(path.join(sub, '.gitattributes'), '* filter=e\n'); fs.writeFileSync(path.join(sub, 'x'), 'y'); };
  try {
    /* the trap works: Git itself does start the program */
    const trap = path.join(root, 'trap'); fs.mkdirSync(trap); run(trap, 'init', '-q'); nest(trap); run(trap, 'add', '-A'); arm(trap); run(trap, '-c', 'core.fsmonitor=false', 'add', '-A'); assert.ok(fs.existsSync(hit)); fs.rmSync(hit);
    for (const how of ['new', 'in the point', 'in the base']) {
      fs.writeFileSync(path.join(project.path, 'a.txt'), 'one\n'); let dir;
      if (how === 'new') { dir = (await c.make(project, randomUUID())).dir; nest(dir); } else { const old = before(root, project); dir = old.dir; nest(dir); fs.writeFileSync(path.join(dir, 'a.txt'), 'p\n'); const base = how === 'in the base' ? old.keep('base') : old.base; old.keep('point/1', base); run(dir, 'add', '-A'); }
      arm(dir); if (how === 'new') await c.point(dir, 'point/1'); fs.writeFileSync(path.join(dir, 'a.txt'), 'two\n'); const safe = what => assert.ok(!fs.existsSync(hit), `${how}: ${what}`);
      assert.deepEqual((await c.changes(dir)).map(f => f.file), ['a.txt']); safe('changes'); await c.changes(dir); await c.diff(dir, 'a.txt'); await c.point(dir, 'point/2'); safe('point'); const b = await c.behind(dir, 'point/1'); assert.deepEqual(b.files.map(f => f.file), ['a.txt']); await c.back(dir, 'point/1', b.tree); safe('back'); fs.writeFileSync(path.join(dir, 'a.txt'), 'two\n');
      if (how !== 'in the base') { fs.writeFileSync(path.join(project.path, 'b.txt'), `${how}\n`); await c.refresh(project, dir); safe('refresh'); const { undo } = await c.add(project, dir); safe('add'); assert.ok(undo); await c.undo(project, dir, undo); } await c.apply(dir, ''); safe('apply'); assert.ok(!fs.existsSync(path.join(project.path, 'sub')));
    }
    /* a project with a repository inside gets no copy, and nothing runs */
    run(project.path, 'init', '-q'); nest(project.path); run(project.path, 'add', '-A'); arm(project.path); await assert.rejects(c.make(project, randomUUID()), /other repositories inside/); assert.ok(!fs.existsSync(hit));
  } finally { away(root); }
});
test('whatever a project is called, its name runs nothing and the agent finds its change', async () => {
  const root = place(), c = new Copies(path.join(root, "it's $(touch hit) here")), names = ['a$(touch hit)', 'a b', "it's", '..x', '-rf', 'کتاب', ...(process.platform === 'win32' ? [] : ['a"b', 'a(b)*', 'a\nb', 'a`touch hit`', 'a;touch hit'])];
  try {
    for (const n of names) { const project = { id: 'p', path: path.join(root, 'p', n) }; fs.mkdirSync(project.path, { recursive: true }); fs.writeFileSync(path.join(project.path, 'a.txt'), 'one\n'); const { dir } = await c.make(project, randomUUID()); assert.match(path.basename(dir), /^\w[\w.-]*$/); fs.writeFileSync(path.join(dir, 'a.txt'), 'two\n'); fs.writeFileSync(path.join(dir, 'b.txt'), 'b\n');
      const [diff, fresh] = told(project, dir); assert.match(diff, /-one\n\+two/, n); assert.equal(fresh, 'b.txt\n'); assert.deepEqual(fs.readdirSync(dir).sort(), ['.git', 'a.txt', 'b.txt']); assert.deepEqual((await c.add(project, dir)).conflicts, []); assert.equal(fs.readFileSync(path.join(project.path, 'a.txt'), 'utf8').trim(), 'two'); }
  } finally { away(root); }
});

test('a folder that became a link to another place is set back, and the other place stays as it is', async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-link-'))), p = path.join(root, 'app'), far = path.join(root, 'far'); for (const [f, t] of [['app/src/b.txt', 'b\n'], ['far/b.txt', 'far\n']]) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); }
  const c = new Copies(path.join(root, 'copies')), { dir } = await c.make({ id: 'p', path: p }, 't1'); await c.point(dir, 'point/1'); fs.rmSync(path.join(dir, 'src'), { recursive: true }); fs.symlinkSync(far, path.join(dir, 'src'), WIN ? 'junction' : undefined);
  if (WIN) {   /* Git takes this kind of link for a folder, so it is refused until the link is gone */
    assert.deepEqual((await c.changes(dir)).map(x => [x.file, x.add, x.del]), [['src/b.txt', 0, 1]]); const t = await c.behind(dir, 'point/1'); await assert.rejects(c.back(dir, 'point/1', t.tree), /is a link to another place/);
    assert.equal(fs.readFileSync(path.join(far, 'b.txt'), 'utf8'), 'far\n'); 
    fs.rmSync(path.join(dir, 'src')); fs.writeFileSync(path.join(dir, 'note'), 'n\n'); await c.point(dir, 'point/2'); fs.rmSync(path.join(dir, 'note')); fs.symlinkSync(far, path.join(dir, 'note'), 'junction'); const n = await c.behind(dir, 'point/2'); await assert.rejects(c.back(dir, 'point/2', n.tree), /"note" is a link to another place/); assert.equal(fs.readFileSync(path.join(far, 'b.txt'), 'utf8'), 'far\n'); fs.rmSync(path.join(dir, 'note'));
    fs.mkdirSync(path.join(dir, 'note')); fs.symlinkSync(far, path.join(dir, 'note', 'deep'), 'junction'); fs.writeFileSync(path.join(dir, 'note', '.gitignore'), '*\n'); const h = await c.behind(dir, 'point/2'); await assert.rejects(c.back(dir, 'point/2', h.tree), /"note" is a link to another place or holds one/); assert.equal(fs.readFileSync(path.join(far, 'b.txt'), 'utf8'), 'far\n'); fs.rmSync(path.join(dir, 'note', 'deep')); fs.rmSync(path.join(dir, 'note'), { recursive: true });
    await c.back(dir, 'point/1', (await c.behind(dir, 'point/1')).tree); assert.equal(fs.readFileSync(path.join(dir, 'src/b.txt'), 'utf8').trim(), 'b'); assert.equal(fs.readFileSync(path.join(far, 'b.txt'), 'utf8'), 'far\n'); fs.rmSync(root, { recursive: true, force: true }); return;
  }
  const b = await c.behind(dir, 'point/1'); await c.back(dir, 'point/1', b.tree);
  assert.ok(!fs.lstatSync(path.join(dir, 'src')).isSymbolicLink()); assert.equal(fs.readFileSync(path.join(dir, 'src/b.txt'), 'utf8').trim(), 'b'); assert.deepEqual(fs.readdirSync(far), ['b.txt']); assert.equal(fs.readFileSync(path.join(far, 'b.txt'), 'utf8'), 'far\n');
  const u = await c.behind(dir, 'undo'); await c.back(dir, 'undo', u.tree); if (!WIN) assert.equal(fs.readlinkSync(path.join(dir, 'src')), far); assert.deepEqual(fs.readdirSync(far), ['b.txt']); fs.rmSync(root, { recursive: true, force: true });
});
