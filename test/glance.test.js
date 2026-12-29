/* How far a task is, for the ring in the overview (web/glance.js). */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';

test('the ring fills up step by step and is only full when the work is over', async () => {
  /* the page loads its files from the root; here they stand beside each other */
  const src = fs.readFileSync(new URL('../web/glance.js', import.meta.url), 'utf8'), board = new URL('../web/board.js', import.meta.url).href;
  const { far } = await import(`data:text/javascript,${encodeURIComponent(src.replace("'/board.js'", `'${board}'`).replace(/^import .*\/(motion|people)\.js';$/gm, ''))}`);
  const steps = n => Array.from({ length: 6 }, (_, i) => i < n ? { who: 'x', state: 'done' } : i === n ? { who: 'x', state: 'running' } : null), all = [0, 1, 2, 3, 4, 5].map(n => far({ state: 'working', steps: steps(n) }));
  assert.deepEqual([...all].sort((a, b) => a - b), all); assert.equal(new Set(all).size, 6); assert.ok(all[0] > 0 && all[5] < 100); assert.equal(far({ state: 'working', steps: [] }), 3); assert.equal(far({ state: 'queued' }), 3); assert.equal(far({ state: 'ready', steps: steps(5) }), 100); assert.ok(far({ state: 'interrupted', steps: steps(2) }) < 100);
});
