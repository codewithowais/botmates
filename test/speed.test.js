/* What makes BotMates quick must not lose anything: notes that are written later, changes that are counted without reading every file, words that are sent together. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { Store } from '../server/store.js'; import { Runner } from '../server/runner.js'; import { Copies } from '../server/tasks.js'; import { pastChats } from '../server/pastchats.js'; import { copyFolder, wipe } from '../server/platform.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-speed-'))), wait = ms => new Promise(r => setTimeout(r, ms)), until = async f => { for (let i = 0; i < 1500; i++) { if (await f()) return; await wait(20); } throw new Error('timed out'); };
const read = s => JSON.parse(fs.readFileSync(s.file, 'utf8')), git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });

test('changes are written together soon after, and an important one at once', async () => {
  const dir = temp(), s = new Store(path.join(dir, 'data'), { later: 60 }); s.data.a = 1; s.save(); s.data.a = 2; s.save(); assert.ok(!fs.existsSync(s.file)); await until(() => fs.existsSync(s.file)); assert.equal(read(s).a, 2);
  /* one that comes while the disk is writing is not forgotten */
  s.data.a = 3; s.save(); const soon = s.writeSoon(); s.data.a = 4; s.save(); await soon; await until(() => read(s).a === 4);
  /* an older one that is still on its way never replaces it */
  s.data.a = 5; s.save(); const late = s.writeSoon(); s.data.a = 6; s.save(true); assert.equal(read(s).a, 6); await late; await wait(150); assert.equal(read(s).a, 6); assert.deepEqual(fs.readdirSync(path.join(dir, 'data')).filter(n => /tmp|next/.test(n)).length <= 1, true);
  /* opened again before it was written: nothing is missing */
  s.data.a = 7; s.save(); assert.equal(new Store(path.join(dir, 'data')).data.a, 7);
});
test('what is not on the disk yet is written when BotMates ends, also when it breaks', () => {
  const dir = temp(), store = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'store.js')).href, run = (name, end) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { Store } from '${store}'; const s = new Store(process.argv[1], { later: 5000 }); s.data.end = '${name}'; s.save(); ${end}`, path.join(dir, name)]);
  for (const [name, end] of [['quit', 'process.exit(0)'], ['error', 'setTimeout(() => { throw new Error("x"); })'], ['done', ''], ['writing', 's.writeSoon(); process.exit(0)']]) { run(name, end); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, name, 'state.json'), 'utf8')).end, name); }
});
test('a disk that refuses a later write is told, and it is written as soon as it can be', async () => {
  const dir = temp(), s = new Store(path.join(dir, 'data'), { later: 20 }), said = [], was = fs.promises.writeFile, log = console.error; s.onTrouble = t => said.push(t); s.data.a = 1; s.save(true);
  console.error = () => {}; fs.promises.writeFile = async () => { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); };
  try { s.data.a = 2; s.save(); await until(() => said.length); } finally { fs.promises.writeFile = was; console.error = log; } assert.equal(read(s).a, 1); clearTimeout(s.again); s.save(); await until(() => read(s).a === 2); assert.deepEqual(said, ['The disk is full.', '']);
});

test('changes of a task are found each time, whatever the last look has kept', async () => {
  const dir = temp(), p = { id: 'p', path: path.join(dir, 'shop') }, c = new Copies(path.join(dir, 'copies')), id = crypto.randomUUID(); fs.mkdirSync(p.path); const put = (d, f, t) => fs.writeFileSync(path.join(d, f), t);
  for (const [f, t] of [['a.txt', 'aaa\n'], ['b.txt', 'bbb\n'], ['kept.log', 'one\n']]) put(p.path, f, t); git(p.path, 'init', '-q', '-b', 'main'); git(p.path, 'add', '-A'); git(p.path, 'commit', '-qm', 's');
  const { dir: d } = await c.make(p, id), names = async () => (await c.changes(d)).map(x => x.file).sort(); assert.deepEqual(await names(), []);
  /* same size, same second, several times */
  for (const t of ['aab\n', 'aac\n', 'aad\n']) { put(d, 'a.txt', t); assert.deepEqual(await names(), ['a.txt']); assert.match((await c.diff(d, 'a.txt')).diff, new RegExp(`\\+${t}`)); } put(d, 'a.txt', 'aaa\n'); assert.deepEqual(await names(), []);
  /* two files of one size and time change places */
  const t = new Date(1e12); for (const f of ['a.txt', 'b.txt']) fs.utimesSync(path.join(d, f), t, t); await names(); fs.renameSync(path.join(d, 'a.txt'), path.join(d, 'x')); fs.renameSync(path.join(d, 'b.txt'), path.join(d, 'a.txt')); fs.renameSync(path.join(d, 'x'), path.join(d, 'b.txt')); assert.deepEqual(await names(), ['a.txt', 'b.txt']);
  /* files made by a build count until the rules say they do not; what was there before still does. The Git folder in the copy is the agent's and says nothing */
  put(d, 'out.log', 'x'); put(d, 'hand.log', 'x'); assert.ok((await names()).includes('out.log')); put(d, '.gitignore', '*.log\n'); assert.deepEqual(await names(), ['.gitignore', 'a.txt', 'b.txt']); git(d, 'add', '-f', 'hand.log'); assert.deepEqual(await names(), ['.gitignore', 'a.txt', 'b.txt']); await names(); put(d, 'kept.log', 'two\n'); assert.ok((await names()).includes('kept.log'));
  put(p.path, 'c.txt', 'ccc\n'); assert.deepEqual(await c.moved(p, d), ['c.txt']); put(p.path, 'c.txt', 'ccd\n'); assert.deepEqual(await c.moved(p, d), ['c.txt']); fs.rmSync(path.join(p.path, 'c.txt')); assert.deepEqual(await c.moved(p, d), []);
  assert.deepEqual((await c.add(p, d)).conflicts, []); assert.equal(fs.readFileSync(path.join(p.path, 'a.txt'), 'utf8'), 'bbb\n'); assert.deepEqual(await names(), []); assert.deepEqual(await c.moved(p, d), []); c.remove(id);
});
test('the copy of a task is deleted beside the other work, also when nobody may write in some of its folders', async () => {
  const dir = temp(), root = path.join(dir, 'copies'), p = { id: 'p', path: path.join(dir, 'shop') }, c = new Copies(root), [one, two] = [0, 0].map(() => crypto.randomUUID()), all = d => fs.existsSync(d) ? fs.readdirSync(d) : []; fs.mkdirSync(p.path); fs.writeFileSync(path.join(p.path, 'a.txt'), 'a\n');
  const { dir: d } = await c.make(p, one), was = fs.rmSync, held = []; let n = 0; fs.mkdirSync(path.join(d, 'big')); for (let i = 0; i < 400; i++) fs.writeFileSync(path.join(d, 'big', `${i}.js`), 'x');
  /* a step that deletes all of it at once would hold up every chat: 60,000 files take four seconds */
  fs.rmSync = (f, ...o) => { if (String(f).startsWith(path.join(root, one))) n++; return was(f, ...o); }; try { c.remove(one); } finally { fs.rmSync = was; } assert.equal(n, 0); assert.ok(!fs.existsSync(path.join(root, one))); await until(() => !all(`${root}.gone`).length);
  if (process.platform === 'win32') return;
  /* the module cache of Go lies in such folders, and so the task could never be removed */
  const { dir: e } = await c.make(p, two), mod = path.join(e, '.gomodcache', 'x@v1'); fs.mkdirSync(mod, { recursive: true }); fs.writeFileSync(path.join(mod, 'x.go'), 'x', { mode: 0o444 }); fs.mkdirSync(path.join(dir, 'mine')); fs.chmodSync(path.join(dir, 'mine'), 0o555); fs.symlinkSync(path.join(dir, 'mine'), path.join(mod, 'link')); for (const f of [mod, path.dirname(mod)]) fs.chmodSync(f, 0o555);
  const log = console.error; console.error = t => held.push(t); try { c.remove(two); assert.ok(!fs.existsSync(path.join(root, two))); await until(() => !all(`${root}.gone`).length); } finally { console.error = log; } assert.deepEqual(held, []); assert.equal(fs.statSync(path.join(dir, 'mine')).mode & 0o777, 0o555, 'nothing behind a link is touched');
  /* BotMates ended in the middle: the next one goes on */
  fs.mkdirSync(path.join(`${root}.gone`, one, 'x'), { recursive: true }); fs.mkdirSync(path.join(`${root}.gone`, 'of somebody else')); new Copies(root); await until(() => all(`${root}.gone`).length < 2); assert.deepEqual(all(`${root}.gone`), ['of somebody else']);
});
test('while a copy is deleted, a link that takes the place of a folder in it leads nowhere: nothing outside is changed', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const swap = (at, out, was) => `if(!globalThis.did&&name==='mod'){globalThis.did=1;fs.renameSync(name,${JSON.stringify(was)});fs.symlinkSync(${JSON.stringify(out)},name);}${at}`, OPEN = 'let fd; try {', IN = 'process.chdir(name);', { execFile } = await import('node:child_process');
  for (const where of ['chmod', OPEN, IN]) {
    const dir = temp(), out = path.join(dir, 'outside'), copy = path.join(dir, 'gone', 'x'), mod = path.join(copy, 'mod'), was = path.join(dir, 'was'), mode = f => fs.statSync(f).mode & 0o777; for (const d of [path.join(out, 'deep'), path.join(mod, 'deep')]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'f'), 'dear'); }
    for (const f of [path.join(out, 'deep'), out, path.join(mod, 'deep')]) fs.chmodSync(f, 0o555); fs.symlinkSync(out, path.join(copy, 'link')); let swapped = false;
    /* the swap comes right before the step: in the helper, or in this program where the rights were once changed by a path */
    const chmod = fs.promises.chmod; fs.promises.chmod = async (f, m) => { if (f === mod && !swapped) { swapped = true; fs.renameSync(mod, was); fs.symlinkSync(out, mod); } return chmod(f, m); };
    try { await wipe(copy, (cmd, args, o, back) => { if (args[0] === '-e' && where !== 'chmod') { assert.ok(args[1].includes(where)); args = [args[0], args[1].replace(where, () => swap(where, out, was)), ...args.slice(2)]; } return execFile(cmd, args, o, back); }); } finally { fs.promises.chmod = chmod; }
    assert.ok(!fs.existsSync(copy)); assert.equal(fs.existsSync(was), where !== 'chmod' || swapped); assert.deepEqual([out, path.join(out, 'deep')].map(mode), [0o555, 0o555], where); assert.equal(fs.readFileSync(path.join(out, 'deep', 'f'), 'utf8'), 'dear');
  }
});
test('a folder is copied whole, with links, rights and hidden files', async () => {
  const dir = temp(), a = path.join(dir, 'a b\'c'), b = path.join(dir, 'to', 'x'); fs.mkdirSync(path.join(a, '.h', 'deep'), { recursive: true }); fs.mkdirSync(path.join(dir, 'to')); fs.writeFileSync(path.join(a, '.h', 'deep', 'ä.txt'), 'hi'); fs.writeFileSync(path.join(a, 'run'), 'x', { mode: 0o755 }); if (process.platform !== 'win32') fs.symlinkSync('nowhere', path.join(a, 'link'));
  await copyFolder(a, b); assert.equal(fs.readFileSync(path.join(b, '.h', 'deep', 'ä.txt'), 'utf8'), 'hi'); assert.equal(Math.floor(fs.statSync(path.join(a, 'run')).mtimeMs / 1000), Math.floor(fs.statSync(path.join(b, 'run')).mtimeMs / 1000)); if (process.platform !== 'win32') { assert.equal(fs.readlinkSync(path.join(b, 'link')), 'nowhere'); assert.ok(fs.statSync(path.join(b, 'run')).mode & 0o100); }
  fs.writeFileSync(path.join(b, 'run'), 'y'); assert.equal(fs.readFileSync(path.join(a, 'run'), 'utf8'), 'x');
});

test('an answer is sent a few times a second, in order and whole, also when it is cut off', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), sent = []; fs.mkdirSync(path.join(dir, 'shop')); const p = store.addProject(path.join(dir, 'shop')), say = text => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
  const r = new Runner(store, e => sent.push(structuredClone(e)), { elsewhere: () => null, query: ({ prompt }) => Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; for (let i = 0; i < 400; i++) yield say('ab '); if (/WHOLE/.test(m.message.content)) yield { type: 'assistant', message: { content: [{ type: 'text', text: 'ab '.repeat(400) }, { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'x' } }] } }; yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }) });
  for (const text of ['WHOLE', 'CUT']) {
    const c = store.newChat(p.id, null); sent.length = 0; await r.send(c, text); await until(() => sent.some(e => e.type === 'status' && e.status === 'idle') && r.status(c.id) === 'idle'); const mine = sent.filter(e => e.type === 'item' && e.item.kind === 'text');
    assert.ok(mine.length < 60, `${mine.length} pieces of news`); assert.equal(mine.at(-1).item.text.length, 1200); for (let i = 1; i < mine.length; i++) assert.ok(mine[i].item.text.length >= mine[i - 1].item.text.length); if (text === 'WHOLE') assert.ok(sent.findIndex(e => e.item?.kind === 'tool') > sent.indexOf(mine.at(-1))); r.close(c.id);
  }
});

test('past chats are read once, and again only when their file changes', async () => {
  const dir = temp(), id = n => `${n}`.repeat(8) + '-1111-2222-3333-444444444444', f = n => path.join(dir, '-x', `${id(n)}.jsonl`); fs.mkdirSync(path.join(dir, '-x')); for (const n of [1, 2, 3]) fs.writeFileSync(f(n), 'a');
  let lists = 0; const ones = [], chat = i => ({ sessionId: i, lastModified: fs.statSync(path.join(dir, '-x', `${i}.jsonl`)).mtimeMs }), get = pastChats({ dir: () => dir, list: async () => { lists++; return [1, 2, 3].map(n => chat(id(n))); }, one: async i => { ones.push(i); return i === id(4) ? undefined : chat(i); } });
  assert.equal((await get({ limit: 9 })).length, 3); assert.equal(lists, 0); ones.length = 0; await get({ limit: 9 }); assert.deepEqual(ones, []);
  fs.appendFileSync(f(2), 'more'); fs.utimesSync(f(2), 2e9, 2e9); fs.writeFileSync(f(4), ''); fs.rmSync(f(3)); const l = await get({ limit: 9 }); assert.deepEqual([ones.sort(), l.map(c => c.sessionId)], [[id(2), id(4)], [id(2), id(1)]]); assert.equal((await get({ limit: 1 })).length, 1);
  assert.deepEqual(await pastChats({ dir: () => path.join(dir, 'none'), list: async () => ['as before'] })({ limit: 5 }), ['as before']);
});

test('the places of the programs are known at once from the second start on', { skip: process.platform === 'win32' }, async () => {
  const dir = temp(), file = path.join(dir, 'path'), was = process.env.PATH, load = async () => import(`../server/shell.js?${crypto.randomUUID()}`); let free;
  try {
    let s = await load(); await s.knownPath(file, async now => `/one:${now}`); assert.ok(process.env.PATH.startsWith('/one:')); assert.ok(fs.readFileSync(file, 'utf8').startsWith('/one:'));
    process.env.PATH = '/usr/bin'; s = await load(); const job = s.knownPath(file, now => new Promise(r => { free = () => r(`/two:${now}`); })); assert.ok(process.env.PATH.split(':').includes('/one')); await s.pathReady(file); free(); await job; assert.equal(process.env.PATH, '/two:/usr/bin'); assert.equal(fs.readFileSync(file, 'utf8'), '/two:/usr/bin');
  } finally { process.env.PATH = was; }
});
test('a page can ask for the projects that changed alone, and the texts of agents stay out', async t => {
  const { createApp } = await import('../server/index.js'), dir = temp(), o = createApp({ dataDir: path.join(dir, 'data'), sessions: async () => [], open: () => {}, deskOptions: { awake: false } }), ids = ['a', 'b'].map(n => { fs.mkdirSync(path.join(dir, n, '.claude', 'agents'), { recursive: true }); fs.writeFileSync(path.join(dir, n, '.claude', 'agents', 'qa.md'), '---\nname: qa\ndescription: Tests\n---\nA long text'); return o.store.addProject(path.join(dir, n)).id; });
  try { await new Promise((ok, no) => { o.server.on('error', no); o.server.listen(0, '127.0.0.1', ok); }); } catch (e) { if (e.code === 'EPERM') return t.skip('no ports here'); throw e; } const url = `http://127.0.0.1:${o.server.address().port}`, get = (u, more) => fetch(url + u, { headers: { 'x-botmates-key': o.key, ...more } });
  try {
    const all = await (await get('/api/state')).json(), one = await (await get(`/api/state?projects=${ids[1]}`)).json(); assert.equal(all.projects.length, 2); assert.deepEqual(one.projects, [all.projects[1]]); assert.equal(one.projects[0].agents[1].title, 'Tests'); assert.equal(JSON.stringify(all).includes('A long text'), false);
    fs.writeFileSync(path.join(dir, 'b', '.claude', 'agents', 'qa.md'), '---\nname: qa\ndescription: Checks\n---\nx'); assert.equal((await (await get('/api/state')).json()).projects[1].agents[1].title, 'Checks');
    /* a file of the page is sent once, and again only by another version */
    const r = await get('/app.js'), mark = r.headers.get('etag'); assert.equal(r.status, 200); assert.equal((await get('/app.js', { 'if-none-match': mark })).status, 304); assert.equal((await get('/app.js', { 'if-none-match': '"other"' })).status, 200); assert.equal((await get('/api/state', { 'if-none-match': mark })).headers.get('cache-control'), 'no-store'); assert.match(await (await get('/')).text(), /modulepreload" href="\/net\.js"/);
  } finally { o.server.closeAllConnections(); o.server.close(); }
});
