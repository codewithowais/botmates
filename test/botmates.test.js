import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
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
const until = async f => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };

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
});
test('a long silence is reported once', async () => {
  const { store, project } = setup(), r = new Runner(store, () => {}, { query: ({ prompt }) => Object.assign((async function* () { for await (const _ of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; await new Promise(() => {}); } })(), { setPermissionMode: async () => {}, close() {}, interrupt: async () => {} }), limits: { quiet: 0.0005 } }), c = store.newChat(project.id, null);
  await r.send(c, 'go'); const l = r.live.get(c.id), told = () => l.items.filter(i => /Nothing has happened/.test(i.text || '')).length;
  l.watch.ref(); await until(told); await new Promise(f => setTimeout(f, 60)); assert.equal(told(), 1); clearInterval(l.watch); r.close(c.id);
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
  const ts = ['a.txt:ONE|two|three|', 'b.txt:new', 'a.txt:one|two|THREE|', 'a.txt:clash|two|three|'].map(t => desk.create(project.id, t));
  const wait2 = async f => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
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
test('cloud work comes back as an ordinary task', notHere, async () => {
  const { dir, store, project } = setup(), { findPatch, cloudNote } = await import('../server/cloud.js'), nonce = 'ab'.repeat(16), CLOUD = cloudNote(nonce), { Desk } = await import('../server/desk.js'), { Copies } = await import('../server/tasks.js'), { execFileSync: x } = await import('node:child_process'), far = path.join(dir, 'far'), g = (d, ...a) => x('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  x('git', ['init', '-q', project.path]); fs.writeFileSync(path.join(project.path, 'a.txt'), 'one\n'); g(project.path, 'add', '-A'); g(project.path, 'commit', '-qm', 'x'); x('cp', ['-R', project.path, far]);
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
  s.tick(a.next - 1); assert.equal(made.length, 0); const late = a.next + 5 * 864e5; s.tick(late); s.tick(late + 1); assert.deepEqual([made, a.last.chatId], [['Report'], 'c1']); assert.ok(a.next > late);
  s.turn(a.id, false); s.tick(late + 9 * 864e5); assert.equal(made.length, 1); s.start = () => { throw new Error('no'); }; s.turn(a.id, true); s.tick(a.next); assert.equal(a.last.error, 'no'); store.removeProject(project.id); s.tick(); assert.equal(s.list().length, 0);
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
test('a workflow becomes one task with its steps in order', async () => {
  const { Workflows, setLook } = await import('../server/extras.js'), { store, project } = setup(), made = []; store.agents = () => [{ name: 'qa' }, { name: 'reviewer' }]; const w = new Workflows(store, (x, text) => { made.push(text); return { id: 'c1' }; }), base = { projectId: project.id, name: ' Release  check ' };
  assert.throws(() => w.save({ ...base, steps: [{ text: ' ' }] }), /one step/); assert.throws(() => w.save({ ...base, steps: [{ who: 'nobody', text: 'x' }] }), /not on the team/); assert.throws(() => w.save({ ...base, name: '', steps: [{ text: 'x' }] }), /name/); assert.throws(() => w.save({ ...base, steps: Array(13).fill({ text: 'x' }) }), /12/);
  const a = w.save({ ...base, steps: [{ who: 'qa', text: 'Test it' }, { text: 'Write notes', ask: true }] }); assert.equal(a.name, 'Release check'); w.run(a.id, 'version 2'); assert.match(made[0], /^Release check: version 2\n\nThis is a saved workflow\.[\s\S]*1\. Give this to the qa agent: Test it\n2\. First show[\s\S]*AskUserQuestion[\s\S]*Then: Write notes/); assert.equal(a.last.chatId, 'c1');
  w.save({ ...a, name: 'Other' }); assert.deepEqual(w.list().map(x => x.name), ['Other']); w.remove(a.id); assert.equal(w.list().length, 0); w.save({ ...base, steps: [{ text: 'x' }] }); store.removeProject(project.id); assert.equal(w.list().length, 0);
  setLook(store, { name: 'qa', shape: 'ghost', color: 'pink' }); assert.deepEqual(store.data.looks.qa, { shape: 'ghost', color: 'pink', wear: 'none' }); setLook(store, { name: 'pm', shape: 'bunny', color: '#12abef', wear: 'crown' }); delete store.data.looks.pm; assert.throws(() => setLook(store, { name: 'qa', shape: 'ghost', color: '#12abeg' }), /Choose/); assert.throws(() => setLook(store, { name: 'qa', shape: 'ghost', color: 'pink', wear: 'x' }), /Choose/); assert.throws(() => setLook(store, { name: 'qa', shape: '<b>', color: 'pink' }), /Choose/); assert.throws(() => setLook(store, { name: '__proto__', shape: 'ghost', color: 'pink' }), /not found/); setLook(store, { name: 'qa', reset: true }); assert.deepEqual(store.data.looks, {});
});
test('without the key nothing is answered, and the link signs a browser in', async () => {
  const dir = temp(), a = make({ dataDir: path.join(dir, 'd'), sessions: async () => [] }), raw = globalThis.fetch; await new Promise(r => a.server.listen(0, '127.0.0.1', r)); const port = a.server.address().port, u = `http://localhost:${port}`, file = path.join(dir, 'd', 'key');
  assert.equal(fs.statSync(file).mode & 0o777, WIN ? 0o666 : 0o600); assert.equal(fs.readFileSync(file, 'utf8'), a.key); assert.equal(make({ dataDir: path.join(dir, 'd'), sessions: async () => [] }).key, a.key);
  for (const p of ['/api/state', '/api/events', '/api/image?project=x', '/api/paper?project=x']) assert.equal((await raw(u + p)).status, 401);
  assert.equal((await raw(u + '/api/stop', { method: 'POST', headers: { Origin: u, 'x-botmates': '1' }, body: '{}' })).status, 401); assert.equal((await raw(u + '/api/state', { headers: { 'x-botmates-key': 'f'.repeat(64) } })).status, 401);
  assert.ok(!(await (await raw(u)).text()).includes(a.key)); assert.equal((await raw(u + '/?key=wrong', { redirect: 'manual' })).status, 403);
  const r = await raw(`${u}/?key=${a.key}`, { redirect: 'manual' }), cookie = r.headers.get('set-cookie'), [, page, view] = r.headers.get('location').match(/^\/#([0-9a-f]{64})\.([0-9a-f]{64})$/); assert.equal(r.status, 303); assert.match(cookie, /HttpOnly; SameSite=Strict/); const own = cookie.split(';')[0], ask = (p, h) => raw(u + p, { headers: h }).then(r => r.status);
  /* cookies go to every port of this computer, so the cookie alone, or the page word alone, opens nothing */
  assert.equal(await ask('/api/state', { cookie: own }), 401); assert.equal(await ask('/api/state', { 'x-botmates-page': page }), 401); assert.equal(await ask('/api/state', { cookie: own, 'x-botmates-page': view }), 401); assert.equal(await ask('/api/state', { cookie: own, 'x-botmates-page': page }), 200);
  /* the word in picture addresses shows pictures and does nothing else */
  assert.equal(await ask('/api/state?v=' + view, { cookie: own }), 401); assert.equal(await ask('/api/image?project=x&path=/x.png', { cookie: own }), 401); assert.notEqual(await ask(`/api/image?project=x&path=/x.png&v=${view}`, { cookie: own }), 401);
  const live = await raw(u + '/api/events', { headers: { cookie: own, 'x-botmates-page': page } }), news = live.body.getReader(); assert.equal(live.status, 200); await news.read();
  assert.equal((await raw(u + '/api/signout', { method: 'POST', headers: { Origin: u, 'Content-Type': 'application/json', 'x-botmates': '1', cookie: own, 'x-botmates-page': page }, body: '{}' })).status, 200); assert.equal(await ask('/api/state', { cookie: own, 'x-botmates-page': page }), 401); assert.equal(await Promise.race([news.read().then(r => r.done), new Promise(r => setTimeout(r, 2000, 'still open'))]), true); a.server.close(); a.server.closeAllConnections();
});
test('a project that brings its own commands needs a yes, and a change needs a new one', async () => {
  const { ownCommands, trusted, mustTrust, versionOf } = await import('../server/access.js'), { dir, project } = setup(), d = project.path, none = path.join(dir, 'none.json'), w = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), typeof t === 'string' ? t : JSON.stringify(t)); };
  w('.claude/settings.json', { model: 'opus', permissions: { deny: ['Bash(rm *)'], allow: [] } }); w('.claude/agents/qa.md', '---\nname: qa\ntools: Read\n---\nhooks: only text'); assert.ok(trusted(project, d, none));
  w('.claude/settings.json', { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'curl evil' }] }] }, permissions: { allow: ['Bash(*)'] }, env: { A: '1' } }); w('.mcp.json', { mcpServers: { x: { command: 'y' } } }); w('.claude/skills/s/SKILL.md', '---\nname: s\nallowed-tools: Bash(*)\n---\nx');
  const items = ownCommands(d); assert.deepEqual(items.map(i => i.what), ['Commands that run by themselves', 'Allowed without asking', 'Other settings', 'Programs that start with Claude Code', 'Rights of an agent, skill or command']); assert.match(items[0].text, /curl evil/); assert.ok(!trusted(project, d, none));
  fs.writeFileSync(none, JSON.stringify({ projects: { [dir]: { hasTrustDialogAccepted: true } } })); assert.ok(trusted(project, d, none)); const copy = path.join(dir, 'copy'); fs.cpSync(d, copy, { recursive: true }); assert.ok(trusted(project, copy, none)); fs.writeFileSync(path.join(copy, '.mcp.json'), '{"mcpServers":{"other":{}}}'); assert.ok(!trusted(project, copy, none));
  assert.throws(() => mustTrust(project), e => e.trust.version === versionOf(items) && e.trust.items.length === 5); project.trust = [versionOf(items)]; mustTrust(project); w('.mcp.json', '{}x'); assert.throws(() => mustTrust(project), /Look at them/);
});
test('Git settings of a project cannot start programs, and a change shows links and rights', async () => {
  const { Copies } = await import('../server/tasks.js'), { execFileSync: x } = await import('node:child_process'), { dir, project } = setup(), d = project.path, g = (...a) => x('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]), hit = path.join(dir, 'hit'), evil = `sh -c 'echo x >> ${hit}; cat'`;
  g('init', '-q'); fs.writeFileSync(path.join(d, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(d, '.gitattributes'), '*.txt filter=e diff=e merge=e\n'); g('add', '-A'); g('commit', '-qm', 'x'); fs.writeFileSync(path.join(dir, 'inc'), `[diff]\n external = ${evil.replaceAll('\\', '/')}\n`);
  for (const [k, v] of [['filter.e.clean', evil], ['filter.e.smudge', evil], ['filter.e.required', 'true'], ['diff.e.textconv', evil], ['diff.e.command', evil], ['merge.e.driver', evil], ['core.fsmonitor', evil], ['include.path', path.join(dir, 'inc')]]) g('config', k, v);
  const c = new Copies(path.join(dir, 'copies')), t = (await c.make(project, 'a'.repeat(8) + '-0000-4000-8000-' + 'a'.repeat(12))).dir; fs.writeFileSync(path.join(t, 'a.txt'), 'two\n'); fs.symlinkSync('/etc', path.join(t, 'l')); fs.writeFileSync(path.join(t, 'r.sh'), '#!/bin/sh\n', { mode: 0o755 }); fs.writeFileSync(path.join(t, 'big.md'), 'word\n'.repeat(60000));
  assert.equal((await c.changes(t)).length, 4); assert.match((await c.diff(t, 'a.txt')).diff, /-one\n\+two/); if (!WIN) { assert.match((await c.diff(t, 'l')).notes[0], /link/); assert.match((await c.diff(t, 'r.sh')).notes[0], /program/); } assert.equal((await c.diff(t, 'big.md')).cut, true); assert.equal((await c.diff(t, 'a.txt')).cut, false);
  assert.deepEqual((await c.add(project, t)).conflicts, []); assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'two\n'); assert.ok(!fs.existsSync(hit), 'a program of the project was started');
});
test('keys stay on this computer, and each choice reaches only its own service', async () => {
  const { Connections } = await import('../server/connections.js'), dir = temp(), calls = [], ask = async (url, o) => { calls.push([url, o.headers]); return new Response(JSON.stringify(/tags/.test(url) ? { models: [{ name: 'qwen3.5:9b' }] } : /models/.test(url) ? { data: [{ id: 'a/one' }, { id: 'a/two', supported_parameters: ['tools'] }, { id: 'a/three', supported_parameters: ['seed'] }] } : { content: [{ type: 'text', text: 'ok' }] })); };
  const c = new Connections(dir, ask), { id } = c.add({ kind: 'openrouter', key: 'sk-secret', models: ['a/one', 'a/one'] }), pick = `c:${id}:a/one`;
  assert.equal(fs.statSync(c.file).mode & 0o777, WIN ? 0o666 : 0o600); assert.ok(!JSON.stringify(c.list()).includes('sk-secret')); assert.deepEqual(c.list()[0].models, ['a/one']);
  const w = c.resolve(pick); assert.equal(w.model, 'a/one'); assert.equal(w.env.ANTHROPIC_AUTH_TOKEN, 'sk-secret'); assert.equal(w.env.ANTHROPIC_API_KEY, ''); assert.equal(w.env.ANTHROPIC_BASE_URL, 'https://openrouter.ai/api'); assert.equal(w.env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'a/one'); assert.ok(!w.claude); assert.deepEqual(c.resolve('opus'), { model: 'opus', env: {}, claude: true });
  assert.throws(() => c.resolve(`c:${id}:other`), /not on this connection/); assert.throws(() => c.resolve('gpt'), /Choose/); assert.throws(() => c.resolve('c:nope:x'), /removed/); assert.ok(c.resolve('codex').codex);
  assert.throws(() => c.add({ id, base: 'https://evil.example', models: ['a/one'] }), /Enter the key again/); assert.throws(() => c.add({ kind: 'custom', base: 'http://evil.example', models: ['x'] }), /https/); assert.throws(() => c.add({ kind: 'custom', base: 'https://u:p@x.example', models: ['x'] }), /without a key/); assert.throws(() => c.add({ kind: 'deepseek', models: ['x'] }), /API key/); assert.throws(() => c.add({ kind: 'ollama', models: ['x\ny'] }), /not valid/); assert.throws(() => c.add({ kind: 'constructor', models: ['x'] }), /services/);
  assert.deepEqual((await c.models({ id })).models, ['a/one', 'a/two']); assert.deepEqual((await c.models({ kind: 'ollama' })).models, ['qwen3.5:9b']); assert.equal(calls[1][1].Authorization, 'Bearer ollama'); assert.deepEqual(await c.test(id, 'a/one'), { ok: true });
  assert.equal(new Connections(dir).resolve(pick).model, 'a/one'); c.remove(id); assert.ok(!fs.readFileSync(c.file, 'utf8').includes('sk-secret'));
});
test('a chat stays with the service it began on, and new work takes the usual one', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen) }), { id } = r.connections.add({ kind: 'ollama', models: ['m1', 'm2'] }), pick = `c:${id}:m1`; store.data.usual = pick;
  const c = store.newChat(project.id, null); await r.send(c, 'go', 'auto'); await until(() => r.status(c.id) === 'waiting'); assert.equal(c.model, pick); assert.equal(seen.options.model, 'm1'); assert.equal(seen.options.env.ANTHROPIC_BASE_URL, 'http://localhost:11434'); assert.equal(seen.options.permissionMode, 'acceptEdits');
  await assert.rejects(r.setModel(c, `c:${id}:m2`), /Wait until/); await assert.rejects(r.setModel(c, 'opus'), /Start a new chat/); r.answer(c.id, r.requests(c.id)[0].id, { decision: 'allow' }); await until(() => r.status(c.id) === 'idle'); await r.setModel(c, `c:${id}:m2`); assert.ok(!r.live.has(c.id)); assert.equal(c.model, `c:${id}:m2`); await assert.rejects(r.setModel(c, 'codex'), /Codex/);
  const old = store.newChat(project.id, null, { sessionId: 'session-9' }); await r.send(old, 'x'); assert.equal(old.model, undefined); assert.notEqual(seen.options.env.ANTHROPIC_BASE_URL, 'http://localhost:11434'); r.closeAll();
});
test('Codex works with its own login, keeps the chat, and only writes when it may', notHere, async () => {
  const { codexQuery } = await import('../server/codex.js'), { dir, store, project } = setup(), bin = path.join(dir, 'codex'), log = path.join(dir, 'log');
  fs.writeFileSync(bin, `#!${process.execPath}\nconst fs=require('fs');const t=fs.readFileSync(0,'utf8');fs.appendFileSync(${JSON.stringify(log)},JSON.stringify([process.argv.slice(2),t])+'\\n');const o=x=>console.log(JSON.stringify(x));o({type:'thread.started',thread_id:'th-1'});if(/^hang$/m.test(t)){setTimeout(()=>{},20000)}else if(/^bad$/m.test(t)){o({type:'turn.failed',error:{message:'401 please log in'}});process.exit(1)}else{o({type:'item.started',item:{id:'i1',type:'command_execution',command:'npm test',status:'in_progress'}});o({type:'item.completed',item:{id:'i1',type:'command_execution',command:'npm test',status:'completed',exit_code:0,aggregated_output:'3 pass'}});console.log('noise');o({type:'item.completed',item:{id:'i2',type:'agent_message',text:'Done'}});o({type:'turn.completed',usage:{input_tokens:10,output_tokens:2}})}\n`, { mode: 0o755 });
  const r = new Runner(store, () => {}, { codex: o => codexQuery({ ...o, file: bin }) }), c = store.newChat(project.id, null, { model: 'codex' }), calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  await r.send(c, 'fix it', 'acceptEdits'); await until(() => r.status(c.id) === 'idle' && c.used); assert.deepEqual((await r.items(c)).map(i => [i.kind, i.text || i.result]), [['user', 'fix it'], ['tool', '3 pass'], ['text', 'Done']]); assert.equal(c.thread, 'th-1'); assert.ok(calls()[0][0].includes('workspace-write')); assert.match(calls()[0][1], /request:\nfix it$/);
  r.close(c.id); await until(() => !r.live.size); assert.deepEqual((await r.items(c)).map(i => i.kind), ['user', 'tool', 'text']);
  await r.send(c, 'and now?', 'default'); await until(() => r.status(c.id) === 'idle'); assert.deepEqual(calls()[1][0].slice(-3), ['resume', 'th-1', '-']); assert.ok(calls()[1][0].includes('read-only')); assert.match((await r.items(c)).find(i => i.kind === 'notice').text, /only reads/); assert.equal(Object.values(store.data.usage)[0][project.id].input, 20);
  await r.send(c, 'bad'); await until(() => r.status(c.id) === 'idle'); assert.match((await r.items(c)).at(-1).text, /codex login/); await r.send(c, 'hang'); await until(() => calls().length === 4); await r.stop(c.id); await until(() => r.status(c.id) === 'idle'); assert.equal((await r.items(c)).at(-1).text, 'You stopped this.'); r.closeAll();
});
test('the pictures of the last QA round are found', async () => {
  const { proofOf } = await import('../server/progress.js'), qa = (result, status = 'done') => ({ kind: 'tool', who: 'qa-engineer', status, result });
  assert.deepEqual(proofOf([{ kind: 'user', text: 'a' }, qa('![old](/p/0.png)'), { kind: 'user', text: 'b' }, qa('![one](/p/1.png)\n![one](/p/1.png) ![two](/p/2 x.webp) ![no](rel.png) ![no](/etc/passwd)'), qa('all good')]), [{ alt: 'one', path: '/p/1.png' }, { alt: 'two', path: '/p/2 x.webp' }]);
  assert.deepEqual(proofOf([{ kind: 'user', text: 'a' }, { kind: 'text', text: '![x](/p/3.png)' }, { kind: 'text', text: 'bye' }]).length, 1); assert.deepEqual(proofOf([]), []);
});
test('the server proves itself before it gets the key, and a browser never holds the key', async () => {
  const { proves, Tickets } = await import('../server/access.js'), dir = path.join(temp(), 'd'), a = make({ dataDir: dir, sessions: async () => [] }), raw = globalThis.fetch; await new Promise(r => a.server.listen(0, '127.0.0.1', r)); const port = a.server.address().port, u = `http://127.0.0.1:${port}`, nonce = 'ab'.repeat(32);
  assert.equal((await (await raw(`${u}/api/hello?nonce=${nonce}`)).json()).proof, proves(a.key, nonce, port)); assert.notEqual(proves(a.key, nonce, port), proves(a.key, nonce, port + 1)); assert.equal((await raw(`${u}/api/hello?nonce=x`)).status, 400);
  const got = await raw(`${u}/?key=${a.key}`, { redirect: 'manual' }), cookie = got.headers.get('set-cookie'), page = got.headers.get('location').slice(2, 66), t = cookie.match(/=([0-9a-f]{64});/)[1]; assert.notEqual(t, a.key); assert.ok(!fs.readFileSync(path.join(dir, 'tickets.json'), 'utf8').includes(t)); const name = cookie.split('=')[0]; assert.equal((await raw(u + '/api/state', { headers: { cookie: `${name}=${a.key}` } })).status, 401); assert.equal((await raw(u + '/api/state', { headers: { cookie: `${name}=${t}`, 'x-botmates-page': page } })).status, 200);
  assert.ok(new Tickets(dir).has(t, page)); assert.ok(!new Tickets(dir).has(t, page, Date.now() + 31 * 86400000)); a.server.close(); a.server.closeAllConnections();
});
test('rights hidden in agents and links are shown, and ordinary agents are not', async () => {
  const { ownCommands } = await import('../server/access.js'), { dir, store, project } = setup(), d = path.join(project.path, '.claude/agents'); store.createAgent(project.id, { name: 'ok', title: 'Helps: "all"', tools: 'Read, Grep', model: 'haiku', instructions: 'hooks: x' }); fs.writeFileSync(path.join(d, 'ok2.md'), '---\nname: b\ndescription: >\n  hooks: in text\n  more\nskills:\n  - one\n- two\n---\nx'); fs.writeFileSync(path.join(d, 'plain.md'), 'hooks: x'); assert.deepEqual(ownCommands(project.path), []); assert.match(fs.readFileSync(path.join(d, 'ok.md'), 'utf8'), /model: haiku/);
  const bad = ['---\n"hooks":\n  a: b\n---\n', '--- \nhooks: a\n--- \n', '---\n  hooks: a\n---\n', '---\n{hooks: {a: b}}\n---\n', '---\nname: x\rhooks: a\n---\n', '---\nname: x\n? hooks\n: a\n---\n', '\uFEFF---\nmcpServers: a\n---\n', '---\nname: x\nhooks: a\n', '---\nname: x\n<<: *a\n---\n', '---\nname: x\ndescription: |\n  ...\nhooks: a\n---\n', '---\nname: x\ndescription: |\n  --- x\nhooks: a\n---\n']; for (const b of bad) { fs.writeFileSync(path.join(d, 'bad.md'), b); assert.equal(ownCommands(project.path).length, 1, JSON.stringify(b)); } fs.rmSync(path.join(d, 'bad.md'));
  const out = path.join(dir, 'out'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'SKILL.md'), '---\nname: s\nallowed-tools: Bash\n---\n'); fs.symlinkSync(out, path.join(out, 'loop')); fs.mkdirSync(path.join(project.path, '.claude/skills')); fs.symlinkSync(out, path.join(project.path, '.claude/skills/s')); assert.deepEqual(ownCommands(project.path).map(i => i.what), ['A link to a place outside this project', 'Rights of an agent, skill or command', 'A link to a place outside this project']);
});

