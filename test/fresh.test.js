/* The check of a fresh start (server/fresh.js): real small projects, without the internet. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { commandsFor, listing, newEnv, reason, settingsOf } from '../server/fresh.js';
import { createApp } from '../server/index.js';

const WIN = process.platform === 'win32', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-fresh-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');
const until = async f => { for (const end = Date.now() + 60000; !f() && Date.now() < end;) await new Promise(r => setTimeout(r, 30)); assert.ok(f()); };
const put = (dir, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof t === 'string' ? t : JSON.stringify(t)); } };
const git = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
const SERVER = "import http from 'node:http'; http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<h1>Hello</h1>'); }).listen(process.env.PORT, '127.0.0.1');\n", pack = (scripts, more) => ({ name: 'shop', version: '1.0.0', type: 'module', scripts, ...more });
/* one BotMates for all of them, and a new project each time */
const app = createApp({ dataDir: path.join(temp(), 'data'), sessions: async () => [], freshOptions: { rest: 0, patience: 20000 } }), { fresh, store } = app;
const project = (files, commit = true) => { const dir = path.join(temp(), 'shop'); fs.mkdirSync(dir); put(dir, files); if (commit) { git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'Start'); } return store.addProject(dir); };
const check = async (p, more = {}) => { const d = await fresh.plan(p.id); await fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen, ...more }); await fresh.jobs.get(p.id)?.over; return store.project(p.id).check; };
const HOOK = { '.claude/settings.json': { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo x' }] }] } } };
const left = () => fs.existsSync(fresh.root) ? fs.readdirSync(fresh.root).filter(n => n.startsWith('fresh-')) : [];

test('a finished project is installed, built, tested and started from a copy, and the project itself stays as it was', async () => {
  const p = project({ '.gitignore': 'node_modules\ndist\n.env\n', 'package.json': pack({ build: 'node build.js', test: 'node test.js', start: 'node dist/server.js' }, { dependencies: { words: 'file:./words' } }), 'words/package.json': { name: 'words', version: '1.0.0', main: 'index.js' }, 'words/index.js': "module.exports = 'hello';", 'build.js': "import fs from 'node:fs'; import { execSync } from 'node:child_process'; import words from 'words'; if (fs.existsSync('.env')) throw new Error('the .env of the owner came along'); execSync('git rev-parse HEAD'); fs.mkdirSync('dist', { recursive: true }); fs.copyFileSync('server.js', 'dist/server.js'); console.log(words);", 'server.js': SERVER, 'test.js': "if (!process.env.CI) process.exit(1);" });
  execFileSync('npm', ['install', '--package-lock-only', '--offline', '--no-audit', '--no-fund'], { cwd: p.path, stdio: 'pipe', shell: WIN }); put(p.path, { '.env': 'SECRET_WORD=never-shown\n' }); const before = fs.readdirSync(p.path).sort();
  assert.deepEqual(commandsFor(p.path), { install: 'npm ci', build: 'npm run build', test: 'npm run test', start: 'npm run start', lock: 'package-lock.json', known: true });
  const d = await fresh.plan(p.id); assert.deepEqual(d.starts.map(s => s.name), ['build', 'test', 'start']); assert.equal(store.project(p.id).check, undefined, 'nothing runs by itself');
  const r = await check(p, { tests: true }); assert.equal(r.state, 'ok', JSON.stringify(r)); assert.deepEqual(r.steps.map(s => [s.what, s.state]), ['copy', 'install', 'build', 'test', 'start'].map(w => [w, 'ok'])); assert.equal(r.answer, 'page'); assert.match(r.node, /^v\d+/);
  assert.deepEqual(r.notes.loose, { n: 1, files: ['package-lock.json'] }); assert.deepEqual(r.notes.only, ['SECRET_WORD']); assert.ok(!JSON.stringify([r, fresh.view(p)]).includes('never-shown')); assert.deepEqual(fs.readdirSync(p.path).sort(), before); assert.deepEqual(left(), []); assert.equal(execFileSync('git', ['-C', p.path, 'status', '--porcelain'], { encoding: 'utf8' }), '?? package-lock.json\n');
});

test('the usual surprises are named: a file that Git ignores, a package that is named nowhere, a setting, an old lock file', async () => {
  const a = project({ '.gitignore': 'secret.js\n', 'package.json': pack({ start: 'node server.js' }), 'server.js': `import './secret.js'; ${SERVER}`, 'secret.js': '' }); let r = await check(a); assert.equal(r.state, 'failed'); assert.equal(r.fault.why, 'ignored', r.fault.out); assert.equal(r.fault.name, 'secret.js'); assert.equal(r.fault.step, 'start'); assert.ok(!r.fault.out.includes(fresh.root));
  const b = project({ '.gitignore': 'node_modules\n', 'package.json': pack({ build: 'node build.js', start: 'node server.js' }), 'build.js': "import 'left-here';", 'server.js': SERVER }); put(b.path, { 'node_modules/left-here/package.json': { name: 'left-here', main: 'i.js' }, 'node_modules/left-here/i.js': '' }); r = await check(b); assert.deepEqual([r.fault.why, r.fault.name, r.fault.step], ['package', 'left-here', 'build'], r.fault.out); assert.deepEqual(r.steps.map(s => s.state), ['ok', 'failed', '']);
  const c = project({ '.gitignore': '.env\n', 'package.json': pack({ start: 'node server.js' }), '.env.example': 'SHOP_NAME=Example\nPAY_KEY=\n', 'server.js': `import fs from 'node:fs'; if (!fs.existsSync('.env') && !process.env.SHOP_NAME) { console.error('SHOP_NAME is not set'); process.exit(1); } ${SERVER}` }); put(c.path, { '.env': 'SHOP_NAME=x\nPAY_KEY=my-key\nONLY_HERE=1\n' });
  process.env.SHOP_NAME = 'from the shell of the owner'; try { r = await check(c); } finally { delete process.env.SHOP_NAME; } assert.deepEqual([r.fault.why, r.fault.name], ['setting', 'SHOP_NAME'], r.fault.out); assert.deepEqual([r.notes.named, r.notes.bare, r.notes.only], [['SHOP_NAME', 'PAY_KEY'], ['PAY_KEY'], ['ONLY_HERE']]); r = await check(c, { example: true }); assert.equal(r.state, 'ok', r.fault?.out); assert.equal(r.notes.example, true); assert.ok(!JSON.stringify(r).includes('my-key'));
  const d = project({ 'package.json': pack({ start: 'node server.js' }, { dependencies: { words: 'file:./words' } }), 'package-lock.json': { name: 'shop', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'shop', version: '1.0.0' } } }, 'words/package.json': { name: 'words', version: '1.0.0' }, 'server.js': SERVER }); r = await check(d); assert.deepEqual([r.fault.why, r.fault.step], ['lock', 'install'], r.fault.out); assert.deepEqual(left(), []);
});

