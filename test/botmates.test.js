import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { cleanUserText, toItems } from '../server/messages.js';
import { Store, parseAgent } from '../server/store.js';
import { Runner, childEnv } from '../server/runner.js';
import { allowed, createApp as make } from '../server/index.js';

/* each test server's own key goes along with the requests to it */
const keys = new Map(), createApp = o => { const a = make(o); a.server.on('listening', () => keys.set(String(a.server.address().port), a.key)); return a; };
const fetch = (url, o = {}) => globalThis.fetch(url, { ...o, headers: { ...o.headers, 'x-botmates-key': keys.get(new URL(url).port) } });

const WIN = process.platform === 'win32', notHere = WIN && { skip: 'uses a shell script or a tool Windows does not have' } || {};
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');   /* never the real folder in your home */
const setup = () => { const dir = temp(), store = new Store(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'app')); return { dir, store, project: store.addProject(path.join(dir, 'app')) }; };
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };

test('user messages lose the app notes around them', () => {
  assert.equal(cleanUserText('<system-reminder>\nsecret\n</system-reminder>\nsalam'), 'salam');
  assert.equal(cleanUserText('<command-name>/team-feedback</command-name><command-args>qa missed it</command-args>'), '/team-feedback qa missed it');
  assert.equal(cleanUserText('<task-notification>x</task-notification>'), null);
  assert.equal(cleanUserText('The coordinator sent a message while you were working:\nsalam\n\nAddress this before completing your current task.'), 'salam');
  assert.equal(cleanUserText('[handback-send-enforce] Your report'), null);
});
test('a saved chat becomes items with tool results attached', () => {
  const items = toItems([
    { type: 'user', uuid: 'a', message: { content: 'hi' } },
    { type: 'assistant', uuid: 'b', message: { content: [{ type: 'thinking', thinking: 'x' }, { type: 'tool_use', id: 't', name: 'Read', input: { file_path: '/a/b.js' } }] } },
    { type: 'user', uuid: 'c', message: { content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content: 'nope' }] } },
    { type: 'assistant', uuid: 'd', message: { content: [{ type: 'text', text: 'done' }] } }]);
  assert.deepEqual(items.map(i => i.kind), ['user', 'tool', 'text']);
  assert.deepEqual([items[1].summary, items[1].status, items[1].result], ['Read b.js', 'failed', 'nope']);
});
test('agents are read, created, and never overwritten', () => {
  assert.equal(parseAgent('---\nname: qa\ndescription: "Tests things. Use after review."\n---\nBody', 'x').title, 'Tests things');
  /* quotes inside quotes, and words that begin on the next line: the same as in the profile */
  const d = text => { const a = parseAgent(`---\nname: qa\n${text}\nmodel: opus\n# a note\n---\nBody`, 'x'); assert.equal(a.model, 'opus'); return [a.title, a.description]; };
  assert.deepEqual(d(`description: ${JSON.stringify('Checks the "Order" page')}`), ['Checks the "Order" page', 'Checks the "Order" page']); assert.deepEqual(d("description: 'It''s for the shop'"), ["It's for the shop", "It's for the shop"]);
  for (const sign of ['>', '>-', '|', '|-']) assert.deepEqual(d(`description: ${sign}\n  Reviews each change\n  with care. Use after building.`), ['Reviews each change with care', 'Reviews each change with care. Use after building.']);
  assert.deepEqual(d('description: Reviews each change\n  with care'), ['Reviews each change with care', 'Reviews each change with care']); assert.deepEqual(d('description: "C:\\dir is \\ours"'), ['C:\\dir is \\ours', 'C:\\dir is \\ours']); assert.deepEqual(d('description: "a" and "b"'), ['"a" and "b"', '"a" and "b"']);
  const { store, project } = setup();
  assert.equal(store.createAgent(project.id, { name: '../../Evil Agent', title: 'helps: with "x"\nname: other', instructions: 'Do it' }), 'evil-agent');
  const [a] = store.agents(project);
  assert.deepEqual([a.name, a.instructions], ['evil-agent', 'Do it']);
  assert.throws(() => store.createAgent(project.id, { name: 'evil agent', title: 'again' }), /already works/);
});
test('home and root folders are refused', () => {
  const { store } = setup();
  assert.throws(() => store.addProject('~'), /whole home/); assert.throws(() => store.addProject('/'), /whole home/); assert.throws(() => store.addProject('app'), /full folder path/);
});
test('only the page on this computer may use the server', () => {
  const ok = { host: 'localhost:4747', origin: 'http://localhost:4747', 'x-botmates': '1' }, r = (method, headers) => allowed({ method, headers, url: '/api/state' }, 4747);
  assert.ok(r('POST', ok)); assert.ok(r('GET', { host: '127.0.0.1:4747' }));
  assert.ok(!r('GET', { host: 'evil.example:4747' })); assert.ok(!r('POST', { ...ok, origin: 'https://evil.example' }));
  assert.ok(!r('POST', { host: ok.host })); assert.ok(!r('POST', { ...ok, 'x-botmates': undefined })); assert.ok(!r('GET', { host: ok.host, 'sec-fetch-site': 'cross-site' }));
});
test('the plan login is used unless an API key is chosen', () => {
  assert.deepEqual(childEnv({ ANTHROPIC_API_KEY: 'k', CLAUDECODE: '1', PATH: 'p' }), { PATH: 'p' });
  assert.equal(childEnv({ ANTHROPIC_API_KEY: 'k', BOTMATES_USE_API_KEY: '1' }).ANTHROPIC_API_KEY, 'k');
});

