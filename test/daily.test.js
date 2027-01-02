/* The daily copy of the chats (server/daily.js) */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { keepNotice } from '../server/notices.js';
import { Daily } from '../server/daily.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const KEY = `sk-ant-api03-${'a1B2'.repeat(12)}`;
function setup() {
  const dir = temp(), data = path.join(dir, 'data'), app = path.join(dir, 'app'); fs.mkdirSync(app); const store = new Store(data), project = store.addProject(app), said = new Map(), read = [];
  const runner = new Runner(store, () => {}, { readSession: async id => { read.push(id); return said.get(id) || []; } }), daily = runner.daily = new Daily({ store, runner, dataDir: data, pause: 0, backup: { make: () => ({ file: { app: 'BotMates', parts: { notes: `my key ${KEY}` } } }) } });
  const talk = (title, ...words) => { const c = store.newChat(project.id, null); c.title = title; c.sessionId = crypto.randomUUID(); c.updatedAt = 1; said.set(c.sessionId, words.map((text, i) => i % 2 ? { type: 'assistant', uuid: crypto.randomUUID(), message: { role: 'assistant', model: 'x', content: [{ type: 'text', text }] } } : { type: 'user', uuid: crypto.randomUUID(), message: { role: 'user', content: text } })); return c; };
  return { dir, data, app, store, project, said, read, runner, daily, talk };
}