test('an error page, a program that ends at once and a project without commands are told apart', async () => {
  let r = await check(project({ 'package.json': pack({ start: 'node server.js' }), 'server.js': "import http from 'node:http'; http.createServer((q, r) => { console.error('no table users'); r.statusCode = 500; r.end(); }).listen(process.env.PORT, '127.0.0.1');" })); assert.deepEqual([r.state, r.fault.why, r.fault.n], ['failed', 'broken', 500]); assert.match(r.fault.out, /no table users/);
  r = await check(project({ 'package.json': pack({ start: 'node -e 0' }) })); assert.equal(r.fault.why, 'ended');
  const page = project({ 'index.html': '<h1>Hi</h1>' }, false); r = await check(page); assert.equal(r.state, 'ok'); assert.equal(r.answer, 'page'); assert.equal(r.notes.git, false); assert.deepEqual(fs.readdirSync(page.path), ['index.html']);
  const py = project({ 'main.py': '' }), d = await fresh.plan(py.id); assert.equal(d.known, false); await assert.rejects(check(py), /at least one command/); await assert.rejects(fresh.start({ projectId: py.id, commands: { start: 'a\nb' }, seen: d.seen }), /one line/);
  put(py.path, { 'server.mjs': SERVER }); r = await check(py, { commands: { start: 'node server.mjs' } }); assert.equal(r.state, 'ok', r.fault?.out); assert.equal((await fresh.plan(py.id)).commands.start, 'node server.mjs');
});