/* A stand-in for Claude Code that asks permission for each message */
const fake = seen => ({ prompt, options }) => {
  seen.options = options;
  const g = (async function* () {
    for await (const m of prompt) {
      yield { type: 'system', subtype: 'init', session_id: 'session-1' };
      yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Look' } } };
      yield { type: 'assistant', message: { content: [{ type: 'text', text: 'Looking' }] } };
      yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }] } };
      const ctl = new AbortController(); seen.abort = ctl;
      seen.answer = await options.canUseTool('Bash', { command: 'ls' }, { signal: ctl.signal, suggestions: [{ type: 'addRules', destination: 'localSettings' }] });
      yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: m.message.content }] } };
      yield { type: 'result', subtype: 'success', is_error: false };
    }
  })();
  return Object.assign(g, { interrupt: async () => seen.abort.abort(), setPermissionMode: async () => {}, close() {} });
};
test('a chat streams, waits for permission, and remembers its session', async () => {
  const { store, project } = setup(), seen = {}, events = [], r = new Runner(store, e => events.push(e), { query: fake(seen) });
  const c = store.newChat(project.id, null);
  await r.send(c, 'salam', 'bypassPermissions');
  await until(() => r.status(c.id) === 'waiting');
  assert.equal(seen.options.permissionMode, 'default');
  assert.equal(c.sessionId, 'session-1');
  const [req] = r.requests(c.id);
  r.answer(c.id, req.id, { decision: 'remember' });
  await until(() => r.status(c.id) === 'idle');
  assert.equal(seen.answer.updatedPermissions[0].destination, 'session');
  assert.deepEqual((await r.items(c)).map(i => [i.kind, i.text || i.status]), [['user', 'salam'], ['text', 'Looking'], ['tool', 'done']]);
  assert.throws(() => r.answer(c.id, req.id, { decision: 'allow' }), /already answered/);
  r.close(c.id); await until(() => !r.live.size);
});
test('stopping cancels a waiting permission', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen) }), c = store.newChat(project.id, null);
  await r.send(c, 'go'); await until(() => r.status(c.id) === 'waiting');
  await r.stop(c.id); await until(() => r.status(c.id) === 'idle');
  assert.equal(seen.answer.behavior, 'deny'); assert.equal((await r.items(c)).at(-1).text, 'You stopped this.');
  r.close(c.id);
});
test('a past chat from another Claude window continues in a copy', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen), readSession: async () => [{ type: 'user', uuid: 'a', message: { content: 'old' } }] });
  const c = store.newChat(project.id, null, { copyOf: 'original' });
  await r.send(c, 'more'); await until(() => r.status(c.id) === 'waiting');
  assert.deepEqual([seen.options.resume, seen.options.forkSession], ['original', true]);
  assert.deepEqual([c.sessionId, c.copyOf], ['session-1', undefined]);
  await r.stop(c.id); r.close(c.id);
});
test('the manager is told to run the whole team', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen) });
  store.createAgent(project.id, { name: 'qa', title: 'Tests' });
  const c = store.newChat(project.id, null); await r.send(c, 'go'); await until(() => r.status(c.id) === 'waiting');
  assert.match(seen.options.systemPrompt.append, /Your team:\n- qa: Tests[\s\S]*Never ask the owner to speak to an agent/);
  await r.stop(c.id); r.close(c.id);
});
test('an agent sent to the background counts as working until its notice', () => {
  const { store, project } = setup(), r = new Runner(store, () => {}), chat = store.newChat(project.id, null);
  const l = { chat, items: [], tools: new Map(), inner: new Map(), work: new Map(), pending: new Map(), helpers: new Map(), working: true, streaming: null };
  r.live.set(chat.id, l);
  r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'qa', description: 'Test it', prompt: 'x' } }] } });
  r.handle(l, { type: 'system', subtype: 'task_started', task_id: 'k', tool_use_id: 'a' });
  r.handle(l, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'Async agent launched successfully. secret' }] } });
  r.handle(l, { type: 'result', subtype: 'success' });
  assert.deepEqual([r.status(chat.id), r.team(chat.id)], ['working', ['qa']]);
  r.handle(l, { type: 'system', subtype: 'task_notification', task_id: 'k', tool_use_id: 'a', status: 'completed', summary: 'PASS' });
  r.handle(l, { type: 'result', subtype: 'success' });
  assert.deepEqual([r.status(chat.id), l.items[0].status, l.items[0].result], ['idle', 'done', 'PASS']);
  clearTimeout(l.idle);
});
test('saving a profile keeps unknown fields and refuses stale copies', async () => {
  const { readProfile, saveProfile } = await import('../server/profile.js');
  const { dir, project } = setup(), home = path.join(dir, 'home'), f = path.join(project.path, '.claude/agents/cto.md');
  for (const [p, t] of [[f, '---\nname: cto\ndescription: >\n  Leads\n  design\nskills:\n  - old\ncolor: red\nhooks:\n  Stop:\n    - x\n---\nLead.\n'], [path.join(home, '.claude/skills/finance/SKILL.md'), '---\nname: finance\ndescription: Money\n---\n'], [path.join(project.path, 'docs/team/domain.md'), 'Paint\n']]) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
  const p = readProfile(project, 'cto', home);
  assert.deepEqual([p.description, p.skills, p.available.map(a => a.name), p.knowledge[0].text], ['Leads design', ['old'], ['finance', 'old'], 'Paint\n']);
  saveProfile(project, 'cto', { ...p, skills: ['old', 'finance'], instructions: 'Lead well.', knowledge: { domain: { text: 'Paint and money', version: p.knowledge[0].version } } });
  const text = fs.readFileSync(f, 'utf8');
  assert.match(text, /description: >\n  Leads\n  design\nskills: old, finance\ncolor: red\nhooks:\n  Stop:\n    - x\n---\nLead well\.\n$/);
  assert.equal(fs.readFileSync(path.join(project.path, 'docs/team/domain.md'), 'utf8'), 'Paint and money\n');
  assert.throws(() => saveProfile(project, 'cto', { ...p, knowledge: {} }), /changed somewhere else/);
});

test('an agent chat reaches the agent through the manager and shows its work', async () => {
  const { store, project } = setup(), sent = [], r = new Runner(store, () => {}, { elsewhere: () => null, readSession: async () => [], readHelper: async () => [], query: ({ prompt }) => Object.assign((async function* () {
    for await (const m of prompt) { sent.push(m.message.content);
      if (sent.length > 1) continue;
      yield { type: 'system', subtype: 'init', session_id: 's' };
      yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'qa', description: 'Test', prompt: 'Test it all' } }] } };
      yield { type: 'system', subtype: 'task_started', task_id: 'k1', tool_use_id: 'a' };
      yield { type: 'assistant', parent_tool_use_id: 'a', message: { content: [{ type: 'text', text: 'Looking' }] } };
      yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }) });
  const m = store.newChat(project.id, null); await r.send(m, 'go', 'auto'); await until(() => r.live.get(m.id)?.work.get('qa')?.length === 2);
  const run = await r.runFor(m, 'qa'); assert.equal(run.agentId, 'k1'); assert.equal(await r.runFor(m, 'qa', Date.now() + 1000) ?? null, null);
  await r.relay(m, run, 'phone bhi dekho', 'auto'); await until(() => sent.length === 2);
  assert.match(sent[1], /^\[Message from the owner for qa, agentId k1\.[^\]]*\]\nphone bhi dekho$/);
  assert.deepEqual((await r.work(m)).get('qa').map(i => [i.kind, i.text]), [['task', 'Test it all'], ['text', 'Looking'], ['user', 'phone bhi dekho']]);
  assert.equal((await r.items(m)).at(-1).text, 'To qa: phone bhi dekho'); assert.equal(m.mode, 'auto');
  /* a second chat may not edit while this one works */
  const l2 = { chat: { projectId: project.id }, since: Date.now() + 5 }; assert.equal(r.taken(l2).hookSpecificOutput.permissionDecision, 'deny'); assert.deepEqual(r.taken(r.live.get(m.id)), {});
  await r.stop(m.id); assert.equal(r.status(m.id), 'idle'); assert.deepEqual(r.taken(l2), {});
});
test('a chat open in another window is not written to', async () => {
  const { store, project } = setup(); let other = { busy: false, app: 'x' }, seen = {};
  const r = new Runner(store, () => {}, { query: fake(seen), elsewhere: () => other, readSession: async () => [] }), c = store.newChat(project.id, null, { sessionId: 's' });
  assert.deepEqual(await r.send(c, 'hi'), { elsewhere: other }); assert.equal(r.live.size, 0);
  other = { busy: true, app: 'x' }; assert.ok((await r.send(c, 'hi', 'default', true)).elsewhere);
  other = { busy: false, app: 'x' }; assert.equal(await r.send(c, 'hi', 'default', true), undefined); assert.equal(seen.options.resume, 's'); r.close(c.id);
});
test('running chats are found by session, and commands are quoted', async () => {
  const { openElsewhere, resumeCommand } = await import('../server/elsewhere.js'), dir = temp();
  fs.writeFileSync(path.join(dir, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: 's', status: 'idle', entrypoint: 'sdk-ts' })); fs.writeFileSync(path.join(dir, '999999.json'), JSON.stringify({ pid: 999999, sessionId: 'gone' }));
  assert.equal(openElsewhere('s', false, dir).busy, false); assert.equal(openElsewhere('s', true, dir), null); assert.equal(openElsewhere('gone', false, dir), null);
  assert.equal(resumeCommand("/a/it's $(x)", { sessionId: 'id', agent: 'qa' }, false, false), "cd '/a/it'\\''s $(x)' && claude --agent 'qa' --resume id");
});
test('a saved chat learns from the notice how background work ended', () => {
  const [i] = toItems([{ type: 'assistant', uuid: 'a', message: { content: [{ type: 'tool_use', id: 't', name: 'Agent', input: { subagent_type: 'qa', prompt: 'x' } }] } },
    { type: 'user', uuid: 'b', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'Async agent launched successfully.\nagentId: abc1 (internal)' }] } },
    { type: 'user', uuid: 'c', message: { content: '<task-notification>\n<tool-use-id>t</tool-use-id>\n<status>completed</status>\n<result>PASS</result>\n</task-notification>' } }]);
  assert.deepEqual([i.agentId, i.status, i.result], ['abc1', 'done', 'PASS']);
});

