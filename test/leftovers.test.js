/* What agents leave running, and everything that must be left alone (server/leftovers.js). */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { listener } from '../server/listens.js';
import { Leftovers, NAME, asleep, chosen, helpersOf, mayGo, profileOf, socketOf, steered } from '../server/leftovers.js';
import { findBrowser } from '../server/camera.js';
import { discard, eraseRest, pin } from '../server/platform.js';
import { Runner } from '../server/runner.js';
import { Store } from '../server/store.js';

const WINDOWS = process.platform === 'win32', MAC = process.platform === 'darwin', skip = WINDOWS && 'nothing is ended on Windows', rest = ms => new Promise(r => setTimeout(r, ms));
const lives = pid => { try { process.kill(pid, 0); return true; } catch { return false; } }, within = async (f, ms = 8000) => { for (const end = Date.now() + ms; !f() && Date.now() < end;) await rest(50); return f(); }, stop = pid => { try { process.kill(pid, 'SIGKILL'); } catch { /* it has ended */ } };
const place = () => { const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bm-left-'))), dir = path.join(root, 'copies', 'task1'), room = path.join(root, 'started'); fs.mkdirSync(dir, { recursive: true }); return { root, dir, room, away: () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) }; };
/* as an agent does it: a shell starts something with "&" and ends, so that nobody holds it any more. Gives its number. */
const leave = async (cwd, env, program, args = []) => { const c = spawn('/bin/sh', ['-c', '"$@" >/dev/null 2>&1 & echo $!', 'sh', program, ...args], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); let t = ''; c.stdout.on('data', d => { t += d; }); await new Promise(r => c.once('close', r)); return Number(t); };
/* the program of the chat itself, which has ended when its leftovers are looked for */
const ended = async () => { const c = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' }); await new Promise(r => c.once('close', r)); return c.pid; }, SERVE = ['-e', "require('http').createServer((q,a)=>a.end('x')).listen(0,'127.0.0.1')"];

test('a browser without a window is told from the owner’s own', () => {
  const C = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; for (const a of [`${C} --headless=new --user-data-dir=/tmp/x`, '/x/chrome-headless-shell --headless --remote-debugging-pipe', `${C} --remote-debugging-port=0 about:blank`, '/usr/bin/chromium --headless']) assert.ok(steered(a), a);
  for (const a of [C, `${C} --profile-directory=Default`, `${C} --headless-notes`, `${C} Helper --type=renderer --headless=new`, 'node server.js --headless', 'vim chrome.md', 'node /x/chrome.js --headless', '/x/Google Chrome for notes --headless=new', 'node start.js /usr/bin/chromium-thing --headless', 'grep chrome --headless=new']) assert.ok(!steered(a), a);
  assert.equal(profileOf(`${C} --headless=new --user-data-dir=/tmp/my profile --no-first-run about:blank`), '/tmp/my profile'); assert.equal(profileOf(`${C} --headless --user-data-dir=/tmp/x about:blank`), '/tmp/x'); assert.equal(profileOf(`${C} --user-data-dir=/tmp/x`), '/tmp/x'); assert.equal(profileOf(C), '');
});
test('only what is proven is chosen', { skip }, async () => {
  const H = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new', T = '/copies/task1', all = [], cwd = {}, add = (pid, ppid, args, at, more) => { all.push({ pid, ppid, began: 100, args, marked: false, ...more }); cwd[pid] = at; }, M = { marked: true };
  add(10, 1, 'node server.js', T, M); add(11, 10, '/bin/sleep 9', T); add(12, 1, 'node x.js', '/private/tmp/x', M); add(13, 1, `${H} --user-data-dir=/tmp/p`, T); add(14, 1, `${H} --user-data-dir=${T}/p`, '/'); add(15, 1, `${H} --user-data-dir=/tmp/q`, '/', M);
  /* and these stay */
  add(20, 1, 'gradle daemon', '/Users/a/.gradle', M); add(21, 1, 'node server.js', T); add(22, 1, 'node server.js', '/copies/task10', M); add(23, 1, `${H} --user-data-dir=/tmp/r`, '/copies/task10'); add(24, 500, `${H} --user-data-dir=/tmp/s`, T); add(25, 1, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', T); add(26, 1, 'node late.js', T, { marked: true, began: 300 }); add(27, 1, '/bin/sh -c x botmates-guard 5', T, M); add(28, 1, 'claude', T, M); add(29, 28, 'node mcp.js', T);
  const go = async more => (await chosen(all, { dirs: [T], skip: [28], before: 200, temp: ['/private/tmp'], mac: true, places: async l => new Map(l.map(p => [p.pid, cwd[p.pid]])), exes: async l => new Map(l.map(p => [p.pid, p.args.split(' --')[0]])), ...more })).map(p => p.pid).sort();
  assert.deepEqual(await go(), [10, 11, 12, 13, 14, 15]); assert.deepEqual(await go({ mac: false }), [10, 11, 12, 15]);   /* elsewhere the word can be read on a browser too, so its folder alone is no proof */
  assert.deepEqual(await go({ exes: async l => new Map(l.map(p => [p.pid, '/usr/local/bin/node'])) }), [10, 11, 12]);   /* it only calls itself a browser */
  assert.deepEqual(await go({ dirs: [] }), [15]);   /* a chat without a copy: a server that the owner asked for stays */
});
test('a profile is deleted only among temporary files or in the copy, and through no link', { skip }, () => {
  const p = place(), out = path.join(p.root, 'out'), make = d => { fs.mkdirSync(path.join(d, 'Default'), { recursive: true }); return d; }, temp = path.join(p.root, 'temp'); try {
    const make2 = d => { make(d); fs.writeFileSync(path.join(d, 'Local State'), '{}'); return d; }, since = Date.now() - 5000, ok = make2(path.join(temp, 'p1')), own = make2(path.join(p.dir, '.chrome')), real = make2(path.join(out, 'Chrome')), half = make(path.join(temp, 'half')); fs.mkdirSync(path.join(temp, 'plain')); fs.symlinkSync(real, path.join(temp, 'link')); fs.symlinkSync(out, path.join(temp, 'up')); make2(temp);
    const go = (d, from = since) => mayGo(d, [p.dir], from, [temp])?.at || '';
    assert.equal(go(ok), ok); assert.equal(go(own), own); assert.equal(go(ok, Date.now() + 5000), '', 'older than the chat'); assert.equal(go(ok, NaN), ''); for (const d of [half, real, temp, p.dir, p.root, path.join(temp, 'plain'), path.join(temp, 'link'), path.join(temp, 'up', 'Chrome'), `${temp}/../out/Chrome`, path.join(temp, 'gone'), '', 'p1', '/', os.homedir()]) assert.equal(go(d), '', d);
  } finally { p.away(); }
});
test('the folder with the socket of a browser is deleted only when it is certainly the one, and only when nobody listens there', { skip }, async () => {
  const p = place(), temp = os.tmpdir(), since = Date.now(), made = [], listening = []; let n = 100;
  const socket = async (name = 'com.google.Chrome.', at = temp) => { const d = fs.mkdtempSync(path.join(at, name)), s = net.createServer(), number = String(++n), was = process.cwd(); made.push(d); await new Promise((ok, no) => { s.on('error', no); process.chdir(d); try { s.listen('SingletonSocket', ok); } finally { process.chdir(was); } });   /* by its name alone, because the whole path may be too long */ fs.symlinkSync(number, path.join(d, 'SingletonCookie')); listening.push(s); return { d, s, number }; };
  /* as a browser that was ended by a signal leaves it: the file is there, and nobody listens */
  const dead = async (...a) => { const x = await socket(...a); await new Promise(r => x.s.close(r)); assert.ok(fs.existsSync(path.join(x.d, 'SingletonSocket'))); return x; };
  const profile = (to, number) => { const d = fs.mkdtempSync(path.join(p.root, 'profile-')); fs.symlinkSync(to, path.join(d, 'SingletonSocket')); if (number) fs.symlinkSync(number, path.join(d, 'SingletonCookie')); return d; }, file = d => path.join(d, 'SingletonSocket');
  try {
    const a = await dead(), of = (x, number = x.number) => socketOf(profile(file(x.d), number), since); assert.equal(of(a).at, file(a.d)); assert.equal(await asleep(file(a.d)), true); assert.equal(discard(of(a).held, p.root), true); assert.equal(fs.existsSync(a.d), false); for (const name of ['org.chromium.Chromium.', '.org.chromium.Chromium.', 'com.google.Chrome.beta.', 'com.microsoft.edgemac.']) assert.ok(of(await dead(name)), name);
    /* somebody listens: the owner's own browser, that an agent named in its profile */
    const b = await socket(); assert.ok(of(b)); assert.equal(await asleep(file(b.d)), false); assert.equal(await asleep(path.join(p.root, 'nothing')), false); assert.equal(await asleep(`/${'x'.repeat(300)}`), false);
    const c = await dead(); assert.equal(of(c, '5'), null, 'another number'); assert.equal(of(c, ''), null); assert.equal(socketOf(profile(file(c.d), c.number), Date.now() + 5000), null, 'older than the chat'); assert.equal(socketOf('', since), null); assert.equal(socketOf(path.join(p.root, 'gone'), since), null);
    fs.symlinkSync(c.d, path.join(temp, 'com.google.Chrome.aaaaaa')); made.push(path.join(temp, 'com.google.Chrome.aaaaaa')); assert.equal(socketOf(profile(file(path.join(temp, 'com.google.Chrome.aaaaaa')), c.number), since), null, 'a link'); assert.equal(socketOf(profile(`${temp}/x/../${path.basename(c.d)}/SingletonSocket`, c.number), since), null); assert.equal(socketOf(profile(c.d, c.number), since), null);
    fs.writeFileSync(path.join(c.d, 'dear'), ''); assert.equal(of(c), null, 'something else lies in it'); fs.unlinkSync(path.join(c.d, 'dear')); assert.ok(of(c)); fs.unlinkSync(file(c.d)); fs.writeFileSync(file(c.d), ''); assert.equal(of(c), null, 'no socket');
    for (const name of ['my-folder-', 'com.example.', 'Chrome.']) assert.equal(of(await dead(name)), null, name); const deep = path.join(temp, 'u'); fs.mkdirSync(deep); made.push(deep); assert.equal(of(await dead('com.google.Chrome.', deep)), null, 'not directly among the temporary files');
  } finally { for (const s of listening) s.close(); for (const d of made) fs.rmSync(d, { recursive: true, force: true }); p.away(); }
});
test('only the folder that was checked is deleted, whatever takes its place at the last moment', async () => {
  const p = place(), room = path.join(p.root, 'room'), temp = path.join(p.root, 'temp'), f = path.join(temp, 'profile'), out = path.join(p.root, 'out'), was = path.join(p.root, 'was'), J = JSON.stringify; for (const d of [room, temp, path.join(out, 'profile')]) fs.mkdirSync(d, { recursive: true });
  const make = () => { fs.mkdirSync(f); fs.writeFileSync(path.join(f, 'Cookies'), 'x'); fs.symlinkSync(out, path.join(f, 'link'), 'junction'); return pin(f); }, dear = path.join(out, 'profile', 'a'), number = fs.statSync(path.join(out, 'profile')).ino; fs.writeFileSync(dear, 'dear');
  /* do something before the helper begins, or in it between its look and the move, or before the way back */
  const first = act => (...a) => { act(); return spawnSync(...a); }, inside = (at, code) => (cmd, args, o) => { const own = args[1].replace(at, `${code};${at}`); assert.notEqual(own, args[1]); return spawnSync(cmd, [args[0], own, ...args.slice(2)], o); }, MOVE = 'fs.renameSync(name, at)', BACK = "if (look(name)) throw new Error('taken')";
  const safe = () => { assert.equal(fs.readFileSync(dear, 'utf8'), 'dear'); assert.equal(fs.statSync(path.join(out, 'profile')).ino, number); assert.deepEqual(fs.readdirSync(out), ['profile']); }, says = console.error, said = []; console.error = t => said.push(t);
  try {
    assert.equal(discard(make(), room), true); assert.equal(fs.existsSync(f), false); safe(); assert.equal(discard(make()), true); assert.deepEqual(fs.readdirSync(temp), []); assert.deepEqual(fs.readdirSync(room), []); assert.equal(discard(null), false);
    if (WINDOWS) return;   /* there a folder in which a program stands cannot be swapped */
    /* the folder above becomes a link to a foreign one with a folder of the same name: before the helper begins, and after its look. The foreign one never moves. */
    const held = make(), up = () => { fs.renameSync(temp, was); fs.symlinkSync(out, temp); }, down = () => { fs.unlinkSync(temp); fs.renameSync(was, temp); };
    assert.equal(discard(held, room, first(up)), false); safe(); down(); assert.ok(fs.existsSync(path.join(f, 'Cookies')));
    assert.equal(discard(held, room, inside(MOVE, `fs.renameSync(${J(temp)},${J(was)});fs.symlinkSync(${J(out)},${J(temp)})`)), true); safe(); down(); assert.equal(fs.existsSync(f), false, 'it was the right one, from where it really lay'); assert.deepEqual(fs.readdirSync(room), []);
    /* the name itself is swapped for a link, or for a foreign folder that was put there: it lies there again afterwards, the very same */
    let h = make(); assert.equal(discard(h, room, inside(MOVE, `fs.renameSync(name,${J(was)});fs.symlinkSync(${J(out)},name)`)), false); safe(); assert.equal(fs.readlinkSync(f), out); fs.unlinkSync(f); fs.renameSync(was, f);
    const swap = `fs.renameSync(name,${J(was)});fs.renameSync(${J(path.join(out, 'profile'))},name)`, home = () => { fs.renameSync(f, path.join(out, 'profile')); fs.renameSync(was, f); }; assert.equal(discard(h, room, inside(MOVE, swap)), false); assert.equal(fs.statSync(f).ino, number); home(); safe();
    assert.equal(discard(h, room, inside(MOVE, `${swap};fs.renameSync(${J(temp)},${J(temp + '2')});fs.mkdirSync(${J(temp)})`)), false); assert.deepEqual(fs.readdirSync(temp), [], 'the way back does not follow the path'); fs.rmdirSync(temp); fs.renameSync(temp + '2', temp); assert.equal(fs.statSync(f).ino, number); home(); safe(); assert.deepEqual(fs.readdirSync(room), []); assert.deepEqual(said, []);
    /* its place is taken before the way back: it stays unharmed, and the log says where */
    assert.equal(discard(h, room, (cmd, args, o) => inside(BACK, `fs.writeFileSync(name,'new')`)(cmd, [args[0], args[1].replace(MOVE, `${swap};${MOVE}`), ...args.slice(2)], o)), false); assert.equal(fs.readFileSync(f, 'utf8'), 'new'); const kept = /unharmed here: (.+)$/.exec(said[0])[1]; assert.equal(fs.statSync(kept).ino, number); assert.ok(kept.startsWith(room + path.sep)); eraseRest(room); fs.renameSync(kept, path.join(out, 'profile')); fs.unlinkSync(f); fs.renameSync(was, f); safe(); for (const n of fs.readdirSync(room)) fs.rmdirSync(path.join(room, n));
    /* another disk: it stays */
    assert.equal(discard(h, room, inside(MOVE, "throw new Error('EXDEV')")), false); assert.ok(fs.existsSync(path.join(f, 'Cookies'))); assert.deepEqual(fs.readdirSync(room), []);
    assert.equal(pin(path.join(f, 'link')), null); assert.equal(pin(path.join(f, 'Cookies')), null);
    /* names are names, also odd ones */
    for (const n of ['-rf', '--', "it's $(touch x)", 'ü ö']) { const d = path.join(temp, n); fs.mkdirSync(d); assert.equal(discard(pin(d), room), true, n); assert.equal(fs.existsSync(d), false); }
    /* a BotMates that was killed while it deleted: what is certain goes, what was unsure stays */
    for (const [n, what] of [['bm-gone-aaaaaa', 'mine'], ['bm-gone-bbbbbb', 'unsure']]) fs.mkdirSync(path.join(room, n, what), { recursive: true }); eraseRest(room); assert.deepEqual(fs.readdirSync(room), ['bm-gone-bbbbbb']);
  } finally { console.error = says; p.away(); }
});
test('a helper that outlives its browser is ended only when it is certainly one of that browser', { skip }, async () => {
  const mac = process.platform === 'darwin', exe = mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/opt/google/chrome/chrome', own = mac ? '/Applications/Google Chrome.app/Contents/Frameworks/Helper' : '/opt/google/chrome/chrome', at = '/tmp/a b/profile', h = { at, exe, since: 5000 }, exes = async l => new Map(l.map(p => [p.pid, p.exe]));
  const one = { pid: 9, ppid: 1, began: 5000, exe: own, args: `x --type=utility --user-data-dir=${at} --lang=en` }, go = async (...l) => (await helpersOf(l, h, exes)).map(p => p.pid);
  assert.deepEqual(await go(one), [9]); assert.deepEqual(await go({ ...one, ppid: 8 }), [], 'somebody holds it'); assert.deepEqual(await go({ ...one, began: 3000 }), [], 'older than the chat'); assert.deepEqual(await go({ ...one, exe: '/usr/bin/node' }), [], 'another program'); assert.deepEqual(await go({ ...one, args: one.args.replace(at, at + '2') }), [], 'another profile');
  assert.deepEqual(await go(one, { ...one, pid: 10, args: `x --user-data-dir=${at} --headless` }), [], 'a browser is on the folder');
});
test('a folder that is made right after the start is younger than it, also where the clock of the files is a little behind', { skip }, async () => {
  const p = place(), temp = path.join(p.root, 'temp'); fs.mkdirSync(temp); let lost = 0, behind = 0; const old = path.join(temp, 'old'); fs.mkdirSync(old); await rest(60);
  try {
    for (let i = 0; i < 300; i++) { const since = Date.now(), d = path.join(temp, `p${i}`); fs.mkdirSync(d); behind = Math.max(behind, since - fs.lstatSync(d).birthtimeMs); if (!mayGo(d, [], since, [temp], false)) lost++; if (i % 10 === 0) await rest(3); }
    assert.equal(lost, 0, `${lost} of 300 count as older; the clock of the files is up to ${behind.toFixed(1)} ms behind`); assert.equal(mayGo(old, [], Date.now(), [temp], false), null, 'what was there before stays');
  } finally { p.away(); }
});
test('a profile that an agent only names is not deleted', { skip: skip || (!findBrowser() && 'no browser') }, async t => {
  const p = place(), theirs = path.join(p.root, 'theirs'), named = path.join(p.root, 'named'), pids = [], fake = path.join(p.root, 'chromium'); for (const d of [theirs, named]) { fs.mkdirSync(path.join(d, 'Default'), { recursive: true }); fs.writeFileSync(path.join(d, 'Local State'), '{}'); } fs.symlinkSync(process.execPath, fake); await rest(50);
  const a = new Leftovers(p.room).begin(p.dir), young = path.join(p.root, 'young'); fs.mkdirSync(path.join(young, 'Default'), { recursive: true }); fs.writeFileSync(path.join(young, 'Local State'), '{}');
  try {
    /* a real browser on a folder that was there before the chat, and something that is called like one on a new folder */
    const one = await leave(p.dir, { ...a.env, MAC_CHROMIUM_TMPDIR: os.tmpdir() }, findBrowser(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${theirs}`, '--no-first-run', '--use-mock-keychain', '--password-store=basic', 'about:blank']), two = await leave(p.dir, a.env, fake, ['-e', 'setInterval(()=>{},1000)', '--', '--headless', `--user-data-dir=${young}`]); pids.push(one, two);
    if (!await within(() => fs.existsSync(path.join(theirs, 'DevToolsActivePort')), 20000)) return t.skip('no browser can start here');
    /* its folder with the socket is new and lies among all the others, as when a program does not hand on where BotMates wants it */
    const beside = path.dirname(fs.readlinkSync(path.join(theirs, 'SingletonSocket'))); assert.equal(fs.realpathSync(path.dirname(beside)), fs.realpathSync(os.tmpdir())); assert.ok(fs.existsSync(beside));
    await a.end(await ended()); assert.equal(fs.existsSync(beside), false); assert.ok(await within(() => !lives(one) && !lives(two))); for (const d of [theirs, young, named]) assert.ok(fs.existsSync(path.join(d, 'Local State')), d);
  } finally { pids.forEach(stop); await rest(500); p.away(); }
});
test('a server that an agent left is ended with its task; one of somebody else in the same folder, and one of the next start, are not', { skip }, async () => {
  const p = place(), left = new Leftovers(p.room), a = left.begin(p.dir), pids = []; try {
    assert.match(a.env[NAME], /^[0-9a-f]{32}$/); assert.equal(fs.readdirSync(p.room).length, 1); const own = await leave(p.dir, a.env, process.execPath, SERVE), b = left.begin(p.dir), next = await leave(p.dir, b.env, process.execPath, SERVE), users = await leave(p.dir, {}, process.execPath, SERVE), asks = await leave(p.dir, {}, process.execPath, ['-e', 'setInterval(()=>{},1000)', `${NAME}=${a.env[NAME]}`]); pids.push(own, next, users, asks); await rest(300);
    await a.end(await ended()); assert.equal(lives(own), false); for (const n of [next, users, asks]) assert.ok(lives(n)); assert.equal(fs.readdirSync(p.room).length, 1);
    /* without a copy the server stays */
    const c = left.begin(), chat = await leave(p.dir, c.env, process.execPath, SERVE); pids.push(chat); await rest(300); await c.end(await ended()); assert.ok(lives(chat));
    await b.end(await ended()); assert.equal(lives(next), false); assert.ok(lives(users)); assert.deepEqual(fs.readdirSync(p.room), []);
  } finally { pids.forEach(stop); p.away(); }
});
test('a server that does not listen to the first word is ended too', { skip }, async () => {
  const p = place(), a = new Leftovers(p.room).begin(p.dir), pid = await leave(p.dir, a.env, process.execPath, ['-e', "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"]); try { await rest(500); await a.end(await ended()); assert.ok(await within(() => !lives(pid))); } finally { stop(pid); p.away(); }
});
test('what a browser put among the temporary files goes also when the agent ended the browser itself, but not while a program still uses it', { skip: !MAC && 'only a Mac has a name for this place that nobody else uses' }, async () => {
  const p = place(), left = new Leftovers(p.room), a = left.begin(p.dir), at = a.env.MAC_CHROMIUM_TMPDIR, notes = () => fs.readdirSync(p.room).length; let s; const pids = []; try {
    assert.equal(Object.keys(a.env)[0], NAME, 'server/listens.js reads the first one'); assert.equal(path.dirname(at), os.tmpdir()); fs.mkdirSync(path.join(at, 'com.google.Chrome.aaaaaa')); fs.writeFileSync(path.join(at, '.com.google.Chrome.bbbbbb'), 'half of a download'); await a.end(); assert.equal(fs.existsSync(at), false); assert.equal(notes(), 0);
    /* a chat without a copy: the app that the owner asked for goes on. One has a file open, one listens on a socket. */
    const b = left.begin(), c = left.begin(), f = path.join(b.env.MAC_CHROMIUM_TMPDIR, 'open'), d = path.join(c.env.MAC_CHROMIUM_TMPDIR, 'com.example.app.aaaaaa'); fs.writeFileSync(f, ''); pids.push(await leave(p.dir, b.env, process.execPath, ['-e', `require('fs').openSync(${JSON.stringify(f)});setInterval(()=>{},1000)`])); await rest(400); fs.mkdirSync(d); s = net.createServer(); { const was = process.cwd(); await new Promise(r => { process.chdir(d); s.listen('SingletonSocket', r); process.chdir(was); }); }
    await b.end(await ended()); await c.end(await ended()); assert.ok(fs.existsSync(f) && fs.existsSync(d)); assert.equal(notes(), 2);
    /* the next BotMates looks again */
    const other = await ended(); for (const n of fs.readdirSync(p.room)) { const g = path.join(p.room, n); fs.writeFileSync(g, JSON.stringify({ ...JSON.parse(fs.readFileSync(g)), by: other })); } await new Leftovers(p.room).tidy(); assert.ok(fs.existsSync(f) && fs.existsSync(d)); assert.equal(notes(), 2);
    pids.forEach(stop); await new Promise(r => s.close(r)); await rest(200); await new Leftovers(p.room).tidy(); assert.equal(fs.existsSync(path.dirname(f)) || fs.existsSync(path.dirname(d)), false); assert.equal(notes(), 0);
    /* a note is not believed blindly */
    const g = path.join(p.room, `${'1'.repeat(32)}.json`), dear = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-')); fs.writeFileSync(path.join(dear, 'x'), ''); fs.writeFileSync(g, JSON.stringify({ by: other, dirs: [], since: 1, temp: { at: dear, id: '1 1' } })); await new Leftovers(p.room).tidy(); assert.ok(fs.existsSync(dear)); assert.equal(notes(), 0);
  } finally { s?.close(); pids.forEach(stop); p.away(); }
});
test('after a BotMates that was killed the next one does it, and it never touches the tasks of one that is running', { skip }, async () => {
  const p = place(), other = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }), left = new Leftovers(p.room), pids = []; try {
    const make = async by => { const m = left.begin(p.dir), f = path.join(p.room, `${m.env[NAME]}.json`); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), by })); const pid = await leave(p.dir, m.env, process.execPath, SERVE); pids.push(pid); return pid; };
    const old = await make(await ended()), theirs = await make(other.pid), mine = await make(process.pid); fs.writeFileSync(path.join(p.room, `${'0'.repeat(32)}.json`), 'broken'); await rest(300); await new Leftovers(p.room).tidy(); assert.equal(lives(old), false); assert.ok(lives(theirs) && lives(mine)); assert.equal(fs.readdirSync(p.room).length, 2);
    await new Leftovers(path.join(p.root, 'none')).tidy();
  } finally { other.kill('SIGKILL'); pids.forEach(stop); p.away(); }
});
test('a real browser that an agent started with a command and left behind goes with its profile; others survive', { skip: skip || (!findBrowser() && 'no browser') }, async t => {
  const p = place(), a = new Leftovers(p.room).begin(p.dir), away = path.join(p.root, 'copies', 'task10'), browser = findBrowser(), pids = [], of = d => path.dirname(fs.readlinkSync(path.join(d, 'SingletonSocket'))); fs.mkdirSync(away);
  const chrome = async (cwd, env, home, more = []) => { fs.mkdirSync(home); const pid = await leave(cwd, env, browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--use-mock-keychain', '--password-store=basic', ...more, 'about:blank']); pids.push(pid); return pid; }, up = home => within(() => fs.existsSync(path.join(home, 'DevToolsActivePort')), 20000);
  try {
    const one = path.join(p.root, 'profile one'), two = path.join(p.dir, '.profile'), foreign = path.join(p.root, 'foreign'), n = await chrome(p.dir, a.env, one), m = await chrome(p.dir, a.env, two), f = await chrome(away, {}, foreign);
    /* a program that only looks like one, in the task's folder, held by nobody, and without the word */
    const fake = path.join(p.root, 'Google Chrome for notes'); fs.symlinkSync(process.execPath, fake); const looks = await leave(p.dir, {}, fake, ['-e', 'setInterval(()=>{},1000)', '--', '--headless=new']); pids.push(looks);
    if (!(await up(one) && await up(two) && await up(foreign))) return t.skip('no browser can start here');
    const beside = [one, two].map(of); for (const d of beside) assert.ok(fs.existsSync(d), d); if (MAC) assert.equal(path.dirname(beside[0]), a.env.MAC_CHROMIUM_TMPDIR);
    /* one helper is frozen, so it certainly outlives its browser and holds the profile */
    const helper = process.platform === 'darwin' && parseInt(execFileSync('/bin/ps', ['-axww', '-o', 'pid=,command='], { maxBuffer: 64 << 20 }).toString().split('\n').find(l => l.includes('--type=') && l.includes(one)), 10); if (helper) { pids.push(helper); process.kill(helper, 'SIGSTOP'); }
    await a.end(await ended()); assert.ok(await within(() => !lives(n) && !lives(m))); assert.equal(fs.existsSync(one), false, `the first profile stays: ${fs.existsSync(one) && fs.readdirSync(one).join(' ').slice(0, 300)}`); assert.equal(fs.existsSync(two), false);
    /* the folders with their sockets too, which lie outside the profiles */
    for (const d of beside) assert.equal(fs.existsSync(d), false, d); assert.ok(fs.existsSync(of(foreign)), 'the one of somebody else'); if (MAC) assert.equal(fs.existsSync(a.env.MAC_CHROMIUM_TMPDIR), false);
    assert.ok(lives(f), 'the browser of somebody else'); assert.ok(fs.existsSync(path.join(foreign, 'DevToolsActivePort'))); assert.ok(lives(looks), 'a program with a similar name');
  } finally { pids.forEach(stop); await rest(500); p.away(); }
});
test('the runner gives the word along and waits: nothing ends during a turn, and the next message comes after the tidying', { skip }, async () => {
  const p = place(), project = path.join(p.root, 'app'); fs.mkdirSync(path.join(project, '.claude', 'agents'), { recursive: true }); fs.writeFileSync(path.join(project, '.claude/agents/frontend.md'), '---\nname: frontend\ndescription: x\n---\nWork.\n');
  const store = new Store(path.join(p.root, 'data')), pr = store.addProject(project), { versionOf, ownCommands } = await import('../server/access.js'), seen = [], pids = []; pr.trust = [versionOf(ownCommands(pr.path))]; const gone = await ended();
  const r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt, options }) => { let over; const end = new Promise(f => { over = f; }); seen.push(options); return Object.assign((async function* () { for await (const m of prompt) { if (/run it/.test(JSON.stringify(m))) yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'node s.js &' } }] } }; yield { type: 'result', subtype: 'success' }; } await end; })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close: () => over(), pid: () => gone }); } });
  try {
    const c = store.newChat(pr.id, 'frontend'); c.work = { state: 'ready', dir: p.dir }; await r.send(c, 'run it', 'default'); assert.equal(seen[0].cwd, p.dir); const word = seen[0].env[NAME]; assert.match(word, /^[0-9a-f]{32}$/); const pid = await leave(p.dir, { [NAME]: word }, process.execPath, SERVE); pids.push(pid);
    await within(() => r.status(c.id) === 'idle'); await rest(300); await r.send(c, 'go on', 'default'); await within(() => r.status(c.id) === 'idle'); assert.ok(lives(pid)); assert.equal(seen.length, 1);   /* the chat goes on, and its server is still there */
    r.close(c.id); await r.send(c, 'again', 'default'); assert.equal(lives(pid), false); assert.equal(seen.length, 2); assert.notEqual(seen[1].env[NAME], word);
    /* a chat that ran no command ends without a look at the programs of this computer */
    const quiet = await leave(p.dir, { [NAME]: seen[1].env[NAME] }, process.execPath, SERVE); pids.push(quiet); r.close(c.id); await r.send(c, 'once more', 'default'); assert.equal(seen.length, 3); assert.ok(lives(quiet));
  } finally { r.closeAll(); await rest(300); pids.forEach(stop); p.away(); }
});
test('what npm and a script that broke off left running goes when BotMates is closed, not only when it is opened again', { skip }, async () => {
  /* As a real team did it: "npm run dev &" in a command that ended, and a test script that started the server and then failed */
  const J = JSON.stringify, p = place(), app = p.dir, note = path.join(p.root, 'pids'), pids = [], project = path.join(p.root, 'app'), from = n => J(new URL(`../server/${n}.js`, import.meta.url).href); fs.writeFileSync(path.join(app, 'package.json'), '{"name":"a","scripts":{"dev":"node server.js --dev"}}'); fs.writeFileSync(path.join(app, 'server.js'), `require('node:fs').appendFileSync(${J(note)},process.pid+' '+process.ppid+'\\n');setInterval(()=>{},1000)`);
  fs.writeFileSync(path.join(app, 'try.cjs'), `require('node:child_process').spawn('node',['server.js'],{cwd:${J(app)},stdio:'ignore'}).unref();setTimeout(()=>{throw new Error('broke off')},200)`); fs.mkdirSync(path.join(project, '.claude', 'agents'), { recursive: true }); fs.writeFileSync(path.join(project, '.claude/agents/frontend.md'), '---\nname: frontend\ndescription: x\n---\nWork.\n');
  /* a BotMates with a pretended Claude Code, which needs a moment to end like the real one */
  const botmates = path.join(p.root, 'botmates.mjs'); fs.writeFileSync(botmates, `import { spawn, spawnSync } from 'node:child_process'; import { Runner } from ${from('runner')}; import { Store } from ${from('store')}; import { versionOf, ownCommands } from ${from('access')}; import { endWell } from ${from('index')};
const store = new Store(${J(path.join(p.root, 'data'))}), pr = store.addProject(${J(project)}); pr.trust = [versionOf(ownCommands(pr.path))];
const runner = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt, options }) => { let over; const end = new Promise(f => { over = f; }), claude = spawn(process.execPath, ['-e', "process.on('SIGTERM',()=>setTimeout(()=>process.exit(),800));setInterval(()=>{},1000)"], { stdio: 'ignore' });
  return Object.assign((async function* () { for await (const _ of prompt) { spawnSync('/bin/sh', ['-c', 'npm run dev >/dev/null 2>&1 & node try.cjs; sleep 1'], { cwd: ${J(app)}, env: { ...process.env, ...options.env }, stdio: 'ignore' }); yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'x' } }] } }; yield { type: 'result', subtype: 'success' }; } await end; })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close: () => { claude.kill(); over(); }, pid: () => claude.pid }); } });
