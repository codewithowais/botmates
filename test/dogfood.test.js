/* What an owner of an older, larger project found */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('a title ends with a whole word and shows that there is more', async () => {
  const { titleFrom } = await import('../server/messages.js');
  assert.equal(titleFrom('Fix  the\ntotal'), 'Fix the total'); assert.equal(titleFrom('x'.repeat(80)), 'x'.repeat(80)); assert.equal(titleFrom('x'.repeat(81)), 'x'.repeat(79) + '\u2026');
  assert.equal(titleFrom('The Recent tab in the sidebar is wrong, see the picture. Some days are listed twice, with exactly the same notes'), 'The Recent tab in the sidebar is wrong, see the picture. Some days are listed\u2026');
  assert.equal(titleFrom('One two, three', 10), 'One two\u2026'); assert.equal(titleFrom('a'.repeat(78) + '\u{1F600}\u{1F600}'), 'a'.repeat(78) + '\u2026');
});

test('after a restart the report of an agent is what it wrote, not that it has finished', async () => {
  const { toItems, realReport } = await import('../server/messages.js'), say = (type, content) => ({ type, uuid: String(Math.random()), timestamp: '2026-12-27T03:00:00Z', message: { content } });
  const note = result => `<task-notification>\n<task-id>k1</task-id>\n<tool-use-id>t1</tool-use-id>\n<status>completed</status>\n<summary>Agent "Review the "best" fix" finished</summary>\n<result>${result}</result>\n</task-notification>`;
  const chat = result => toItems([say('assistant', [{ type: 'tool_use', id: 't1', name: 'Agent', input: { subagent_type: 'reviewer', description: 'Review the fix', prompt: 'x' } }]), say('user', [{ type: 'tool_result', tool_use_id: 't1', content: 'Async agent launched successfully.\nagentId: a412' }]), say('user', note(result))]).find(i => i.who);
  const t = chat("This agent's report was delivered to you as a message."); assert.equal(t.agentId, 'a412'); assert.equal(t.status, 'done'); assert.equal(t.result, ''); assert.equal(t.unsure, true, 'its own chat is read');
  assert.equal(chat('APPROVE. All good.').result, 'APPROVE. All good.'); assert.equal(realReport('Agent "x" failed: no space'), 'Agent "x" failed: no space');
});

test('a question after the work is finished keeps what was built, reviewed and tested', async () => {
  const { progress, proofOf } = await import('../server/progress.js'), at = (l, busy) => progress(l, busy).map(s => s?.state || '-').join(' ');
  const work = [{ kind: 'user', text: 'add it' }, ...['frontend-engineer', 'reviewer', 'qa-engineer'].map(who => ({ kind: 'tool', name: 'Agent', who, status: 'done', result: who === 'qa-engineer' ? 'PASS\n![The tab](/p/tab.png)' : 'ok' }))], ask = { kind: 'user', text: 'how do I switch it off?' }, look = { kind: 'tool', name: 'Read' }, answer = { kind: 'text', text: 'Remove one word.' }, full = '- - done done done -', none = '- - - - - -';
  assert.equal(at([...work, ask, look, answer]), full); assert.equal(proofOf([...work, ask, look, answer]).length, 1);
  assert.equal(at([...work, ask], true), none, 'while the team works on it, nothing old is shown'); assert.equal(proofOf([...work, ask], true).length, 0);
  for (const name of ['Edit', 'Write', 'Bash', 'mcp__x__y']) { const l = [...work, ask, { kind: 'tool', name }, answer]; assert.equal(at(l), none, `${name} may have changed something that nobody tested`); assert.equal(proofOf(l).length, 0); }
  assert.equal(at([...work, ask, { kind: 'tool', name: 'Edit' }, answer, ask, answer]), none, 'an untested change stays untested after a question');
  assert.equal(at([...work, ask, { kind: 'tool', name: 'Agent', who: 'backend-engineer', status: 'done' }]), '- - done - - -');
});