test('builders at the same time cannot write over each other, and never more than the most begin', async () => {
  const { store, project, dir } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen), limits: { builders: 3 } }), chat = store.newChat(project.id, null); await r.send(chat, 'go'); await until(() => r.requests(chat.id).length); const l = r.live.get(chat.id), h = seen.options.hooks;
  const fire = async (event, i) => { for (const m of h[event]) if (!m.matcher || new RegExp(`^(${m.matcher})$`).test(i.tool_name)) for (const f of m.hooks) { const o = (await f({ hook_event_name: event, cwd: project.path, ...i })).hookSpecificOutput; if (o?.permissionDecision === 'deny') return o.permissionDecisionReason; } return ''; };
  const call = (id, who, job) => r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, description: job, run_in_background: true } }] } }), go = (id, who, job, agent = `${id}k`) => { call(id, who, job); r.handle(l, { type: 'system', subtype: 'task_started', task_id: agent, tool_use_id: id }); }, over = (id, status = 'completed', agent = `${id}k`) => r.handle(l, { type: 'system', subtype: 'task_notification', task_id: agent, tool_use_id: id, status, summary: 'x' });
  let n = 0; const edit = (agent_id, f, tool_name = 'Edit') => ({ agent_id, tool_name, tool_use_id: `w${++n}`, tool_input: { file_path: path.join(project.path, f), old_string: `${n}` } }), tries = (...a) => fire('PreToolUse', edit(...a)), write = async (...a) => { const i = edit(...a), no = await fire('PreToolUse', i); if (!no) await fire('PostToolUse', i); return no; };
  go('a', 'frontend', 'Orders: screens'); go('b', 'frontend', 'Stock: screens');
  assert.equal(await write('ak', 'src/orders.js'), ''); const no = await write('bk', 'src/orders.js', 'Write'); assert.match(no, /frontend \(Orders\) is at work and has written this file/); assert.match(no, /into your report/); assert.match(await write(undefined, 'src/../src/orders.js'), /Send frontend \(Orders\)/, 'the manager too');
  assert.equal(await write('ak', 'src/orders.js'), '', 'its own file'); assert.equal(await write('bk', 'src/stock.js'), ''); assert.equal(await write('nobody', 'src/orders.js'), '', 'who is not known is not stopped');
  /* a try that failed, or that the owner refused, wrote nothing */
  assert.equal(await tries('ak', 'src/new.js'), ''); assert.equal(await write('bk', 'src/new.js'), '');
  /* woken before the notice of its first end is there: its own file is still its own */
  go('b2', 'frontend', 'x', 'bk'); assert.equal(await write('bk', 'src/stock.js'), ''); over('b2', 'completed', 'bk');
  /* it ended, in whatever way: the file is free, also when the same agent works again on something else */
  over('a', 'failed'); assert.equal(await write('bk', 'src/orders.js'), ''); r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c', name: 'SendMessage', input: { to: 'ak', message: 'again' } }] } }); r.handle(l, { type: 'system', subtype: 'task_started', task_id: 'ak', tool_use_id: 'c' }); assert.equal(l.tools.get('c').part, 'Orders'); assert.deepEqual(l.tools.get('c').beside, ['b']);
  assert.match(await write('ak', 'src/orders.js'), /frontend \(Stock\)/); over('b'); assert.equal(await write('ak', 'src/orders.js'), '');
  /* one works now. Two more may begin, and a reviewer always; the next builder waits */
  const starts = async (id, who) => { call(id, who, `${id}: x`); return fire('PreToolUse', { tool_name: 'Agent', tool_use_id: id, tool_input: { subagent_type: who, prompt: id } }); };
  assert.equal(await starts('d', 'backend'), ''); assert.equal(await starts('e', 'frontend'), ''); assert.match(await starts('f', 'frontend'), /3 builders are at work.*was not started/); assert.equal(await starts('g', 'reviewer'), ''); assert.equal(l.tools.get('g').early, true); over('c', 'completed', 'ak'); r.handle(l, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'f', is_error: true, content: 'no' }] } }); assert.equal(await starts('h', 'frontend'), '');
  /* what several of one name write in one chat keeps its module, and each report stands once */
  go('i', 'qa', 'Orders: test'); go('j', 'qa', 'Stock: test'); const says = (id, b) => r.handle(l, { type: 'assistant', parent_tool_use_id: id, agent_id: `${id}k`, message: { content: [b] } }); says('i', { type: 'text', text: 'Fine' }); says('j', { type: 'text', text: 'Also' }); says('i', { type: 'tool_use', id: 'x', name: 'SubagentHandback', input: { message: 'Fine. PASS' } }); assert.deepEqual(l.work.get('qa').filter(i => i.kind === 'text').map(i => [i.part, i.text]), [['Orders', 'Fine. PASS'], ['Stock', 'Also']]);
  /* the board gets everybody who is at work, each with the module */
  const { Desk } = await import('../server/desk.js'), { Copies } = await import('../server/tasks.js'), desk = new Desk({ store, runner: r, dataDir: dir, changed: () => {}, copies: new Copies(path.join(dir, 'data')), awake: false }), crew = desk.view(chat).crew; assert.deepEqual(crew.filter(x => x.who === 'qa').map(x => [x.part, x.text]), [['Orders', 'Hand in its report'], ['Stock', 'Stock: test']]);
  /* a stop frees every file */
  go('m', 'frontend', 'Mail: screen'); go('o', 'frontend', 'Log: screen'); assert.equal(await write('mk', 'src/mail.js'), ''); assert.match(await write(undefined, 'src/mail.js'), /Mail/); await r.stop(chat.id); assert.equal(await write(undefined, 'src/mail.js'), '');
  r.close(chat.id);
});

test('every way to start a builder counts, none counts twice, and asking for ever is stopped', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen), limits: { builders: 2, pause: 0 } }), chat = store.newChat(project.id, null); await r.send(chat, 'go'); await until(() => r.requests(chat.id).length); const l = r.live.get(chat.id), hook = seen.options.hooks.PreToolUse[0].hooks[0];
  const use = (id, name, input) => r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }), ask = async (id, name, input) => { use(id, name, input); return (await hook({ tool_name: name, tool_input: input, tool_use_id: id })).hookSpecificOutput?.permissionDecisionReason || ''; }, begin = (id, agent) => r.handle(l, { type: 'system', subtype: 'task_started', task_id: agent, tool_use_id: id }), over = (id, agent) => r.handle(l, { type: 'system', subtype: 'task_notification', task_id: agent, tool_use_id: id, status: 'completed', summary: 'x' }), agent = (id, input = {}) => ask(id, 'Agent', { description: id, prompt: id, ...input }), wake = (id, to) => ask(id, 'SendMessage', { to, message: id });
  assert.equal(await agent('a', { subagent_type: 'frontend', name: 'Orla' }), ''); begin('a', 'ak'); over('a', 'ak'); assert.equal(await agent('b', { subagent_type: 'frontend', name: 'Bela' }), ''); begin('b', 'bk'); assert.equal(await agent('c'), '', 'no kind: it can do everything'); begin('c', 'ck');
  /* two at work: a finished one may not come back by a message, under its number or its name, and one at work may be written to */
  assert.match(await wake('d', 'ak'), /2 builders are at work/); assert.match(await wake('e', 'Orla'), /2 builders/); assert.match(await agent('f'), /2 builders/); assert.equal(await wake('g', 'bk'), ''); assert.equal(await wake('g2', 'Bela'), ''); assert.equal(await wake('g3', 'frontend'), ''); assert.equal(await agent('h', { subagent_type: 'reviewer' }), ''); begin('h', 'hk'); over('h', 'hk'); assert.equal(await wake('i', 'hk'), '', 'a reviewer');
  /* the next one that starts ends the count; two messages to the same one are one start */
  over('b', 'bk'); assert.equal(await wake('j', 'ak'), ''); assert.equal(await wake('k', 'ak'), ''); assert.match(await wake('m', 'bk'), /2 builders/, 'the woken one counts before it has said a word');
  /* the name of a module on a permission slip cannot turn or hide a word */
  l.helpers.set('z', { who: 'qa', part: 'Pay\u202eyap' }); void r.ask(l, 'Bash', { command: 'ls' }, { agentID: 'z', signal: new AbortController().signal, suggestions: [] }); await until(() => r.requests(chat.id).some(x => x.helper === 'qa')); assert.equal(r.requests(chat.id).find(x => x.helper === 'qa').part, 'Pay\u2039U+202E\u203ayap');
  /* Many modules one after the other are no mistake, and those at work are never stopped for it. The very same start again and again, while nothing happens, only ends the turn: the next report wakes the manager. */
  for (let i = 0; i < 6; i++) assert.match(await agent(`n${i}`, { subagent_type: 'frontend' }), /2 builders/); const same = async (i, description = 'Again') => { use(`s${i}`, 'Agent', {}); return hook({ tool_name: 'Agent', tool_input: { subagent_type: 'frontend', description }, tool_use_id: `s${i}` }); };
  for (let i = 0; i < 4; i++) assert.equal((await same(i)).continue, undefined); const rest = await same(4); assert.equal(rest.continue, false); assert.equal(rest.hookSpecificOutput.permissionDecision, 'deny'); await new Promise(f => setTimeout(f, 20)); assert.equal(l.stopping, false); assert.equal(l.count.over, 0);
  begin('k', 'ak'); over('k', 'ak');
  assert.equal((await same(5)).continue, undefined, 'somebody has finished');
  /* the same in other words each time: twelve refusals in all are borne, the one just now among them */
  const other = []; for (let i = 6; i < 18; i++) other.push((await same(i, `other words ${i}`)).continue); assert.deepEqual(other, [...Array(11).fill(undefined), false]);
  r.close(chat.id);
});

