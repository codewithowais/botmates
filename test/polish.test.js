/* Quicker tasks, lessons in the backup, and notices that stay in their chat. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-polish-')));
const until = async f => { for (let i = 0; i < 1600; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };

test('the objects of a project come over in one step, without links, pipes and what the project borrows', { skip: WIN && 'links and pipes need rights there' }, async () => {
  const { gatherAll } = await import('../server/tasks.js'), { cloneWhole } = await import('../server/platform.js'), dir = temp(), from = path.join(dir, 'objects'), secret = path.join(dir, 'secret'); fs.mkdirSync(path.join(from, 'ab'), { recursive: true }); fs.mkdirSync(path.join(from, 'info')); fs.mkdirSync(secret); fs.writeFileSync(path.join(secret, 'key'), 'SECRET');
  const plant = () => { fs.writeFileSync(path.join(from, 'ab', 'one'), 'one'); fs.writeFileSync(path.join(from, 'info', 'alternates'), secret); fs.symlinkSync(path.join(secret, 'key'), path.join(from, 'ab', 'two')); fs.symlinkSync(secret, path.join(from, 'cd')); execFileSync('mkfifo', [path.join(from, 'ab', 'pipe')]); fs.chmodSync(path.join(from, 'ab'), 0o555); }; plant();
  let whole = 0; const all = d => fs.readdirSync(d, { recursive: true }).map(String).sort(), clone = async (...a) => { const r = await cloneWhole(...a); whole += r; return r; };
  /* a stand-in copies as the disk does, everything as it is; the second one cannot; the third breaks off in the middle */
  const ways = { copies: async (a, b) => { execFileSync('cp', ['-RP', a, b]); return true; }, cannot: async () => false, breaks: async (a, b) => { fs.mkdirSync(b); fs.writeFileSync(path.join(b, 'half'), ''); throw new Error('no'); }, ...(MAC ? { clone } : {}) };
  for (const [name, way] of Object.entries(ways)) {
    const room = path.join(dir, name), to = path.join(room, 'objects'); fs.mkdirSync(path.join(to, 'pack'), { recursive: true }); await gatherAll(from, to, ['info'], way);
    assert.deepEqual(all(to).filter(f => f !== 'pack'), ['ab', path.join('ab', 'one')], name); assert.deepEqual(fs.readdirSync(room), ['objects'], name); assert.ok(fs.statSync(path.join(to, 'ab')).mode & 0o200, name); fs.writeFileSync(path.join(to, 'ab', 'new'), 'x');
  }
  if (MAC) assert.equal(whole, 1); assert.deepEqual(fs.readdirSync(from).sort(), ['ab', 'cd', 'info']); assert.deepEqual(fs.readdirSync(path.join(from, 'ab')).sort(), ['one', 'pipe', 'two']); assert.equal(fs.readFileSync(path.join(secret, 'key'), 'utf8'), 'SECRET');
  /* a folder that is a link brings nothing */
  fs.symlinkSync(secret, path.join(dir, 'link')); await gatherAll(path.join(dir, 'link'), path.join(dir, 'none')); assert.ok(!fs.existsSync(path.join(dir, 'none'))); fs.chmodSync(path.join(from, 'ab'), 0o755);
});