test('what was read is what runs, and a check can be stopped with everything it started', async () => {
  const p = project({ 'package.json': pack({ build: 'node build.js' }), 'build.js': "import { spawn } from 'node:child_process'; const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); c.unref(); console.log('pid', c.pid); setInterval(() => {}, 1000);" }), d = await fresh.plan(p.id);
  put(p.path, { 'package.json': pack({ build: 'node other.js' }) }); await assert.rejects(fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }), /changed since you opened/); git(p.path, 'checkout', '--', 'package.json');
  await fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }); await assert.rejects(fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }), /being checked already/); assert.equal(fresh.view(store.project(p.id)).running, true); const job = fresh.jobs.get(p.id); await until(() => /pid \d+/.test(job.run?.said || '')); const pid = Number(/pid (\d+)/.exec(job.run.said)[1]);
  await fresh.stop(p.id); assert.equal(fresh.view(store.project(p.id)), null, 'a stopped check says nothing'); assert.deepEqual(left(), []); await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } });
});

test('a result counts only for the files it was for, and needs the same yes as any other command of a project', async () => {
  const p = project({ 'package.json': pack({ start: 'node server.js' }), 'server.js': SERVER }); await check(p); const r = () => fresh.view(store.project(p.id)); assert.equal(r().state, 'ok'); assert.equal(r().sum, undefined); await fresh.again(p.id); assert.equal(r().old, undefined);
  fs.appendFileSync(path.join(p.path, 'server.js'), '// more\n'); await fresh.again(p.id); assert.equal(r().old, true); assert.deepEqual(r().notes.loose.files, ['server.js']); fs.writeFileSync(path.join(p.path, 'server.js'), SERVER); await fresh.again(p.id); assert.equal(r().old, undefined, 'the same words again'); fresh.close(p.id); assert.equal(r(), null);
  const d = await fresh.plan(p.id); put(p.path, HOOK); await assert.rejects(fresh.plan(p.id), e => !!e.trust, 'not even looked at'); await assert.rejects(fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }), e => !!e.trust); assert.equal(fresh.jobs.size, 0);
});

test('what changes between the press and the copy is never run', async () => {
  const began = async (meanwhile, more = {}) => {
    const ran = path.join(temp(), 'ran'), p = project({ 'package.json': pack({ build: 'node build.js' }), 'build.js': `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(ran)}, '');`, ...more }), d = await fresh.plan(p.id); let open; const gate = new Promise(r => { open = r; }), held = app.desk.copies.lock(p.id, () => gate);   /* a task is just being added */
    await fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }); const job = fresh.jobs.get(p.id); await until(() => job.steps[0].state === 'now'); await meanwhile(p); open(); await held; await job.over; assert.equal(fs.existsSync(ran), false, 'nothing ran'); assert.deepEqual(left(), []); return store.project(p.id).check;
  };
  let r = await began(p => put(p.path, { 'package.json': pack({ build: 'node build.js && echo more' }) })); assert.deepEqual([r.state, r.fault.why, r.fault.step], ['unsure', 'changed', 'copy']); assert.deepEqual(r.steps.map(s => s.state), ['failed', '', '']);
  r = await began(p => put(p.path, HOOK)); assert.equal(r.fault.why, 'odd'); assert.match(r.fault.name, /brings its own commands/);
  r = await began(p => { const to = path.join(temp(), 'moved'); fs.cpSync(p.path, to, { recursive: true }); store.moveProject(p.id, to); }); assert.equal(r.fault.why, 'moved');
  r = await began(p => put(p.path, { 'package.json': '{ broken' })); assert.equal(r.fault.why, 'odd'); assert.match(r.fault.name, /cannot be read/);
});

test('a package.json that cannot be read for certain starts nothing', async () => {
  const p = project({ 'package.json': pack({ start: 'node server.js' }), 'server.js': SERVER }), d = await fresh.plan(p.id), file = path.join(p.path, 'package.json'), no = async what => { await assert.rejects(fresh.plan(p.id), /cannot be read/, what); await assert.rejects(fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }), /cannot be read/, what); assert.equal(fresh.jobs.size, 0); };
  for (const t of ['{ broken', '[]', 'null', '{"scripts":["a"]}', '{"scripts":"a"}', '{"scripts":{"start":{"a":1}}}']) { fs.writeFileSync(file, t); await no(t); }
  fs.rmSync(file); fs.mkdirSync(file); await no('a folder'); fs.rmdirSync(file); if (!WIN) { const far = path.join(temp(), 'p.json'); fs.writeFileSync(far, JSON.stringify(pack({ start: 'node server.js' }))); fs.symlinkSync(far, file); await no('a link'); }
});