test('a request may start more agents when modules are really built, and never without an end', () => {
  const { store, project } = setup(), r = new Runner(store, () => {}, { limits: { agents: 25, phase: 100 } }), starts = (n, more = {}, chat = {}) => r.starts({ chat, items: [{ kind: 'user', text: 'x' }, ...Array.from({ length: n }, (_, k) => ({ kind: 'tool', id: `${k}`, who: 'frontend', agentId: `${k}`, fixed: true, part: `M${k}`, ...more }))] }); assert.ok(project);
  assert.deepEqual([0, 1, 2, 4, 5, 40].map(n => starts(n)), [25, 25, 35, 45, 50, 50]); assert.deepEqual([{ fixed: false }, { agentId: undefined }, { who: 'reviewer' }, { part: 'Same' }].map(m => starts(4, m)), [25, 25, 25, 25]); assert.equal(starts(4, {}, { phase: true }), 100);
});

test('an agent woken after a restart is shown as working, with its reply', () => {
  const { store, project } = setup(), r = new Runner(store, () => {}), chat = store.newChat(project.id, null);
  const l = { chat, items: [{ kind: 'tool', id: 'old', who: 'qa', agentId: 'k', status: 'done' }], tools: new Map(), inner: new Map(), work: new Map(), pending: new Map(), helpers: new Map(), working: true, streaming: null };
  r.live.set(chat.id, l);
  r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 's', name: 'SendMessage', input: { to: 'k', message: 'again' } }] } });
  r.handle(l, { type: 'system', subtype: 'task_started', task_id: 'k', tool_use_id: 's', subagent_type: 'qa' });
  r.handle(l, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 's', content: '{"success":true,"resumedAgentId":"k"}' }] } });
  assert.deepEqual(r.team(chat.id), ['qa']);
  r.handle(l, { type: 'assistant', parent_tool_use_id: 'old', agent_id: 'k', message: { content: [{ type: 'text', text: 'haan' }] } });
  r.handle(l, { type: 'assistant', parent_tool_use_id: 'old', agent_id: 'k', message: { content: [{ type: 'tool_use', id: 'h', name: 'SubagentHandback', input: { message: 'haan. Done.' } }] } });
  assert.deepEqual(l.work.get('qa').map(i => [i.kind, i.text]), [['task', 'again'], ['text', 'haan. Done.']]);
  r.handle(l, { type: 'system', subtype: 'task_notification', task_id: 'k', tool_use_id: 's', status: 'completed', summary: 'x' });
  assert.deepEqual(r.team(chat.id), []);
});

test('the right rules reach each role, also through the start hook', async () => {
  const { rulesFor, kindOf, managerPrompt } = await import('../server/standards.js'), { ROLES } = await import('../server/library.js');
  assert.deepEqual(['product', 'architect', 'queue-engineer', 'security-reviewer', 'qa-engineer', 'assistant'].map(kindOf), ['product', 'architect', 'builder', 'reviewer', 'qa', null]);
  assert.match(rulesFor('qa-engineer', '/p'), /run only the tests that cover[\s\S]*otherwise in \/p/); assert.match(rulesFor('backend-engineer'), /Change only the lines/); assert.equal(rulesFor('assistant'), '');
  assert.ok(ROLES.every(r => kindOf(r.name)));
  assert.match(managerPrompt([{ name: 'product' }, { name: 'qa' }], true), /start a new product task/); assert.match(managerPrompt([{ name: 'qa' }], false), /do this check yourself/);
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen) }), c = store.newChat(project.id, null);
  await r.send(c, 'go'); const out = await seen.options.hooks.SubagentStart[0].hooks[0]({ agent_type: 'qa-engineer' });
  assert.ok(out.hookSpecificOutput.additionalContext.includes(r.proofDir(project))); r.close(c.id);
});
test('experts are added once, projects are grouped, and only project pictures are served', async () => {
  const { dir, project: { path: folder } } = setup(), { server, store, runner } = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [] }), p = store.addProject(folder);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const u = `http://localhost:${server.address().port}`;
  const post = (url, b) => fetch(u + url, { method: 'POST', headers: { Origin: u, 'x-botmates': '1' }, body: JSON.stringify(b) }), pic = f => fetch(`${u}/api/image?project=${p.id}&path=${encodeURIComponent(f)}`).then(r => r.status);
  assert.deepEqual((await (await post('/api/team/add', { projectId: p.id, domain: 'Paint', roles: [{ name: 'reviewer', focus: 'Look at ext' }, { name: 'nobody' }] })).json()).added, ['reviewer']);
  const text = fs.readFileSync(path.join(folder, '.claude/agents/reviewer.md'), 'utf8'); assert.match(text, /tools: Read, Grep, Glob, Bash\n---\nYou are this project's code reviewer[\s\S]*Paint\n\nLook at ext/);
  assert.equal((await post('/api/team/add', { projectId: p.id, roles: [{ name: 'reviewer' }] })).status, 400);
  await post('/api/projects/groups', { groups: { [p.id]: ' Office ' } }); assert.equal(store.project(p.id).group, 'Office'); await post('/api/projects/edit', { id: p.id, group: '' }); assert.equal(store.project(p.id).group, undefined);
  fs.writeFileSync(path.join(folder, 'a.png'), 'x'); fs.writeFileSync(path.join(folder, 'a.txt'), 'x'); fs.writeFileSync(path.join(dir, 'out.png'), 'x'); fs.symlinkSync(path.join(dir, 'out.png'), path.join(folder, 'link.png')); fs.symlinkSync(path.join(folder, 'a.txt'), path.join(folder, 'txt.png'));
  fs.mkdirSync(runner.proofDir(p), { recursive: true }); fs.writeFileSync(path.join(runner.proofDir(p), 'b.png'), 'x');
  assert.deepEqual(await Promise.all(['a.png', path.join(runner.proofDir(p), 'b.png'), 'a.txt', '../out.png', 'link.png', 'txt.png', 'none.png'].map(pic)), [200, 200, 404, 404, 404, 404, 404]);
  server.close(); server.closeAllConnections();
});

