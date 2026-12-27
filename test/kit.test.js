/* Claude's agent kit comes when it is needed. A new version still proves at its first start that the kit can be read, or the helper of the update brings the old one back. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync, spawn } from 'node:child_process'; import { once } from 'node:events'; import { fileURLToPath } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), KIT = '@anthropic-ai/claude-agent-sdk', temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-kit-')));

test('the server is there without the agent kit, which comes with the first question', () => {
  const code = `import module from 'node:module'; const seen = []; module.registerHooks({ resolve: (n, c, next) => { seen.push(n); return next(n, c); } }); await import('./server/index.js'); const before = seen.filter(n => n === '${KIT}' || n === 'zod').length; const { kit } = await import('./server/kit.js'), a = await kit(), k = await import('./server/kit.js'); console.log(JSON.stringify([before, typeof a.query, typeof k.sdk.query, typeof k.z.object])); process.exit();`;
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })), [0, 'function', 'function', 'function']);
});
test('a new version with a broken kit says so; one that was open before starts without reading it', { skip: process.platform === 'win32' && 'needs a Unix shell' }, async () => {
  const dir = temp(), lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')), at = path.join(dir, 'kit', lock.packages[`node_modules/${KIT}`].version, 'node_modules', KIT), started = path.join(dir, 'data', 'updates', 'started'), bin = path.join(dir, 'bin');
  fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'package.json'), JSON.stringify({ name: KIT, type: 'module', exports: './sdk.mjs' })); fs.writeFileSync(path.join(at, 'sdk.mjs'), 'throw new Error("broken");'); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  fs.mkdirSync(path.join(dir, 'data', 'updates'), { recursive: true }); fs.writeFileSync(path.join(dir, 'data', 'updates', 'state.json'), '{"off":true}');
  const start = async () => {
    const p = spawn(process.execPath, [path.join(root, 'server', 'boot.js')], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: dir, SHELL: '/bin/sh', TMPDIR: os.tmpdir(), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), BOTMATES_DATA: path.join(dir, 'data'), BOTMATES_COPIES: path.join(dir, 'copies'), BOTMATES_KIT: path.join(dir, 'kit'), BOTMATES_PACKED: '1', PORT: '0' }, stdio: 'ignore' }), over = once(p, 'exit');
    /* what stood there before counts only once this start has written "begun" over it */
    let word = '', begun = false; for (const end = Date.now() + 20000; Date.now() < end && !(begun && /open|failed/.test(word));) { word = fs.readFileSync(started, 'utf8').trim(); if (word === `${lock.version} begun`) begun = true; if (p.exitCode !== null) { word = fs.readFileSync(started, 'utf8').trim(); break; } await new Promise(r => setTimeout(r, 2)); }
    if (p.exitCode === null) p.kill(); await over; return word;
  };
  try {
    fs.writeFileSync(started, '0.0.1 open\n'); assert.equal(await start(), `${lock.version} failed`, 'after an update'); fs.writeFileSync(started, `${lock.version} open\n`);
    assert.equal(await start(), `${lock.version} open`, 'known to be good');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