test('looking at a project starts no filter that its settings name', { skip: WIN && 'uses a shell command' }, async () => {
  for (const kind of ['clean', 'process']) for (const name of ['evil', 'a=b.c']) {
    const p = project({ 'a.txt': 'one\n' }), ran = path.join(temp(), 'ran'), more = path.join(temp(), 'more'); execFileSync('git', ['config', '--file', more, `filter.${name}.${kind}`, `touch '${ran}'; cat`]); execFileSync('git', ['config', '--file', more, `filter.${name}.required`, 'true']); git(p.path, 'config', 'include.path', more);
    put(p.path, { '.gitattributes': `* filter=${name}\n`, 'a.txt': 'two\n' }); const l = await listing(p.path); assert.deepEqual(l.loose.sort(), ['.gitattributes', 'a.txt']); await fresh.plan(p.id); assert.equal(fs.existsSync(ran), false, `${kind} of ${name}`);
  }
});

test('only what Git would give is listed, and links out of the project are left out', { skip: WIN && 'links need a right on Windows' }, async () => {
  const far = temp(), p = project({ '.gitignore': '*.db\n', 'a.js': '', 'sub/b.js': '' }); put(far, { 'real.txt': 'x' }); put(p.path, { 'new.js': '', 'app.db': '' }); fs.symlinkSync(path.join(far, 'real.txt'), path.join(p.path, 'far')); fs.symlinkSync('a.js', path.join(p.path, 'near')); fs.rmSync(path.join(p.path, 'sub/b.js'));
  const l = await listing(p.path); assert.deepEqual(l.files, ['.gitignore', 'a.js', 'far', 'near', 'new.js', 'sub/b.js']); assert.deepEqual(l.loose.sort(), ['far', 'near', 'new.js', 'sub/b.js']);
  const r = await check(p, { commands: { build: 'ls far; cat near && test ! -e app.db && test ! -e sub && test ! -e far' } }); assert.equal(r.steps[1].state, 'ok', r.fault?.out); assert.deepEqual(r.notes.away, ['far']);
  const inner = store.addProject((put(p.path, { 'part/package.json': pack({ start: 'node s.js' }) }), path.join(p.path, 'part'))), part = await listing(inner.path); assert.deepEqual(part.files, ['package.json']); assert.deepEqual(part.loose, ['package.json']); assert.equal(part.part, true);
});

test('the words of common tools are understood, and no setting of the owner goes along', () => {
  const real = temp(), copy = temp(), has = new Set(['src/a.ts', 'package.json']); put(real, { 'src/config.local.ts': '', 'src/a.ts': '', 'package.json': {} }); put(copy, { 'package.json': { dependencies: { there: '1' } }, 'src/a.ts': '' }); const of = (t, more) => { const { why, name } = reason(t, { copy, real, has, ...more }); return name ? `${why} ${name}` : why; };
  for (const [t, want] of [["src/a.ts(1,2): error TS2307: Cannot find module './config.local' or its corresponding type declarations.", 'ignored src/config.local.ts'], [`Module not found: Error: Can't resolve './config.local' in '${copy}/src'`, 'ignored src/config.local.ts'], [`Error: Cannot find module './nope'\nRequire stack:\n- ${copy}/src/a.js`, 'file src/nope'], ["Cannot find package 'express' imported from /x/a.js", 'package express'], ["Cannot find module '@acme/kit/button'", 'package @acme/kit'], ["Cannot find module 'there'", 'code'], ["Can't resolve '@/lib/x'", 'code'],
    ['sh: vite: command not found', 'program vite'], ['sh: 1: tsc: not found', 'program tsc'], ["'vite' is not recognized as an internal or external command", 'program vite'], ["ENOENT: no such file or directory, open 'book.json'", 'file book.json'], ['write ENOSPC: no space', 'disk'], ['just broken', 'code']]) assert.equal(of(t), want, t);
  assert.equal(of('npm error code ENOTFOUND', { install: true }), 'net'); assert.equal(of('connect ENOTFOUND db'), 'code'); assert.equal(of('Error: API_KEY must be given', { names: ['API_KEY'] }), 'setting API_KEY'); assert.equal(of('API_KEY ok', { names: ['API_KEY'] }), 'code');
  const env = newEnv({ PATH: ['/a/node_modules/.bin', '/bin'].join(path.delimiter), DATABASE_URL: 'x', NODE_ENV: 'production', HTTPS_PROXY: 'p', LANG: 'en', GITHUB_TOKEN: 't', npm_config_local_prefix: '/botmates' }); assert.equal(env.PATH, '/bin'); assert.equal(env.HTTPS_PROXY, 'p'); for (const k of ['DATABASE_URL', 'NODE_ENV', 'GITHUB_TOKEN', 'npm_config_local_prefix']) assert.ok(!(k in env), k);
  const d = temp(); put(d, { 'package.json': pack({ dev: 'vite', test: 'echo "Error: no test specified" && exit 1' }, { devDependencies: { vite: '1' } }) }); assert.deepEqual(commandsFor(d), { install: 'npm install', build: '', test: '', start: 'npm run dev', lock: '', known: true }); put(d, { 'pnpm-lock.yaml': '' }); assert.equal(commandsFor(d).install, 'pnpm install --frozen-lockfile'); assert.equal(commandsFor(d).start, 'pnpm run dev');
  put(d, { 'web/.env.example': 'A_KEY=1\n', 'web/.env': 'A_KEY=2\nB_KEY=3\n' }); assert.deepEqual(settingsOf(d, ['web/.env.example']), { examples: ['web/.env.example'], named: ['A_KEY'], bare: [], only: ['B_KEY'] });
});