test('work that goes round in circles is refused, then stopped', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen), limits: { agents: 2, same: 3, repeat: 5, pause: 0 } }), c = store.newChat(project.id, null);
  await r.send(c, 'go'); await until(() => r.requests(c.id).length); const l = r.live.get(c.id), hook = seen.options.hooks.PreToolUse[0].hooks[0];
  const step = async (tool_name, tool_input, agent_id) => (await hook({ tool_name, tool_input, agent_id })).hookSpecificOutput?.permissionDecision || 'ok';
  const many = async (n, ...a) => { const out = []; for (let i = 0; i < n; i++) out.push(await step(...a)); return out.join(); };
  assert.equal(await many(3, 'Agent', { prompt: 'x' }), 'ok,ok,deny');
  assert.equal(await many(4, 'Bash', { command: 'npm test' }, 'a1'), 'ok,ok,ok,deny');
  assert.equal(await many(1, 'Bash', { command: 'npm test' }, 'a2'), 'ok');                 /* each agent has its own count */
  await step('Edit', { file_path: 'x', new_string: '1' }, 'a1'); assert.equal(await many(2, 'Bash', { command: 'npm test' }, 'a1'), 'ok,deny');   /* a change resets it, but not for ever */
  assert.equal(l.count.over, 3); await many(2, 'Agent', { prompt: 'x' });
  await until(() => l.items.some(i => /same work kept repeating/.test(i.text || ''))); assert.equal(r.requests(c.id).length, 0);
  await r.send(c, 'again'); assert.equal(r.live.get(c.id).count.agents, 0); r.close(c.id);
  /* a step of a whole product is many parts of work: it has more room, but an end too */
  const p = store.newChat(project.id, null), big = {}, q = new Runner(store, () => {}, { query: fake(big), limits: { agents: 2, phase: 4, pause: 0 } }); p.phase = true; await q.send(p, 'go'); await until(() => q.requests(p.id).length); const starts = []; for (let i = 0; i < 5; i++) starts.push((await big.options.hooks.PreToolUse[0].hooks[0]({ tool_name: 'Agent', tool_input: { prompt: `${i}` } })).hookSpecificOutput?.permissionDecision || 'ok'); assert.equal(starts.join(), 'ok,ok,ok,ok,deny'); q.close(p.id);
});
test('a long silence is reported once', async () => {
  const { store, project } = setup(), r = new Runner(store, () => {}, { query: ({ prompt }) => Object.assign((async function* () { for await (const _ of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; await new Promise(() => {}); } })(), { setPermissionMode: async () => {}, close() {}, interrupt: async () => {} }), limits: { quiet: 0.0005 } }), c = store.newChat(project.id, null);
  await r.send(c, 'go'); const l = r.live.get(c.id), told = () => l.items.filter(i => /Nothing has happened/.test(i.text || '')).length;
  l.watch.ref(); await until(told); await new Promise(f => setTimeout(f, 60)); assert.equal(told(), 1); clearInterval(l.watch); r.close(c.id);
});
test('the hours in which the computer slept are no silence, and nobody has waited in them', async t => {
  const { store, project } = setup(), r = new Runner(store, () => {}, { query: ({ prompt }) => Object.assign((async function* () { for await (const _ of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; await new Promise(() => {}); } })(), { setPermissionMode: async () => {}, close() {}, interrupt: async () => {} }) }), c = store.newChat(project.id, null);
  await r.send(c, 'go'); const l = r.live.get(c.id), told = () => l.items.filter(i => /Nothing has happened/.test(i.text || '')).length; clearInterval(l.watch); await until(() => l.items.length);
  let now = Date.now(), ended = 0; t.mock.method(Date, 'now', () => now); r.rested = () => { ended++; }; const T = 30000, look = late => { now += T + (late || 0); r.look(l, T); }; l.seen = now; l.looked = now;
  l.items.push({ id: 'k', kind: 'tool', status: 'running', agentId: 'a1', waits: now }); l.soon = ['a1'];
  look(); look(3 * 3600000); assert.equal(told(), 0, 'a sleep of three hours'); assert.equal(ended, 0, 'the agent still waits for its command');
  for (let i = 0; i < 40; i++) look(i % 2 ? 0 : 120000); assert.equal(told(), 1, 'twenty minutes awake, in pieces, are a silence'); assert.equal(ended, 0);
  for (let i = 0; i < 90; i++) look(); assert.ok(ended > 0, 'an hour awake is an hour'); r.close(c.id);
});
test('the page always belongs to the running server, and a new chat cannot hide running work', async () => {
  const seen = {}, { dir, project: { path: folder } } = setup(), { server, store, runner } = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [], runnerOptions: { query: fake(seen) } }), p = store.addProject(folder), c = store.newChat(p.id, null);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const u = `http://localhost:${server.address().port}`, post = (url, b) => fetch(u + url, { method: 'POST', headers: { Origin: u, 'x-botmates': '1' }, body: JSON.stringify(b) });
  assert.equal(await (await fetch(u + '/app.js')).text(), fs.readFileSync('web/app.js', 'utf8'));
  const ev = await fetch(u + '/api/events'), first = new TextDecoder().decode((await ev.body.getReader().read()).value); assert.match(first, /"hello","version":"[0-9a-f]{16}"/);
  await runner.send(c, 'go'); await until(() => runner.requests(c.id).length);
  assert.equal((await post('/api/new', { projectId: p.id, agent: null })).status, 400);
  const [q] = runner.requests(c.id); assert.equal((await post('/api/answer', { chatId: c.id, requestId: q.id, decision: 'auto' })).status, 200); assert.equal(store.chat(c.id).mode, 'auto'); assert.equal(runner.requests(c.id).length, 0);
  assert.equal((await post('/api/answer', { chatId: c.id, requestId: q.id, decision: 'allow' })).status, 400);
  runner.closeAll(); server.close(); server.closeAllConnections();
});
test('three tasks run in their own copies, more wait, and finished work is added or taken out', { skip: process.platform !== 'darwin' }, async () => {
  const { Desk } = await import('../server/desk.js'), { Copies } = await import('../server/tasks.js');
  const { dir, store, project } = setup(), go = [], f = path.join(project.path, 'a.txt'); fs.writeFileSync(f, 'one\ntwo\nthree\n');
  const r = new Runner(store, e => { if (e.type === 'status') desk.status(e.chatId, e.status); }, { elsewhere: () => null, query: ({ prompt, options }) => Object.assign((async function* () {
    for await (const m of prompt) { const [file, text] = m.message.content.split(':'); yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; await new Promise(r => go.push(r)); if (text) fs.writeFileSync(path.join(options.cwd, file), text.replaceAll('|', '\n')); yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }) });
  const desk = new Desk({ store, runner: r, dataDir: dir, changed: () => {}, atOnce: 3, copies: new Copies(path.join(dir, 'copies')), awake: false });
  const ts = []; for (const t of ['a.txt:ONE|two|three|', 'b.txt:new', 'a.txt:one|two|THREE|', 'a.txt:clash|two|three|']) ts.push(await desk.create(project.id, t));
  const wait2 = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
  await wait2(() => go.length === 3); assert.deepEqual(ts.map(t => desk.view(t).state), ['working', 'working', 'working', 'queued']);
  assert.equal(new Set(ts.slice(0, 3).map(t => t.work.dir)).size, 3); go.shift()(); await wait2(() => go.length === 3); go.splice(0).forEach(g => g());
  await wait2(() => ts.every(t => desk.view(t).state === 'ready' && t.work.files === 1)); assert.equal(fs.readFileSync(f, 'utf8'), 'one\ntwo\nthree\n');
  for (const t of ts.slice(0, 3)) assert.deepEqual((await desk.add(t.id)).conflicts, []);
  assert.equal(fs.readFileSync(f, 'utf8'), 'ONE\ntwo\nTHREE\n'); assert.deepEqual((await desk.add(ts[3].id)).conflicts, ['a.txt']); assert.equal(fs.readFileSync(f, 'utf8'), 'ONE\ntwo\nTHREE\n');
  await desk.undo(ts[0].id); assert.equal(fs.readFileSync(f, 'utf8'), 'one\ntwo\nTHREE\n'); assert.equal(fs.readFileSync(path.join(project.path, 'b.txt'), 'utf8'), 'new');
  /* closed in the middle of work: shown as stopped, never as finished */
  ts[1].open = true; const later = new Desk({ store, runner: new Runner(store, () => {}), dataDir: dir, changed: () => {}, copies: desk.copies, awake: false }); assert.equal(later.view(ts[1]).state, 'interrupted'); delete ts[1].interrupted;
  await desk.remove(ts[3].id); assert.ok(!fs.existsSync(path.join(dir, 'copies', ts[3].id))); assert.equal(desk.list(project.id).length, 3);
  for (const t of ts) r.close(t.id);
});
test('the board knows which desk has the work', async () => {
  const { progress } = await import('../server/progress.js'), a = (who, status) => ({ kind: 'tool', who, status }), at = l => progress(l).map(s => s?.state || '-').join(' ');
  assert.equal(at([a('product-owner', 'done'), a('frontend', 'running')]), 'done - running - - -');
  assert.equal(at([a('product', 'done'), a('backend', 'done'), a('code-reviewer', 'done'), a('qa', 'done'), a('product', 'running')]), 'done - done done done running');
  assert.equal(at([a('frontend', 'done'), a('reviewer', 'done'), a('qa', 'failed'), a('frontend', 'running')]), '- - running done failed -');
  assert.equal(at([a('frontend', 'done'), a('qa', 'done'), { kind: 'user', text: 'aur ek kaam' }, a('frontend', 'running')]), '- - running - - -');
});
test('pages made by agents are served shut in, and only from the project', async () => {
  const { dir, project: { path: folder } } = setup(), { server, store } = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [] }), p = store.addProject(folder);
  fs.writeFileSync(path.join(folder, 'x.html'), '<h1>x</h1>'); fs.writeFileSync(path.join(folder, 'key.env'), 'secret'); fs.writeFileSync(path.join(dir, 'out.html'), 'no'); fs.symlinkSync(path.join(dir, 'out.html'), path.join(folder, 'link.html'));
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const get = f => fetch(`http://localhost:${server.address().port}/api/paper?project=${p.id}&path=${encodeURIComponent(f)}`);
  const ok = await get('x.html'), csp = ok.headers.get('content-security-policy'); assert.equal(ok.status, 200); assert.match(csp, /^sandbox allow-scripts allow-modals allow-forms; default-src 'none'.*form-action 'none'/); assert.doesNotMatch(csp, /allow-same-origin|connect-src|https?:/);
  for (const f of ['key.env', '../out.html', 'link.html', '/etc/hosts']) assert.equal((await get(f)).status, 404, f); server.close(); server.closeAllConnections();
});
test('a click is only made while the screen is still what the agent saw', async () => {
  const { mac } = await import('../server/computer.js'), did = []; let now = { see: true, control: true, width: 1512, height: 982, front: 1, x: 5, y: 5, app: 'Notes' };
  const m = { ...mac, seen: null, run: async a => { if (a[0] === 'check') return { ...now }; did.push(a.join(' ')); if (a[0] === 'click') Object.assign(now, { x: a[1], y: 700 }); return { app: now.app }; } }, no = /Nothing was done/;
  await assert.rejects(m.act({ action: 'click', x: 10, y: 10 }), no);            /* never looked */
  await m.note(); await m.act({ action: 'click', x: 640, y: 100 }); await m.act({ action: 'type', text: 'ok' }); assert.deepEqual(did, ['click 756 118', 'type']);
  now.front = 2; await assert.rejects(m.act({ action: 'type', text: 'secret' }), no); await assert.rejects(m.act({ action: 'type', text: 'again' }), no);   /* another window came up: needs a new look */
  await m.note(); now.x += 50; await assert.rejects(m.act({ action: 'click', x: 1, y: 1 }), no); assert.equal(did.length, 2);   /* the owner moved the mouse */
});
test('a picture of the owner\'s screen stays nowhere, also when it cannot be taken or BotMates is killed meanwhile', { skip: process.platform === 'win32' && 'Windows makes no file for it' }, async () => {
  const { mac } = await import('../server/computer.js'), all = () => fs.readdirSync(os.tmpdir()).sort(), before = all(); let file = '', broken = false;
  const m = { ...mac, seen: null, run: async () => ({ see: true, width: 1512, height: 982, front: 1, x: 5, y: 5, app: 'Notes' }), exec: async (c, a) => { if (c.endsWith('sips') && broken) throw new Error('no'); file = a.at(-1); fs.writeFileSync(file, 'screen'); } };
  assert.equal(Buffer.from((await m.look()).data, 'base64').toString(), 'screen'); assert.ok(file.startsWith(os.tmpdir())); assert.deepEqual(all(), before); broken = true; await assert.rejects(m.look(), /no/); assert.deepEqual(all(), before);
  const p = spawn(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; import { mac } from ${JSON.stringify(new URL('../server/computer.js', import.meta.url).href)}; ({ ...mac, run: async () => ({ see: true, width: 9 }), exec: (c, a) => { fs.writeFileSync(a.at(-1), 'screen'); console.log(a.at(-1)); return new Promise(() => setInterval(() => {}, 1000)); } }).look();`], { stdio: ['ignore', 'pipe', 'inherit'] });
  file = String(await new Promise(r => p.stdout.once('data', r))).trim(); assert.ok(fs.existsSync(file)); p.kill('SIGKILL'); for (let i = 0; i < 200 && all().length > before.length; i++) await new Promise(r => setTimeout(r, 100)); assert.deepEqual(all(), before);
});
test('asking for a permission opens its page, also when macOS does not ask any more', async () => {
  const { mac } = await import('../server/computer.js'), did = [], can = { see: false, control: true }, packed = process.env.BOTMATES_PACKED; let broken = false;
  const m = { ...mac, pause: 0, run: async a => { did.push(a.join(' ')); return { ...can }; }, exec: async (c, a) => { did.push([path.basename(c), ...a].join(' ')); if (broken && c.endsWith('tccutil')) throw new Error('No such bundle identifier'); } };
  const page = 'open x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_';
  try {
    delete process.env.BOTMATES_PACKED; await m.allow('see'); assert.deepEqual(did.splice(0), ['check', 'ask see', `${page}ScreenCapture`], 'started from a Terminal: its permissions stay');
    process.env.BOTMATES_PACKED = '1'; await m.allow('see'); assert.deepEqual(did.splice(0), ['check', 'tccutil reset ScreenCapture io.github.codewithowais.botmates', 'ask see', `${page}ScreenCapture`]);
    await m.allow('control'); assert.deepEqual(did.splice(0), ['check'], 'what is allowed is not touched');
    can.control = false; broken = true; await m.allow('control'); assert.deepEqual(did.splice(0).slice(2), ['ask control', `${page}Accessibility`]);
    for (const x of ['Camera', undefined, '__proto__']) await assert.rejects(m.allow(x), /Choose/); assert.deepEqual(did, []);
  } finally { if (packed === undefined) delete process.env.BOTMATES_PACKED; else process.env.BOTMATES_PACKED = packed; }
});
test('the assistant can use the computer without a project, after the same question', async () => {
  const { dir, store } = setup(), seen = []; fs.mkdirSync(path.join(dir, 'own')); const p = store.addProject(path.join(dir, 'own'), 'Personal'); p.personal = true; store.createAgent(p.id, { name: 'assistant', title: 'Helps' });
  const r = new Runner(store, () => {}, { elsewhere: () => null, readSession: async () => [], readHelper: async () => [], device: { available: () => true, forget() {} }, query: ({ options }) => { seen.push(options); return Object.assign((async function* () { yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; await new Promise(() => {}); })(), { interrupt: async () => {}, close() {} }); } });
  const c = store.newChat(p.id, 'assistant'); await r.send(c, 'Open my browser', 'default'); assert.ok(seen[0].mcpServers.computer); assert.ok(seen[0].allowedTools.includes('mcp__computer__act')); assert.match(seen[0].systemPrompt.append, /open the owner's browser app/);
  const l = r.live.get(c.id), may = r.useMac(l); await new Promise(r => setTimeout(r, 20)); assert.match(r.requests(c.id)[0].title, /Use this computer/); r.close(c.id); void may;
});
test('a cloud task keeps its link, and the project is checked first', notHere, async () => {
  const { dir, project: { path: folder } } = setup(), opened = [], { server, store, desk } = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [], open: f => opened.push(fs.readFileSync(f, 'utf8')) }), p = store.addProject(folder);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://localhost:${server.address().port}`, post = async (r, b) => (await fetch(base + r, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-botmates': '1', origin: base }, body: JSON.stringify(b) })).json();
  assert.match((await post('/api/cloud', { projectId: p.id, text: 'x' })).error, /at least one commit/); assert.equal(opened.length, 0);
  const { execFileSync } = await import('node:child_process'); execFileSync('git', ['init', '-q', folder]); execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x']);
  const { id } = await post('/api/cloud', { projectId: p.id, text: "Ali's $(work)" }), t = () => desk.list(p.id).find(t => t.id === id); assert.match(process.platform === 'linux' ? opened[0].replaceAll("'\\''", "'") : opened[0], process.platform === 'linux' ? /script -q -c 'claude --cloud 'Ali.+s \$\(work\)\n\nWork like a careful team/ : /claude --cloud 'Ali'\\''s \$\(work\)\n\nWork like a careful team/); assert.deepEqual([t().state, t().link], ['cloud', '']);
  fs.writeFileSync(desk.cloudLog(id), 'Created\u001b[1m https://claude.ai/code/session_01AbCdEfGhIjKl\u001b[0m?m=0'); assert.equal(t().link, 'https://claude.ai/code/session_01AbCdEfGhIjKl');
  await post('/api/cloud/back', { id, terminal: true }); assert.match(opened[1], /claude --teleport 'session_01AbCdEfGhIjKl'\n/); await post('/api/task/remove', { id }); assert.equal(t(), undefined); server.close(); server.closeAllConnections();
});
test('a phone chat is not started when the organization has it switched off', async () => {
  const { dir, project: { path: folder } } = setup(), opened = [], { server, store } = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [], open: f => opened.push(f), remoteSays: async () => "Error: Remote Control is disabled by your organization's policy." }), c = store.newChat(store.addProject(folder).id, null); c.sessionId = 's1';
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://localhost:${server.address().port}`, post = async b => (await fetch(base + '/api/handover', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-botmates': '1', origin: base }, body: JSON.stringify({ chatId: c.id, open: true, ...b }) })).json();
  assert.match((await post({ phone: true })).error, /switched Remote Control off/); assert.equal(opened.length, 0); assert.match((await post({})).command, /claude --resume s1( \})?$/); assert.equal(opened.length, 1); server.close(); server.closeAllConnections();
});
test('a lost connection and a crash are told, and the work can go on', async () => {
  const { store, project } = setup(), events = []; let die; const r = new Runner(store, e => events.push(e), { elsewhere: () => null, query: ({ prompt }) => Object.assign((async function* () {
    for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; if (m.message.content === 'again') { yield { type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' }; continue; }
      for (const attempt of [1, 2, 3]) yield { type: 'system', subtype: 'api_retry', attempt, max_retries: 10, error_status: null, error: 'unknown' };
      await new Promise(f => die = f); yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: 'x' } }] } }; await new Promise(f => die = f); return; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }) });
  const c = store.newChat(project.id, null), said = () => r.live.get(c.id).items.filter(i => i.kind === 'notice').map(i => i.text); await r.send(c, 'go', 'auto'); await until(() => die && said().length); const l = r.live.get(c.id);
  assert.equal(said().length, 1); assert.match(said()[0], /No connection to Claude.*3 of 10/); let was = die; die(); await until(() => die !== was); assert.match(said()[0], /is back/);
  die(); await until(() => r.status(c.id) === 'idle'); assert.deepEqual([c.interrupted, l.items.at(-2).status], ['crashed', 'failed']); assert.match(l.items.at(-1).text, /stopped in the middle/);
  await r.send(c, 'again', 'auto'); await until(() => /signed out/.test(r.live.get(c.id)?.items.at(-1).text)); r.close(c.id);
});
test('Claude Code is found without the settings of Terminal', notHere, async () => {
  const { findClaude, terminalPath } = await import('../server/runner.js'), dir = temp(), f = path.join(dir, '.local/bin/claude'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); if (!['/opt/homebrew/bin/claude', '/usr/local/bin/claude'].some(fs.existsSync)) assert.equal(findClaude('/usr/bin', dir), undefined);   /* there, but not a program */
  fs.chmodSync(f, 0o755); assert.equal(findClaude('/usr/bin', dir), f); const sh = path.join(dir, 'sh'); fs.writeFileSync(sh, '#!/bin/sh\necho hello from .zshrc\necho "@@/x/bin:/usr/bin@@"\n', { mode: 0o755 }); assert.equal(await terminalPath('/usr/bin:/bin', sh), '/x/bin:/usr/bin:/bin'); assert.equal(await terminalPath('/usr/bin', '/no/shell'), '/usr/bin');
});
test('the owner writes to a task in the cloud from its card', async () => {
  const { store, dir, project } = setup(), { Desk } = await import('../server/desk.js'), { tell } = await import('../server/cloud.js'), sent = []; let bad = null;
  const desk = new Desk({ store, runner: { live: new Map(), status: () => 'idle', requests: () => [], close() {} }, dataDir: dir, changed: () => {}, awake: false, tellCloud: async (...a) => { if (bad) throw bad; sent.push(a); } }), c = desk.cloud(project.id, 'x');
  await assert.rejects(desk.say(c.id, 'hi'), /no cloud session/); fs.writeFileSync(desk.cloudLog(c.id), 'https://claude.ai/code/session_01AbCdEfGhIjKl'); await assert.rejects(desk.say(c.id, '  '), /Write a message/); await assert.rejects(desk.say(c.id, 'x'.repeat(8001)), /too long/);
  await desk.say(c.id, ' Make it "blue" $(x) '); assert.deepEqual(sent, [['session_01AbCdEfGhIjKl', 'Make it "blue" $(x)']]); assert.equal(desk.view(c).told[0].text, 'Make it "blue" $(x)'); bad = new Error('no net'); await assert.rejects(desk.say(c.id, 'again'), /no net/); assert.equal(desk.view(c).told.length, 1);
  await desk.sending.get(c.id);
  /* Claude Code gets the text through a pipe, never on its command line */
  const claude = (out, err = '') => { const seen = {}; return [seen, (file, args, o, done) => { seen.args = args; return { stdin: { on() {}, end(t) { seen.text = t; setImmediate(() => done(out ? null : new Error('exit 1'), out, err)); } } }; }]; };
  const [seen, run] = claude('{"ok":true,"session_id":"s","url":"u"}\n'); await tell('session_1', '--help', { run }); assert.deepEqual(seen.args.slice(-2), ['--cloud', 'session_1']); assert.equal(seen.text, '--help'); assert.ok(!seen.args.includes('--help'));
  for (const [out, err, why] of [['{"ok":false,"error":"Session is archived and cannot accept new messages"}', '', /archived/], ['', "error: unknown option '--cloud'", /Update Claude Code/], ['', 'fetch failed', /did not reach the cloud: fetch failed/]]) await assert.rejects(tell('s', 'x', { run: claude(out, err)[1] }), why);
});

