/* Work inside a task's own copy, and what the owner is told about the test. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Store } from '../server/store.js'; import { Runner, askClaudeCode } from '../server/runner.js'; import { wallsFor, ownCopy, wallsHold, insideWalls, knowsWalls } from '../server/walls.js'; import { kit } from '../server/kit.js';
import { progress, triedOf } from '../server/progress.js'; import { gaps, proud, makeUp } from '../web/board.js'; import { kindsOf } from '../server/plain.js'; import { toolDetail, askTitle } from '../server/messages.js'; import { rulesFor } from '../server/standards.js';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-'))), until = async (f, n = 1000) => { for (let i = 0; i < n; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } throw new Error('timed out'); };
const write = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); };

test('in its own copy a team works without questions, and only there', async () => {
  const d = temp(), store = new Store(path.join(d, 'data')); fs.mkdirSync(path.join(d, 'app')); const copy = path.join(d, 'copy', 'app'); fs.mkdirSync(copy, { recursive: true }); const p = store.addProject(path.join(d, 'app')), seen = [], modes = [];
  const r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt, options }) => { seen.push({ ...options, settings: typeof options.settings === 'string' ? JSON.parse(fs.readFileSync(options.settings, 'utf8')) : options.settings }); return Object.assign((async function* () { for await (const _ of prompt) { yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; yield { type: 'result', subtype: 'success', usage: {} }; } })(), { interrupt: async () => {}, setPermissionMode: async m => { modes.push(m); }, close() {} }); } });
  const go = async (extra, mode = 'default') => { const c = store.newChat(p.id, null, extra); await r.send(c, 'go', mode); await until(() => r.status(c.id) === 'idle'); return [c, seen.at(-1)]; }, work = more => ({ work: { state: 'ready', dir: copy, ...more } });
  const [c, own] = await go(work()); assert.equal(own.permissionMode, 'acceptEdits'); assert.equal(own.settings.sandbox.autoAllowBashIfSandboxed, true); assert.equal(r.live.get(c.id).mode, 'default');
  assert.deepEqual(own.settings.sandbox.filesystem.denyRead, [path.join(d, 'data')]); assert.ok(own.settings.sandbox.filesystem.allowRead.includes(path.join(d, 'data', 'proof'))); for (const f of own.settings.sandbox.filesystem.allowRead) assert.doesNotMatch(f, /data$|key|json/);
  await r.setMode(c, 'plan'); await r.setMode(c, 'default'); assert.deepEqual(modes, ['plan', 'acceptEdits']);
  /* the project itself, and work that began with the words of a stranger, ask as before */
  for (const x of [{}, work({ issue: { number: 1, repo: 'a/b' } }), { ...work(), outside: 'Issue 1' }]) { const [, o] = await go(x); assert.equal(o.permissionMode, 'default'); assert.equal(o.settings.sandbox, undefined); }
  assert.equal((await go(work(), 'plan'))[1].permissionMode, 'plan'); r.closeAll();
});
test('what the owner or the project says about the sandbox stays, and unreadable settings loosen nothing', () => {
  const d = temp(), home = path.join(d, 'home'), copy = path.join(d, 'copy'), data = path.join(d, 'data'), set = o => write(path.join(home, 'settings.json'), o), box = () => wallsFor(copy, data, home); fs.mkdirSync(home); fs.mkdirSync(copy);
  assert.ok(box().enabled); set({ sandbox: { enabled: true } }); assert.ok(box());
  for (const o of [{ sandbox: { enabled: false } }, { sandbox: { autoAllowBashIfSandboxed: false } }, { sandbox: { filesystem: { disabled: true } } }, { sandbox: 1 }, '{']) { set(o); assert.equal(box(), null, JSON.stringify(o)); }
  set({}); write(path.join(copy, '.claude', 'settings.json'), { sandbox: { enabled: false } }); assert.equal(box(), null); assert.equal(ownCopy({}), false);
});
test('a command that Claude Code cannot take apart passes only where the walls stand for certain', () => {
  const d = temp(), home = path.join(d, 'home'), copy = path.join(d, 'copy'), at = { mac: true, home, office: path.join(d, 'office') }, set = o => write(path.join(home, 'settings.json'), o); fs.mkdirSync(home); fs.mkdirSync(copy);
  assert.equal(wallsHold(copy, at), true); set({ permissions: { allow: ['Read'] }, sandbox: { enabled: true } }); assert.equal(wallsHold(copy, at), true); assert.equal(wallsHold(copy, { ...at, mac: false }), false);
  for (const o of [{ permissions: { deny: ['Bash(git push:*)'] } }, { permissions: { ask: ['Bash(rm:*)'] } }, { sandbox: { excludedCommands: ['docker'] } }, '{']) { set(o); assert.equal(wallsHold(copy, at), false, JSON.stringify(o)); }
  set({}); write(path.join(at.office, 'managed-settings.json'), {}); assert.equal(wallsHold(copy, at), false);
  for (const [v, ok] of [['2.1.358', true], ['2.1.400', true], ['2.2.0', true], ['3.0.0', true], ['2.1.357', false], ['2.0.900', false], ['1.9.999', false], ['', false], [undefined, false]]) assert.equal(knowsWalls(v), ok, v);
  assert.equal(ownCopy({ work: {}, strange: true }), false); assert.equal(ownCopy({ work: {} }), true);
  assert.equal(insideWalls('Bash', { command: 'x' }), true); assert.equal(insideWalls('Bash', { command: 'x', dangerouslyDisableSandbox: false }), true); for (const v of ['false', 0, null, undefined, 'true']) assert.equal(insideWalls('Bash', { command: 'x', dangerouslyDisableSandbox: v }), false); for (const [n, i] of [['Bash', { command: 'x', dangerouslyDisableSandbox: true }], ['Bash', { command: 'x', odd: 1 }], ['Monitor', { command: 'x' }], ['Write', { command: 'x' }], ['Bash', {}]]) assert.equal(insideWalls(n, i), false);
});
test('"tested" is only said when something was tested', () => {
  for (const [t, is] of [['fine\nTESTED: yes', ''], ['x\n**TESTED: no**', 'none'], ['- `TESTED: partly`', 'part'], ['TESTED: no\nlater\nTESTED: yes', ''], ['No tests ran, the command was refused.', 'none'], ['BLOCKED: no browser', 'none'], ['PASS. Safari was not tested by me.', ''], ['', '']]) assert.equal(triedOf(t), is, t);
  const items = last => [{ kind: 'user', text: 'x' }, ...['engineer', 'reviewer'].map(who => ({ kind: 'tool', who, status: 'done' })), { kind: 'tool', who: 'qa', status: 'done', result: last }], card = last => ({ state: 'ready', files: 1, steps: progress(items(last)) });
  const no = card('TESTED: no'), part = card('TESTED: partly'), yes = card('TESTED: yes');
  assert.equal(proud(no), 'Built and reviewed. Not tested'); assert.equal(gaps(no), 'Not tested'); assert.equal(makeUp(no).words, 'Test it now');
  assert.equal(proud(part), 'Built and reviewed. Only partly tested'); assert.match(makeUp(part).text, /^A part of this task was not tested\. Have QA/); assert.equal(proud(yes), 'Built, reviewed and tested'); assert.equal(makeUp(yes), null);
  /* the second round of the same tester counts, not the first */
  assert.equal(progress([...items('TESTED: no'), { kind: 'tool', who: 'qa', status: 'done', result: 'TESTED: yes' }])[4].tried, undefined); assert.match(rulesFor('qa', '/p'), /TESTED: partly/);
});
test('a slip says things in words: no code for the protection, and commands with quiet errors are understood', () => {
  const d = temp(); write(path.join(d, 'a.js'), ''); const at = { dir: d, cwd: d };
  assert.equal(toolDetail('Bash', { command: 'ls', description: 'Look', dangerouslyDisableSandbox: true }), 'ls'); assert.match(toolDetail('Bash', { command: 'ls', odd: 1 }), /odd/); assert.equal(askTitle('SandboxNetworkAccess', { host: 'registry.npmjs.org' }), 'Connect to registry.npmjs.org?');
  assert.deepEqual(kindsOf('Bash', { command: 'cat a.js 2>/dev/null' }, at), ['look']); assert.deepEqual(kindsOf('Bash', { command: 'echo "---"; node a.js 2>&1' }, at), ['code']); assert.deepEqual(kindsOf('SandboxNetworkAccess', { host: 'x' }, at), ['net']);
  for (const c of ['cat a.js 2>/dev/nullx', 'cat a.js 2>b', '2>/dev/null rm a.js', 'echo $(rm a.js)', 'echo hi > a.js']) assert.equal(kindsOf('Bash', { command: c }, at), null, c);
});
test('Claude Code does not outlive BotMates, and its last words are kept', { skip: process.platform === 'win32' && 'needs a Unix shell' }, async () => {
  const { spawn } = await import('node:child_process'), d = temp(), fake = path.join(d, 'claude'), pid = path.join(d, 'pid'); await kit();
  /* it does not listen when it is asked to end, like a program in the middle of a request; and it ends BotMates in its very first moment, when a watcher that comes later would be too late */
  fs.writeFileSync(fake, `#!/bin/sh\ntrap '' TERM\necho $$ > '${pid}'\nkill -KILL $PPID\nwhile :; do sleep 0.2; done\n`, { mode: 0o755 });
  const code = `const { kit } = await import(${JSON.stringify(new URL('../server/kit.js', import.meta.url).href)}), { askClaudeCode } = await import(${JSON.stringify(new URL('../server/runner.js', import.meta.url).href)}); await kit(); const q = askClaudeCode({ prompt: (async function* () { await new Promise(() => {}); })(), options: { pathToClaudeCodeExecutable: ${JSON.stringify(fake)}, cwd: ${JSON.stringify(d)} } }); (async () => { for await (const _ of q); })().catch(() => {}); setInterval(() => {}, 1000);`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'ignore', 'inherit'] }); await until(() => fs.existsSync(pid) && fs.readFileSync(pid, 'utf8').trim()); const n = Number(fs.readFileSync(pid, 'utf8')), alive = () => { try { process.kill(n, 0); return true; } catch { return false; } };
  await until(() => p.signalCode === 'SIGKILL'); await until(() => !alive());
  fs.writeFileSync(fake, '#!/bin/sh\necho "the reason" >&2\nexit 3\n', { mode: 0o755 }); const q = askClaudeCode({ prompt: (async function* () { await new Promise(() => {}); })(), options: { pathToClaudeCodeExecutable: fake, cwd: d } });
  await assert.rejects((async () => { for await (const _ of q); })(), /code 3/); await until(() => q.tail() === 'the reason');
});