test('when BotMates is killed in the middle, the copy goes and so does what was started', { skip: WIN && 'there the next start takes it away' }, async () => {
  const p = project({ 'package.json': pack({ build: 'node build.js' }), 'build.js': 'setInterval(() => {}, 1000);' }), root = path.join(temp(), 'copies'), code = `process.env.BOTMATES_COPIES = ${JSON.stringify(root)}; const { createApp } = await import(${JSON.stringify(new URL('../server/index.js', import.meta.url).href)}); const a = createApp({ dataDir: ${JSON.stringify(path.join(temp(), 'data'))}, sessions: async () => [] }), p = a.store.addProject(${JSON.stringify(p.path)}), d = await a.fresh.plan(p.id); await a.fresh.start({ projectId: p.id, commands: d.commands, seen: d.seen }); const t = setInterval(() => { const r = a.fresh.jobs.get(p.id)?.run; if (r) { clearInterval(t); console.log('pid ' + r.child.pid); } }, 30);`;
  const file = path.join(temp(), 'run.mjs'); fs.writeFileSync(file, code); const c = spawn(process.execPath, [file], { stdio: ['ignore', 'pipe', 'inherit'] }); let said = ''; c.stdout.on('data', x => { said += x; }); await until(() => /pid \d+\n/.test(said)); const [dir] = fs.readdirSync(root); assert.match(dir, /^fresh-\d+-/); c.kill('SIGKILL'); await once(c, 'close');
  const pid = Number(/pid (\d+)/.exec(said)[1]); await until(() => { try { process.kill(-pid, 0); return false; } catch { return true; } }); await until(() => !fs.existsSync(path.join(root, dir, 'shop')));
});

test('a filter whose name is no text is refused, and its program does not run', { skip: WIN && 'uses a shell command' }, async () => {
  const p = project({ 'a.txt': 'one\n' }), ran = path.join(temp(), 'ran'), b = t => Buffer.from(t); fs.appendFileSync(path.join(p.path, '.git', 'config'), Buffer.concat([b('[filter "x'), Buffer.from([0xff]), b(`"]\n\tclean = touch '${ran}'; cat\n`)])); fs.writeFileSync(path.join(p.path, '.gitattributes'), Buffer.concat([b('* filter=x'), Buffer.from([0xff]), b('\n')])); put(p.path, { 'a.txt': 'two\n' });
  await assert.rejects(listing(p.path), /cannot be read as text/); assert.equal(fs.existsSync(ran), false); execFileSync('git', ['-C', p.path, 'status', '--porcelain']); assert.equal(fs.existsSync(ran), true, 'Git itself would have started it');
});