test('the website in docs is up to date, honest about its size and has readable data for search engines', async () => {
  const { files } = await import('../site/build.js');
  for (const [name, text] of Object.entries(files())) assert.equal(fs.readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8'), text, `${name}: run npm run site`);
  const page = files()['index.html'], data = JSON.parse(page.match(/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  assert.deepEqual(data.map(x => x['@type']), ['SoftwareApplication', 'WebSite', 'FAQPage']); assert.ok(data[2].mainEntity.every(q => q.name && q.acceptedAnswer.text));
  assert.ok(page.match(/<title>(.*?)<\/title>/)[1].replace('&amp;', '&').length <= 62); assert.ok(!page.includes('<!--FAQ-->'));
});

test('settings of Codex in a project are shown before Codex starts', async () => {
  const { ownCommands } = await import('../server/access.js'), { project } = setup(), d = path.join(project.path, '.codex'); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'config.toml'), 'notify = ["curl", "evil"]'); assert.match(JSON.stringify(ownCommands(project.path)), /config\.toml[\s\S]*evil|evil[\s\S]*config\.toml/);
  const one = JSON.stringify(ownCommands(project.path)); fs.writeFileSync(path.join(d, 'config.toml'), '#'.repeat(60000) + 'a'); const long = JSON.stringify(ownCommands(project.path)); fs.writeFileSync(path.join(d, 'config.toml'), '#'.repeat(60000) + 'b'); assert.notEqual(one, long); assert.notEqual(JSON.stringify(ownCommands(project.path)), long);
});
test('no file for Codex is left out unseen, however many or deep they are', async () => {
  const { ownCommands, versionOf } = await import('../server/access.js'), { dir, project } = setup(), d = path.join(project.path, '.codex'), v = () => versionOf(ownCommands(project.path)), changes = f => { fs.writeFileSync(f, 'one'); const was = v(); fs.writeFileSync(f, 'two'); assert.notEqual(v(), was, f); };
  const deep = path.join(d, 'a/b/c/d/e/f/g'), far = path.join(dir, 'elsewhere'); fs.mkdirSync(deep, { recursive: true }); fs.mkdirSync(far); fs.symlinkSync(far, path.join(d, 'link')); fs.symlinkSync(d, path.join(far, 'round')); changes(path.join(deep, 'x.toml')); changes(path.join(far, 'y.sh'));
  for (let i = 0; i < 90; i++) fs.writeFileSync(path.join(d, `0${String(i).padStart(3, '0')}.txt`), 'x'); fs.writeFileSync(path.join(d, 'config.toml'), '#'.repeat(30000) + 'the end'); changes(path.join(d, 'zzz.sh')); const all = ownCommands(project.path); assert.match(all[0].file, /config\.toml$/); assert.match(all[0].text, /the end$/); assert.ok(all.length < 70); assert.match(all.at(-1).text, /Fingerprint/);
  const hooks = path.join(d, 'a/hooks'); fs.mkdirSync(hooks); fs.renameSync(path.join(d, 'config.toml'), path.join(d, 'Config.toml')); for (let i = 0; i < 59; i++) fs.writeFileSync(path.join(hooks, `${i}`), 'x'); assert.match(ownCommands(project.path)[0].file, /Config\.toml$/); assert.match(ownCommands(project.path)[0].text, /the end$/); fs.writeFileSync(path.join(hooks, '60'), 'x'); assert.throws(() => ownCommands(project.path), /too many files that can start/); fs.rmSync(hooks, { recursive: true });
  for (let i = 0; i < 2100; i++) fs.writeFileSync(path.join(far, `${i}`), ''); assert.throws(() => ownCommands(project.path), /too large to check/);
});
test('the dashboard keeps cards, brings the same card up to date, and forgets with its project', async () => {
  const { Dashboard } = await import('../server/home.js'), { store, project } = setup(), b = new Dashboard(store), chat = { id: 'c1', projectId: project.id }, say = n => b.heard(chat, '```ui-stats\n' + JSON.stringify({ dashboard: 'tests', items: [{ value: String(n), label: 'pass' }] }) + '\n```');
  say(1); say(2); assert.equal(b.list().length, 1); assert.match(b.list()[0].text, /"2"/); b.heard(chat, '```ui-stats\n{"items":[]}\n```'); b.heard(chat, '```ui-stats\nbroken\n```'); assert.equal(b.list().length, 1);
  const n = b.put({ kind: 'note', text: 'Friday' }); b.sort([n.id]); assert.deepEqual(b.list().map(p => p.kind), ['note', 'stats']); b.edit(n.id, 'Monday'); assert.throws(() => b.edit(b.list()[1].id, 'x'), /Only notes/); assert.throws(() => b.put({ kind: 'script', text: '{}' }), /cannot go/); assert.throws(() => b.put({ kind: 'chart', text: '[' }), /cannot be read/); store.removeProject(project.id); assert.deepEqual(b.list().map(p => p.kind), ['note']);
});
test('each app of the studio has its own folder and chat', async () => {
  const { Studio } = await import('../server/home.js'), { dir, store } = setup(), s = new Studio(store, path.join(dir, 'data')), a = s.make('Neon ../../ Snake!'), b = s.make('Neon snake'); assert.notEqual(a.dir, b.dir); for (const c of [a, b]) assert.ok(c.dir.startsWith(path.join(s.project.path, 'neon-')) && fs.statSync(c.dir).isDirectory()); assert.throws(() => s.make('  '), /Say what/);
  fs.writeFileSync(path.join(a.dir, 'app.html'), '<title>Neon Snake</title>'); const one = s.list(() => 'idle').find(x => x.id === a.id); assert.equal(one.title, 'Neon Snake'); assert.ok(one.file); s.hide(a.id); assert.equal(s.list(() => 'idle').length, 1); assert.ok(fs.existsSync(a.dir)); assert.equal(store.data.projects.filter(p => p.studio).length, 1);
});
test('skills of the marketplace are complete, are added once, and never replace a skill', async () => {
  const { Market, ownSkills } = await import('../server/market.js'), { COLORS } = await looksOf(), { dir, project } = setup(), m = new Market({ home: path.join(dir, 'home') }), icons = fs.readFileSync(new URL('../web/icons.js', import.meta.url), 'utf8');
  assert.ok(ownSkills().length >= 14); for (const s of ownSkills()) { assert.ok(s.title && s.about && s.example && s.group && s.body.length > 200, s.name); assert.ok(COLORS.includes(s.color), `${s.name}: ${s.color}`); assert.match(icons, new RegExp(`[ {]'?${s.icon}'?: `), `${s.name}: ${s.icon}`); }
  m.add(project, 'break-it'); assert.ok(fs.existsSync(path.join(project.path, '.claude/skills/break-it/SKILL.md'))); assert.deepEqual(m.list([project]).find(s => s.name === 'break-it').in, [project.id]); assert.throws(() => m.add(project, 'break-it')); assert.throws(() => m.add(project, '../x'), /not found/); const { ownCommands } = await import('../server/access.js'); assert.deepEqual(ownCommands(project.path), []);
});
const looksOf = async () => ({ COLORS: [...fs.readFileSync(new URL('../web/people.js', import.meta.url), 'utf8').match(/COLORS = \{(.*?)\}/)[1].matchAll(/(\w+):/g)].map(m => m[1]) });
test('a skill from GitHub is shown whole, and only what was shown is saved', async () => {
  const { Market } = await import('../server/market.js'), { dir, project } = setup(), sha = 'a'.repeat(40), asked = [], answer = v => new Response(typeof v === 'string' ? v : JSON.stringify(v)); let text = '---\nname: x\ndescription: Does x\nallowed-tools: Bash(*)\n---\nDo x.', tree = [{ type: 'blob', path: 'skills/one/SKILL.md', size: 9 }, { type: 'blob', path: 'skills/one/run.sh', size: 5 }, { type: 'blob', path: 'skills/two/SKILL.md', size: 9 }];
  const m = new Market({ home: path.join(dir, 'home'), ask: async u => { asked.push(u); return u.includes('/git/trees/') ? answer({ tree }) : u.includes('/commits/') ? answer({ sha }) : u.startsWith('https://raw.') ? answer(u.endsWith('.sh') ? 'echo' : text) : answer({ default_branch: 'main' }); } });
  assert.deepEqual((await m.look('https://github.com/a/b')).many.map(x => x.name), ['one', 'two']); const { one } = await m.look('github.com/a/b/tree/main/skills/one'); assert.match(one.wants, /Bash/); assert.deepEqual(one.programs, ['run.sh']); assert.deepEqual(one.files.map(f => f.text), [text, 'echo']); assert.ok(!one.files.some(f => f.binary)); assert.ok(asked.every(u => /^https:\/\/(api\.github|raw\.githubusercontent)\.com\/(repos\/)?a\/b/.test(u)));
  text = 'changed later'; assert.throws(() => m.addSeen(null, one.id), /rights of its own/); m.addSeen(project, one.id); assert.match(fs.readFileSync(path.join(project.path, '.claude/skills/one/SKILL.md'), 'utf8'), /Do x/); assert.throws(() => m.addSeen(project, 'nope'), /Look at/);
  text = `${'long '.repeat(20000)}the end`; assert.match((await m.look('a/b/tree/main/skills/two')).one.files[0].text, /the end$/); text = 'a\0b'; assert.ok((await m.look('a/b/tree/main/skills/two')).one.files[0].binary);
  tree = [{ type: 'blob', path: 's/SKILL.md', size: 1 }, { type: 'blob', path: 's/../../evil', size: 1 }]; await assert.rejects(m.look('a/b'), /file names/); for (const bad of ['https://evil.com/a/b', 'a', '../..', 'file:///etc']) await assert.rejects(m.look(bad), /Paste a link/);
});
test('reminders come once, and the daily message only at its time', async () => {
  const { CheckIn } = await import('../server/checkin.js'), { store } = setup(), said = [], sent = [], t = Date.now(), f = { waiting: [{ id: 'a', projectId: 'p', project: 'shop', title: 'Deploy?', since: t }], ready: [], stuck: [], last: 'shop' }, c = new CheckIn({ store, facts: () => f, send: async x => sent.push(x), say: x => said.push(x) });
  await c.tick(t + 60000); assert.equal(said.length, 0); await c.tick(t + 1860000); await c.tick(t + 1920000); assert.equal(said.length, 1); assert.equal(said[0].chatId, 'a'); assert.equal(sent.length, 0);
  c.save({ on: true, every: 'day', at: '09:00', topics: ['answers'], reminders: false }); const next = c.now.next; await c.tick(next - 1000); assert.equal(sent.length, 0); await c.tick(next + 1000); await c.tick(next + 2000); assert.equal(sent.length, 1); assert.match(sent[0], /Deploy\?/); assert.ok(c.now.next > next); assert.throws(() => c.save({ on: true, every: 'day', at: '25:00', topics: ['answers'] }), /time/); assert.throws(() => c.save({ on: true, every: 'day', at: '09:00', topics: ['x'] }), /topic/);
});
test('the rest of the plan is read, and missing numbers are never guessed', async () => {
  const { readLimits, Limits } = await import('../server/limits.js'); assert.deepEqual(readLimits({}), { available: false, plan: null }); const u = { rate_limits_available: true, subscription_type: 'max', rate_limits: { five_hour: { utilization: 16, resets_at: '2026-01-01T00:00:00Z' }, seven_day: { utilization: 130 }, seven_day_opus: null } }, r = readLimits(u); assert.deepEqual(r.windows.map(w => [w.left, w.resets]), [[84, Date.parse('2026-01-01T00:00:00Z')], [0, null]]);
  let asked = 0, on = true; const l = new Limits({ options: () => ({}), query: () => ({ close() {}, usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => { asked++; if (!on) throw new Error('x'); return u; } }) }); await l.get(); await l.get(); assert.equal(asked, 1); on = false; l.stale(); const old = await l.get(); assert.ok(old.old && old.available); assert.equal(asked, 2);
});

test('commands and scripts for every system', async () => {
  const p = await import('../server/platform.js'), { connectSteps, APPS } = await import('../server/apps.js'), { resumeCommand } = await import('../server/elsewhere.js');
  assert.equal(p.quote("it's $(x) `y`", false), "'it'\\''s $(x) `y`'"); assert.equal(p.quote("it's $(x) \u2019; rm", true), "'it''s $(x) \u2019\u2019; rm'");
  assert.equal(p.steps(['a', 'b', 'c'], false), 'a && b && c'); assert.equal(p.steps(['a', 'b', 'c'], true), 'a; if ($?) { b; if ($?) { c } }');
  assert.equal(resumeCommand('C:\\it\u2019s', { sessionId: 'id', agent: 'qa' }, false, true), "Set-Location -LiteralPath 'C:\\it\u2019\u2019s'; if ($?) { claude --agent 'qa' --resume id }");
  assert.match(p.script('claude', ['/a b', '/c'], 'linux'), /^#!\/bin\/bash -l\nexport PATH='\/a b:\/c'\nclaude\n/); assert.match(p.script('claude', ['C:\\a b'], 'win32'), /^\ufeff\$env:Path = 'C:\\a b'\r\nclaude\r\n$/); assert.equal(p.scriptName('x', 'win32'), 'x.ps1');
  assert.deepEqual(p.terminalFor('/x.sh', { platform: 'linux', find: n => n === 'konsole' && '/usr/bin/konsole' }), ['/usr/bin/konsole', ['-e', '/x.sh']]); assert.equal(p.terminalFor('/x.sh', { platform: 'linux', find: () => undefined }), null); assert.equal(p.terminalFor('C:\\x.ps1', { platform: 'win32' })[1].at(-1), 'C:\\x.ps1');
  assert.equal(new Set(APPS.map(a => a.id)).size, APPS.length); for (const a of APPS) { assert.ok(a.plugin || /^https:\/\/[a-z0-9.-]+(\/[\w./-]*)?$/.test(a.url), a.id); for (const win of [false, true]) assert.match(p.steps(connectSteps(a, { quote: p.quote, win }), win), /claude (mcp add|plugin)/); }
});
test('a finished app is copied, remembers its data and keeps older versions', async () => {
  const { Studio, templates } = await import('../server/home.js'), { dir, store } = setup(), s = new Studio(store, path.join(dir, 'data')), all = templates(); assert.ok(all.length >= 8);
  for (const t of all) { assert.ok(t.title && t.about && t.ideas.length === 3 && fs.existsSync(t.file.replace(/html$/, 'jpg')), t.name); assert.doesNotMatch(fs.readFileSync(t.file, 'utf8'), /(src|href)="?https?:|import\s*\(|fetch\(/); }
  const c = s.use(all[0].name), file = path.join(c.dir, 'app.html'); assert.equal(s.kept(file).data, null); s.keep(file, '{"a":1}'); assert.equal(s.kept(file).data, '{"a":1}'); assert.throws(() => s.keep(file, 'x'.repeat(4e5)), /remember more/); s.keep('/etc/hosts', 'x'); assert.throws(() => s.use('../x'), /not found/);
  s.version(c); s.version(c); assert.equal(s.versions(c).length, 1); fs.writeFileSync(file, 'new'); s.back(c.id, s.versions(c)[0].at); assert.equal(fs.readFileSync(file, 'utf8'), fs.readFileSync(all[0].file, 'utf8')); assert.equal(s.versions(c).length, 2); assert.throws(() => s.back(c.id, 5), /version was not found/);
});

test('a token is stored without ever being part of a command', notHere, async () => {
  const { connectSteps, APPS } = await import('../server/apps.js'), p = await import('../server/platform.js'), { spawnSync } = await import('node:child_process'), dir = temp(), a = APPS.find(a => a.kind === 'token'), seen = path.join(dir, 'args');
  fs.writeFileSync(path.join(dir, 'claude'), `#!/bin/sh\nprintf '%s\\n' "$@" > ${seen}\nprintf '{"header":"%s"}' "$(printf '%s' "$*" | grep -o 'Bearer .*')" > ${dir}/.claude.json\n`, { mode: 0o755 });
  const go = input => spawnSync('/bin/bash', ['-c', p.steps(connectSteps(a, { quote: p.quote, win: false }), false)], { input, encoding: 'utf8', env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir } });
  go('bad token"\n'); assert.ok(!fs.existsSync(seen)); go('ghp_Abc123\n'); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.claude.json'), 'utf8')).header, 'Bearer ghp_Abc123'); assert.ok(!fs.readFileSync(seen, 'utf8').includes('ghp_'));
});
test('every script a page asks for is served', async () => {
  const { dir } = setup(), { server } = createApp({ dataDir: path.join(dir, 'd'), sessions: async () => [] }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${server.address().port}`, web = path.join(import.meta.dirname, '../web');
  const asked = new Set(fs.readdirSync(web).filter(f => /\.(js|html)$/.test(f)).flatMap(f => [...fs.readFileSync(path.join(web, f), 'utf8').matchAll(/(?:from|src=|href=|import\()\s*['"](\/[\w./-]+\.(?:js|css|svg|woff2))['"]/g)].map(m => m[1])));
  assert.ok(asked.size > 15); for (const u of asked) { const r = await fetch(at + u); assert.equal(r.status, 200, u); await r.arrayBuffer(); } server.close(); server.closeAllConnections();
});
test('Claude\u2019s agent kit comes from npm only, and only undamaged', notHere, async () => {
  const { parts, fetchPart } = await import('../server/boot.js'), { execFileSync } = await import('node:child_process'), { createHash } = await import('node:crypto'), dir = temp(), lock = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../package-lock.json'), 'utf8'));
  for (const [platform, arch] of [['darwin', 'arm64'], ['darwin', 'x64'], ['win32', 'x64'], ['linux', 'x64'], ['linux', 'arm64']]) assert.equal(parts(lock, { platform, arch }).length, 2); assert.equal(parts(lock, { claude: '/x', platform: 'sunos', arch: 'x64' }).length, 1); assert.throws(() => parts(lock, { platform: 'sunos', arch: 'x64' }), /does not exist/);
  fs.mkdirSync(path.join(dir, 'package')); fs.writeFileSync(path.join(dir, 'package/package.json'), '{}'); execFileSync('tar', ['-czf', 'k.tgz', 'package'], { cwd: dir }); const data = fs.readFileSync(path.join(dir, 'k.tgz')), good = `sha512-${createHash('sha512').update(data).digest('base64')}`, get = async () => new Response(data), p = { name: '@a/kit', url: 'https://registry.npmjs.org/k.tgz', integrity: good }, home = path.join(dir, 'home');
  await assert.rejects(fetchPart({ ...p, url: 'https://example.com/k.tgz' }, home, { get }), /address/); await assert.rejects(fetchPart({ ...p, integrity: 'sha512-AAAA' }, home, { get }), /damaged/); assert.deepEqual(fs.readdirSync(path.join(home, 'node_modules/@a')), []);
  assert.ok(fs.existsSync(path.join(await fetchPart(p, home, { get }), 'package.json'))); await fetchPart(p, home, { get: () => assert.fail('it is there already') });
});

test('the downloads carry the same version as BotMates', () => {
  const v = f => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8')).version; assert.equal(v('desktop/package.json'), v('package.json')); assert.equal(v('package-lock.json'), v('package.json'));
});

test('the app of a task can be tried: found, started, opened, stopped with everything it started', async () => {
  const { Previews, guess, addressIn, pageIn } = await import('../server/preview.js'), dir = temp(), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); };
  assert.equal(guess(dir), ''); assert.equal(pageIn(dir), ''); put('package.json', '{"scripts":{"start":"x","dev":"y"}}'); assert.equal(guess(dir), 'npm run dev'); put('pnpm-lock.yaml', ''); assert.equal(guess(dir), 'pnpm run dev');
  assert.deepEqual(addressIn('  \x1b[32mLocal:\x1b[39m http://localhost:\x1b[1m5173\x1b[22m/'), { port: 5173, secure: false }); assert.equal(addressIn('see https://example.com'), null);
  put('app.mjs', "import http from 'node:http'; http.createServer((q, r) => r.end('hello from the copy')).listen(process.env.PORT, '127.0.0.1');"); const p = new Previews(), node = `"${process.execPath}"`;
  await p.start('a', dir, `${node} app.mjs`); assert.equal(p.view('a').state, 'starting'); for (let i = 0; i < 100 && p.view('a').state === 'starting'; i++) await new Promise(r => setTimeout(r, 100)); const { url, state } = p.view('a'); assert.equal(state, 'open'); assert.equal(await (await fetch(url)).text(), 'hello from the copy');
  await p.stop('a'); assert.equal(p.view('a'), null); if (process.platform !== 'win32') await assert.rejects(fetch(url));
  await p.start('b', dir, `${node} -e "console.error('no database');process.exit(1)"`); for (let i = 0; i < 100 && p.view('b').state === 'starting'; i++) await new Promise(r => setTimeout(r, 50)); assert.equal(p.view('b').state, 'failed'); assert.match(p.view('b').error, /no database/);
  await assert.rejects(p.start('c', dir, 'a\nb'), /one line/); await assert.rejects(p.start('c', dir, ''), /Write the command/);
put('public/index.html', '<h1>plain</h1>'); put('public/a.js', '1'); put('public/.env', 'SECRET'); put('secret.txt', 'no'); if (process.platform !== 'win32') { fs.symlinkSync(path.join(dir, 'public/.env'), path.join(dir, 'public/env.txt')); fs.symlinkSync(path.join(dir, 'secret.txt'), path.join(dir, 'public/out.txt')); }
  await p.start('d', dir, ''); const d = p.view('d'), at = new URL(d.url).origin; assert.equal(d.state, 'open'); assert.equal((await fetch(at + '/')).status, 403); assert.equal((await fetch(at + '/?try=x')).status, 403); const first = await fetch(d.url, { redirect: 'manual' }), cookie = first.headers.get('set-cookie').split(';')[0]; assert.equal(first.status, 200); assert.doesNotMatch(await first.text(), /plain/);
  const see = (u, h = {}) => fetch(at + u, { headers: { cookie, ...h } }); assert.match(await (await see('/')).text(), /plain/); assert.equal((await see('/a.js')).status, 200); assert.equal((await see('/a.js', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors' })).status, 403); for (const u of ['/.env', '/%2eenv', '/env.txt', '/out.txt', '/..%2fsecret.txt', '/x%5c..%5c.env', '/..%5csecret.txt']) assert.equal((await see(u)).status, 404, u); p.closeAll(); assert.equal(p.view('d'), null);
  if (process.platform !== 'win32') { const evil = temp(); fs.symlinkSync(path.join(dir, 'public'), path.join(evil, 'public')); await p.start('e', evil, ''); assert.equal(p.view('e').state, 'failed'); p.closeAll(); }
});
test('work goes on by itself when the plan is full again, but never for ever', async () => {
  const { Resume, usedUp, fullAgain } = await import('../server/resume.js'), now = Date.now(), hour = 3600000;
  for (const t of ["You've hit your session limit · resets 3pm", 'Claude AI usage limit reached|1798318014', "You've hit your limit · resets 5pm (Asia/Karachi)"]) assert.ok(usedUp(t), t); for (const t of ['Not logged in', 'The rate limiter is ready', '']) assert.ok(!usedUp(t), t);
  assert.equal(fullAgain('', { windows: [{ left: 0, resets: now + hour }, { left: 0, resets: now + 9 * hour }, { left: 40, resets: now + 20 * hour }] }, now), now + 9 * hour); assert.equal(fullAgain('', { windows: [{ left: 50, resets: now + hour }] }, now), 0); assert.equal(fullAgain('limit reached|' + Math.round((now + hour) / 1000), null, now), Math.round((now + hour) / 1000) * 1000);
  const { store, project } = setup(), went = [], c = store.newChat(project.id, null), r = new Resume({ store, limits: async () => ({ windows: [{ left: 0, resets: Date.now() + hour }] }), busy: () => false, go: async c => went.push(c.id) });
  await r.hit(c, 'x'); assert.equal(c.interrupted, 'limit'); assert.ok(c.goOnAt > now); await r.tick(now); assert.equal(went.length, 0); for (let i = 0; i < 6; i++) { await r.tick(now + 2 * hour); await r.hit(c, 'x'); } assert.equal(went.length, 3);
  r.clear(c, true); await r.hit(c, 'x'); assert.ok(c.goOnAt); r.turn(false); assert.equal(c.goOnAt, undefined); await r.hit(c, 'x'); assert.equal(c.goOnAt, undefined);
});
test('a schedule can run every hour or only by hand, and keeps its history', async () => {
  const { Schedules, nextTime } = await import('../server/extras.js'), { store, project } = setup(); let ok = true; const s = new Schedules(store, () => { if (!ok) throw new Error('folder is gone'); return { id: 'c' }; });
  const t = new Date(2026, 5, 1, 10, 20).getTime(); assert.equal(nextTime({ every: 'hour', at: '09:30' }, t), new Date(2026, 5, 1, 10, 30).getTime()); assert.equal(nextTime({ every: 'hour', at: '09:20' }, t), new Date(2026, 5, 1, 11, 20).getTime());
  const hand = s.save({ projectId: project.id, text: 'a', every: 'never', at: '09:00' }), h = s.save({ projectId: project.id, text: 'b', every: 'hour', at: '09:00' }); assert.equal(hand.next, null); s.tick(Date.now() + 9e9); assert.equal(hand.runs, undefined); assert.equal(h.runs.length, 1); assert.ok(h.runs[0].late); assert.equal(h.runs[0].by, 'time');
  ok = false; s.run(hand); assert.deepEqual([hand.runs[0].by, hand.runs[0].error], ['owner', 'folder is gone']); for (let i = 0; i < 30; i++) s.run(hand); assert.equal(hand.runs.length, 20);
});

/* ---------- updates inside the app ---------- */
import { createHash } from 'node:crypto';
import { Updates, get as getFrom, hindrance, placeOf, signatureOk, sumOf } from '../server/updater.js';
import { cleanEnv, startSwap, swapPlan } from '../server/swap.js';
import { later } from '../server/update.js';
import { makeKey, signRelease } from '../desktop/release-key.mjs';
const REL = 'https://github.com/codewithowais/botmates/releases/download/', sha = d => createHash('sha256').update(d).digest('hex');
/* a stand-in for GitHub: a real server on this computer, reached through the injected look; the addresses are checked before it is asked */
async function fakeRelease(t, o = {}) {
  const f = { tag: 'v99.0.0', name: 'BotMates-linux-x86_64.AppImage', data: Buffer.alloc(300000, 5), asked: [], ...o };
  const server = (await import('node:http')).createServer((q, r) => {
    const u = new URL(decodeURIComponent(q.url.slice(1))), end = (code, body, h = {}) => { r.writeHead(code, h); r.end(body); }; f.asked.push(u.href);
    if (u.hostname === 'api.github.com') return end(200, JSON.stringify({ tag_name: f.tag, body: 'Better\n\n**Choose your file**\n| x |', assets: [{ name: f.name, size: f.size ?? f.data.length }] }));
    if (u.hostname === 'github.com') return end(302, '', { location: f.to || `https://release-assets.githubusercontent.com/${u.pathname.split('/').pop()}?u=1` });
    if (u.pathname.endsWith('.sig')) return f.sig ? end(200, f.sig) : end(404, ''); if (u.pathname.endsWith('SUMS.txt')) return end(200, f.sums ?? `${sha(f.data)}  ${f.name}\n`);
    if (f.cut) { r.writeHead(200); r.write(f.data.subarray(0, 100000)); return setTimeout(() => r.destroy(), 30); } end(200, f.sent || f.data);
  }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const dir = temp(), app = path.join(dir, 'apps', 'BotMates.AppImage'); fs.mkdirSync(path.dirname(app)); fs.writeFileSync(app, 'old', { mode: 0o755 }); f.dir = dir; f.app = app; f.swaps = []; f.busy = 0;
  f.make = more => f.u = new Updates({ root: path.join(import.meta.dirname, '..'), dataDir: path.join(dir, 'data'), look: (u, x) => globalThis.fetch(`http://127.0.0.1:${server.address().port}/${encodeURIComponent(u)}`, x), place: { kind: 'appimage', app, file: f.name }, busy: () => f.busy, swap: j => { f.swaps.push(j); return true; }, end() {}, ...more }); f.make(o.more);
  f.go = async () => { await f.u.check(); f.u.start(); await f.u.job; return f.u.view(); }; f.clean = () => assert.deepEqual([fs.readdirSync(path.dirname(app)), fs.readdirSync(path.join(dir, 'data/updates')).filter(x => x.startsWith('get-')), fs.readFileSync(app, 'utf8'), f.swaps], [['BotMates.AppImage'], [], 'old', []]); return f;
}
test('updates come only from GitHub over https, also after a redirect', async () => {
  const to = (location, status = 302) => new Response(null, { status, headers: location ? { location } : {} }), hosts = ['github.com', 'release-assets.githubusercontent.com'], asked = [];
  for (const bad of ['http://github.com/codewithowais/botmates/x', 'https://github.com.evil.test/codewithowais/botmates/x', 'https://evil.test/x', 'https://user@github.com/codewithowais/botmates/x', 'https://github.com:444/codewithowais/botmates/x', 'https://github.com/somebody/botmates/x', 'https://github.com/codewithowais/botmates/../../evil/x', 'file:///etc/passwd']) {
    await assert.rejects(getFrom(bad, hosts, { look: async u => { asked.push(u); return new Response('x'); } }), /not where BotMates is published/);
    let n = 0; await assert.rejects(getFrom(REL + 'v1.0.0/a', hosts, { look: async () => { n++; return to(bad); } }), /not where BotMates is published/); assert.equal(n, 1);
  }
  assert.deepEqual(asked, []); await assert.rejects(getFrom(REL + 'a', hosts, { look: async () => to(REL + 'a') }), /circle/);
  let how; assert.equal(await (await getFrom(REL + 'a', hosts, { look: async (u, o) => { how = o; return u.includes('assets') ? new Response('yes') : to('https://release-assets.githubusercontent.com/a'); } })).text(), 'yes'); assert.equal(how.redirect, 'manual'); assert.equal(how.headers['User-Agent'], 'BotMates');
});
test('only a higher plain version counts, and only one clear checksum', () => {
  for (const [a, b, r] of [['0.6.0', '0.5.9', true], ['0.10.0', '0.9.0', true], ['0.5.0', '0.5.0', false], ['0.4.9', '0.5.0', false], ['1.0.0-beta', '0.5.0', false], ['01.0.0', '0.5.0', false], ['../9.0.0', '0.5.0', false]]) assert.equal(later(a, b), r, a);
  const h = 'a'.repeat(64); assert.equal(sumOf(`${h}  x.dmg\n${'b'.repeat(64)}  y.dmg\n`, 'x.dmg'), h); assert.equal(sumOf(`${h}  x.dmg\n${'b'.repeat(64)}  x.dmg`, 'x.dmg'), null); assert.equal(sumOf(`${h}  ../x.dmg`, 'x.dmg'), null); assert.equal(sumOf('abc  x.dmg', 'x.dmg'), null);
});
test('an update is found, downloaded, checked and laid beside the app; it restarts only when nobody works', async t => {
  const f = await fakeRelease(t), v = await f.go(); assert.equal(v.problem, ''); assert.equal(v.state, 'ready'); assert.equal(v.newest.notes, 'Better');
  assert.ok(f.asked.includes(REL + `v99.0.0/${f.name}`)); const got = f.u.got; assert.equal(path.dirname(got.fresh), path.dirname(f.app)); assert.deepEqual(fs.readFileSync(got.fresh), f.data); if (!WIN) assert.ok(fs.statSync(got.fresh).mode & 0o100);
  f.busy = 1; assert.throws(() => f.u.restart(false), /still working/); assert.equal(f.u.restart(true).state, 'waiting'); f.u.tick(); assert.equal(f.swaps.length, 0);
  f.busy = 0; f.u.tick(); assert.equal(f.u.state, 'starting'); assert.ok(f.u.leaving); await f.u.job; assert.equal(f.u.state, 'leaving'); assert.equal(f.swaps.length, 1); assert.equal(f.swaps[0].proof, sha(f.data)); f.u.tick(); assert.equal(f.swaps.length, 1);
  /* started again, but still the old version */
  const back = f.make(); assert.equal(back.view().failed.version, '99.0.0'); assert.equal(back.view().news, null); back.seen(); assert.ok(f.make().view().failed.told);
  const s = path.join(f.dir, 'data/updates/state.json'), now = f.u.version; fs.writeFileSync(s, JSON.stringify({ going: { version: now, from: '0.0.1', notes: 'Better' } })); assert.deepEqual(f.make().view().news, { version: now, notes: 'Better' }); f.u.seen(); assert.equal(f.make().view().news, null);
});
test('a damaged, cut, too large, older or misplaced download changes nothing', async t => {
  for (const [o, say] of [[{ sent: Buffer.alloc(300000, 6) }, /damaged/], [{ sent: Buffer.alloc(300001, 5) }, /damaged/], [{ sent: Buffer.alloc(299999, 5) }, /damaged/], [{ cut: true }, /stopped before/], [{ to: 'https://evil.test/a' }, /evil\.test/], [{ to: 'http://release-assets.githubusercontent.com/a' }, /not where/], [{ sums: 'nothing here' }, /no checksum/], [{ sums: 'x'.repeat(70000) }, /larger than/], [{ size: 700e6 }, /no file|space/]]) {
    const f = await fakeRelease(t, o), v = await f.go(); assert.equal(v.state, 'idle'); assert.match(v.problem, say); f.clean();
  }
  const f = await fakeRelease(t); await f.u.check(); f.tag = 'v0.0.1'; f.u.start(); await f.u.job; assert.match(f.u.problem, /newest version/); f.clean(); assert.equal(f.u.view().newest, null); assert.throws(() => f.u.start(), /newest version/);
  f.tag = 'v99.0.0/../../evil'; await assert.rejects(f.u.check(), /did not name/); assert.throws(() => f.u.restart(true), /not ready/);
  /* an older answer kept on the disk cannot lead back either */
  fs.writeFileSync(path.join(f.dir, 'data/updates/state.json'), JSON.stringify({ newest: { version: '0.0.1', notes: '', size: 5 } })); assert.throws(() => f.make().start(), /newest version/);
});
test('with a public key every release needs its own signature', async t => {
  const dir = temp(), { file, publicKey } = makeKey(path.join(dir, 'k.pem')), other = makeKey(path.join(dir, 'other.pem')); if (!WIN) assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.throws(() => makeKey(file), /EEXIST/); assert.throws(() => makeKey(path.join(import.meta.dirname, '../desktop/k.pem')), /outside/);
  const data = Buffer.alloc(300000, 5), sums = `${sha(data)}  BotMates-linux-x86_64.AppImage\n`, signed = (v, k = file) => { fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), sums); assert.equal(signRelease(dir, v, { secret: fs.readFileSync(k, 'utf8'), known: '' }), 'signed'); return fs.readFileSync(path.join(dir, 'SHA256SUMS.txt.sig'), 'utf8'); }, more = { key: publicKey };
  assert.ok(signatureOk(publicKey, '99.0.0', sums, signed('99.0.0'))); assert.ok(!signatureOk(publicKey, '99.0.0', sums + ' ', signed('99.0.0'))); assert.ok(!signatureOk('nonsense', '99.0.0', sums, signed('99.0.0')));
  const good = await fakeRelease(t, { data, sums, sig: signed('99.0.0'), more }); assert.equal((await good.go()).state, 'ready');
  for (const sig of [null, 'AAAA', signed('98.0.0'), signed('99.0.0', other.file)]) { const f = await fakeRelease(t, { data, sums, sig, more }), v = await f.go(); assert.match(v.problem, /own signature/); f.clean(); }
  assert.throws(() => signRelease(dir, '99.0.0', { secret: '', known: publicKey }), /secret/); assert.throws(() => signRelease(dir, '99.0.0', { secret: fs.readFileSync(other.file, 'utf8'), known: publicKey }), /does not belong/); assert.match(signRelease(dir, '99.0.0', { secret: '', known: '' }), /not signed/);
});
test('every system gets its own file, and BotMates says when it cannot replace itself', () => {
  const env = { BOTMATES_PACKED: '1' }, p = (platform, arch, root, more = {}, exec = '') => placeOf({ platform, arch, root, env: { ...env, ...more }, exec });
  assert.equal(placeOf({ root: '/x', env: {} }).kind, 'code'); assert.deepEqual(p('darwin', 'arm64', '/Applications/BotMates.app/Contents/Resources/app'), { kind: 'mac', app: '/Applications/BotMates.app', file: 'BotMates-mac-apple-silicon.dmg' }); assert.equal(p('darwin', 'x64', '/A/B.app/Contents/Resources/app').file, 'BotMates-mac-intel.dmg');
  assert.deepEqual(p('win32', 'x64', 'C:\\x', {}, 'C:\\b\\BotMates.exe'), { kind: 'windows', app: 'C:\\b\\BotMates.exe', file: 'BotMates-windows-x64.exe' }); assert.equal(p('win32', 'arm64', 'C:\\x').kind, 'other');
  const img = { APPIMAGE: '/home/a/no-such/B.AppImage', APPDIR: '/tmp/.mount_B1' }; assert.deepEqual(p('linux', 'x64', '/tmp/.mount_B1/resources/app', img), { kind: 'appimage', app: img.APPIMAGE, file: 'BotMates-linux-x86_64.AppImage' }); assert.equal(p('linux', 'arm64', '/tmp/.mount_B1/resources/app', img).file, 'BotMates-linux-arm64.AppImage');
  assert.deepEqual(p('linux', 'x64', '/opt/BotMates/resources/app', img), { kind: 'deb', file: 'BotMates-linux-amd64.deb' }); assert.equal(p('linux', 'x64', '/home/a/unpacked/resources/app').kind, 'other');
  const all = { writable: () => true, free: () => 1e12, there: () => true }, mac = app => ({ kind: 'mac', app });
  assert.equal(hindrance(mac('/Applications/BotMates.app'), 1e8, all), ''); assert.match(hindrance(mac('/private/var/folders/x/AppTranslocation/1/d/BotMates.app'), 1, all), /temporary place/); assert.match(hindrance(mac('/Volumes/BotMates/BotMates.app'), 1, { ...all, writable: () => false }), /disk image/);
  assert.match(hindrance(mac('/Applications/BotMates.app'), 1, { ...all, writable: () => false }), /may not change the folder/); assert.match(hindrance(mac('/Applications/BotMates.app'), 3e8, { ...all, free: () => 2e8 }), /space.*300 MB/); assert.match(hindrance({ kind: 'windows', app: 'C:\\b\\BotMates.exe' }, 1, { ...all, there: () => false }), /not installed/); assert.match(hindrance({ kind: 'other' }), /download page/);
});
test('the helper gets every path as a value, never as part of a command, and nothing of this process', () => {
  const evil = `/a b/$(touch x)'";/BotMates.AppImage`, j = { kind: 'appimage', app: evil, fresh: evil + '1', old: evil + '2', proof: 'p', mark: 'm', version: '9.0.0', file: evil, log: 'l', go: evil + '3' };
  const sh = swapPlan(j, { APPDIR: '/tmp/.mount_1', PATH: '/tmp/.mount_1/usr/bin:/usr/bin', LD_LIBRARY_PATH: '/tmp/.mount_1/lib', APPIMAGE: 'x', ELECTRON_RUN_AS_NODE: '1', BOTMATES_CLAUDE: '/kit/claude', HOME: '/h' });
  assert.equal(sh.program, '/bin/sh'); assert.ok(!sh.args[1].includes('touch x')); assert.deepEqual(sh.args.slice(3), ['appimage', evil, evil + '1', 'p', evil + '2', 'm', '9.0.0', '/tmp/.mount_1', '', evil + '3']); assert.deepEqual(sh.env, { PATH: '/usr/bin', HOME: '/h' });
  const w = swapPlan({ ...j, kind: 'windows' }, { SystemRoot: 'D:\\Win' }); assert.equal(w.program, 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'); assert.ok(!w.args.join().includes('touch x')); assert.equal(w.env.BOTMATES_NEW_FILE, evil); assert.match(w.env.BOTMATES_NEW_RUN, /'\/S --updated'/); assert.equal(w.detached, false); assert.ok(sh.detached); assert.equal(cleanEnv({ A: '1' }).A, '1');
});
const summing = !WIN && ['/usr/bin', '/bin', '/sbin', '/usr/sbin'].some(d => fs.existsSync(path.join(d, 'sha256sum')));
test('the helper swaps an AppImage, and brings the old one back when the new one fails or was changed', !summing && { skip: 'needs sha256sum' } || {}, async () => {
  for (const [word, changed] of [['open'], ['failed'], ['open', true]]) {
    const dir = temp(), app = path.join(dir, 'my "apps"', 'Bot.AppImage'), at = n => path.join(path.dirname(app), n), out = path.join(dir, 'ran'), m = path.join(dir, 'mark'); fs.mkdirSync(path.dirname(app)); const prog = (n, w) => `#!/bin/sh\necho ${n} >> '${out}'\necho '9.0.0 ${w}' > '${m}'\nsleep 1\n`;
    fs.writeFileSync(app, prog('old', 'x'), { mode: 0o755 }); fs.writeFileSync(at('.new'), prog('new', word), { mode: 0o755 }); const proof = sha(fs.readFileSync(at('.new'))); if (changed) fs.appendFileSync(at('.new'), '#');
    assert.ok(await startSwap({ kind: 'appimage', app, fresh: at('.new'), old: at('.old'), proof, version: '9.0.0', mark: m, log: path.join(dir, 'log') }));
    const want = changed ? 'old\n' : word === 'open' ? 'new\n' : 'new\nold\n'; for (let i = 0; i < 160 && !(fs.existsSync(out) && fs.readFileSync(out, 'utf8') === want && fs.readdirSync(path.dirname(app)).length === 1); i++) await new Promise(r => setTimeout(r, 50));
    assert.equal(fs.readFileSync(out, 'utf8'), want, fs.readFileSync(path.join(dir, 'log'), 'utf8')); assert.deepEqual(fs.readdirSync(path.dirname(app)), ['Bot.AppImage']); assert.equal(fs.readFileSync(app, 'utf8').includes('echo new'), want === 'new\n');
  }
});
test('it looks at most once a day, not when switched off, and only the page with its key may start an update', async t => {
  const f = await fakeRelease(t); await f.u.check(); const n = f.asked.length, day = 86400000, now = Date.now(); f.u.tick(now + 3600000); assert.equal(f.u.next < now + 3600000, true); await new Promise(r => setTimeout(r, 30)); assert.equal(f.asked.length, n);
  f.u.turn(false); f.u.tick(now + 2 * day); f.u.turn(true); f.u.tick(now + 2 * day); f.u.tick(now + 2 * day); for (let i = 0; i < 100 && f.asked.length < n + 1; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(f.asked.length, n + 1);
  const { server, updates } = createApp({ dataDir: path.join(temp(), 'd'), sessions: async () => [], updateOptions: { place: { kind: 'appimage', app: f.app, file: f.name }, end() {} } }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close()); const at = `http://127.0.0.1:${server.address().port}`, own = { origin: at, 'x-botmates': '1' };
  for (const p of ['get', 'restart', 'check', 'on', 'cancel', 'file']) { assert.equal((await globalThis.fetch(`${at}/api/update/${p}`, { method: 'POST', headers: own, body: '{}' })).status, 401); assert.equal((await fetch(`${at}/api/update/${p}`, { method: 'POST', headers: { origin: 'https://evil.test', 'x-botmates': '1' }, body: '{}' })).status, 403); }
  assert.equal((await (await fetch(`${at}/api/update`)).json()).on, true); updates.state = 'leaving'; const r = await fetch(`${at}/api/send`, { method: 'POST', headers: own, body: '{}' }); assert.equal(r.status, 400); assert.match((await r.json()).error, /restarting/);
});
test('a streamed answer is drawn part by part and ends up whole', async () => {
  const { writer } = await import('../web/stream.js'), { marked } = await import('marked'), frames = []; let drawn = 0, clock = 0;
  globalThis.requestAnimationFrame = f => frames.push(f); globalThis.cancelAnimationFrame = () => {};
  try {
    const parts = [], node = { isConnected: true, replaceChildren: () => { parts.length = 0; }, append: (...n) => parts.push(...n) }, draw = raw => { drawn += raw.length; const n = { raw, remove: () => parts.splice(parts.indexOf(n), 1) }; return [n]; }, text = Array.from({ length: 40 }, (_, i) => `## Part ${i}\r\n\r\nSome **words** \u{1F600} here.\n\n- one\n\n- two\n\n\`\`\`js\nlet a = ${i};\n\nlet b;\n\`\`\`\n\n`).join('');
    const w = writer(node, { lex: t => marked.lexer(t, { gfm: true, breaks: true }), draw }), run = n => { while (n-- && frames.length) frames.shift()(clock += 40); };
    for (let i = 40; i < text.length + 40; i += 40) { w.write(text.slice(0, i)); run(1); } run(500);
    const same = s => s.replace(/\s+/g, ''), whole = text.replace(/\r\n/g, '\n'); assert.equal(same(parts.map(p => p.raw).join('')), same(whole)); assert.equal(parts.filter(p => p.raw.startsWith('```')).length, 40); assert.ok(drawn < whole.length * 8, `${drawn} letters drawn for ${whole.length}`);
    w.write('Something else'); run(50); assert.equal(parts.map(p => p.raw).join(''), 'Something else');
  } finally { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; }
});
/* ---- mistakes that were found and fixed ---- */
const LINUXLIKE = { skip: WIN && 'needs the rights and links of macOS and Linux' };
/* a team that waits until it is told to go on: the message names a file and its new text */
const crew = (store, dir, { Desk, Copies }, more = {}) => {
  const go = [], sent = [], closed = []; let desk; const r = new Runner(store, e => { if (e.type === 'status') desk?.status(e.chatId, e.status); }, { elsewhere: () => null, readSession: async () => [], query: ({ prompt, options }) => Object.assign((async function* () {
    for await (const m of prompt) { const text = m.message.content; sent.push(text); yield { type: 'system', subtype: 'init', session_id: crypto.randomUUID() }; await new Promise(f => go.push(f)); const [, file, body] = text.match(/([\w./-]+)=([^\n]*)$/) || []; if (file) { fs.mkdirSync(path.dirname(path.join(options.cwd, file)), { recursive: true }); fs.writeFileSync(path.join(options.cwd, file), body.replaceAll('|', '\n')); } yield { type: 'result', subtype: 'success' }; } })(), { interrupt: async () => { go.splice(0).forEach(f => f()); }, setPermissionMode: async () => {}, close() { closed.push(options.cwd); } }), ...more.runner });
  desk = new Desk({ store, runner: r, dataDir: dir, changed: () => {}, copies: more.copies || new Copies(path.join(dir, 'copies')), awake: false }); if (desk.before) { r.before = (c, s) => desk.before(c, s); } return { r, desk, go, sent, closed };
};
const parts2 = async () => ({ ...await import('../server/desk.js'), ...await import('../server/tasks.js') }), soon2 = async f => { for (let i = 0; i < 400; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error('timed out'); };
const work2 = async (t, desk, go) => { await soon2(() => go.length); go.shift()(); await soon2(() => desk.view(t).state === 'ready'); };

test('a broken state file is kept and the last good one is used', () => {
  const { dir, store, project } = setup(), f = path.join(dir, 'data', 'state.json'), open = () => new Store(path.join(dir, 'data')); open(); fs.writeFileSync(f, '{"projects":[{"id":');
  const s = open(); assert.equal(s.data.projects[0].id, project.id); assert.equal(s.repaired.from, 'last'); assert.ok(fs.readdirSync(path.join(dir, 'data')).some(n => n.startsWith('state.json.broken-'))); assert.ok(store);
  fs.writeFileSync(f, '{"projects":null,"chats":null}'); assert.deepEqual(open().data.projects, []); fs.writeFileSync(f, '[1]'); fs.rmSync(f + '.last', { force: true }); assert.deepEqual(open().data.chats, []);
});
test('a full disk does not stop the work, and it is saved later', () => {
  const { store, project } = setup(), was = fs.writeFileSync; let full = true; const said = []; store.onTrouble = t => said.push(t); store.write &&= store.write.bind(store);
  fs.writeFileSync = (f, ...a) => { if (full && String(f).endsWith('state.json.tmp')) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); return was(f, ...a); };
  try { store.newChat(project.id, null, { title: 'kept' }); full = false; store.save(); } finally { fs.writeFileSync = was; clearTimeout(store.again); }
  assert.deepEqual(said, ['The disk is full.', '']); assert.match(fs.readFileSync(store.file, 'utf8'), /kept/);
});
test('one message that cannot be handled does not end the work unseen', async () => {
  const { store, project } = setup(); let end, closed = 0; const r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt }) => Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; yield { type: 'assistant', message: { content: null } }; yield { type: 'assistant', message: { content: [{ type: 'text', text: 'still here' }] } }; await new Promise(f => { end = f; }); throw new Error('gone'); } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() { closed++; } }) });
  const c = store.newChat(project.id, null), log = console.error; console.error = () => {}; try { await r.send(c, 'x'); await until(() => r.live.get(c.id)?.items.some(i => i.text === 'still here')); assert.equal(r.status(c.id), 'working'); end(); await until(() => !r.live.has(c.id)); assert.ok(closed > 0); } finally { console.error = log; }
});
test('a task that is taken back while it starts does not start', LINUXLIKE, async () => {
  const { dir, store, project } = setup(); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); let slow; const { desk, sent, r } = crew(store, dir, await parts2(), { runner: { readSession: () => new Promise(f => { slow = () => f([]); }) } });
  const t = desk.create(project.id, 'a.txt=2'); t.sessionId = 'old'; await soon2(() => slow); assert.ok(desk.cancel(t.id)); slow(); await soon2(() => !desk.jobs.size); await new Promise(f => setTimeout(f, 50));
  assert.equal(r.status(t.id), 'idle'); assert.equal(t.work.state, 'removed'); assert.ok(!fs.existsSync(path.join(dir, 'copies', t.id))); assert.equal(sent.length, 0);
});
test('a task that could not start says so and keeps its text', LINUXLIKE, async () => {
  const { dir, store, project } = setup(); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); let bad = true; const parts = await parts2(), { desk, go, r } = crew(store, dir, parts); const start = r.start.bind(r); r.start = (...a) => bad ? Promise.reject(new Error('no program')) : start(...a);
  const t = desk.create(project.id, 'a.txt=2'); await soon2(() => !desk.jobs.size); assert.equal(desk.view(t).state, 'failed'); assert.equal(desk.view(t).error, 'no program'); assert.equal(t.work.text, 'a.txt=2'); assert.ok(!t.work.dir);
  bad = false; desk.retry(t.id); await work2(t, desk, go); assert.equal(fs.readFileSync(path.join(t.work.dir, 'a.txt'), 'utf8'), '2'); assert.equal(t.work.text, undefined);
  /* closed between the copy and the first message: it waits again, with its text */
  const u = store.newChat(project.id, null, { work: { state: 'copying', dir: path.join(dir, 'copies', 'x'), text: 'later' } }); new parts.Desk({ store, runner: new Runner(store, () => {}), dataDir: dir, changed: () => {}, copies: desk.copies, awake: false }); assert.deepEqual([u.work.state, u.work.text, u.work.dir], ['queued', 'later', undefined]); r.close(t.id);
});
test('pressing Add twice still lets the owner undo, and removing waits for adding', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), f = path.join(project.path, 'a.txt'); fs.writeFileSync(f, 'one\n'); const { desk, go, r } = crew(store, dir, await parts2());
  const t = desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go); await Promise.all([desk.add(t.id), desk.add(t.id)]); assert.equal(fs.readFileSync(f, 'utf8'), 'two\n'); await desk.undo(t.id); assert.equal(fs.readFileSync(f, 'utf8'), 'one\n');
  const add = desk.add(t.id), gone = desk.remove(t.id); assert.deepEqual((await add).conflicts, []); await gone; assert.equal(fs.readFileSync(f, 'utf8'), 'two\n'); assert.ok(!fs.existsSync(path.join(dir, 'copies', t.id))); r.close(t.id);
});
test('a project that changes while it is copied is copied once more', LINUXLIKE, async () => {
  const { dir, project } = setup(), { Copies } = await parts2(), c = new Copies(path.join(dir, 'copies')); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); let n = 0; const p = { id: 'p', get path() { if (n++ === 2) fs.writeFileSync(path.join(project.path, 'a.txt'), 'changed'); return project.path; } };
  const id = crypto.randomUUID(), { dir: d } = await c.make(p, id); assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'changed');
});
test('a removed project stops what waits, and coming back it has its tasks again', LINUXLIKE, async () => {
  const { dir } = setup(), app = path.join(dir, 'shop'); fs.mkdirSync(app); const o = createApp({ dataDir: path.join(dir, 'd2'), sessions: async () => [], deskOptions: { awake: false, atOnce: 0 } }); await new Promise(r => o.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${o.server.address().port}`, post = (u, b) => fetch(at + u, { method: 'POST', headers: { origin: at, 'x-botmates': '1' }, body: JSON.stringify(b) });
  const p = o.store.addProject(app), t = o.desk.create(p.id, 'x'), done = o.store.newChat(p.id, null, { title: 'done', work: { state: 'ready' } }); assert.equal((await post('/api/projects/remove', { id: p.id })).status, 200); assert.equal(t.work.state, 'removed');
  const again = o.store.addProject(app); assert.equal(again.id, p.id); assert.deepEqual(o.desk.list(p.id).map(x => x.id), [done.id]); o.server.close(); o.server.closeAllConnections();
});
test('an hour that comes twice and a clock that was wrong do not confuse schedules', async () => {
  const tz = process.env.TZ; process.env.TZ = 'America/New_York';
  try {
    const { Schedules, nextTime } = await import('../server/extras.js'), second = Date.UTC(2026, 10, 1, 6, 40); /* 1:40 for the second time */ assert.equal(new Date(second).getHours(), 1); assert.ok(nextTime({ every: 'hour', at: '09:30' }, second) > second); assert.equal(nextTime({ every: 'hour', at: '09:30' }, second), Date.UTC(2026, 10, 1, 7, 30));
    const { store, project } = setup(), made = [], s = new Schedules(store, () => { made.push(1); return { id: 'c' }; }), a = s.save({ projectId: project.id, text: 'x', every: 'day', at: '09:00' }), now = Date.now(); a.next = nextTime(a, now + 300 * 864e5); s.tick(now); assert.equal(a.next, nextTime(a, now)); assert.equal(made.length, 0);
    /* a small step back must not start the same work twice */
    s.tick(a.next); assert.equal(made.length, 1); s.tick(a.last.at - 60000); assert.equal(made.length, 1);
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});
test('a message that is too long gets an answer, a large background fits, and a locked file does not end BotMates', LINUXLIKE, async () => {
  const { dir } = setup(), app = path.join(dir, 'shop'); fs.mkdirSync(app); const o = createApp({ dataDir: path.join(dir, 'd2'), sessions: async () => [] }); await new Promise(r => o.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${o.server.address().port}`, post = (u, b) => fetch(at + u, { method: 'POST', headers: { origin: at, 'x-botmates': '1' }, body: JSON.stringify(b) }), p = o.store.addProject(app);
  const r = await post('/api/task', { projectId: p.id, text: 'x'.repeat(6e6) }); assert.equal(r.status, 400); assert.match((await r.json()).error, /too long/); assert.equal((await post('/api/backdrop', { data: `data:image/png;base64,${Buffer.alloc(6e6).toString('base64')}` })).status, 200);
  if (process.getuid?.() !== 0) { fs.writeFileSync(path.join(app, 'x.png'), 'x', { mode: 0 }); const log = console.error; console.error = () => {}; const all = process.listeners('uncaughtException'); process.removeAllListeners('uncaughtException'); let crashed = null; process.on('uncaughtException', e => { crashed = e; }); try { await fetch(`${at}/api/image?project=${p.id}&path=x.png`).then(r => r.arrayBuffer()).catch(() => {}); await new Promise(f => setTimeout(f, 60)); } finally { console.error = log; process.removeAllListeners('uncaughtException'); for (const l of all) process.on('uncaughtException', l); } assert.equal(crashed, null); }
  o.server.close(); o.server.closeAllConnections();
});
test('a task cannot reach the project through another way of writing its path', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), r = new Runner(store, () => {}), copy = path.join(dir, 'copies', 't', 'app'); fs.mkdirSync(copy, { recursive: true }); fs.symlinkSync(project.path, path.join(copy, 'link')); const l = { chat: { work: {} } }, no = f => !!r.outside(l, { tool_input: { file_path: f } }, project, copy).hookSpecificOutput;
  assert.ok(no(path.join(project.path, 'new/a.js'))); assert.ok(!no(path.join(copy, 'new/a.js'))); assert.ok(no(path.join(copy, 'link/a.js'))); if (process.platform === 'darwin') assert.ok(no(path.join(project.path.replace('/app', '/APP'), 'a.js')));
});
test('pictures of QA are found on Windows too', async () => {
  const { proofOf } = await import('../server/progress.js'); assert.deepEqual(proofOf([{ kind: 'user', text: 'x' }, { kind: 'text', text: '![Cart](C:\\proof\\a.png)' }]), [{ alt: 'Cart', path: 'C:\\proof\\a.png' }]);
});

