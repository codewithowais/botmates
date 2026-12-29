/* Defects found in review: each one failed before its repair. */
import './tidy.mjs';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createApp } from '../server/index.js'; import { pages } from '../server/preview.js'; import { builders } from '../server/crew.js'; import { HELPER_WIN } from '../server/swap.js';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));

test('a page that cannot be read does not end BotMates', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const d = temp(); fs.writeFileSync(path.join(d, 'index.html'), 'hello'); fs.writeFileSync(path.join(d, 'a.txt'), 'x', { mode: 0 }); const p = await pages(d);
  try { const first = await fetch(p.url, { redirect: 'manual' }), cookie = (first.headers.getSetCookie()[0] || '').split(';')[0], at = n => fetch(`http://localhost:${p.port}/${n}`, { headers: { cookie } }); assert.equal((await at('a.txt')).status, 404); assert.equal(await (await at('index.html')).text(), 'hello'); } finally { p.end(); }
});
test('a large folder does not hide the project beside it', () => {
  const d = temp(), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }; fs.mkdirSync(path.join(d, 'assets/icons'), { recursive: true }); for (let i = 0; i < 4100; i++) fs.writeFileSync(path.join(d, 'assets/icons', `${i}.svg`), '');
  put('web/package.json', '{"dependencies":{"react-dom":"1"}}'); put('server/package.json', '{"dependencies":{"express":"1"}}'); assert.deepEqual(builders(d), ['frontend-engineer', 'backend-engineer']);
});
test('undoing a restore leaves what the owner has done since, and a full backup can be read again', () => {
  const dir = temp(), a = createApp({ dataDir: path.join(dir, 'data') }), folder = path.join(dir, 'p'); fs.mkdirSync(folder); const p = a.store.addProject(folder), d = a.store.data;
  const app = a.studio.make('Notes'), file = n => path.join(app.dir, n), id = '11111111-1111-4111-8111-111111111111'; fs.writeFileSync(file('app.html'), '<h1>1</h1>'); fs.writeFileSync(file('saved.json'), '{"n":1}');
  d.workflows = [{ id, projectId: p.id, name: 'Old', steps: [{ who: '', text: 'go', ask: false }], mode: 'default' }]; const raw = JSON.stringify(a.backup.make().file);
  const back = () => { fs.writeFileSync(file('saved.json'), '{"n":2}'); d.workflows.find(w => w.id === id).name = 'Before'; a.backup.restore(raw, ['apps', 'workflows']); assert.equal(fs.readFileSync(file('saved.json'), 'utf8'), '{"n":1}'); assert.equal(d.workflows[0].name, 'Old'); };
  back(); a.backup.undo(); assert.equal(fs.readFileSync(file('saved.json'), 'utf8'), '{"n":2}'); assert.equal(d.workflows[0].name, 'Before');
  back(); fs.writeFileSync(file('saved.json'), '{"n":3}'); d.workflows[0].name = 'Mine'; a.backup.undo(); assert.equal(fs.readFileSync(file('saved.json'), 'utf8'), '{"n":3}'); assert.equal(d.workflows[0].name, 'Mine');
  const one = a.studio.chats()[0]; a.studio.chats = () => Array.from({ length: 310 }, () => one); const full = a.backup.make(); assert.equal(full.file.parts.apps.length, 300); assert.equal(full.left.length, 10); a.backup.parse(JSON.stringify(full.file)); a.previews.closeAll();
});
test('on Windows Node is kept aside while the installer works', () => { const at = t => HELPER_WIN.indexOf(t); assert.ok(at('Copy-Item -LiteralPath $node') > 0 && at('Copy-Item -LiteralPath $node') < at('WaitForExit') && at('WaitForExit') < at('Copy-Item -LiteralPath $spare') && at('Copy-Item -LiteralPath $spare') < at('Remove-Item -LiteralPath $spare')); });
