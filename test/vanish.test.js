/* Git tidies up by itself for a moment after a commit. A task that starts just then must not fail because a file of that was gone again (server/tasks.js). */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { gatherAll } from '../server/tasks.js';

test('a passing file of Git may vanish while a task gets its copy, an object may not', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), from = path.join(dir, 'objects'), to = path.join(dir, 'copy'), list = fs.promises.readdir; t.after(() => { fs.promises.readdir = list; fs.rmSync(dir, { recursive: true, force: true }); });
  const go = async gone => { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(from, { recursive: true }); for (const n of ['stays', gone]) fs.writeFileSync(path.join(from, n), n); fs.promises.readdir = async (...a) => { const all = await list(...a); fs.rmSync(path.join(from, gone), { force: true }); return all; }; await gatherAll(from, to, [], null); return fs.readdirSync(to); };
  for (const n of ['maintenance.lock', 'tmp_obj_a1b2c3']) assert.deepEqual(await go(n), ['stays']);
  await assert.rejects(go('0123456789abcdef'), { code: 'ENOENT' });
  /* and when one fails, nothing is written any more: Windows could not remove the half copy */
  const copy = fs.promises.copyFile; let open = 0; t.after(() => { fs.promises.copyFile = copy; }); fs.promises.copyFile = async (a, b, m) => { open++; try { if (a.endsWith('stays')) await new Promise(r => setTimeout(r, 60)); return await copy(a, b, m); } finally { open--; } };
  const link = fs.promises.link; t.after(() => { fs.promises.link = link; }); fs.promises.link = async () => { throw new Error('another disk'); };
  await assert.rejects(go('0123456789abcdef'), { code: 'ENOENT' }); assert.equal(open, 0);
});
