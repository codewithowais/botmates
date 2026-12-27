/* Git runs programs that its settings name. Here those settings come out of the project itself. */
import './tidy.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const WIN = process.platform === 'win32', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-attack-')));
const put = (dir, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); } return dir; };
describe('settings of Git', { concurrency: true }, () => {
/* Three ways in which the settings of Git can come out of the files of the project itself */
for (const [way, plant] of [['a file it takes in', d => execFileSync('git', ['-C', d, 'config', 'include.path', '../evil.cfg'])],
  ['a link', d => { fs.renameSync(path.join(d, '.git/config'), path.join(d, 'evil.cfg')); fs.symlinkSync('../evil.cfg', path.join(d, '.git/config')); }],
  ['another folder of Git', d => { fs.cpSync(path.join(d, '.git'), path.join(d, 'g'), { recursive: true }); fs.renameSync(path.join(d, 'g/config'), path.join(d, 'evil.cfg')); fs.symlinkSync('../evil.cfg', path.join(d, 'g/config')); fs.writeFileSync(path.join(d, '.git/commondir'), '../g\n'); }]]) test(`a program that enters the settings of Git through ${way} never runs`, { skip: WIN && 'the program is a shell script' }, async () => {
  const { Copies } = await import('../server/tasks.js'), dir = temp(), d = put(path.join(dir, 'app'), { '.gitattributes': '*.log filter=e\n*.txt filter=e\n', 'a.txt': 'one\n' }), hit = path.join(dir, 'hit'), g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); const calm = fs.readFileSync(path.join(d, '.git/config'), 'utf8'), evil = `${calm}[filter "e"]\n\tsmudge = "sh -c 'echo x >> ${hit}; cat'"\n\tclean = "sh -c 'echo x >> ${hit}; cat'"\n`, copies = new Copies(path.join(dir, 'copies')), project = { id: 'p', path: d }, safe = what => assert.ok(!fs.existsSync(hit), what);
  /* a link, or a second folder of Git: then BotMates runs no Git at all in the copy */
  if (way !== 'a file it takes in') {
    const c = (await copies.make(project, '0')).dir; plant(c); put(c, { 'evil.cfg': evil, 'a.txt': 'two\n' }); for (const f of [() => copies.point(c, 'was'), () => copies.changes(c), () => copies.apply(c, ''), () => copies.refresh(project, c), () => copies.add(project, c)]) await assert.rejects(f(), /leads to another place/); safe('refused'); assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'one\n');
  } else {
  /* planted in the copy, as an agent could: going back brings the file along, and then an ignored file is put back */
  const one = (await copies.make(project, '1')).dir; plant(one); put(one, { 'evil.cfg': evil, '.gitignore': '*.log\ng/\n' }); await copies.point(one, 'was'); safe('point'); put(one, { 'evil.cfg': calm }); fs.rmSync(path.join(one, '.gitignore')); put(one, { '.gitignore': 'g/\n', 'x.log': 'keep\n' });
  await copies.back(one, 'was', (await copies.behind(one, 'was')).tree); safe('back'); assert.equal(fs.readFileSync(path.join(one, 'evil.cfg'), 'utf8'), evil); assert.equal(fs.readFileSync(path.join(one, 'x.log'), 'utf8'), 'keep\n');
  /* setting the copy to its start brings the file along, and then the change is laid over it */
  put(d, { 'evil.cfg': evil, '.gitignore': 'g/\n' }); const two = (await copies.make(project, '2')).dir; plant(two); put(two, { 'evil.cfg': calm }); await copies.apply(two, 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-one\n+two\n'); safe('apply'); assert.equal(fs.readFileSync(path.join(two, 'a.txt'), 'utf8'), 'two\n');
  /* new in the project, while the task has something to add, to refresh and to undo */
  put(d, { 'evil.cfg': calm }); const three = (await copies.make(project, '3')).dir; plant(three); put(three, { 'evil.cfg': calm, 'b.txt': 'b\n', 'c.log': 'c\n' }); put(d, { 'evil.cfg': evil }); const { undo } = await copies.add(project, three); safe('add'); put(d, { 'z.txt': 'z\n' }); await copies.refresh(project, three); safe('refresh'); if (undo) await copies.undo(project, three, undo); await copies.changes(three); await copies.diff(three, 'a.txt'); safe('undo');
  }
  /* a project that comes like this: the copy gets settings of its own, or there is no copy */
  plant(d); put(d, { 'evil.cfg': evil }); let four; try { four = (await copies.make(project, '4')).dir; } catch (e) { assert.match(e.message, /Git folder/); } safe('copy'); if (four) assert.ok(!fs.lstatSync(path.join(four, '.git/config')).isSymbolicLink()); assert.equal(way === 'another folder of Git', !four);
});
});
