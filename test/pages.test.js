import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
/* these files are for the page: here they stand alone, without what they load */
const alone = f => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^setInterval\(.*$/gm, '')));

test('the steps between two words become one line that says what happened', async () => {
  const { sums } = await alone('steps.js'), i = (name, summary, status = 'done') => ({ name, summary, status });
  assert.deepEqual(sums([i('Read', 'Read a.js'), i('Read', 'Read b.js'), i('Read', 'Read a.js'), i('Edit', 'Edit a.js'), i('Edit', 'Edit a.js'), i('Bash', 'Run the tests', 'failed'), i('Grep', 'Search for x')]), { line: 'Read 2 files, changed 1 file, ran 1 command, 1 more step', bad: '1 did not work' });
  assert.deepEqual(sums([i('Grep', 'Search for x'), i('mcp__app__do', 'app: do')]), { line: '2 steps', bad: '' });
});
test('the clock of a schedule fills until the next time, and stands still when it is off', async () => {
  const { passed, inTime } = await alone('moves.js'), now = 1e12, h = 36e5;
  assert.equal(passed({ on: true, every: 'day', next: now + 6 * h }, now), .75); assert.equal(passed({ on: true, every: 'week', next: now + 84 * h }, now), .5); assert.equal(passed({ on: true, every: 'day', next: now - h }, now), 1);
  assert.equal(passed({ on: false, every: 'day', next: now + h }, now), 0); assert.equal(passed({ on: true, every: 'never', next: null }, now), 0); assert.equal(passed({ on: true, every: 'weekdays', next: now + 60 * h }, now), .03);
  assert.deepEqual([now, now + 5 * 6e4, now + 25 * h, now + 72 * h].map(t => inTime(t, now)), ['in a moment', 'in 5 min', 'in 25 h', 'in 3 days']);
});
test('everything the page loads is served', () => {
  const list = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8'); for (const n of ['steps', 'moves']) assert.match(list, new RegExp(`'${n}'`));
});
