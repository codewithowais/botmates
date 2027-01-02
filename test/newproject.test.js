import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store, isFresh } from '../server/store.js';
import { managerPrompt, rulesFor } from '../server/standards.js';
import { progress, proofOf } from '../server/progress.js';
import { Desk } from '../server/desk.js';
import { Budget } from '../server/budget.js';
import { Runner } from '../server/runner.js';
import { countUse } from '../server/extras.js';
import { Journeys } from '../server/journey.js';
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
test('while a long turn goes on, the task shows the estimate and not the price of the last turn', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { used: { cost: 1, input: 5, output: 7 }, spent: 1, work: { state: 'ready' } }); let state = 'working';
  const runner = { live: new Map(), status: () => state, requests: () => [] }, desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, awake: false }); runner.live.set(c.id, { items: [], bill: { sum: .5049 } }); desk.budget = new Budget({ store, runner });
  assert.deepEqual(desk.view(c).used, { cost: 1.5, input: 5, output: 7 }); state = 'idle'; assert.equal(desk.view(c).used.cost, 1);
});
test('Claude Code began to count anew, for example after another model: the task and the product plan still know all that was used', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { work: { state: 'ready' } }), says = (cost, out) => countUse(store, c, { total_cost_usd: cost, modelUsage: { a: { inputTokens: 1, outputTokens: out } }, service: 'claude' });
  const runner = { live: new Map(), status: () => 'idle', requests: () => [] }, desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, awake: false }); desk.budget = new Budget({ store, runner }); const all = new Journeys({ store, desk, runner }), j = { plan: c.id, phases: [], most: 10 }; all.wait = (x, why) => { x.why = why; };
  says(9, 900); says(2, 100); assert.equal(desk.budget.spent(c), 11); assert.equal(all.spent(j), 11); assert.equal(all.held(j), true, 'the limit of the plan is reached'); assert.equal(j.why, 'money'); assert.equal(desk.view(c).used.cost, 11); all.close();
});
test('a task that stopped at its limit says so on the board', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { spent: 2.01, interrupted: 'budget', work: { state: 'ready', files: 3 } });
  const desk = new Desk({ store, runner: { live: new Map(), status: () => 'idle', requests: () => [], items: async () => [{ id: 'a', kind: 'text', text: 'Testing follows.' }] }, dataDir: dir, changed: () => {}, awake: false }); c.interrupted = 'budget'; desk.budget = new Budget({ store, runner: desk.runner }); desk.budget.data.task = 2;
  assert.match((await desk.peek(c.id)).lines.at(-1).text, /used about \$2\.01\. Its limit is \$2\.00/);
});
test('after a restart, an agent that was cut off is not shown as done, and one that finished keeps its report', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { sessionId: 's' });
  const gave = (id, who, agentId) => [{ type: 'assistant', uuid: id, message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who } }] } }, { type: 'user', uuid: id + 'r', message: { content: [{ type: 'tool_result', tool_use_id: id, content: `Async agent launched successfully.\nagentId: ${agentId} (internal)` }] } }];
  const step = (name, input = {}) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x', name, input }] } }), helpers = { cut: [step('Bash')], full: [step('Bash'), step('SubagentHandback', { message: 'All built.' }), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } }], said: [{ type: 'assistant', message: { content: [{ type: 'text', text: 'Looks good.' }] } }], none: [] };
  const r = new Runner(store, () => {}, { elsewhere: () => null, readSession: async () => [...gave('1', 'reviewer', 'cut'), ...gave('2', 'engineer', 'full'), ...gave('3', 'qa', 'said'), ...gave('4', 'product', 'none')], readHelper: async (_, id) => helpers[id] });
  assert.deepEqual((await r.items(c)).map(i => [i.who, i.status, i.result]), [['reviewer', 'failed', undefined], ['engineer', 'done', 'All built.'], ['qa', 'done', 'Looks good.'], ['product', 'done', undefined]]);
});
test('after a stop the manager is told whose work was cut off', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), got = [];
  const call = (id, who, status) => [{ type: 'assistant', uuid: id, message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, description: `the ${who} part` } }] } }, { type: 'user', uuid: id + 'n', message: { content: `<task-notification>\n<tool-use-id>${id}</tool-use-id>\n<status>${status}</status>\n<summary>x</summary>\n</task-notification>` } }];
  const r = new Runner(store, () => {}, { elsewhere: () => null, readHelper: async () => [], readSession: async () => [{ type: 'user', uuid: 'u', message: { content: 'build it' } }, ...call('1', 'engineer', 'completed'), ...call('2', 'reviewer', 'stopped')], query: ({ prompt }) => Object.assign((async function* () { for await (const m of prompt) { got.push(m.message.content); yield { type: 'result', subtype: 'success' }; } })(), { setPermissionMode: async () => {}, interrupt: async () => {}, close() {} }) });
  const c = store.newChat(p.id, null, { sessionId: 's', interrupted: 'budget' }); await r.send(c, 'go on'); for (let i = 0; i < 100 && !got.length; i++) await new Promise(r => setTimeout(r, 5));
  assert.match(got[0], /stopped before they handed in a report: reviewer \(the reviewer part\)\. That work is not done/); assert.doesNotMatch(got[0], /engineer/); assert.equal((await r.items(c)).at(-1).text, 'go on');
  delete c.interrupted; await r.send(c, 'thanks'); for (let i = 0; i < 100 && got.length < 2; i++) await new Promise(r => setTimeout(r, 5)); assert.equal(got[1], 'thanks'); r.closeAll();
});
test('the report of an agent reaches the task, also when Claude Code hands it over on its own way', async () => {
  const NOTE = 'This agent\'s report was delivered to you as a message from "k" (its SubagentHandback call). Read it there; it is not repeated here.', shot = 'PASS\n![The day](/p/day.png)';
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { sessionId: 's' }), r = new Runner(store, () => {}, { elsewhere: () => null, readHelper: async () => [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'h', name: 'SubagentHandback', input: { message: shot } }] } }], readSession: async () => [{ type: 'assistant', uuid: '1', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'qa' } }] } }, { type: 'user', uuid: '2', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'Async agent launched successfully.\nagentId: k' }] } }, { type: 'user', uuid: '3', message: { content: `<task-notification>\n<tool-use-id>a</tool-use-id>\n<status>completed</status>\n<result>${NOTE}</result>\n</task-notification>` } }] });
  const saved = await r.items(c); assert.equal(saved[0].result, shot); assert.deepEqual(proofOf(saved), [{ alt: 'The day', path: '/p/day.png' }]);
  const l = { chat: store.newChat(p.id, null), items: [], work: new Map(), tools: new Map(), inner: new Map(), pending: new Map(), helpers: new Map(), count: {} }; r.live.set(l.chat.id, l);
  r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'qa', prompt: 'x' } }] } }); r.handle(l, { type: 'system', subtype: 'task_started', task_id: 'k', tool_use_id: 'a' });
  r.handle(l, { type: 'assistant', parent_tool_use_id: 'a', agent_id: 'k', message: { content: [{ type: 'tool_use', id: 'h', name: 'SubagentHandback', input: { message: shot } }] } }); r.handle(l, { type: 'system', subtype: 'task_notification', task_id: 'k', tool_use_id: 'a', status: 'completed', summary: NOTE });
  assert.equal(l.items[0].result, shot); assert.equal(l.items[0].status, 'done'); assert.equal(proofOf(l.items).length, 1); clearInterval(l.watch); clearTimeout(l.idle);
});
test('a finished task shows its answer from the beginning', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { work: { state: 'ready' } }); let state = 'idle'; const text = 'It works. ' + 'x'.repeat(5000) + ' the end';
  const runner = { live: new Map([[c.id, { items: [] }]]), status: () => state, requests: () => [], items: async () => [{ id: 'a', kind: 'text', text }] }, desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, awake: false });
  assert.match((await desk.peek(c.id)).lines[0].text, /^It works\..*\u2026$/); state = 'working'; assert.match((await desk.peek(c.id)).lines[0].text, /the end$/);
});
test('the manager may not leave out a review or hide a step that did not happen', () => {
  const m = managerPrompt([{ name: 'qa', title: 'x' }, { name: 'security-reviewer', title: 'y' }], false);
  assert.match(m, /somebody who did not write it reads the diff, also for a small change/); assert.match(m, /never reported is not done/); assert.match(m, /First the owner.s part, at most eight short lines in everyday words/); assert.match(m, /A step that did not happen belongs there too/); assert.match(m, /owner's language and everyday words/); assert.match(rulesFor('qa', '/p'), /three to five checks/);
});
test('the board says itself what nobody did', async () => {
  const { gaps, proud } = await import('../web/board.js'), step = state => ({ who: 'x', state }), t = (...s) => ({ steps: s });
  assert.equal(proud(t(null, null, step('done'), null, step('done'), null)), 'Built and tested. Not reviewed'); assert.equal(proud(t(null, null, step('done'), step('done'), step('done'), null)), 'Built, reviewed and tested');
  assert.equal(gaps(t(null, null, step('done'), null, step('done'), null)), 'Not reviewed'); assert.equal(gaps(t(null, null, step('done'), step('failed'), null, null)), 'Not reviewed and not tested');
  assert.equal(gaps(t(null, null, step('done'), step('done'), step('done'), null)), ''); assert.equal(gaps(t(null, null, null, null, null, null)), ''); assert.equal(gaps({}), '');
});
test('a review counts as a review, whoever of the others does it', () => {
  const i = (who, job, status = 'done') => ({ kind: 'tool', who, job, status }), at = items => progress(items).map(s => s?.who || null);
  assert.deepEqual(at([i('frontend-engineer', 'Merge'), i('architect', 'Review merged app.js')]), [null, null, 'frontend-engineer', 'architect', null, null]);
  assert.deepEqual(at([i('architect', 'Review the request'), i('frontend-engineer', 'Build')]), [null, 'architect', 'frontend-engineer', null, null, null]);
  assert.deepEqual(at([i('frontend-engineer', 'Build'), i('architect', 'Design the next part')]), [null, 'architect', 'frontend-engineer', null, null, null]);
});
