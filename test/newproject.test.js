import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store, isFresh } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { createApp } from '../server/index.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-new-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');

test('a new project may begin with a folder that is not there yet, and only when the owner says so', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), there = path.join(dir, 'clinic');
  assert.throws(() => store.addProject(there), e => e.missing === true && /no folder/.test(e.message)); assert.equal(fs.existsSync(there), false);
  assert.equal(store.addProject(there, 'Clinic', true).path, there); assert.ok(fs.statSync(there).isDirectory());
  assert.throws(() => store.addProject(path.join(dir, 'no', 'such', 'place'), '', true), e => !e.missing && /no folder/.test(e.message));   /* a typing mistake must not make a whole tree */
});
test('a folder with nothing in it but hidden files is new', () => {
  const dir = temp(); assert.equal(isFresh(dir), true); fs.mkdirSync(path.join(dir, '.claude')); assert.equal(isFresh(dir), true); fs.writeFileSync(path.join(dir, 'a.txt'), ''); assert.equal(isFresh(dir), false); assert.equal(isFresh(path.join(dir, 'gone')), false);
});
test('the team for an empty folder is chosen from what the owner wants to build', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), asked = [], p = store.addProject(path.join(dir, 'app'), '', true);
  const r = new Runner(store, () => {}, { query: o => { asked.push(o); return (async function* () { yield { type: 'result', total_cost_usd: .02, modelUsage: { x: { inputTokens: 100, outputTokens: 10 } }, structured_output: { summary: 'ok', domain: '', roles: [] } }; })(); } });
  await assert.rejects(r.suggest(p), /what you want to build/); assert.equal(asked.length, 0);
  await r.suggest(p, 'an appointment book for a clinic'); assert.match(asked[0].prompt, /an appointment book for a clinic/); assert.match(asked[0].options.systemPrompt, /at least one .*builds.*and one .*tests/s); assert.deepEqual(asked[0].options.tools, []);
  /* and it counts in what was used today */
  assert.equal(Object.values(Object.values(store.data.usage)[0])[0].cost, .02);
});
test('the page can make the folder, and knows that a project is empty', async t => {
  const dir = temp(), a = createApp({ dataDir: path.join(dir, 'data'), sessions: async () => [], runnerOptions: { query: () => {} } }); await new Promise(r => a.server.listen(0, '127.0.0.1', r)); t.after(() => a.server.close());
  const at = `http://127.0.0.1:${a.server.address().port}`, call = (u, b) => fetch(at + u, b ? { method: 'POST', headers: { origin: at, 'x-botmates': '1', 'x-botmates-key': a.key }, body: JSON.stringify(b) } : { headers: { 'x-botmates-key': a.key } }).then(r => r.json());
  assert.equal((await call('/api/projects', { path: path.join(dir, 'x') })).missing, true); assert.ok((await call('/api/projects', { path: path.join(dir, 'x'), make: true })).id);
  assert.equal((await call('/api/state')).projects.find(p => p.name === 'x').fresh, true);
});
test('a question brings the text it speaks about, because the board does not show the chat', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true); let answer;
  const r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt, options }) => Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 'a' }; yield { type: 'assistant', message: { content: [{ type: 'text', text: 'Plan: a page and a database.' }] } }; answer = await options.canUseTool('AskUserQuestion', { questions: [{ question: 'Build the plan above?', options: [{ label: 'Yes' }] }] }, {}); await options.canUseTool('Bash', { command: 'ls' }, {}); yield { type: 'result', subtype: 'success', text: m }; } })(), { setPermissionMode: async () => {}, interrupt: async () => {}, close() {} }) });
  const c = store.newChat(p.id, null), until = async f => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 5)); assert.ok(f()); }; await r.send(c, 'build it');
  await until(() => r.requests(c.id).length); const [q] = r.requests(c.id); assert.equal(q.said, 'Plan: a page and a database.'); r.answer(c.id, q.id, { decision: 'allow', answers: { 'Build the plan above?': 'Yes' } });
  await until(() => answer && r.requests(c.id).length); assert.equal(r.requests(c.id)[0].said, ''); r.closeAll();
});
