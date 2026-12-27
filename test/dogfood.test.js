/* What an owner of an older, larger project found */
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