endWell({ runner, desk: {}, previews: { closeAll() {} }, updates: {} }); const c = store.newChat(pr.id, 'frontend'); c.work = { state: 'ready', dir: ${J(app)} }; await runner.send(c, 'go', 'default'); setInterval(() => { if (runner.status(c.id) === 'idle') console.log('idle'); }, 200);`);
  const b = spawn(process.execPath, [botmates], { stdio: ['ignore', 'pipe', 'inherit'] }), gone = new Promise(r => b.once('exit', r)); let said = ''; b.stdout.on('data', d => { said += d; });
  try {
    assert.ok(await within(() => said && fs.existsSync(note) && fs.readFileSync(note, 'utf8').trim().split('\n').length === 2, 20000)); const left = [...new Set(fs.readFileSync(note, 'utf8').trim().split(/\s+/).map(Number))].filter(n => n > 1 && lives(n)); pids.push(...left); assert.ok(left.length >= 2);
    const t = Date.now(); b.kill('SIGTERM'); b.kill('SIGINT'); assert.equal(await gone, 0); const took = Date.now() - t; assert.ok(took < 2900, 'sooner than the window gives up'); assert.ok(await within(() => left.every(n => !lives(n)), 500), 'all of them ended'); 
    /* On a busy computer the 2.5 seconds can be over before the note is gone. Then, and only then, it stays, and the next start ends the work. */
    const room = path.join(p.root, 'data', 'started'); if (fs.readdirSync(room).length) { assert.ok(took >= 2450, `the note stayed after ${took} ms, though there was time`); await new Leftovers(room).tidy(); } assert.deepEqual(fs.readdirSync(room), []);
  } finally { b.kill('SIGKILL'); pids.forEach(stop); p.away(); }
});
test('a program whose environment nobody can read is known by what it started, and only when it is younger than the chat up to the last one', async () => {
  const at = '/copy', w = (pid, ppid, more = {}) => ({ pid, ppid, began: 5000, args: 'x', marked: false, ...more }), places = async l => new Map(l.map(p => [p.pid, p.at || at])), go = async (...l) => (await chosen(l, { dirs: [at], since: 5000, temp: [], mac: true, places, exes: async () => new Map() })).map(p => p.pid).sort((a, b) => a - b);
  assert.deepEqual(await go(w(10, 1), w(11, 10), w(12, 11, { marked: true })), [10, 11, 12]);
  assert.deepEqual(await go(w(9, 1, { began: 1000 }), w(10, 9), w(12, 10, { marked: true })), [12], 'the first one was there before the chat, such as the owner\'s Terminal');
  assert.deepEqual(await go(w(10, 1, { at: '/elsewhere' }), w(12, 10, { marked: true })), [12], 'it works in another folder'); assert.deepEqual(await go(w(process.pid, 1), w(10, process.pid), w(12, 10, { marked: true })), [12], 'BotMates itself still holds it');
  assert.deepEqual(await go(w(10, 1), w(12, 10)), [], 'nobody has the word');
});
test('a server that was started with "&" is shown in a picture, because it has the word; one without it is not', { skip: process.platform !== 'darwin' && 'only a Mac can say whose server it is' }, async () => {
  const p = place(), a = new Leftovers(p.room).begin(p.dir), pids = [], port = 20000 + Math.floor(Math.random() * 20000), on = n => ['-e', `require('node:net').createServer().listen(${n},'127.0.0.1')`];
  try {
    pids.push(await leave(p.dir, a.env, process.execPath, on(port)), await leave(p.dir, {}, process.execPath, [...on(port + 1), `${NAME}=${a.env[NAME]}`])); let r; for (let i = 0; !r && i < 50; i++) { await rest(100); r = await listener(port, process.pid, a.env).catch(() => null); }
    assert.equal(r?.host, '127.0.0.1'); await assert.rejects(listener(port, process.pid), /not started by this task/); await assert.rejects(listener(port, process.pid, { [NAME]: '0'.repeat(32) }), /not started by this task/); await assert.rejects(listener(port + 1, process.pid, a.env), /not started by this task/, 'the word among the arguments is no proof');
  } finally { pids.forEach(stop); p.away(); }
});