test('cloud work comes back as an ordinary task', notHere, async () => {
  const { dir, store, project } = setup(), { findPatch, cloudNote } = await import('../server/cloud.js'), nonce = 'ab'.repeat(16), CLOUD = cloudNote(nonce), { Desk } = await import('../server/desk.js'), { Copies } = await import('../server/tasks.js'), { execFileSync: x } = await import('node:child_process'), far = path.join(dir, 'far'), g = (d, ...a) => x('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  x('git', ['init', '-q', project.path]); fs.writeFileSync(path.join(project.path, 'a.txt'), 'one\n'); g(project.path, 'add', '-A'); g(project.path, 'commit', '-qm', 'x'); x('git', ['clone', '-q', project.path, far]); x('git', ['-C', far, 'remote', 'remove', 'origin']);
  /* the commands the cloud is told to run, with the names Linux uses */
  const [start, end] = [CLOUD.match(/^git stash create.*$/m)[0], CLOUD.match(/^git add -AN.*$/m)[0]].map(c => c.replaceAll('/tmp/', dir + '/').replace('base64 -w 20000 ' + dir + '/d.gz', `base64 -i ${dir}/d.gz | tr -d '\\n'`).replace('sha256sum', 'shasum -a 256')), sh = c => x('sh', ['-c', c], { cwd: far, encoding: 'utf8' });
  sh(start); fs.writeFileSync(path.join(far, 'a.txt'), 'two\n'); fs.writeFileSync(path.join(far, 'new.bin'), Buffer.from([0, 1, 2, 255])); g(far, 'add', 'a.txt'); g(far, 'commit', '-qm', 'cloud'); const said = sh(end); assert.match(said, /^BOTMATES-PATCH-(ab){16} [0-9a-f]{12} 1\/1 /);
  assert.equal(findPatch(`BOTMATES-PATCH-${nonce} 0123456789ab 1/1 AAAA`, nonce), null); assert.equal(findPatch(said.replace('1/1', '1/2'), nonce), null); assert.equal(findPatch(said, 'cd'.repeat(16)), null); assert.equal(findPatch(said), null); assert.match(String(findPatch(JSON.stringify([said, `BOTMATES-PATCH-${nonce} 0123456789ab 1/1 AAAA`]), nonce)), /new\.bin/);
  let chat = []; const r = new Runner(store, () => {}, { readSession: async () => chat }), desk = new Desk({ store, runner: r, dataDir: dir, changed: () => {}, copies: new Copies(path.join(dir, 'copies')), awake: false, load: async (s, cwd) => { assert.equal(s, 'session_01AbCdEfGhIjKl'); fs.writeFileSync(path.join(cwd, 'left.txt'), 'x'); return 'here'; } });
  const c = desk.cloud(project.id, 'x'); assert.match(c.work.nonce, /^[0-9a-f]{32}$/); c.work.nonce = nonce; await assert.rejects(desk.fetch(c.id), /no cloud session/); fs.writeFileSync(desk.cloudLog(c.id), 'https://claude.ai/code/session_01AbCdEfGhIjKl'); await until(() => c.work.dir);
  await assert.rejects(desk.fetch(c.id), /not finished/); assert.equal(desk.view(c).state, 'cloud'); chat = [{ message: { content: said } }]; fs.writeFileSync(path.join(project.path, 'mine.txt'), 'meanwhile');
  assert.deepEqual(await desk.fetch(c.id), { files: 2 }); assert.deepEqual([desk.view(c).state, c.sessionId, fs.readFileSync(path.join(project.path, 'a.txt'), 'utf8')], ['ready', 'here', 'one\n']);
  assert.deepEqual((await desk.add(c.id)).conflicts, []); assert.equal(fs.readFileSync(path.join(project.path, 'a.txt'), 'utf8'), 'two\n'); assert.equal(fs.readFileSync(path.join(project.path, 'new.bin')).length, 4); assert.ok(fs.existsSync(path.join(project.path, 'mine.txt')) && !fs.existsSync(path.join(project.path, 'left.txt')));
  await desk.undo(c.id); assert.equal(fs.readFileSync(path.join(project.path, 'a.txt'), 'utf8'), 'one\n'); await desk.remove(c.id);
});
test('past work of an agent is read from the notes of Claude Code', async () => {
  const { pastWork } = await import('../server/pastwork.js'), dir = temp(), id = '11111111-2222-3333-4444-555555555555', at = path.join(dir, '-x-my-app', id, 'subagents'); fs.mkdirSync(at, { recursive: true });
  const put = (n, note, ago) => { fs.writeFileSync(path.join(at, `agent-${n}.meta.json`), JSON.stringify(note)); const f = path.join(at, `agent-${n}.jsonl`); fs.writeFileSync(f, ''); const t = (Date.now() - ago) / 1000; fs.utimesSync(f, t, t); };
  put('a', { agentType: 'qa', description: 'Old', finished: true }, 9e6); put('b', { agentType: 'qa', description: 'Now' }, 1000); put('c', { agentType: 'qa', description: 'Broke' }, 8e6); put('d', { agentType: 'constructor', description: 'odd' }, 1000); fs.writeFileSync(path.join(at, 'agent-e.meta.json'), '{');
  const w = pastWork(['/x/my.app', '/none'], { dir }); assert.deepEqual(w.qa.map(x => [x.job, x.state]), [['Now', 'running'], ['Broke', 'stopped'], ['Old', 'done']]); assert.equal(w.qa[0].session, id); assert.equal(pastWork(['/x/my.app'], { dir, each: 1 }).qa.length, 1);
});
test('schedules start work once, also after a time that was missed', async () => {
  const { Schedules, nextTime } = await import('../server/extras.js'), { store, project } = setup(), made = [], s = new Schedules(store, x => { made.push(x.text); return { id: 'c' + made.length }; });
  const fri = new Date(2026, 0, 2, 10, 0).getTime(); assert.equal(new Date(nextTime({ every: 'weekdays', at: '09:00' }, fri)).getDay(), 1); assert.equal(new Date(nextTime({ every: 'day', at: '11:30' }, fri)).getDate(), 2); assert.equal(new Date(nextTime({ every: 'week', day: 5, at: '09:00' }, fri)).getDate(), 9);
  assert.throws(() => s.save({ projectId: project.id, text: 'x', every: 'day', at: '25:00' }), /time/); const a = s.save({ projectId: project.id, text: 'Report', every: 'day', at: '09:00' });
  await s.tick(a.next - 1); assert.equal(made.length, 0); const late = a.next + 5 * 864e5; await s.tick(late); await s.tick(late + 1); assert.deepEqual([made, a.last.chatId], [['Report'], 'c1']); assert.ok(a.next > late);
  s.turn(a.id, false); await s.tick(late + 9 * 864e5); assert.equal(made.length, 1); s.start = () => { throw new Error('no'); }; s.turn(a.id, true); await s.tick(a.next); assert.equal(a.last.error, 'no'); store.removeProject(project.id); await s.tick(); assert.equal(s.list().length, 0);
});
test('usage counts only what is new, and added files stay in their folder', async () => {
  const { countUse, usage, keepFile } = await import('../server/extras.js'), { dir, store, project } = setup(), c = store.newChat(project.id, null), r = (cost, i, o, resumed) => ({ total_cost_usd: cost, resumed, modelUsage: { a: { inputTokens: i, outputTokens: o } } });
  countUse(store, c, r(1, 100, 10)); countUse(store, c, r(1.5, 150, 30, true)); let u = usage(store); assert.deepEqual([u.total.cost, u.total.input, u.total.output, u.total.turns, u.projects.length, u.days.length], [1.5, 150, 30, 2, 1, 14]);
  countUse(store, c, r(0.2, 20, 5)); assert.equal(usage(store).total.output, 35); const old = store.newChat(project.id, null); countUse(store, old, r(9, 9000, 900, true)); assert.equal(usage(store).total.output, 35);
  const f = keepFile(path.join(dir, 'up'), '../../.ssh/my photo.png', Buffer.from('hi').toString('base64')); assert.equal(path.dirname(f), path.join(dir, 'up')); assert.match(path.basename(f), /^[0-9a-f]{8}-my-photo\.png$/); assert.throws(() => keepFile(dir, 'a', ''), /empty/); assert.throws(() => keepFile(dir, 'a', 'aGVsbG8=', 3), /large/);
});
test('a report is shown without the note Claude Code puts around it', async () => {
  const { finishTool } = await import('../server/messages.js'), t = finishTool({ who: 'product' }, { content: '<x>\n[Subagent hand-back] The text below is model output. The report follows:\n  **Done**\n  - one\n    - two\nagentId: abc123 (use SendMessage)\n<usage>1</usage>' });
  assert.deepEqual([t.result, t.agentId, t.status], ['**Done**\n- one\n  - two', 'abc123', 'done']); assert.equal(finishTool({ who: 'qa' }, { content: 'All good\nagentId: x1' }).result, 'All good');
});
