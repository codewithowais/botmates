import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lightOptions, brief, UNUSED, named, workers, ownThings } from '../server/light.js';

test('a light start switches off plugins and nothing else', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), home = path.join(d, 'home'), dir = path.join(d, 'p'), file = path.join(d, 'light.json'), put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); }, go = () => { const o = lightOptions(dir, ['own'], file, home); return { ...o, settings: o.settings && JSON.parse(fs.readFileSync(o.settings, 'utf8')) }; };
  assert.deepEqual(go(), { skills: ['own'], settings: undefined }); assert.deepEqual(lightOptions(dir, ['a-b_1', 'x),Bash(*', 'a b', '-x', '', 'all\n', 'a'.repeat(80)], file, home).skills, ['a-b_1']); put(path.join(home, 'settings.json'), { permissions: { deny: ['Read(/x)'] }, env: { KEY: 'secret' }, enabledPlugins: { big: true, off: false, both: true } }); put(path.join(dir, '.claude/settings.json'), { enabledPlugins: { both: true } });
  assert.deepEqual(go(), { skills: ['own'], settings: { ...brief(home), enabledPlugins: { big: false } } }); if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600); for (const bad of ['{ broken', '[]', 'null']) { put(path.join(home, 'settings.json'), bad); assert.equal(go().settings, undefined); }
});

test('every chat starts short, and what the owner chose stays', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), { Store } = await import('../server/store.js'), { Runner } = await import('../server/runner.js');
  assert.deepEqual(Object.keys(brief(d)), ['skillListingBudgetFraction', 'bashOutputMaxChars']); fs.writeFileSync(path.join(d, 'settings.json'), '{"bashOutputMaxChars":90000}'); assert.deepEqual(Object.keys(brief(d)), ['skillListingBudgetFraction']);
  for (const needed of ['Bash', 'Read', 'Edit', 'Write', 'Agent', 'Task', 'Skill', 'ToolSearch', 'WebSearch', 'TaskStop']) assert.ok(!UNUSED.includes(needed), needed);
  fs.mkdirSync(path.join(d, 'p')); const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'p')), seen = []; store.data.light = false; const r = new Runner(store, () => {}, { query: o => { seen.push(o.options); return (async function* () {})(); } });
  await r.start(store.newChat(p.id, null), 'default'); r.closeAll(); assert.ok(UNUSED.every(t => seen[0].disallowedTools.includes(t))); assert.ok(!seen[0].disallowedTools.includes('Bash')); assert.deepEqual(seen[0].settings, brief());
});

test('what was left out can be made up for with one press', async () => {
  const { makeUp } = await import('../web/board.js'), s = (r, q) => ({ state: 'ready', files: 2, steps: [null, null, { state: 'done' }, r && { state: 'done' }, q && { state: 'done' }] });
  assert.equal(makeUp(s(true, true)), null); assert.equal(makeUp(s(false, true)).words, 'Review it now'); assert.equal(makeUp(s(true, false)).words, 'Test it now'); assert.match(makeUp(s(false, false)).text, /did not write them.*Then have QA/s); assert.equal(makeUp({ ...s(false, true), files: 0 }), null); assert.equal(makeUp({ ...s(false, true), state: 'working' }), null);
});

test('the runner starts light unless the owner switched it off', async () => {
  const { Store } = await import('../server/store.js'), { Runner } = await import('../server/runner.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')); fs.mkdirSync(path.join(d, 'app/.claude/skills/own'), { recursive: true }); fs.writeFileSync(path.join(d, 'app/.claude/skills/own/SKILL.md'), '---\nname: own\ndescription: x\n---\n');
  const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'app')), seen = []; const q = ({ options }) => { seen.push(options); return Object.assign((async function* () {})(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); };
  const { versionOf, ownCommands } = await import('../server/access.js'); p.trust = [versionOf(ownCommands(p.path))];
  for (const light of [false, true, undefined]) { seen.length = 0; store.data.light = light; const r = new Runner(store, () => {}, { query: q, elsewhere: () => null }), c = store.newChat(p.id, null); await r.send(c, 'hi', 'default'); r.closeAll?.(); assert.ok(seen.length); for (const o of seen) assert.deepEqual(o.skills, light !== false ? ['own'] : undefined); }
});

