/* The suite ends by itself, also when a test fails in the middle. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process';

test('every test file closes what it opened, and its temporary files are kept apart before anything else is loaded', () => { for (const f of fs.readdirSync(import.meta.dirname).filter(f => f.endsWith('.test.js'))) assert.match(fs.readFileSync(path.join(import.meta.dirname, f), 'utf8'), /^(?!import)(?:(?!\nimport)[^])*\nimport '\.\/tidy\.mjs';|^import '\.\/tidy\.mjs';/, f); });
test('a test that fails with a server and a program open does not keep its file running', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-tidy-')), 'open.mjs'), { NODE_TEST_CONTEXT, ...env } = process.env;
  fs.writeFileSync(file, `import ${JSON.stringify(new URL('./tidy.mjs', import.meta.url).href)}; import test from 'node:test'; import http from 'node:http'; import { spawn } from 'node:child_process';
    test('breaks', async () => { await new Promise(r => http.createServer().listen(0, '127.0.0.1', r)); spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']); throw new Error('in the middle'); });`);
  const r = spawnSync(process.execPath, [file], { env, encoding: 'utf8', timeout: 14000 }); assert.equal(r.error, undefined); assert.equal(r.status, 1); assert.match(r.stdout, /in the middle/); assert.doesNotMatch(r.stderr, /left open/);
});
/* a run of its own, with a folder of its own for temporary files */
const WINDOWS = process.platform === 'win32', run = (dir, body) => { const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-tidy-')), 'left.mjs'), { NODE_TEST_CONTEXT, ...env } = process.env; for (const n of ['TMPDIR', 'TEMP', 'TMP', 'MAC_CHROMIUM_TMPDIR']) env[n] = dir;
  fs.writeFileSync(file, `import ${JSON.stringify(new URL('./tidy.mjs', import.meta.url).href)}; import test from 'node:test'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
    const make = n => { const d = fs.mkdtempSync(path.join(os.tmpdir(), n)); fs.mkdirSync(path.join(d, 'in')); fs.writeFileSync(path.join(d, 'in', 'a'), 'x'); return d; }; ${body}`); return [process.execPath, [file], { env }]; };
test('a test file leaves nothing among the temporary files, also when a test fails or takes the right to open a folder away', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-tidy-')), [cmd, args, o] = run(dir, `test('fails', () => { make('one-'); const d = make('two-'); fs.chmodSync(path.join(d, 'in'), 0); console.log('made ' + (fs.readdirSync(os.tmpdir()).length === 2)); throw new Error('in the middle'); });`);
  const r = spawnSync(cmd, args, { ...o, encoding: 'utf8', timeout: 20000 }); assert.equal(r.status, 1, r.stderr); assert.match(r.stdout, /made true/); assert.deepEqual(fs.readdirSync(dir), []);
});
test('one that is killed leaves nothing either; on Windows the next one takes it away', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-tidy-')), [cmd, args, o] = run(dir, `make('one-'); console.log('made'); setInterval(() => {}, 1000);`), c = spawn(cmd, args, { ...o, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => c.stdout.once('data', r)); assert.equal(fs.readdirSync(dir).length, 1);
  const over = new Promise(r => c.once('exit', r)); c.kill('SIGKILL'); await over; if (WINDOWS) spawnSync(...run(dir, '')); for (const end = Date.now() + 20000; fs.readdirSync(dir).length && Date.now() < end;) await new Promise(r => setTimeout(r, 100)); assert.deepEqual(fs.readdirSync(dir), []);
});
