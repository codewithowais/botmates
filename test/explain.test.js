/* "Explain the changes": one question that changes nothing, with the review and the test still valid after it. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shopWithRemote, notHere } from './shop.mjs';
import { explain, explains, question } from '../server/explain.js';
import { progress, settled } from '../server/progress.js';
import { cleanUserText } from '../server/messages.js';
import { Runner } from '../server/runner.js';

test('the question names the files and the language, and goes into the chat of the task', notHere, async () => {
  const s = await shopWithRemote(), c = await s.task(); await assert.rejects(explain(s.desk, c.id), /changed no files/); s.put(c.work.dir, 'src/coupon.js', 'x\n'); await explain(s.desk, c.id, 'Roman Urdu');
  assert.ok(explains(s.sent[0])); assert.match(s.sent[0], /Write in Roman Urdu\./); assert.match(s.sent[0], /3 to 6 short points/); assert.match(s.sent[0], /^- src\/coupon\.js \(\+1 -0\)$/m); assert.match(s.sent[0], /before I add it/); await explain(s.desk, c.id); assert.match(s.sent[1], /Write in English\./);
  c.interrupted = 'stopped'; await assert.rejects(explain(s.desk, c.id), /not finished/); assert.equal(s.sent.length, 2); assert.doesNotMatch(question([{ file: 'a\nb`\u202e', add: 1, del: 0 }]), /a\nb|`|\u202e/);
});
test('the review and the test stay valid after the explanation, also when a command was tried and refused', () => {
  const t = (who, result) => ({ kind: 'tool', id: who, who, name: 'Agent', status: 'done', result }), done = [{ kind: 'user', text: 'Coupons' }, t('frontend', ''), t('reviewer', 'APPROVED'), t('qa', 'PASS')], ask = { kind: 'user', text: question([{ file: 'a', add: 1, del: 0 }]) }, was = progress(done);
  assert.equal(cleanUserText(ask.text), 'Explain the changes', 'the chat shows a short line'); assert.deepEqual(progress([...done, { kind: 'user', text: cleanUserText(ask.text) }, { kind: 'tool', name: 'Bash', status: 'failed' }]), was);
  const calm = [...done, ask, { kind: 'tool', name: 'Read', status: 'done' }, { kind: 'tool', name: 'Bash', status: 'failed' }, { kind: 'tool', name: 'Agent', who: 'qa', status: 'failed' }, { kind: 'text', text: 'It is this.' }]; assert.deepEqual(progress(calm), was); assert.equal(settled(calm).length, 4);
  assert.notDeepEqual(progress([...done, { kind: 'user', text: 'Now blue' }, t('frontend', '')]), was); assert.notDeepEqual(progress([...done, ask, t('frontend', '')]), was, 'work that was done is never hidden');
});
test('while it explains, everything that is more than reading is refused, and the next message is free again', notHere, async () => {
  const s = await shopWithRemote(), c = await s.task(), got = []; s.put(c.work.dir, 'a.txt', 'x\n');
  const query = ({ prompt, options }) => Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: '11111111-1111-4111-8111-111111111111' }; const row = {}; for (const n of ['Read', 'Grep', 'Edit', 'Write', 'Bash', 'Agent', 'mcp__app__screenshot']) { const r = await options.hooks.PreToolUse[0].hooks[0]({ tool_name: n, tool_input: {}, tool_use_id: n, cwd: '/' }); row[n] = r.hookSpecificOutput?.permissionDecision || ''; } got.push(row); yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} });
  const runner = s.desk.runner = new Runner(s.store, () => {}, { query, readSession: async () => [], readHelper: async () => [], elsewhere: () => null, device: { available: () => false } }), idle = async n => { for (let i = 0; i < 400 && !(got.length === n && runner.status(c.id) === 'idle'); i++) await new Promise(r => setTimeout(r, 10)); };
  await explain(s.desk, c.id, 'English'); await idle(1); assert.deepEqual(got[0], { Read: '', Grep: '', Edit: 'deny', Write: 'deny', Bash: 'deny', Agent: 'deny', mcp__app__screenshot: 'deny' }); await runner.send(c, 'Go on', 'default'); await idle(2); assert.equal(got[1].Edit, ''); assert.equal(got[1].Bash, ''); runner.closeAll();
});
