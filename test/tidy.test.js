/* The suite ends by itself, also when a test fails in the middle. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';

test('every test file closes what it opened', () => { for (const f of fs.readdirSync(import.meta.dirname).filter(f => f.endsWith('.test.js'))) assert.match(fs.readFileSync(path.join(import.meta.dirname, f), 'utf8'), /import '\.\/tidy\.mjs';/, f); });
test('a test that fails with a server and a program open does not keep its file running', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-tidy-')), 'open.mjs'), { NODE_TEST_CONTEXT, ...env } = process.env;
  fs.writeFileSync(file, `import ${JSON.stringify(new URL('./tidy.mjs', import.meta.url).href)}; import test from 'node:test'; import http from 'node:http'; import { spawn } from 'node:child_process';
    test('breaks', async () => { await new Promise(r => http.createServer().listen(0, '127.0.0.1', r)); spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']); throw new Error('in the middle'); });`);
  const r = spawnSync(process.execPath, [file], { env, encoding: 'utf8', timeout: 14000 }); assert.equal(r.error, undefined); assert.equal(r.status, 1); assert.match(r.stdout, /in the middle/); assert.doesNotMatch(r.stderr, /left open/);
});