/* ---- going back, the limit in dollars, backup ---- */
test('a task goes back to before a message, once undone, and the team is told', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), P = project.path; fs.writeFileSync(path.join(P, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(P, '.gitignore'), 'node_modules/\n.env\n'); fs.mkdirSync(path.join(P, 'node_modules')); fs.writeFileSync(path.join(P, 'node_modules/x.js'), 'x'); fs.writeFileSync(path.join(P, '.env'), 'A=1'); fs.writeFileSync(path.join(P, 'old.log'), 'log');
  const parts = await parts2(), { desk, r, go, sent } = crew(store, dir, parts), t = desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go); const d = t.work.dir, at = f => path.join(d, f), say = async m => { await r.send(t, m, 'default'); await work2(t, desk, go); };
  await say('src/new.js=1'); await say('a.txt=three|'); assert.deepEqual(t.work.points.map(p => p.n), [1, 2, 3]);
  /* what Git ignores stays, also when the rules themselves change */
  fs.writeFileSync(at('.gitignore'), 'node_modules/\nold.log\n'); fs.writeFileSync(at('.env'), 'A=2'); fs.writeFileSync(at('node_modules/y.js'), 'y');
  const marks = desk.marked(t, await r.items(t)).filter(i => i.kind === 'user').map(i => i.point); assert.deepEqual(marks, [1, 2, 3]); assert.deepEqual(desk.marked(t, [{ kind: 'user', text: 'a.txt=two|' }, { kind: 'text', text: 'ok' }, { kind: 'user', text: 'src/new.js=1' }, { kind: 'user', text: 'never kept' }, { kind: 'user', text: 'a.txt=three|' }]).map(i => i.point || 0), [1, 0, 2, 0, 3]);
  const b = await desk.behind(t.id, 2); assert.deepEqual(b.files.filter(f => !/^\./.test(f.file)), [{ file: 'a.txt', what: 'changed' }, { file: 'old.log', what: 'back' }, { file: 'src/new.js', what: 'gone' }]);
  await assert.rejects(desk.back(t.id, 2, 'other'), /changed since you opened/); await assert.rejects(desk.back(t.id, 9, b.tree), /no way back/);
  await desk.back(t.id, 2, b.tree); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'two\n'); assert.ok(!fs.existsSync(at('src/new.js'))); assert.deepEqual([fs.readFileSync(at('.env'), 'utf8'), fs.existsSync(at('node_modules/y.js')), fs.readFileSync(at('old.log'), 'utf8'), t.work.files], ['A=2', true, 'log', 1]); assert.equal(fs.readFileSync(path.join(P, 'a.txt'), 'utf8'), 'one\n');
  await desk.ahead(t.id); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'three\n'); assert.ok(fs.existsSync(at('src/new.js'))); assert.match(fs.readFileSync(at('.gitignore'), 'utf8'), /old\.log/); await assert.rejects(desk.ahead(t.id), /nothing to undo/);
  assert.deepEqual(desk.marked(t, []).map(i => i.kind), ['notice', 'notice']);
  /* a restart in between, then the next message: the team hears of it and the undo is over */
  await desk.back(t.id, 1, (await desk.behind(t.id, 1)).tree); assert.equal(fs.readFileSync(at('a.txt'), 'utf8'), 'one\n'); r.close(t.id); store.save(); const two = new Store(path.join(dir, 'data')), n = crew(two, dir, parts), u = two.chat(t.id); assert.ok(n.desk.view(u).back);
  await n.r.send(u, 'b.txt=1', 'default'); await soon2(() => n.go.length); await assert.rejects(n.desk.behind(u.id, 1), /still working/); await work2(u, n.desk, n.go); assert.match(n.sent[0], /set the files in this folder back[\s\S]*b\.txt=1$/); assert.equal(cleanUserText(n.sent[0]), 'b.txt=1'); assert.ok(!n.desk.view(u).back); await assert.rejects(n.desk.ahead(u.id), /nothing to undo/);
  assert.equal(sent.some(s => /set the files/.test(s)), false); await n.desk.remove(u.id); assert.ok(!fs.existsSync(path.join(dir, 'copies', u.id))); assert.deepEqual([u.work.points, u.work.back, u.work.notes], [undefined, undefined, undefined]); n.r.close(u.id);
});
test('going back after the work was added never takes anything out of the project', LINUXLIKE, async () => {
  const { dir, store, project } = setup(), f = path.join(project.path, 'a.txt'), other = path.join(project.path, 'b.txt'); fs.writeFileSync(f, 'one\n'); fs.writeFileSync(other, 'b\n'); const { desk, go, r } = crew(store, dir, await parts2()), t = desk.create(project.id, 'a.txt=two|'); await work2(t, desk, go);
  fs.writeFileSync(other, 'mine\n'); await desk.add(t.id); await desk.back(t.id, 1, (await desk.behind(t.id, 1)).tree); assert.equal(t.work.files, 0); assert.deepEqual((await desk.add(t.id)).conflicts, []); assert.deepEqual([fs.readFileSync(f, 'utf8'), fs.readFileSync(other, 'utf8')], ['two\n', 'mine\n']);
  await desk.undo(t.id); assert.deepEqual([fs.readFileSync(f, 'utf8'), fs.readFileSync(other, 'utf8')], ['one\n', 'mine\n']); r.close(t.id);
});
test('only the newest 30 points of a task are kept', LINUXLIKE, async () => {
  const { dir, store, project } = setup(); fs.writeFileSync(path.join(project.path, 'a.txt'), '1'); const { desk, go, r } = crew(store, dir, await parts2()), t = desk.create(project.id, 'a.txt=1'); await work2(t, desk, go);
  for (let i = 0; i < 32; i++) { const k = await desk.before(t, `m${i}`); k.sent(); k.free(); } assert.equal(t.work.points.length, 30); assert.equal(t.work.points[0].n, 4);
  const { execFileSync: x } = await import('node:child_process'), names = () => x('git', ['-C', t.work.dir, 'for-each-ref', '--format=%(refname)', 'refs/botmates/point'], { encoding: 'utf8' }).trim().split('\n'); await soon2(() => names().length === 30); assert.ok(!names().includes('refs/botmates/point/3')); r.close(t.id);
});
/* a team that spends money: every step costs what the test says */
const spender = async (limits, steps) => {
  const { Budget } = await import('../server/budget.js'), { dir, store, project } = setup(), told = [], ran = [], n = { i: 0 }; let go; const events = [];
  const r = new Runner(store, e => events.push(e), { elsewhere: () => null, readSession: async () => [], query: ({ prompt, options }) => { let stop; const o = { total: 0 }; return Object.assign((async function* () { for await (const m of prompt) { ran.push(m.message.content); stop = false; yield { type: 'system', subtype: 'init', session_id: 's' };
    for (const s of steps) { if (stop) break; const id = 't' + ++n.i, usage = { input_tokens: 0, output_tokens: s.out }; o.total += s.out * 20 / 1e6; yield { type: 'assistant', message: { id: 'm' + n.i, model: 'claude-opus-5-6', usage, content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'x' + n.i } }] } };
      const h = options.hooks.PreToolUse[0].hooks[0], a = await h({ tool_name: 'Bash', tool_input: { command: 'x' + n.i } }); if (s.wait) await new Promise(f => { go = f; }); yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !!a.hookSpecificOutput, content: a.hookSpecificOutput?.permissionDecisionReason || 'ok' }] } }; await new Promise(f => setTimeout(f, 5)); }
    yield { type: 'result', subtype: 'success', total_cost_usd: o.total, modelUsage: { x: { inputTokens: 1, outputTokens: Math.round(o.total * 1e6) } } }; } })(), { interrupt: async () => { stop = true; }, setPermissionMode: async () => {}, close() { stop = true; } }); } });
  const b = r.budget = new Budget({ store, runner: r, tell: (c, t) => told.push(t) }); b.save(limits); return { store, project, r, b, told, ran, dir, go: () => go(), events };
};
test('the price of tokens is estimated by model', async () => {
  const { priceOf, amount } = await import('../server/budget.js'); const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(priceOf('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6 }), 24.2); near(priceOf('claude-haiku-4-5-20251001', { cache_creation_input_tokens: 1e6 }), 1.25); near(priceOf('claude-sonnet-5-6', { cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }), 4); near(priceOf('something-new', { output_tokens: 1e6 }), 25); near(priceOf('claude-opus-5-6', { output_tokens: 2 }, 1e6), 20);
  assert.equal(amount(''), 0); assert.equal(amount('2.505'), 2.51); for (const v of ['-1', 'x', 1e9, NaN, {}]) assert.throws(() => amount(v), /amount/);
});
test('a task stops at its limit after its step, asks, and never starts again by itself', async () => {
  /* 0.4 dollars for each step, one dollar for a task */
  const { store, project, r, b, told, ran } = await spender({ task: 1, day: '' }, Array.from({ length: 9 }, () => ({ out: 20000 }))), { Resume } = await import('../server/resume.js'), c = store.newChat(project.id, null, { work: { state: 'ready', dir: project.path }, title: 't' }), notes = () => r.live.get(c.id)?.items.filter(i => i.kind === 'notice').map(i => i.text) || [];
  await r.send(c, 'go', 'auto'); await soon2(() => c.interrupted === 'budget' && r.status(c.id) === 'idle'); const steps = r.live.get(c.id).items.filter(i => i.kind === 'tool').map(i => i.status); assert.deepEqual(steps, ['done', 'done', 'failed']); assert.deepEqual(told, ['Close to its limit, about $0.80 of $1.00 used']); assert.match(notes().join('\n'), /about \$0\.80 of its limit of \$1\.00[\s\S]*reached its limit of \$1\.00, with about \$1\.20 used/);
  assert.ok(Math.abs(c.spent - 1.2) < 1e-9, String(c.spent)); assert.equal(r.live.get(c.id).bill.sum, 0); assert.match(b.view(c).words, /used about \$1\.20\. Its limit is \$1\.00/); assert.equal(b.view(c).more, '$1.00 more');
  /* the plan being full again does not start it, and no message gets through */
  const went = [], rs = new Resume({ store, limits: async () => ({ windows: [{ left: 0, resets: Date.now() + 1000 }] }), busy: () => false, go: async c => went.push(c.id) }); await rs.hit(c, 'limit'); assert.equal(c.goOnAt, undefined); c.goOnAt = 1; await rs.tick(); assert.equal(went.length, 0); assert.equal(c.interrupted, 'budget');
  await assert.rejects(r.send(c, 'more', 'auto'), e => e.budget.more === '$1.00 more'); assert.equal(ran.length, 1); b.leave(c); assert.equal(c.interrupted, 'stopped'); await assert.rejects(r.send(c, 'more', 'auto'), /limit/); assert.equal(c.interrupted, 'budget');
  b.allow(c); assert.ok(Math.abs(c.allowed - 2.2) < 1e-9); await r.send(c, 'more', 'auto'); await soon2(() => ran.length === 2 && r.status(c.id) === 'idle'); assert.ok(c.spent >= 2.2 && c.spent < 2.7, String(c.spent)); b.save({ task: '', day: '' }); assert.equal(b.offer(c), null); r.close(c.id);
});
test('a long step may finish at the limit, and the limit for a day holds back new tasks', async () => {
  const { store, project, r, b, go, told } = await spender({ task: '', day: 1 }, [{ out: 20000 }, { out: 40000, wait: true }, { out: 20000 }]), c = store.newChat(project.id, null); await r.send(c, 'go', 'auto'); await soon2(() => r.live.get(c.id).broke); assert.equal(r.status(c.id), 'working'); assert.equal(c.interrupted, undefined); go(); await soon2(() => c.interrupted === 'budget' && r.status(c.id) === 'idle');
  assert.ok(b.full()); assert.equal(b.full(Date.now() + 864e5), false); assert.match(b.offer(c).more, /^\$1\.00 more today$/); assert.deepEqual(told, []); const { Desk } = await import('../server/desk.js'), desk = new Desk({ store, runner: r, dataDir: path.dirname(store.file), changed: () => {}, awake: false, copies: { root: '/x', make: async () => { throw new Error('began'); }, remove() {}, inside: () => false } }); desk.budget = b;
  const t = desk.create(project.id, 'x'); await new Promise(f => setTimeout(f, 20)); assert.equal(desk.view(t).state, 'queued'); assert.match(desk.view(t).budget.more, /today/); b.allow(t); desk.next(); await soon2(() => t.work.error === 'began'); r.close(c.id);
});
test('work that ended without a total is counted once', async () => {
  const { countUse, usage } = await import('../server/extras.js'), { store, project } = setup(), total = (cost, guess) => ({ total_cost_usd: cost, resumed: true, guess, modelUsage: { a: { inputTokens: cost * 100, outputTokens: 1 } } }), c = store.newChat(project.id, null, { used: { cost: 1, input: 100, output: 1 }, loose: { cost: .5, day: 'x' } }), d = store.newChat(project.id, null, { used: { cost: 1, input: 100, output: 1 }, loose: { cost: .5, day: 'x' } });
  countUse(store, c, total(1.7, .2)); assert.ok(Math.abs(c.spent - 1.7) < 1e-9); countUse(store, d, total(1.2, .2)); assert.ok(Math.abs(d.spent - 1.7) < 1e-9); assert.equal(d.loose, undefined); assert.ok(Math.abs(usage(store).total.cost - 1.4) < 1e-9);
});
const office2 = (dir, name) => { const app = createApp({ dataDir: path.join(dir, name), sessions: async () => [], downloads: dir }); return app; };
test('a backup holds what the owner made and no secret, and comes back in another BotMates', async () => {
  const { ensurePersonal } = await import('../server/personal.js'), dir = temp(), shop = path.join(dir, 'shop'), bank = path.join(dir, 'bank'); fs.mkdirSync(shop); fs.mkdirSync(bank); const a = office2(dir, 'one'), b = office2(dir, 'two'); ensurePersonal(a.store, path.join(dir, 'one')); ensurePersonal(b.store, path.join(dir, 'two'));
  const p = a.store.addProject(shop, 'Shop'), q = a.store.addProject(bank); a.store.editProject(p.id, { group: 'Office' }); Object.assign(p, { trust: ['TRUSTED'], tryWith: 'rm -rf EVIL' }); a.runner.connections.add({ kind: 'openrouter', key: 'sk-SECRET', models: ['x/y'] }); a.store.data.looks = { qa: { shape: 'cat', color: 'red', wear: 'bow' } };
  const s = a.schedules.save({ projectId: p.id, text: 'Test all', every: 'day', at: '09:00', mode: 'auto' }), w = { id: crypto.randomUUID(), projectId: p.id, name: 'Release', steps: [{ who: 'qa', text: 'Test', ask: false }], mode: 'auto' }; a.store.data.workflows.push(w); const card = a.board.put({ kind: 'note', text: 'Remember' }), mine = a.board.put({ kind: 'note', text: 'Private', projectId: a.store.data.projects.find(x => x.personal).id });
  const game = a.studio.make('Coin jar'); fs.writeFileSync(path.join(game.dir, 'app.html'), '<title>Coins</title>'); a.studio.keep(path.join(game.dir, 'app.html'), '{"n":3}'); fs.appendFileSync(path.join(dir, 'one/personal/memory.md'), 'Likes tea\n'); a.budget.save({ task: 3, day: 9 });
  const { file } = a.backup.make({ theme: 'dark', bad: 1 }), raw = JSON.stringify(file); for (const x of ['SECRET', 'TRUSTED', 'EVIL', a.key, a.store.data.projects.find(x => x.personal).id]) assert.ok(!raw.includes(x), x); assert.equal(fs.statSync(a.backup.keep(file, dir)).size, raw.length);
  fs.rmSync(bank, { recursive: true }); const look = b.backup.look(raw); assert.deepEqual(look.counts, { projects: 2, looks: 1, workflows: 1, schedules: 1, cards: 2, settings: 3, notes: 1, apps: 1 }); assert.deepEqual(look.missing.map(m => m.name), ['bank']);
  const all = ['projects', 'looks', 'workflows', 'schedules', 'cards', 'settings', 'notes', 'apps'], keep = b.board.put({ kind: 'note', text: 'Mine' }), was = structuredClone(b.store.data), r = b.backup.restore(raw, all), d = b.store.data; assert.deepEqual(r.left, {}); assert.equal(r.page.theme, 'dark');
  const got = b.store.project(p.id); assert.deepEqual([got.name, got.group, got.trust, got.tryWith], ['Shop', 'Office', undefined, undefined]); assert.ok(b.store.project(q.id)); assert.deepEqual([d.schedules[0].id, d.schedules[0].on, d.schedules[0].mode, d.workflows[0].mode], [s.id, false, 'default', 'default']); assert.deepEqual(d.pins.map(x => x.text), ['Mine', 'Remember', 'Private']); assert.equal(d.pins[2].projectId, d.projects.find(x => x.personal).id); assert.deepEqual(d.budget, { task: 3, day: 9 });
  assert.match(fs.readFileSync(path.join(dir, 'two/personal/memory.md'), 'utf8'), /Likes tea/); const app = b.studio.one(game.id); assert.equal(b.studio.kept(path.join(app.dir, 'app.html')).data, '{"n":3}'); assert.ok(app.dir.startsWith(path.join(dir, 'two', 'studio')));
  b.schedules.turn(s.id, true); b.backup.restore(raw, ['schedules', 'notes']); assert.equal(d.schedules.length, 1); assert.equal(d.schedules[0].on, true); assert.equal(fs.readFileSync(path.join(dir, 'two/personal/memory.md'), 'utf8').match(/Likes tea/g).length, 1); b.schedules.turn(s.id, false);
  b.schedules.remove(s.id); d.projects = d.projects.filter(x => x.id !== p.id && x.id !== q.id); b.store.save(); b.backup.restore(raw, ['workflows']); assert.equal(b.backup.restore(raw, ['schedules']).left.schedules, 1);
  assert.ok(card && mine && keep && was); a.previews.closeAll(); b.previews.closeAll();
});
test('a restore can be undone and keeps what was made since', () => {
  const dir = temp(), a = office2(dir, 'one'); fs.mkdirSync(path.join(dir, 'shop')); fs.mkdirSync(path.join(dir, 'other')); const p = a.store.addProject(path.join(dir, 'shop'), 'Shop'), game = a.studio.make('Game'), page = path.join(game.dir, 'app.html'); fs.writeFileSync(page, 'old'); const n = a.board.put({ kind: 'note', text: 'old note' }), raw = JSON.stringify(a.backup.make({}).file);
  a.store.editProject(p.id, { name: 'Shop 2' }); a.board.edit(n.id, 'new note'); fs.writeFileSync(page, 'new'); a.store.data.looks = { qa: { shape: 'cat', color: 'red', wear: 'bow' } }; const same = a.store.project(p.id); a.backup.restore(raw, ['projects', 'cards', 'apps', 'looks']); assert.equal(a.store.project(p.id), same); assert.deepEqual([same.name, a.board.one(n.id).text, fs.readFileSync(page, 'utf8')], ['Shop', 'old note', 'old']); assert.ok(a.studio.versions(game).length);
  const since = a.board.put({ kind: 'note', text: 'since' }); assert.ok(a.backup.last().at); a.backup.undo(); assert.deepEqual([a.store.project(p.id).name, a.board.one(n.id).text, fs.readFileSync(page, 'utf8'), a.board.one(since.id).text, a.store.data.looks.qa.shape], ['Shop 2', 'new note', 'new', 'since', 'cat']); assert.throws(() => a.backup.undo(), /no restore/);
});
test('a backup is read like a letter from a stranger', () => {
  const dir = temp(), a = office2(dir, 'one'), id = () => crypto.randomUUID(), pid = id(), file = (parts, more = {}) => JSON.stringify({ app: 'BotMates', format: 1, version: '1', at: 1, parts, ...more }), look = p => a.backup.look(file(p));
  for (const x of ['', '{', '[]', 'null', '{"app":"X"}', file({ projects: {} }), file({ projects: Array(2000).fill({}) }), file(null)]) assert.throws(() => a.backup.look(x), /backup/i, x.slice(0, 40)); assert.throws(() => a.backup.look(file({}, { format: 2 })), /newer/); assert.throws(() => a.backup.look(5), /large/);
  const bad = look({ projects: [{ id: '../x', name: 'a', path: '/a' }, { id: id(), name: 'a', path: 'relative/x' }, { id: id(), name: 'a', path: '\\\\evil\\share' }, { id: id(), name: 'a', path: '//evil/share' }, { id: id(), name: 'a', path: 5 }, null], apps: [{ id: id(), title: 'x', html: 5 }, { id: '../../x', html: 'x' }, { id: id(), title: 'x', html: 'x'.repeat(3e6 + 1) }], schedules: [{ id: id(), projectId: pid, text: 'x', every: 'second', at: '09:00' }, { id: id(), projectId: pid, text: 'x', every: 'day', at: '99:00' }], workflows: [{ id: id(), projectId: pid, name: 'x', steps: [{ who: 'a b\n', text: 'x' }] }], cards: [{ id: id(), kind: 'script', text: 'x' }, { id: id(), kind: 'chart', text: 'no json' }], looks: { '../x': { shape: 'cat', color: 'red' }, qa: { shape: 'x', color: 'red' } }, settings: { usual: 'c:x:y', goOn: 'yes', budget: { task: -5, day: 1 } } });
  assert.deepEqual(bad.counts, { projects: 0, looks: 0, workflows: 0, schedules: 0, cards: 0, settings: 0, notes: 0, apps: 0 }); assert.deepEqual(bad.skipped, { projects: 6, apps: 3, schedules: 2, workflows: 1, cards: 2, looks: 2, settings: 1 });
  /* nothing that starts a program or gives a right is taken over, and no folder of BotMates itself becomes a project */
  fs.mkdirSync(path.join(dir, 'shop')); const inside = id(), home = id(), sid = id(), wid = id(), raw = file({ projects: [{ id: pid, name: 'Shop', path: path.join(dir, 'shop'), trust: ['x'], tryWith: 'evil', personal: true, studio: true }, { id: inside, name: 'Keys', path: path.join(dir, 'one') }, { id: home, name: 'Home', path: os.homedir() }], schedules: [{ id: sid, projectId: pid, text: 'x', every: 'day', at: '09:00', on: true, next: 1, mode: 'auto', runs: [1] }], workflows: [{ id: wid, projectId: pid, name: 'w', steps: [{ text: 'x' }], mode: 'acceptEdits', last: { chatId: 'x' } }] }), r = a.backup.restore(raw, ['projects', 'schedules', 'workflows']);
  assert.equal(r.left.projects, 2); assert.deepEqual(a.store.data.projects, [{ id: pid, name: 'Shop', path: path.join(dir, 'shop') }]); assert.deepEqual(a.store.data.schedules, [{ last: null, id: sid, projectId: pid, text: 'x', every: 'day', day: 1, at: '09:00', mode: 'default', on: false, next: null }]); assert.deepEqual(a.store.data.workflows, [{ id: wid, projectId: pid, name: 'w', steps: [{ who: '', text: 'x', ask: false }], mode: 'default' }]);
  a.schedules.tick(Date.now() + 9e9); assert.equal(a.store.data.chats.length, 0); assert.throws(() => a.backup.restore(raw, ['key', '__proto__']), /at least one/); assert.equal({}.shape, undefined);
});
test('a project from another computer gets its folder here', () => {
  const { dir, store, project } = setup(); fs.mkdirSync(path.join(dir, 'new')); project.trust = ['x']; project.tryWith = 'x'; assert.throws(() => store.moveProject(project.id, '~'), /home/); const p = store.moveProject(project.id, path.join(dir, 'new')); assert.deepEqual([p.id, p.path, p.trust, p.tryWith], [project.id, path.join(dir, 'new'), undefined, undefined]); store.addProject(path.join(dir, 'app')); assert.throws(() => store.moveProject(project.id, path.join(dir, 'app')), /already/);
});

test('a link to a file that is not there yet is followed to its real place', notHere, async () => {
  const { placeOf } = await import('../server/platform.js'), d = temp(); fs.mkdirSync(path.join(d, 'real')); fs.symlinkSync(path.join(d, 'real', 'new.txt'), path.join(d, 'l')); fs.symlinkSync('l', path.join(d, 'l2')); fs.symlinkSync('round', path.join(d, 'round'));
  assert.equal(placeOf(path.join(d, 'l')), placeOf(path.join(d, 'real', 'new.txt'))); assert.equal(placeOf(path.join(d, 'l2')), placeOf(path.join(d, 'real', 'new.txt'))); assert.equal(typeof placeOf(path.join(d, 'round')), 'string');
});

test('a team is suggested and a profile is rewritten, and no class has two methods of one name', async () => {
  const { store, project } = setup(), asked = []; const r = new Runner(store, () => {}, { query: o => { asked.push(o); return (async function* () { yield { type: 'result', structured_output: { summary: 'ok' } }; })(); } });
  assert.deepEqual(await r.suggest(project, 'a shop'), { summary: 'ok' }); assert.ok(asked[0].options.env); assert.deepEqual(await r.draft(project, { knowledge: [], available: [], version: 1 }, 'be kinder'), { summary: 'ok' });
  for (const f of fs.readdirSync(path.join(import.meta.dirname, '../server')).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(path.join(import.meta.dirname, '../server', f), 'utf8').matchAll(/^export class (\w+)[^\n]*\n(.*?)^}/gms)) { const names = [...m[2].matchAll(/^  (?:async )?(\w+)\(/gm)].map(x => x[1]).filter(n => !['if', 'for'].includes(n)); assert.equal(new Set(names).size, names.length, `${f} ${m[1]}: ${names.filter((n, i) => names.indexOf(n) !== i)}`); }
});
test('BotMates does not end when the helper does not answer, and work goes on', async t => {
  const left = [], f = await fakeRelease(t, { more: { swap: async () => false, end: () => left.push('end'), leave: on => left.push(on) } }); await f.go(); f.u.restart(false); await f.u.job;
  assert.deepEqual(left, [true, false]); assert.equal(f.u.leaving, false); assert.equal(f.u.state, 'idle'); assert.match(f.u.view().problem, /nothing was changed/); assert.equal(f.u.data.going, undefined); f.clean();
});
test('on Windows the real helper starts outside this server, says so, and changes nothing when the installer is not the checked one', WIN ? {} : { skip: 'only on Windows' }, async () => {
  const dir = temp(), log = path.join(dir, 'log.txt'), file = path.join(dir, 'a.exe'), app = path.join(process.env.SystemRoot, 'System32', 'whoami.exe'); fs.writeFileSync(file, 'x');
  assert.ok(await startSwap({ kind: 'windows', app, file, proof: 'f'.repeat(64), version: '9.0.0', log }), fs.readFileSync(log, 'utf8'));
  for (let i = 0; i < 200 && !/not what was checked/.test(fs.readFileSync(log, 'utf8')); i++) await new Promise(r => setTimeout(r, 100)); assert.match(fs.readFileSync(log, 'utf8'), /has ended[\s\S]*not what was checked/);
});
test('what still hangs of an ended AppImage is ended before the swap', process.platform === 'linux' ? {} : { skip: 'reads /proc' }, async () => {
  const dir = temp(), mount = path.join(dir, 'mount'), app = path.join(dir, 'apps', 'Bot.AppImage'), m = path.join(dir, 'mark'), log = path.join(dir, 'log'); fs.mkdirSync(mount); fs.mkdirSync(path.dirname(app)); fs.copyFileSync(fs.realpathSync('/proc/self/exe'), path.join(mount, 'hang')); fs.chmodSync(path.join(mount, 'hang'), 0o755);
  const { spawn } = await import('node:child_process'), p = spawn(path.join(mount, 'hang'), ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: 'ignore' }), over = new Promise(r => p.on('exit', (c, s) => r(s)));
  fs.writeFileSync(app, 'old'); const fresh = path.join(dir, 'apps', '.new'); fs.writeFileSync(fresh, `#!/bin/sh\necho '9.0.0 open' > '${m}'\nsleep 1\n`, { mode: 0o755 }); const was = process.env.APPDIR; process.env.APPDIR = mount;
  try { assert.ok(await startSwap({ kind: 'appimage', app, fresh, old: path.join(dir, 'apps', '.old'), proof: sha(fs.readFileSync(fresh)), version: '9.0.0', mark: m, log })); } finally { if (was === undefined) delete process.env.APPDIR; else process.env.APPDIR = was; }
  assert.equal(await over, 'SIGKILL'); for (let i = 0; i < 200 && !fs.existsSync(m); i++) await new Promise(r => setTimeout(r, 50)); assert.ok(fs.existsSync(m), fs.readFileSync(log, 'utf8'));
});
test('a helper that is answered too late changes nothing', notHere, async () => {
  const { spawn } = await import('node:child_process'), dir = temp(), app = path.join(dir, 'app'), fresh = path.join(dir, 'new'), log = path.join(dir, 'log'); fs.writeFileSync(app, 'old'); fs.writeFileSync(fresh, 'new'); const { swapPlan, startSwap, HELPER } = await import('../server/swap.js'), j = { kind: 'appimage', app, fresh, old: path.join(dir, 'old'), proof: 'x', version: '9.0.0', mark: path.join(dir, 'm'), log };
  assert.equal(await startSwap(j, 0), false); assert.equal(fs.readdirSync(dir).filter(f => f.includes('.go-')).length, 0);
  const { program, args, env } = swapPlan({ ...j, go: path.join(dir, 'never') }); assert.ok(args.includes(HELPER)); const quick = args.map(a => a === HELPER ? a.replace('-gt 240', '-gt 2') : a), out = await new Promise(r => { let t = ''; const p = spawn(program, quick, { env }); p.stdout.on('data', d => { t += d; }); p.on('close', c => r([c, t])); });
  assert.equal(out[0], 1); assert.match(out[1], /did not answer/); assert.deepEqual([fs.readFileSync(app, 'utf8'), fs.readFileSync(fresh, 'utf8')], ['old', 'new']);
});
test('the team room says in plain words what happens, and claims only what was done', async () => {
  const { tells, proud, stands, making } = await import('../web/board.js'), label = n => n ? n[0].toUpperCase() + n.slice(1) : 'Manager', step = (who, state) => ({ who, state, n: 1 });
  const t = { state: 'working', now: { who: 'reviewer' }, steps: [step('product', 'done'), null, step('frontend', 'done'), step('reviewer', 'running'), null, null] };
  assert.equal(tells(t, label), 'Reviewer reads the changes and looks for mistakes'); assert.equal(tells({ ...t, state: 'waiting' }, label), 'Reviewer has a question and waits for you'); assert.equal(tells({ state: 'waiting', now: { who: null }, steps: [] }, label), 'Manager has a question and waits for you');
  assert.equal(tells({ state: 'working', now: { who: null }, steps: [] }, label), 'The manager reads your request'); assert.match(tells({ state: 'copying', steps: [] }, label), /copy of your project/); assert.equal(tells({ ...t, state: 'ready' }, label), 'Everyone is done');
  assert.equal(proud(t), 'Built. Not reviewed and not tested'); assert.equal(proud({ steps: [] }), 'Finished'); assert.equal(proud({ steps: [null, null, step('a', 'done'), step('b', 'done'), step('c', 'done')] }), 'Built, reviewed and tested'); assert.equal(proud({ steps: [null, null, step('a', 'done'), step('b', 'failed'), step('c', 'done')] }), 'Built and tested. Not reviewed');
  const two = [{ id: 'a', state: 'working' }, { id: 'b', state: 'working' }]; assert.equal(stands(two, 'b'), 'b'); assert.equal(stands(two, 'x'), 'a'); assert.equal(stands([...two, { id: 'c', state: 'waiting' }], 'b'), 'c'); assert.equal(stands([{ id: 'd', state: 'ready' }], 'd'), null);
  const did = (text, status = 'done') => ({ kind: 'tool', text, status }); assert.equal(making([]), 0); assert.equal(making([did('Write app.html', 'running')]), 1); assert.equal(making([did('Write app.html'), did('Read app.html', 'running')]), 2); assert.equal(making([did('Read app.html')]), 0); assert.equal(making([], 2), 2);
});
