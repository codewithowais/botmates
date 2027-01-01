/* Screen, mouse and keyboard on Windows. The last test uses the real ones, in a window of its own; it runs on Windows only. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { Hand, keysOf, stepOf } from '../server/winhand.js';
import { windows, mac } from '../server/computer.js';

test('keys and steps are read the same way as on a Mac', () => {
  assert.deepEqual([keysOf('ctrl+s'), keysOf('cmd+shift+p'), keysOf('Return'), keysOf('win'), keysOf('alt+f4')], [[17, 83], [17, 16, 80], [13], [91], [18, 115]]);
  for (const k of ['', 'ctrl+', 'nope', 'a+b', 'ctrl+constructor', '__proto__']) assert.throws(() => keysOf(k), /Unknown key/, k);
  assert.deepEqual([stepOf(['click', 5, '6', 'double']), stepOf(['type'], 'a"; rm'), stepOf(['drag', 1, 2, 3, 4])], [['click', 5, 6, false, 2], ['type', 'a"; rm'], ['drag', 1, 2, 3, 4]]);
  assert.throws(() => stepOf(['click', 5]), /number is missing/); assert.throws(() => stepOf(['format']), /Unknown action/);
});
test('steps go in as data, answers find their question, and a stopped program is said and started again', async () => {
  const made = []; const h = new Hand({ start: (f, args, o) => { const p = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), args, env: o.env, kill() {}, got: '' }); p.stdin.on('data', d => { p.got += d; }); made.push(p); return p; } });
  const a = h.run(['type'], 'انڈے" $(calc)\n'), b = h.run(['check']); await new Promise(r => setTimeout(r, 20)); const p = made[0], l = p.got.trim().split('\n'); assert.equal(l.length, 2); assert.match(p.got, /^[\x20-\x7e\n]*$/); assert.equal(JSON.parse(l[0]).a[0], 'انڈے" $(calc)\n'); assert.ok(!p.args.join(' ').includes('calc'));
  p.stdout.write('{"id":2,"see":true}\r\n{"id":1,"er'); p.stdout.write('ror":"A password field is active."}\r\n'); assert.equal((await b).see, true); await assert.rejects(a, /password field/);
  const c = h.run(['check']); p.stderr.write('blocked'); await new Promise(r => setTimeout(r, 20)); p.emit('exit', 1); await assert.rejects(c, /stopped. blocked/); const d = h.run(['check']); assert.equal(made.length, 2); await new Promise(r => setTimeout(r, 20)); made[1].stdout.write('{"id":4}\n'); await d; const over = h.close(); made[1].emit('exit', 0); await over;
});
test('the real mouse, keyboard and screen of Windows', { skip: process.platform !== 'win32' && 'needs Windows', timeout: 200000 }, async t => {
  t.after(() => windows.close());
  const s = await windows.access(); console.log('screen', JSON.stringify(s)); assert.ok(s.see && s.width > 300 && s.height > 200, JSON.stringify(s));
  const p = await windows.look(), b = Buffer.from(p.data, 'base64'); assert.deepEqual([b[0], b[1]], [0xff, 0xd8]); assert.ok(b.length > 2000, String(b.length));
  /* a window of the system may come to the front meanwhile: then it is right to stop, and it is tried again. Every other reason counts at once. */
  let r; for (let n = 1; n <= 3; n++) { r = await windows.practice(); if (r.ok || !/^Another window came to the front/.test(r.why)) break; console.log(`try ${n}: ${r.why}`); await new Promise(f => setTimeout(f, 2000)); }
  assert.deepEqual(r, { ok: true, why: '' }); await assert.rejects(windows.open('no such app at all'), /Start menu/); await assert.rejects(windows.run(['click', 99999, 5]), /outside/);
  const from = Date.now(); await windows.access(); assert.ok(Date.now() - from < 1500, 'a step takes no new start');
});
test('trying the mouse and keyboard waits for its window, also when that comes late', async () => {
  let front = 1, text = '', end, ready = false; const did = [], started = Date.now() + 1200;
  const run = async ([verb], input) => {
    if (!ready) { ready = true; await new Promise(r => setTimeout(r, started - Date.now())); }   /* the tool starts with its first step */
    if (verb === 'check') return { see: true, control: true, width: 1000, height: 800, front, x: 5, y: 5, app: '' };
    if (verb === 'practice') { setTimeout(() => { front = 2; }, 2000); return new Promise(ok => { end = ok; }); }
    did.push(`${verb} ${front}`); if (verb === 'type') text = input; if (verb === 'click' && text) end({ saved: text }); return {};
  };
  assert.deepEqual(await { ...mac, run }.practice(), { ok: true, why: '' }); assert.deepEqual(did, ['click 2', 'type 2', 'click 2']);
});
