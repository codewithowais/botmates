import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { accessKey, proves } from '../server/access.js';
import { hindered, openAt } from '../server/alone.js';
import { Diary, troubleText } from '../server/diary.js';
import { Store } from '../server/store.js';
import { noGit, tooFull } from '../server/tasks.js';

const root = path.join(import.meta.dirname, '..'), temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const open = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port))), shut = s => new Promise(r => { s.closeAllConnections?.(); s.close(r); });
const spare = async () => { const s = net.createServer(), p = await open(s); await shut(s); return p; };
const hello = dir => { const key = accessKey(dir), s = http.createServer((q, r) => r.end(JSON.stringify({ proof: proves(key, new URL(q.url, 'http://x').searchParams.get('nonce'), s.address().port) }))); return s; };

test('a second BotMates with the same data is refused before it touches anything', async () => {
  const dir = temp(), port = await spare(), begin = port => { const p = spawn(process.execPath, [path.join(root, 'server/index.js')], { env: { ...process.env, PORT: String(port), BOTMATES_DATA: dir, BOTMATES_COPIES: path.join(dir, 'copies'), BOTMATES_PACKED: '' }, stdio: ['ignore', 'pipe', 'pipe'] }); p.said = ''; p.stdout.on('data', d => { p.said += d; }); p.stderr.on('data', d => { p.said += d; }); p.end = new Promise(r => p.on('exit', r)); return p; };
  const first = begin(port); try {
    for (let i = 0; !/is open at/.test(first.said); i++) { if (i > 1200 || first.exitCode !== null) assert.fail(`it did not open: ${first.said}`); await new Promise(r => setTimeout(r, 25)); }
    /* work that is going on, as the first one noted it */
    await new Promise(r => setTimeout(r, 900)); const f = path.join(dir, 'state.json'), now = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { projects: [], current: {} }, copy = path.join(dir, 'copies', 'c1'); fs.mkdirSync(copy, { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ ...now, chats: [...(now.chats || []), { id: 'c1', projectId: 'p', work: { state: 'copying' } }, { id: 'c2', projectId: 'p', open: true }] })); const was = fs.readFileSync(f, 'utf8');
    const key = accessKey(dir), { text } = await (await fetch(`http://127.0.0.1:${port}/api/trouble`, { headers: { 'x-botmates-key': key } })).json(), { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); assert.ok(text.startsWith(`BotMates ${version}\n`), text); assert.match(text, /begins$/); assert.ok(!text.includes(key) && !text.includes(dir), text);
    for (const p of [port, await spare()]) { const second = begin(p); assert.equal(await second.end, 1, second.said); assert.match(second.said, new RegExp(`already open with these chats and tasks.*localhost:${port}`)); assert.equal(fs.readFileSync(f, 'utf8'), was); assert.ok(fs.existsSync(copy)); }
  } finally { first.kill('SIGKILL'); await first.end; }
  /* killed: what it left behind hinders nobody */
  assert.ok(fs.existsSync(path.join(dir, 'running.json'))); assert.equal(await hindered(dir, await spare()), '');
});
test('who is at the port: BotMates itself, another program, one that says nothing, and nobody', async () => {
  const dir = temp(), other = temp(), mine = hello(dir), theirs = hello(other), mute = net.createServer(() => {}), [a, b, c] = [await open(mine), await open(theirs), await open(mute)], note = (pid, port) => fs.writeFileSync(path.join(dir, 'running.json'), JSON.stringify({ pid, port })), at = await spare(), on = { isAlive: () => true, tries: 2, ms: 120 };
  try {
    assert.match(await hindered(dir, a), /already open/); assert.match(await hindered(dir, b), /used by another program.*PORT=/); note(1, a); assert.match(await hindered(dir, at, on), new RegExp(`already open.*:${a}`));
    /* the number of the process belongs to somebody else by now */ note(1, b); assert.equal(await hindered(dir, at, on), ''); note(1, await spare()); assert.equal(await hindered(dir, at, on), '');
    /* busy, perhaps for a moment: in doubt nothing is damaged */ note(1, c); assert.match(await hindered(dir, at, on), /already open/); assert.equal(await hindered(dir, at, { ...on, isAlive: () => false }), '');
    for (const t of ['', '{', 'null', '{"pid":"x"}', '{"pid":1,"port":99999999}']) { fs.writeFileSync(path.join(dir, 'running.json'), t); assert.equal(await hindered(dir, at, on), '', t); }
  } finally { await Promise.all([mine, theirs, mute].map(s => { s.close(); s.closeAllConnections?.(); })); mute.unref(); }
  openAt(dir, 4321); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'running.json'), 'utf8')), { pid: process.pid, port: 4321 });
});
test('a copy of the notes is kept each hour, and the newest good one comes back', async () => {
  const dir = temp(), s = new Store(dir), hour = 36e5, from = Date.UTC(2027, 0, 1), f = path.join(dir, 'state.json'), kept = path.join(dir, 'kept'); s.save(); await s.keep(Date.now() + 60000); assert.ok(!fs.existsSync(kept), 'not before an hour');
  s.keptAt = from - hour; for (let i = 0; i < 24 * 10; i++) { s.data.round = i; s.write(); await s.keep(from + i * hour); }
  const all = s.copies(); assert.equal(all.length, 12, all.join()); assert.equal(all.at(-1), 'state-2027-01-10-23.json'); assert.equal(all[0], 'state-2027-01-04-23.json'); assert.deepEqual(fs.readdirSync(kept).sort(), all); if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(kept, all[0])).mode & 0o777, 0o600);
  /* the newest copy is damaged too: then the one before */
  const old = new Date(from), put = (n, ms) => fs.utimesSync(n, new Date(ms), new Date(ms)); all.forEach((n, i) => put(path.join(kept, n), from + i * 1000)); fs.writeFileSync(f + '.last', '{"projects":[],"chats":[],"round":-1}'); fs.utimesSync(f + '.last', old, new Date(from - 1000)); fs.writeFileSync(path.join(kept, all.at(-1)), '{"pro'); put(path.join(kept, all.at(-1)), from + 99000); fs.writeFileSync(f, '{"projects":[{');
  const say = console.error; console.error = () => {}; try { const back = new Store(dir); assert.equal(back.data.round, 238); assert.equal(back.repaired.from, 'last'); } finally { console.error = say; }
});
test('without Git the owner reads what to do', () => {
  const gone = Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' }), stub = Object.assign(new Error('x'), { code: 1 }); assert.match(noGit(gone, '', temp()), /git-scm\.com/); assert.equal(noGit(gone, '', path.join(temp(), 'not-here')), '', 'the folder is gone, not Git');
  for (const t of ['xcode-select: note: No developer tools were found, requesting install.', 'xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools), missing xcrun']) { assert.match(noGit(stub, t, '', true), /xcode-select --install/); assert.equal(noGit(stub, t, '', false), ''); } assert.equal(noGit(stub, 'fatal: not a git repository', '', true), '');
});
test('errors can be read after a restart, without keys and paths', () => {
  const dir = temp(), word = 'a'.repeat(64), d = new Diary(dir, { most: 2000 }); d.note('open at http://localhost:1/?key=' + word); d.note('It broke:', new Error('no such file /Users/somebody/secret-project/a.js')); d.note('sk-ant-api03-' + 'Ab1'.repeat(20));
  const text = troubleText({ version: '1.2.3', diary: new Diary(dir), projects: ['/Users/somebody/secret-project'], connections: ['ollama'] }); assert.match(text, /^BotMates 1\.2\.3\n/); assert.match(text, /It broke: Error: no such file/); assert.match(text, /Models: ollama/); for (const no of [word, 'secret-project', 'Ab1Ab1']) assert.ok(!text.includes(no), no);
  /* nothing of a key reaches the disk, also not half of one that lies across the cut, or a long one over many lines */
  const sk = 'sk-ant-api03-' + 'Zz9'.repeat(25), pem = `-----BEGIN PRIVATE KEY-----\n${'Qq7Qq7Qq7\n'.repeat(80)}-----END PRIVATE KEY-----`, e = new Diary(temp(), { most: 50000 }); e.note('x'.repeat(7950) + ' ' + sk); e.note(pem); const raw = fs.readFileSync(e.file, 'utf8'); for (const no of ['Zz9', 'Qq7']) assert.ok(!raw.includes(no), no);
  for (let i = 0; i < 100; i++) d.note('again', i); const size = f => fs.statSync(path.join(dir, f)).size; assert.ok(size('errors.log') <= 2000 && size('errors.before.log') <= 2000); assert.match(new Diary(dir).last().at(-1), /again 99$/); assert.equal(troubleText({ version: '1', diary: new Diary(temp()) }).split('\n').at(-1), 'none');
  /* a disk that refuses makes no second error */ new Diary(path.join(dir, 'not', 'there')).note('x');
});
/* each of the regular jobs is started by the real program, and none of them is unknown there */
test('the jobs that run by themselves begin without an error', () => {
  const text = fs.readFileSync(path.join(root, 'server/index.js'), 'utf8'), jobs = [...new Set([.../jobs = \[([^\]]*)\]/.exec(text)[1].matchAll(/=> (\w+)\./g)].map(m => m[1]))], given = text.slice(text.lastIndexOf('{', text.indexOf('} = createApp(')), text.indexOf('} = createApp(')); assert.ok(jobs.includes('daily') && jobs.length > 4); for (const j of jobs) assert.match(given, new RegExp(`\\b${j}\\b`), j);
});
test('a copy is not begun when the disk would be full, and the project is weighed only when it matters', async () => {
  let weighed = 0; const with1 = (free, size, shares) => tooFull('/p', '/c', { shares, free: () => free, size: async () => { weighed++; return size; } });
  assert.equal(await with1(200e9, 90e9, false), ''); assert.equal(await with1(2e9, 90e9, true), '', 'a Mac shares the files'); assert.equal(weighed, 0); assert.match(await with1(0.5e9, 0, true), /needs 1\.0 GB, and 0\.5 GB are free/); assert.match(await with1(10e9, 12e9, false), /needs 13\.0 GB, and 10\.0 GB/); assert.equal(await with1(10e9, 2e9, false), ''); assert.equal(await tooFull('/p', '/c', { free: () => { throw new Error('x'); } }), '', 'not known is no reason to refuse');
});
test('BotMates ends before the repaired state file is written, for example on a full disk: the next start still has everything', () => {
  const dir = temp(), file = path.join(dir, 'state.json'), one = new Store(dir); one.data.chats.push({ id: 'c1', title: 'Kept' }); one.save(); new Store(dir); fs.writeFileSync(file, '{"projects": [');
  const say = console.error; console.error = () => {}; try { for (let i = 0; i < 3; i++) { const back = new Store(dir); assert.deepEqual(back.data.chats.map(c => c.title), ['Kept'], `start ${i + 1}`); assert.equal(back.repaired.from, 'last'); } } finally { console.error = say; }
});
