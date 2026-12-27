/* Two looks at the same task at once write the same objects into its Git folder. On Windows the second one could not put its file in the place of the one the first had just made: "unable to write file". So one at a time writes there.
   Git itself notes when each of its commands began and ended, so this is seen on every system. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

test('two looks at one task never write into its Git folder at the same time', async () => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-turns-'))), app = path.join(dir, 'app'), notes = path.join(dir, 'notes'), was = process.env.GIT_CONFIG_GLOBAL; fs.mkdirSync(app); fs.mkdirSync(notes);
  for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(app, `${i}.txt`), `${i}\n`); fs.writeFileSync(path.join(dir, 'config'), `[trace2]\n\teventTarget = ${JSON.stringify(notes)}\n`);
  const { Copies } = await import('../server/tasks.js'), c = new Copies(path.join(dir, 'copies')), copy = (await c.make({ id: 'p', path: app }, '11111111-1111-4111-8111-111111111111')).dir; for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(copy, `${i}.txt`), `changed ${i}\n`);
  try { process.env.GIT_CONFIG_GLOBAL = path.join(dir, 'config'); const all = await Promise.all(Array.from({ length: 6 }, (_, i) => c.diff(copy, `${i}.txt`))); all.forEach((d, i) => assert.match(d.diff, new RegExp(`\\+changed ${i}\\n`))); } finally { if (was === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = was; }
  const WRITES = ['add', 'write-tree', 'commit-tree'], runs = fs.readdirSync(notes).map(f => { const l = fs.readFileSync(path.join(notes, f), 'utf8').trim().split('\n').map(x => JSON.parse(x)), start = l.find(e => e.event === 'start'); return { what: l.find(e => e.event === 'cmd_name')?.name, from: Date.parse(start.time), to: Date.parse(l.at(-1).time) }; }).filter(r => WRITES.includes(r.what)).sort((a, b) => a.from - b.from);
  assert.ok(runs.length >= 18, `${runs.length} commands were seen`); const both = runs.slice(1).filter((r, i) => r.from < runs[i].to); assert.equal(both.length, 0, `${both.length} of ${runs.length} began while another one was writing`);
});