test('a chat that Claude Code has deleted can still be read, without keys, and only what changed is read again', async () => {
  const o = setup(), c = o.talk('Coupon codes', `Use ${KEY} for it`, 'It is built.'); await o.daily.run(); const all = fs.readFileSync(path.join(o.data, 'kept/chats', `${c.id}.json`), 'utf8'); assert.ok(!all.includes(KEY)); assert.equal(o.daily.view().chats, 1); assert.ok(o.daily.view().at);
  const n = o.read.length; await o.daily.run(); assert.equal(o.read.length, n, 'nothing changed'); assert.deepEqual((await o.runner.items(c)).map(i => i.kind), ['user', 'text'], 'the real one comes first');
  o.said.delete(c.sessionId); const left = await o.runner.items(c); assert.match(left[0].text, /has deleted this chat/); assert.equal(left.at(-1).text, 'It is built.'); c.updatedAt = 2; await o.daily.run(); assert.equal((await o.runner.items(c)).at(-1).text, 'It is built.', 'an empty chat does not replace the copy');
  o.store.data.chats = []; await o.daily.run(); assert.equal(o.daily.view().chats, 0, 'a chat the owner has removed goes here too'); assert.equal(o.daily.read('../../state'), null);
});
test('a chat that once stopped with a notice can be read from the copy too, and the notice alone does not replace the copy', async () => {
  const o = setup(), c = o.talk('Coupon codes', 'Please', 'It is built.'); keepNotice(c, { id: 'n1', text: 'You stopped this.', at: 1 }); await o.daily.run(); o.said.delete(c.sessionId);
  const left = await o.runner.items(c); assert.match(left[0].text, /has deleted this chat/); assert.ok(left.some(i => i.text === 'It is built.')); c.updatedAt = 2; await o.daily.run(); assert.ok(o.daily.read(c.id).items.some(i => i.text === 'It is built.'));
});
test('the part before a change of the model is deleted and the chat goes on: what was said there stays', async () => {
  const o = setup(), c = o.talk('Coupon codes', 'Please build it', 'It is built.'), was = c.sessionId; await o.daily.run(); const later = o.talk('x', 'Now in green', 'It is green.'); c.before = [{ sessionId: was }]; c.sessionId = later.sessionId; o.store.data.chats = [c]; c.updatedAt = 2; await o.daily.run();
  o.said.delete(was); c.updatedAt = 3; const texts = l => l.filter(i => i.kind !== 'notice').map(i => i.text), all = ['Please build it', 'It is built.', 'Now in green', 'It is green.']; for (let i = 0; i < 2; i++) { assert.deepEqual(texts(await o.runner.items(c)), all); await o.daily.run(); assert.deepEqual(texts(o.daily.read(c.id).items), all); c.updatedAt++; }
});
test('in a folder of the owner: each chat as a text, the backups of seven days, and a folder that is gone is said', async () => {
  const o = setup(), c = o.talk('Coupon / codes: "now"', 'Please', 'Done.'), to = path.join(o.dir, 'disk'); fs.mkdirSync(to);
  for (const [bad, why] of [['disk', /whole path/], ['//server/x', /whole path/], [path.join(o.dir, 'none'), /not there/], [o.app, /outside/], [o.data, /outside/], [path.parse(o.dir).root, /outside|not there/]]) assert.throws(() => o.daily.folder(bad), why, bad);
  o.daily.folder(to); const out = path.join(to, 'BotMates backup'); fs.mkdirSync(out); for (let d = 1; d < 9; d++) fs.writeFileSync(path.join(out, `BotMates backup 2020-01-0${d}.json`), '{}'); fs.writeFileSync(path.join(out, 'mine.json'), '{}'); await o.daily.run();
  const chats = () => fs.readdirSync(path.join(out, 'Chats')); assert.deepEqual(chats(), [`app - Coupon codes now - ${c.id.slice(0, 8)}.md`]); assert.match(fs.readFileSync(path.join(out, 'Chats', chats()[0]), 'utf8'), /## You\n\nPlease\n\n## Manager\n\nDone\./); const files = fs.readdirSync(out).filter(f => /^BotMates/.test(f)); assert.equal(files.length, 7); assert.ok(fs.existsSync(path.join(out, 'mine.json')));
  c.title = 'Vouchers'; c.updatedAt = 3; await o.daily.run(); assert.equal(chats().length, 1); assert.match(chats()[0], /Vouchers/);
  fs.rmSync(to, { recursive: true }); await o.daily.run(); assert.match(o.daily.view().problem, /not there/); assert.ok(!fs.existsSync(to), 'nothing is made where the disk was'); assert.equal(o.daily.folder('').folder, '');
});

test('no key gets out through a title, a name or the backup, no link is followed, and a project that came later is noticed', async () => {
  const o = setup(), c = o.talk(`Try ${KEY}`, 'Please', 'Done.'), to = path.join(o.dir, 'disk'), out = path.join(to, 'BotMates backup'); fs.mkdirSync(to); o.daily.folder(to); await o.daily.run();
  const all = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)); for (const f of [...all(to), ...all(path.join(o.data, 'kept/chats'))]) { assert.ok(!f.includes('a1B2a1B2'), f); assert.ok(!fs.readFileSync(f, 'utf8').includes('a1B2a1B2'), f); }
  const day = all(out).find(f => f.endsWith('.json')), mine = path.join(o.dir, 'mine.txt'); fs.writeFileSync(mine, 'mine'); if (process.platform !== 'win32') { fs.rmSync(day); fs.symlinkSync(mine, day); await o.daily.run(); assert.equal(fs.readFileSync(mine, 'utf8'), 'mine'); assert.ok(fs.lstatSync(day).isFile()); const else1 = path.join(o.dir, 'else'); fs.mkdirSync(else1); fs.rmSync(out, { recursive: true }); fs.symlinkSync(else1, out); await o.daily.run(); assert.deepEqual(fs.readdirSync(else1), []); assert.ok(o.daily.view().problem); fs.rmSync(out); }
  /* a project that is added while the chats are being read: nothing more is written there */
  await o.daily.run(); const later = o.talk('Later', 'a', 'b'), items = o.runner.items.bind(o.runner); o.runner.items = async (...x) => { const all = await items(...x); if (x[0] === later) o.store.addProject(to); return all; }; await o.daily.run(); o.runner.items = items; assert.match(o.daily.view().problem, /lies in a project now/); assert.ok(!all(out).some(f => f.includes('Later'))); fs.rmSync(out, { recursive: true });
  await o.daily.run(); assert.match(o.daily.view().problem, /lies in a project now/); assert.ok(!fs.existsSync(out)); assert.ok(c);
});
test('it waits while somebody works, but not for ever', () => {
  const o = setup(), c = o.talk('x', 'a', 'b'); let runs = 0; o.daily.run = async () => { runs++; }; o.daily.born = Date.now() - 10 * 60000; o.runner.status = () => 'working'; o.daily.tick(); assert.equal(runs, 0); o.daily.set.at = Date.now() - 4 * 864e5; o.daily.tick(); assert.equal(runs, 1); o.runner.status = () => 'idle'; o.daily.set.at = Date.now() - 2 * 864e5; o.daily.tick(); assert.equal(runs, 2); o.daily.set.at = Date.now(); o.daily.tick(); assert.equal(runs, 2); assert.ok(c);
});
test('a copy that cannot be made is said to the owner, and not tried again every minute', async () => {
  const o = setup(), c = o.talk('x', 'a', 'b'), dir = path.join(o.data, 'kept', 'chats'), say = console.error; await o.daily.run(); const at = o.daily.view().at; o.daily.set.at = at - 2 * 864e5; o.daily.born = Date.now() - 10 * 60000; c.updatedAt = 2; fs.rmSync(path.dirname(dir), { recursive: true }); fs.writeFileSync(path.dirname(dir), 'not a folder'); let runs = 0; const make = o.daily.make.bind(o.daily); o.daily.make = () => { runs++; return make(); };
  console.error = () => {}; try { o.daily.tick(); await o.daily.job?.catch(() => {}); assert.match(o.daily.view().problem, /^The daily copy could not be made: E\w+\. It is tried again in an hour\.$/); o.daily.tick(); await o.daily.job?.catch(() => {}); assert.equal(runs, 1); } finally { console.error = say; }
  fs.rmSync(path.dirname(dir)); o.daily.failed -= 61 * 60000; o.daily.tick(); await o.daily.job; assert.equal(runs, 2); assert.equal(o.daily.view().problem, ''); assert.equal(o.daily.view().chats, 1);
});
