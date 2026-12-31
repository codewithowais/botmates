/* The bots' parts and the page share one style sheet world. A part called like something on the page changes that too:
   the yawning mouth was called "wide", and every wide window shrank to a fifth of its size after two seconds. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { titled } from '../web/role.js';

const web = new URL('../web/', import.meta.url), read = f => fs.readFileSync(new URL(f, web), 'utf8');
test('no part of a bot has a name that the page uses for something else', () => {
  const own = new Set([...read('life.js').matchAll(/class="([^"$]+)"/g)].flatMap(m => m[1].split(/\s+/)).filter(Boolean));
  assert.ok(own.has('gape') && own.size > 5);
  const files = fs.readdirSync(web), sheets = files.filter(f => f.endsWith('.css') && f !== 'life.css'), scripts = files.filter(f => f.endsWith('.js') && !['life.js', 'people.js'].includes(f)), taken = [];
  for (const n of own) {
    for (const f of sheets) if (new RegExp(`\\.${n}(?![\\w-])`).test(read(f))) taken.push(`${n} in ${f}`);
    for (const f of scripts) if (new RegExp(`className[:=] ?[^,}\\n]*['" ]${n}['" ]`).test(read(f))) taken.push(`${n} in ${f}`);
  }
  assert.deepEqual(taken.filter(t => !t.startsWith('prop ')), []);   /* what a bot holds in its hand: pages.css means that one */
});
test('an agent may be called anything: a name with two hyphens, or one at an end, does not stop the page', () => {
  for (const f of ['app.js', 'dock.js']) {
    const line = /^const label = .*$/m.exec(read(f))[0], label = new Function('own', 'tr', 'titled', `${line} return label;`)(s => s, s => s, titled);
    assert.deepEqual(['api--tester', '-x', 'backend-', 'qa', 'front-end', '-', '', undefined].map(n => label(n)), ['API Tester', 'X', 'Backend', 'QA', 'Front End', '-', 'Manager', 'Manager'], f);
  }
});
