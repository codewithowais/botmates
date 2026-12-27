/* What a beginner met who started with an empty folder. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Copies, taskNote } from '../server/tasks.js';

const place = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bm-new-')), away = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
/* the very commands that the team is given */
const told = (project, dir) => [...taskNote(project, dir).matchAll(/git (--no-optional-locks .+)$/gm)].map(m => execFileSync('git', m[1].split(' '), { cwd: dir, encoding: 'utf8' }).replace(/\r/g, ''));
test('the team sees what its task changed, also when nothing in the project was ever committed', async () => {
  const root = place(), project = { id: 'p', path: path.join(root, 'shop') }, c = new Copies(path.join(root, 'copies')); fs.mkdirSync(project.path); const put = (d, f, t) => fs.writeFileSync(path.join(d, f), t);
  try {
    put(project.path, 'app.js', 'one\n'); put(project.path, 'page.html', 'page\n'); put(project.path, '.env', 'KEY=1\n');
    const a = (await c.make(project, randomUUID())).dir, b = (await c.make(project, randomUUID())).dir; assert.deepEqual(told(project, a), ['', '']);
    put(a, 'app.js', 'two\n'); put(a, 'new.js', 'new\n'); const [diff, fresh] = told(project, a); assert.match(diff, /-one\n\+two/); assert.doesNotMatch(diff, /page\.html|deleted/); assert.equal(fresh, 'new.js\n');
    /* it goes on after it was added, and the other task gets the new file */
    assert.deepEqual((await c.add(project, a)).conflicts, []); assert.deepEqual(told(project, a), ['', '']); put(b, 'page.html', 'better\n'); assert.deepEqual((await c.refresh(project, b)).conflicts, []);
    const [mine, others] = told(project, b); assert.match(mine, /\+better/); assert.doesNotMatch(mine, /app\.js|new\.js/); assert.equal(others, '');
    fs.rmSync(path.join(b, 'new.js')); assert.match(told(project, b)[0], /deleted file mode/); assert.deepEqual((await c.add(project, b)).conflicts, []); assert.deepEqual(fs.readdirSync(project.path).sort(), ['.env', 'app.js', 'page.html']); assert.equal(fs.readFileSync(path.join(project.path, 'page.html'), 'utf8').trim(), 'better');
  } finally { away(root); }
});
