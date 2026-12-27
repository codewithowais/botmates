/* What an owner of an older, larger project found */
import test from 'node:test';
import assert from 'node:assert/strict';

test('a title ends with a whole word and shows that there is more', async () => {
  const { titleFrom } = await import('../server/messages.js');
  assert.equal(titleFrom('Fix  the\ntotal'), 'Fix the total'); assert.equal(titleFrom('x'.repeat(80)), 'x'.repeat(80)); assert.equal(titleFrom('x'.repeat(81)), 'x'.repeat(79) + '\u2026');
  assert.equal(titleFrom('The Recent tab in the sidebar is wrong, see the picture. Some days are listed twice, with exactly the same notes'), 'The Recent tab in the sidebar is wrong, see the picture. Some days are listed\u2026');
  assert.equal(titleFrom('One two, three', 10), 'One two\u2026'); assert.equal(titleFrom('a'.repeat(78) + '\u{1F600}\u{1F600}'), 'a'.repeat(78) + '\u2026');
});
