import './tidy.mjs';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { lacking } from '../server/crew.js'; import { Resume } from '../server/resume.js'; import { createApp } from '../server/index.js';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-'))), put = (d, f, t = '') => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };

test('a team is offered an expert only when the project really has work for one', () => {
  const d = temp(), five = ['product', 'architect', 'software-engineer', 'reviewer', 'qa-engineer']; assert.deepEqual(lacking(d, five), []);
  put(d, 'index.html'); assert.deepEqual(lacking(d, five), [], 'one page is no reason'); assert.deepEqual(lacking(d, ['product', 'backend-engineer', 'reviewer']), ['frontend-engineer']);
  put(d, 'package.json', '{"dependencies":{"express":"1"}}'); assert.deepEqual(lacking(d, five), ['frontend-engineer', 'backend-engineer']); assert.deepEqual(lacking(d, [...five, 'web', 'api-developer']), []); assert.deepEqual(lacking(d, []), []);
});
test('the owner adds the experts or says that they are not needed', async t => {
  const d = temp(), dir = path.join(d, 'p'), a = createApp({ dataDir: path.join(d, 'data') }); t.after(() => { a.previews.closeAll(); a.server.close(); }); put(dir, 'index.html'); put(dir, 'server.js'); const p = a.store.addProject(dir);
  await new Promise(r => a.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${a.server.address().port}`, headers = { 'x-botmates-key': a.key, 'x-botmates': '1', origin: at, 'content-type': 'application/json' }, get = u => fetch(at + u, { headers }).then(r => r.json()), post = (u, b) => fetch(at + u, { method: 'POST', headers, body: JSON.stringify(b) }).then(r => r.json());
  await post('/api/team/add', { projectId: p.id, roles: ['software-engineer', 'reviewer'].map(name => ({ name })) }); const names = async () => (await get(`/api/team/lacking?projectId=${p.id}`)).map(x => x.name);
  assert.deepEqual(await names(), ['frontend-engineer', 'backend-engineer']); await post('/api/team/add', { projectId: p.id, roles: [{ name: 'backend-engineer' }] }); assert.deepEqual(await names(), ['frontend-engineer']);
  await post('/api/team/enough', { projectId: p.id, names: ['frontend-engineer', '../x'] }); assert.deepEqual(await names(), []); assert.deepEqual(a.store.project(p.id).noNeed, ['frontend-engineer']);
});
test('all stopped work goes on in turn, never more at once than there is room for', async () => {
  const work = { state: 'ready' }, c = (id, more) => ({ id, work, interrupted: true, ...more }), chats = [c('a'), c('b'), c('c'), c('d', { interrupted: 'stopped' }), c('e', { interrupted: 'budget' }), c('f', { work: { state: 'removed' } }), c('g', { work: undefined }), c('h', { interrupted: undefined })], going = new Set(), told = [];
  const r = new Resume({ store: { data: { chats }, save() {} }, limits: async () => null, busy: x => going.has(x.id), room: () => going.size < 2, go: async x => { going.add(x.id); delete x.interrupted; told.push(x.id); }, changed() {} });
  assert.equal(await r.all(1000), 3); assert.deepEqual(told, ['a', 'b']); assert.equal(chats[2].inTurn, true); assert.equal(await r.all(1000), 0, 'nobody is asked twice');
  await r.tick(2000); assert.deepEqual(told, ['a', 'b']); going.delete('a'); await Promise.all([r.tick(3000), r.tick(3000)]); assert.deepEqual(told, ['a', 'b', 'c']); assert.equal(chats[2].inTurn, undefined);
  chats[3].interrupted = true; await r.all(4000); r.clear(chats[3]); assert.deepEqual([chats[3].goOnAt, chats[3].inTurn], [undefined, undefined]);
});
