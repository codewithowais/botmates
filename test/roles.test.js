import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { ONCE, ROLES, RULED, fingerprint, instructionsFor, newText } from '../server/library.js';
import { rulesFor } from '../server/standards.js';
import { renewed } from '../server/light.js';
import { readProfile, saveProfile } from '../server/profile.js';

const old = fs.readFileSync(fileURLToPath(new URL('./role-of-0.27.md', import.meta.url)), 'utf8').replace(/\r\n/g, '\n'), body = t => t.slice(t.indexOf('\n---\n') + 5).trim(), reviewer = ROLES.find(r => r.name === 'reviewer'), fresh = instructionsFor(reviewer, { domain: 'A shop for bicycles.', focus: 'Watch the VAT.' });
const app = files => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), dir = path.join(d, 'app'), at = n => path.join(dir, '.claude/agents', `${n}.md`); fs.mkdirSync(path.dirname(at('x')), { recursive: true }); for (const [n, t] of Object.entries(files)) fs.writeFileSync(at(n), t); return { d, dir, at }; };

test('the marks know every word BotMates writes today, so the next version can renew it', () => {
  for (const r of ROLES) { const p = fingerprint(instructionsFor(r, { domain: 'x' })); assert.ok(ONCE[r.name]?.split(' ').includes(p.role), `server/library.js: add ${p.role} to the marks of ${r.name} in ONCE, and keep the old ones`); if (p.rules) assert.ok(RULED.split(' ').includes(p.rules), `server/library.js: add ${p.rules} (${r.name}) to RULED, and keep the old ones`); }
});

test('a role as BotMates once wrote it gets the words of today, and one that the owner changed never does', () => {
  assert.notEqual(body(old), fresh); assert.equal(newText(body(old)), fresh); assert.equal(newText(body(old).replace(/\n/g, '\r\n')), fresh); assert.equal(newText(fresh), '', 'nothing to do');
  const t = body(old), changes = [t + '\nAlso look at the prices.', t.replace('- ', '- Always: '), t.replace(/\nHow you work:\n[\s\S]*(?=\nBe honest)/, ''), 'Mine.\n' + t, t.replace(/Be honest/, 'Be very honest'), t.replace('How you work:\n- ', 'How you work:\n- Never mind this: ')]; for (const c of changes) assert.equal(newText(c), '', c.slice(0, 80));
  assert.equal(newText(''), ''); assert.equal(newText('My own words'), '');
});

test('the agent starts with the words of today, the file and all the owner chose stay', async () => {
  const mine = old.replace('name: reviewer', 'name: my-reviewer').replace(/\n- Follow each changed function[^\n]*/, '').trimEnd() + '\nAnd the prices.\n', odd = old.replace('name: reviewer', 'name: odd').replace('color: red', 'memory: project'), { d, dir, at } = app({ reviewer: old, 'my-reviewer': mine, odd }), store = new Store(path.join(d, 'data')), p = store.addProject(dir), { versionOf, ownCommands } = await import('../server/access.js'); p.trust = [versionOf(ownCommands(p.path))];
  const seen = [], q = ({ options }) => { seen.push(options); return Object.assign((async function* () {})(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); };
  for (const [light, agent] of [[true, null], [false, null], [true, 'reviewer'], [false, 'reviewer']]) {
    seen.length = 0; store.data.light = light; const r = new Runner(store, () => {}, { query: q, elsewhere: () => null }); await r.send(store.newChat(p.id, agent), 'hi', 'default'); r.closeAll(); const o = seen[0], a = o.agents.reviewer, say = `${light} ${agent}`;
    assert.equal(a.prompt, fresh, say); assert.deepEqual([a.model, a.skills, a.tools, a.disallowedTools], ['opus', ['own'], reviewer.tools.split(', '), undefined], say); assert.deepEqual(Object.keys(o.agents), ['reviewer'], 'one that was changed, or whose file says more, is read by Claude Code itself');
    /* it has all rules already, and the changed one hears what its file lacks */
    const start = async agent_type => (await o.hooks.SubagentStart[0].hooks[0]({ agent_type })).hookSpecificOutput?.additionalContext || ''; assert.doesNotMatch(await start('reviewer'), /How this team works/); assert.match(await start('my-reviewer'), /How this team works/);
  }
  assert.equal(fs.readFileSync(at('reviewer'), 'utf8'), old);
});

test('two files with one name are left to Claude Code', () => {
  const { dir } = app({ a: old.trimEnd() + '\nMy own rule.\n', z: old }); assert.deepEqual(renewed(dir), {}); assert.equal(readProfile({ path: dir }, 'reviewer', dir).newer, false); assert.match(readProfile({ path: dir }, 'reviewer', dir).instructions, /My own rule/); assert.deepEqual(Object.keys(renewed(app({ z: old }).dir)), ['reviewer']);
});

test('the profile shows what the agent works with, and saving puts it into the file', () => {
  const mine = old.replace('name: reviewer', 'name: my-reviewer').trimEnd() + '\nAnd the prices.\n', { dir, at } = app({ reviewer: old, 'my-reviewer': mine }), p = { path: dir }, a = readProfile(p, 'reviewer', dir), b = readProfile(p, 'my-reviewer', dir);
  assert.deepEqual([a.newer, a.instructions, b.newer, b.instructions], [true, fresh, false, body(mine)]); saveProfile(p, 'reviewer', a); const now = fs.readFileSync(at('reviewer'), 'utf8'); assert.equal(body(now), fresh); assert.equal(now.split('\n---\n')[0], old.split('\n---\n')[0]); assert.equal(readProfile(p, 'reviewer', dir).newer, false);
});

test('who writes or plans screens does not read the rules for code', () => {
  const words = rulesFor('tech-writer'); assert.equal(rulesFor('ux-designer'), words); assert.ok(words.length < rulesFor('frontend-engineer').length / 4, String(words.length)); assert.match(rulesFor('test-writer', '/p'), /TESTED: yes/); assert.doesNotMatch(rulesFor('test-writer', '/p'), /Run no tests/); assert.equal(rulesFor('ui-designer'), rulesFor('frontend-engineer'), 'this one may build the screens too');
});