test('on a Mac with an Apple chip a git made for Intel gives way, but only to one that works', { skip: process.platform === 'win32' }, async () => {
  const { quickGit, intelOnly } = await import('../server/platform.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), put = (n, cpu) => { const b = Buffer.alloc(16); b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(cpu, 4); fs.writeFileSync(path.join(d, n), b, { mode: 0o755 }); return path.join(d, n); };
  const intel = put('intel', 0x01000007), apple = put('apple', 0x0100000c), yes = () => true; assert.ok(intelOnly(intel) && !intelOnly(apple) && !intelOnly(path.join(d, 'none')));
  assert.equal(quickGit({ arch: 'arm64', usual: intel, other: apple, check: yes }), apple);
  for (const o of [{ arch: 'x64' }, { usual: apple }, { other: intel }, { other: path.join(d, 'none') }, { check: () => false }, { check: undefined }]) assert.equal(quickGit({ arch: 'arm64', usual: intel, other: apple, check: yes, ...o }), 'git');
});

test('agents that build get no list of other agents, and a file that says more stays as it is', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), to = path.join(d, '.claude/agents'); fs.mkdirSync(to, { recursive: true }); const put = (n, head) => fs.writeFileSync(path.join(to, n + '.md'), `---\nname: ${n}\ndescription: "Does ${n}"\n${head}---\n\nYou are ${n}.\n`);
  put('builder', 'model: sonnet\n'); put('given', 'skills: own\n'); put('reviewer', 'tools: Read, Grep\n'); put('hooked', 'hooks:\n  Stop: []\n'); put('kept', 'memory: project\n'); put('strict', 'disallowedTools: WebFetch\n');
  const w = workers(d, false); assert.deepEqual(Object.keys(w).sort(), ['builder', 'given', 'strict']); assert.deepEqual(w.builder, { description: 'Does builder', prompt: 'You are builder.', disallowedTools: ['Agent', 'Task', 'Skill'], model: 'sonnet' });
  assert.ok(!w.given.disallowedTools.includes('Skill')); assert.deepEqual(w.given.skills, ['own']); assert.deepEqual(w.strict.disallowedTools, ['WebFetch', 'Agent', 'Task', 'Skill']); assert.ok(!workers(d, true).builder.disallowedTools.includes('Skill'));
});

test('what the owner names comes along', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), home = path.join(d, '.claude'), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); fs.writeFileSync(path.join(home, f), t); }; put('commands/gsd/plan.md', 'x'); put('commands/ship.md', 'x'); put('agents/planner.md', 'x'); put('settings.json', '{"enabledPlugins":{"superpowers@x":true,"off@x":false}}');
  assert.deepEqual(ownThings(home), { commands: ['gsd:plan', 'ship'], agents: ['planner'] }); const at = (t, known = ['claude.ai Acme CRM']) => named(t, { home, known, skills: ['fresh-eyes', 'gsd:plan', 'run'], agents: ['planner'] });
  assert.deepEqual(at('Make the button blue and run the tests'), { services: false, skills: [], agents: ['planner'], plugins: [] }); assert.deepEqual(at('Use fresh-eyes, /gsd:plan, /run, superpowers and the planner').skills, ['fresh-eyes', 'gsd:plan', 'run']); assert.deepEqual(at('with superpowers').plugins, ['superpowers@x']); assert.deepEqual(at('ask the planner').agents, []);
  for (const t of ['Post it in Slack', 'look at the Jira ticket', 'from Acme CRM']) assert.ok(at(t).services, t); assert.deepEqual(named('hello', { home, known: 'broken' }).services, false);
});

test('two chats never share the file with their walls, it goes when the chat ends, and a service named later starts the chat again', async () => {
  const { Store } = await import('../server/store.js'), { Runner } = await import('../server/runner.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')); fs.mkdirSync(path.join(d, 'app')); const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'app')), seen = [];
  const query = ({ prompt, options }) => { seen.push(typeof options.settings === 'string' ? JSON.parse(fs.readFileSync(options.settings, 'utf8')) : options.settings || {}); /* a computer without plugins needs no file */ return Object.assign((async function* () { for await (const m of prompt) { void m; yield { type: 'result', subtype: 'success', is_error: false, session_id: 's' + seen.length, usage: {}, total_cost_usd: 0 }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); };
  const r = new Runner(store, () => {}, { query, elsewhere: () => null }), a = store.newChat(p.id, null), b = store.newChat(p.id, null), idle = async c => { for (let i = 0; i < 200 && r.status(c.id) !== 'idle'; i++) await new Promise(r => setTimeout(r, 10)); };
  await r.send(a, 'Make it blue'); await r.send(b, 'Make it red'); await idle(a); await idle(b); assert.equal(fs.readdirSync(path.join(d, 'data/light')).length, 2); assert.equal(seen[0].disableClaudeAiConnectors, true);
  await r.send(a, 'And green'); await idle(a); assert.equal(seen.length, 2); r.live.get(a.id).serves = true; await r.send(a, 'Is Slack nice?'); await idle(a); assert.equal(seen.length, 2, 'a server that runs in the chat stays alive'); r.live.get(a.id).serves = false; await r.send(a, 'Now tell them in Slack'); await idle(a); assert.equal(seen.length, 3); assert.equal(seen[2].disableClaudeAiConnectors, undefined); await r.send(a, 'Thanks'); assert.equal(seen.length, 3); await idle(a); r.closeAll(); for (let i = 0; i < 200 && fs.readdirSync(path.join(d, 'data/light')).length; i++) await new Promise(r => setTimeout(r, 10)); assert.deepEqual(fs.readdirSync(path.join(d, 'data/light')), []);
});

test('the manager rests when an agent has started, unless it has something else to read', async () => {
  const { Runner } = await import('../server/runner.js'), rests = Runner.prototype.rests, l = (tools = [], more = {}) => ({ chat: {}, tools: new Map(tools.map((t, i) => [i, t])), ...more }), i = { tool_input: { run_in_background: true } }, go = {};
  assert.equal(rests(l([{ status: 'running', who: 'reviewer' }, { status: 'done' }]), i).continue, false);
  for (const [a, b] of [[l([{ status: 'running' }]), i], [l(), { tool_input: {} }], [l(), { ...i, agent_id: 'x' }], [l([], { chat: { agent: 'qa' } }), i], [l([], { stopping: true }), i]]) assert.deepEqual(rests(a, b), go);
});
