/* The browser walk can run in parts (test/browser/parts.mjs): together they are the whole walk, and no step is left out or comes before what it needs. No browser is opened here. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SECONDS, choose, wanted } from './browser/parts.mjs';

const WALK = path.join(import.meta.dirname, 'browser/run.mjs'), { NODE_TEST_CONTEXT, ...env } = process.env, run = (...a) => spawnSync(process.execPath, [WALK, ...a], { env, encoding: 'utf8' }), list = (...a) => { const r = run('--list', ...a); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n'); };

test('the parts of the walk together are the whole walk', () => {
  const all = list(), written = [...fs.readFileSync(WALK, 'utf8').matchAll(/^await step\('([^']+)'/gm)].map(m => m[1]); assert.ok(all.length > 40); assert.deepEqual(all, written, 'every step of the file is known');
  for (const n of [1, 2, 3, 5]) { const parts = Array.from({ length: n }, (_, i) => list('--part', `${i + 1}/${n}`)); assert.deepEqual(parts.flat().sort(), [...all].sort(), `${n} parts`); for (const p of parts) { assert.ok(p.length > 2); assert.deepEqual(p, all.filter(s => p.includes(s)), 'in the same order'); } }
  for (const s of Object.keys(SECONDS)) assert.ok(all.includes(s), `"${s}" has a time, but there is no such step`);
});
test('the parts that GitHub runs are all of them', () => {
  const t = fs.readFileSync(path.join(import.meta.dirname, '../.github/workflows/browser.yml'), 'utf8'), [, l] = /^ {8}part: \[(.+)\]$/m.exec(t), of = Number(/--part \$\{\{ matrix\.part \}\}\/(\d+)/.exec(t)[1]); assert.match(t, /^name: Browser$/m); assert.deepEqual(l.split(', ').map(Number), Array.from({ length: of }, (_, i) => i + 1));
});
test('a step brings what it needs, and nothing is chosen by mistake', () => {
  assert.deepEqual(list('--only', 'Undo it'), ['Look at the changes and add them', 'Undo it']); assert.deepEqual(list('--only', 'Every page'), ['Every page']);
  const s = (name, ...needs) => ({ name, needs }), steps = [s('a'), s('b', 'ground'), s('c', 'a'), s('d'), s('e', 'c')], parts = n => Array.from({ length: n }, (_, i) => choose(steps, ['ground'], { part: [i + 1, n] }).map(x => x.name).join(''));
  assert.deepEqual(parts(2), ['ace', 'bd']); assert.deepEqual(choose(steps, ['ground'], { only: ['e'] }).map(x => x.name), ['a', 'c', 'e']); assert.deepEqual(choose(steps, ['ground']), steps);
  assert.throws(() => choose([s('a', 'b'), s('b')], []), /no step before it/); assert.throws(() => choose([s('a', 'x')], []), /"a" needs "x"/); assert.throws(() => choose([s('a'), s('a')], []), /same name/);
  for (const bad of [['--prat', '1/3'], ['--part', '4/3'], ['--part', '0/3'], ['--part'], ['--parts', '0'], ['--only'], ['--part', '1/3', '--only', 'a'], ['Undo it']]) assert.throws(() => wanted(bad), /run\.mjs/, bad.join(' '));
  const r = run('--list', '--only', 'Undo'); assert.notEqual(r.status, 0); assert.match(r.stderr, /There is no step "Undo"/);
});
