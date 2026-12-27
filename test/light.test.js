import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lightOptions, brief, UNUSED } from '../server/light.js';

test('a light start switches off plugins and nothing else', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), home = path.join(d, 'home'), dir = path.join(d, 'p'), file = path.join(d, 'light.json'), put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); }, go = () => { const o = lightOptions(dir, ['own'], file, home); return { ...o, settings: o.settings && JSON.parse(fs.readFileSync(o.settings, 'utf8')) }; };
  assert.deepEqual(go(), { skills: ['own'], settings: undefined }); assert.deepEqual(lightOptions(dir, ['a-b_1', 'x),Bash(*', 'a b', '-x', '', 'all\n', 'a'.repeat(80)], file, home).skills, ['a-b_1']); put(path.join(home, 'settings.json'), { permissions: { deny: ['Read(/x)'] }, env: { KEY: 'secret' }, enabledPlugins: { big: true, off: false, both: true } }); put(path.join(dir, '.claude/settings.json'), { enabledPlugins: { both: true } });
  assert.deepEqual(go(), { skills: ['own'], settings: { ...brief(home), enabledPlugins: { big: false } } }); if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600); for (const bad of ['{ broken', '[]', 'null']) { put(path.join(home, 'settings.json'), bad); assert.equal(go().settings, undefined); }
});

test('every chat starts short, and what the owner chose stays', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), { Store } = await import('../server/store.js'), { Runner } = await import('../server/runner.js');
  assert.deepEqual(Object.keys(brief(d)), ['skillListingBudgetFraction', 'bashOutputMaxChars']); fs.writeFileSync(path.join(d, 'settings.json'), '{"bashOutputMaxChars":90000}'); assert.deepEqual(Object.keys(brief(d)), ['skillListingBudgetFraction']);
  for (const needed of ['Bash', 'Read', 'Edit', 'Write', 'Agent', 'Task', 'Skill', 'ToolSearch', 'WebSearch', 'TaskStop']) assert.ok(!UNUSED.includes(needed), needed);
  fs.mkdirSync(path.join(d, 'p')); const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'p')), seen = [], r = new Runner(store, () => {}, { query: o => { seen.push(o.options); return (async function* () {})(); } });
  await r.start(store.newChat(p.id, null), 'default'); r.closeAll(); assert.ok(UNUSED.every(t => seen[0].disallowedTools.includes(t))); assert.ok(!seen[0].disallowedTools.includes('Bash')); assert.deepEqual(seen[0].settings, brief());
});

test('what was left out can be made up for with one press', async () => {
  const { makeUp } = await import('../web/board.js'), s = (r, q) => ({ state: 'ready', files: 2, steps: [null, null, { state: 'done' }, r && { state: 'done' }, q && { state: 'done' }] });
  assert.equal(makeUp(s(true, true)), null); assert.equal(makeUp(s(false, true)).words, 'Review it now'); assert.equal(makeUp(s(true, false)).words, 'Test it now'); assert.match(makeUp(s(false, false)).text, /did not write them.*Then have QA/s); assert.equal(makeUp({ ...s(false, true), files: 0 }), null); assert.equal(makeUp({ ...s(false, true), state: 'working' }), null);
});

test('the runner uses the light start only when the owner switched it on', async () => {
  const { Store } = await import('../server/store.js'), { Runner } = await import('../server/runner.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')); fs.mkdirSync(path.join(d, 'app/.claude/skills/own'), { recursive: true }); fs.writeFileSync(path.join(d, 'app/.claude/skills/own/SKILL.md'), '---\nname: own\ndescription: x\n---\n');
  const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'app')), seen = []; const q = ({ options }) => { seen.push(options); return Object.assign((async function* () {})(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); };
  const { versionOf, ownCommands } = await import('../server/access.js'); p.trust = [versionOf(ownCommands(p.path))];
  for (const light of [false, true]) { seen.length = 0; store.data.light = light; const r = new Runner(store, () => {}, { query: q, elsewhere: () => null }), c = store.newChat(p.id, null); await r.send(c, 'hi', 'default'); r.closeAll?.(); assert.ok(seen.length); for (const o of seen) assert.deepEqual(o.skills, light ? ['own'] : undefined); }
});

test('on a Mac with an Apple chip a git made for Intel gives way, but only to one that works', { skip: process.platform === 'win32' }, async () => {
  const { quickGit, intelOnly } = await import('../server/platform.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), put = (n, cpu) => { const b = Buffer.alloc(16); b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(cpu, 4); fs.writeFileSync(path.join(d, n), b, { mode: 0o755 }); return path.join(d, n); };
  const intel = put('intel', 0x01000007), apple = put('apple', 0x0100000c), yes = () => true; assert.ok(intelOnly(intel) && !intelOnly(apple) && !intelOnly(path.join(d, 'none')));
  assert.equal(quickGit({ arch: 'arm64', usual: intel, other: apple, check: yes }), apple);
  for (const o of [{ arch: 'x64' }, { usual: apple }, { other: intel }, { other: path.join(d, 'none') }, { check: () => false }, { check: undefined }]) assert.equal(quickGit({ arch: 'arm64', usual: intel, other: apple, check: yes, ...o }), 'git');
});
