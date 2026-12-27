/* What stays open, and how much a model can hold. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Store } from '../server/store.js'; import { Runner, warm } from '../server/runner.js'; import { Connections, KINDS } from '../server/connections.js';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-'))), until = async f => { for (let i = 0; i < 1000; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };

test('only a few resting chats keep their program, the last used ones; work in the background is never cut off', async () => {
  assert.deepEqual([8e9, 17e9, 32e9].map(warm), [1, 2, 4]);
  const d = temp(), store = new Store(path.join(d, 'data')); fs.mkdirSync(path.join(d, 'app')); const p = store.addProject(path.join(d, 'app')), closed = new Set();
  const r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt }) => { let name = ''; return Object.assign((async function* () { for await (const m of prompt) { name = m.message.content; yield { type: 'system', subtype: 'init', session_id: name }; if (name === 'server') yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm start', run_in_background: true } }] } }; yield { type: 'result', subtype: 'success', usage: {} }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() { closed.add(name); } }); } });
  r.warm = 2; const chats = {}; for (const n of ['server', 'one', 'two', 'three', 'four']) { const c = chats[n] = store.newChat(p.id, ''); await r.send(c, n, 'default'); await until(() => r.live.get(c.id)?.rested || !r.live.has(c.id)); await new Promise(f => setTimeout(f, 3)); }
  assert.deepEqual([...closed], ['one', 'two']); assert.ok(r.live.has(chats.server.id) && r.live.has(chats.three.id) && r.live.has(chats.four.id));
  await r.send(chats.one, 'again', 'default'); await until(() => closed.has('three')); assert.ok(r.live.has(chats.one.id)); r.closeAll();
});
test('each model gets the memory it really has, and a service without a key gets none', async () => {
  const asked = [], c = new Connections(temp(), async (u, o) => { asked.push([u, o.headers.Authorization]); return new Response(JSON.stringify({ data: [{ id: 'small:free', context_length: 32768 }, { id: 'big', context_length: 1048576 }, { id: 'plain' }] })); });
  const got = await c.models({ kind: 'kilo' }); assert.deepEqual(got.sizes, { 'small:free': 32768, big: 1048576 }); assert.deepEqual(asked, [['https://api.kilo.ai/api/gateway/models', undefined]]);
  const { id } = c.add({ kind: 'kilo', models: ['small:free', 'big', 'plain'] }), room = m => { const e = c.resolve(`c:${id}:${m}`, true).env; return [e.CLAUDE_CODE_MAX_CONTEXT_TOKENS, e.CLAUDE_CODE_AUTO_COMPACT_WINDOW, e.CLAUDE_CODE_MAX_OUTPUT_TOKENS]; }; assert.deepEqual(['small:free', 'big', 'plain'].map(room), [['32768', '32768', '4096'], ['1048576', '200000', undefined], ['128000', '128000', undefined]]); assert.equal(await c.refresh(), false); await c.bridge.close?.();
});
test('free models of OpenCode are not offered: they may only be used inside its own program', async () => {
  const c = new Connections(temp(), async () => new Response(JSON.stringify({ data: [{ id: 'big-pickle' }, { id: 'iceman-free' }, { id: 'claude-sonnet-5-6' }] }))); assert.deepEqual((await c.models({ kind: 'opencode', key: 'k' })).models, ['claude-sonnet-5-6']);
  assert.throws(() => c.draft({ kind: 'opencode' }), /API key/); assert.throws(() => c.draft({ kind: 'commandcode' }), /API key/); assert.ok(KINDS.kilo.open);
});
test('what BotMates started ends with it, also after a crash, and the guard goes when the program ends by itself', { skip: process.platform === 'win32' && 'needs a Unix shell' }, async () => {
  const { spawn, execFileSync } = await import('node:child_process'), tag = `guard-${process.pid}-${Date.now()}`, at = new URL('../server/platform.js', import.meta.url).href, run = what => { try { return execFileSync('/bin/ps', ['-axo', 'args=']).toString().split('\n').filter(l => l.includes(what)); } catch { return []; } };
  const code = `const { guard } = await import(${JSON.stringify(at)}), { spawn } = await import('node:child_process'); const c = guard(spawn('/bin/sh', ['-c', 'sleep 60 & wait', process.argv[1]], { detached: true, stdio: 'ignore' }), true); console.log(c.pid); setInterval(() => {}, 1000);`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code, tag], { stdio: ['ignore', 'pipe', 'inherit'] }); const pid = Number(String(await new Promise(r => p.stdout.once('data', r)))); const alive = () => { try { process.kill(-pid, 0); return true; } catch { return false; } };
  assert.ok(alive()); p.kill('SIGKILL'); await until(() => !alive());
  const { guard } = await import('../server/platform.js'), short = guard(spawn('/bin/sh', ['-c', 'sleep 0.3'], { stdio: 'ignore' })), own = `botmates-guard ${short.pid}`; await until(() => run(own).length); await new Promise(r => short.once('close', r)); await until(() => !run(own).length);
});
