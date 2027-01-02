/* How full the memory of a chat is, and making it shorter. */
import './tidy.mjs';
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Store } from '../server/store.js'; import { Runner } from '../server/runner.js'; import { wholeSession } from '../server/whole.js'; import { toItems, SHORTENED } from '../server/messages.js';
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };
function office(usage) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-memory-'))), home = path.join(dir, 'shop'); fs.mkdirSync(home); const store = new Store(path.join(dir, 'data')), project = store.addProject(home), got = [], news = [];
  const query = ({ prompt }) => { const run = (async function* () { yield { type: 'system', subtype: 'init', session_id: 's1' }; for await (const m of prompt) { got.push(m.message.content); yield { type: 'result', subtype: 'success', is_error: false, result: 'ok', session_id: 's1', total_cost_usd: 0, usage: {}, modelUsage: {} }; } })(); return Object.assign(run, { interrupt: async () => {}, setPermissionMode: async () => {}, setModel: async () => {}, close() {}, ...(usage && { getContextUsage: usage }) }); };
  const runner = new Runner(store, e => news.push(e), { query, readSession: async () => [], readHelper: async () => [], elsewhere: () => null, device: { available: () => false } }); store.createAgent(project.id, { name: 'qa', title: 'Tests' }); return { store, runner, got, news, chat: store.newChat(project.id, 'qa') };
}
const USE = async () => ({ totalTokens: 50, maxTokens: 200, categories: [{ id: 'messages', kind: 'used', tokens: 30 }, { id: 'skills', kind: 'used', tokens: 20 }, { id: 'free_space', kind: 'free', tokens: 150 }] });
test('after an answer the chat says how full it is, and only what is really used counts', async () => {
  const o = office(USE); await o.runner.send(o.chat, 'Hello'); await until(() => o.chat.full); assert.deepEqual(o.chat.full, { used: 50, max: 200, parts: { messages: 30, skills: 20 } }); assert.ok(o.news.some(e => e.type === 'full' && e.chatId === o.chat.id)); o.runner.closeAll();
});
test('a Claude Code that cannot say it, or says nonsense, changes nothing', async () => {
  for (const u of [null, async () => { throw new Error('old'); }, async () => ({ maxTokens: 0 })]) { const o = office(u); await o.runner.send(o.chat, 'Hello'); await until(() => o.got.length === 1 && o.runner.status(o.chat.id) === 'idle'); assert.equal(o.chat.full, undefined); o.runner.closeAll(); }
});
test('shortening sends the command alone, shows plain words, and is refused when there is nothing to shorten', async () => {
  const o = office(USE); await assert.rejects(o.runner.shorten(o.chat), /nothing to shorten/); await o.runner.send(o.chat, 'Hello'); await until(() => o.chat.full && o.chat.sessionId && o.runner.status(o.chat.id) === 'idle');
  await o.runner.shorten(o.chat); await until(() => o.got.length === 2); assert.equal(o.got[1], '/compact'); assert.ok(o.runner.live.get(o.chat.id).items.some(i => i.kind === 'user' && i.text === 'Shorten this chat')); assert.ok(!o.runner.live.get(o.chat.id).items.some(i => /compact/.test(i.text || ''))); o.runner.closeAll();
});

test('a chat that was shortened, also twice, can still be read from its first word', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-whole-')), id = '11111111-1111-4111-8111-111111111111'; fs.mkdirSync(path.join(root, 'p')); const said = (uuid, parentUuid, content, more) => ({ type: 'user', uuid, parentUuid, message: { role: 'user', content }, ...more }), told = (uuid, parentUuid, content, mid = uuid) => ({ type: 'assistant', uuid, parentUuid, message: { id: mid, role: 'assistant', content } }), text = t => [{ type: 'text', text: t }], sum = (u, p) => said(u, p, 'This session is being continued from a previous conversation that ran out of context.', { isCompactSummary: true }), cut = (uuid, logicalParentUuid) => ({ type: 'system', subtype: 'compact_boundary', uuid, parentUuid: null, logicalParentUuid });
  const tool = (i, t) => [{ type: 'tool_use', id: t, name: 'Read', input: { file_path: `/${i}` } }], done = t => [{ type: 'tool_result', tool_use_id: t, content: 'fine' }];
  const all = [said('a1', null, 'First words'), told('a2', 'a1', tool(1, 't1'), 'm'), told('a3', 'a2', tool(2, 't2'), 'm'), said('a4', 'a2', done('t1')), said('a5', 'a3', done('t2')), said('x1', 'a1', 'Taken back by the owner'), told('a6', 'a5', text('First answer')), said('h', 'a6', 'A hidden note', { isMeta: true }), cut('c1', 'h'), sum('s1', 'c1'), said('b1', 's1', 'Second words'), told('b2', 'b1', text('Second answer')), cut('c2', 'b2'), sum('s2', 'c2'), said('d1', 's2', 'Third words'), told('d2', 'd1', text('Third answer'))];
  fs.writeFileSync(path.join(root, 'p', `${id}.jsonl`), all.map(m => JSON.stringify(m)).join('\n') + '\n{"cut off'); const read = async () => all.slice(13), items = toItems(await wholeSession(id, { read, root }));
  assert.deepEqual(items.map(i => i.text || i.name), ['First words', 'Read', 'Read', 'First answer', SHORTENED, 'Second words', 'Second answer', SHORTENED, 'Third words', 'Third answer']); assert.ok(items.filter(i => i.kind === 'tool').every(i => i.status === 'done')); assert.equal(new Set(items.map(i => i.id)).size, items.length);
  /* the summary names a message that was never written down: then what stands last before it in the file is the way on */
  const lost = all.map(m => m.uuid === 'c2' ? { ...m, logicalParentUuid: 'never-written' } : m), helper = { ...told('z1', null, text('Words of a helper')), isSidechain: true }; lost.splice(lost.findIndex(m => m.uuid === 'c2'), 0, helper); fs.writeFileSync(path.join(root, 'p', `${id}.jsonl`), lost.map(m => JSON.stringify(m)).join('\n'));
  assert.deepEqual(toItems(await wholeSession(id, { read, root })).map(i => i.text || i.name), items.map(i => i.text || i.name));
  assert.equal((await wholeSession(id, { read, root: path.join(root, 'nothing') })).length, 3); assert.equal((await wholeSession('../x', { read, root })).length, 3); const short = all.slice(0, 7); assert.equal(await wholeSession(id, { read: async () => short, root }), short); fs.rmSync(root, { recursive: true });
});
