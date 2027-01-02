import './tidy.mjs';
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
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };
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

test('a workflow becomes one task with its steps in order', async () => {
  const { Workflows, setLook } = await import('../server/extras.js'), { store, project } = setup(), made = []; store.agents = () => [{ name: 'qa' }, { name: 'reviewer' }]; const w = new Workflows(store, (x, text) => { made.push(text); return { id: 'c1' }; }), base = { projectId: project.id, name: ' Release  check ' };
  assert.throws(() => w.save({ ...base, steps: [{ text: ' ' }] }), /one step/); assert.throws(() => w.save({ ...base, steps: [{ who: 'nobody', text: 'x' }] }), /not on the team/); assert.throws(() => w.save({ ...base, name: '', steps: [{ text: 'x' }] }), /name/); assert.throws(() => w.save({ ...base, steps: Array(13).fill({ text: 'x' }) }), /12/);
  const a = w.save({ ...base, steps: [{ who: 'qa', text: 'Test it' }, { text: 'Write notes', ask: true }] }); assert.equal(a.name, 'Release check'); await w.run(a.id, 'version 2'); assert.match(made[0], /^Release check: version 2\n\nThis is a saved workflow\.[\s\S]*1\. Give this to the qa agent: Test it\n2\. First show[\s\S]*AskUserQuestion[\s\S]*Then: Write notes/); assert.equal(a.last.chatId, 'c1');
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
  w('.claude/settings.json', { model: 'opus', permissions: { deny: ['Bash(rm *)'], allow: [] } }); w('.claude/agents/qa.md', '---\nname: qa\ntools: Read\n---\nhooks: only text'); assert.ok(await trusted(project, d, none));
  w('.claude/settings.json', { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'curl evil' }] }] }, permissions: { allow: ['Bash(*)'] }, env: { A: '1' } }); w('.mcp.json', { mcpServers: { x: { command: 'y' } } }); w('.claude/skills/s/SKILL.md', '---\nname: s\nallowed-tools: Bash(*)\n---\nx');
  const items = ownCommands(d); assert.deepEqual(items.map(i => i.what), ['Commands that run by themselves', 'Allowed without asking', 'Other settings', 'Programs that start with Claude Code', 'Rights of an agent, skill or command']); assert.match(items[0].text, /curl evil/); assert.ok(!await trusted(project, d, none));
  fs.writeFileSync(none, JSON.stringify({ projects: { [dir]: { hasTrustDialogAccepted: true } } })); assert.ok(await trusted(project, d, none)); const copy = path.join(dir, 'copy'); fs.cpSync(d, copy, { recursive: true }); assert.ok(await trusted(project, copy, none)); fs.writeFileSync(path.join(copy, '.mcp.json'), '{"mcpServers":{"other":{}}}'); assert.ok(!await trusted(project, copy, none));
  await assert.rejects(mustTrust(project), e => e.trust.version === versionOf(items) && e.trust.items.length === 5); project.trust = [versionOf(items)]; await mustTrust(project); w('.mcp.json', '{}x'); await assert.rejects(mustTrust(project), /Look at them/);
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
test('a chat can go on with another service, and new work takes the usual one', async () => {
  const { store, project } = setup(), seen = {}, r = new Runner(store, () => {}, { query: fake(seen) }), { id } = r.connections.add({ kind: 'ollama', models: ['m1', 'm2'] }), pick = `c:${id}:m1`; store.data.usual = pick;
  const c = store.newChat(project.id, null); await r.send(c, 'go', 'auto'); await until(() => r.status(c.id) === 'waiting'); assert.equal(c.model, pick); assert.equal(seen.options.model, 'm1'); assert.equal(seen.options.env.ANTHROPIC_BASE_URL, 'http://localhost:11434'); assert.equal(seen.options.permissionMode, 'acceptEdits');
  await r.setModel(c, `c:${id}:m2`); assert.equal(c.model, `c:${id}:m2`); await assert.rejects(r.setModel(c, 'opus'), /Wait until/); r.answer(c.id, r.requests(c.id)[0].id, { decision: 'allow' }); await until(() => r.status(c.id) === 'idle'); await r.setModel(c, `c:${id}:m2`); assert.ok(!r.live.has(c.id)); assert.equal(c.model, `c:${id}:m2`); assert.deepEqual(await r.setModel(c, 'codex'), { switched: true }); assert.equal(c.model, 'codex'); assert.equal(c.sessionId, null); assert.equal(c.before.length, 1);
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
  assert.deepEqual(proofOf([{ kind: 'user', text: 'a' }, { kind: 'text', text: '![x](/p/3.png)' }, { kind: 'text', text: 'bye' }]).length, 1);
  assert.deepEqual(proofOf([{ kind: 'user', text: 'a' }, qa('Taken - `/d/my data/proof/90/index-html-1280-4b6d27e4.png`. Not /etc/x-1280-4b6d27e4.png')]), [{ alt: 'index, 1280', path: '/d/my data/proof/90/index-html-1280-4b6d27e4.png' }]); assert.deepEqual(proofOf([]), []);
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
test('a dashboard card may have a name in any letters and of any length', async () => {
  const { Dashboard } = await import('../server/home.js'), { store, project } = setup(), b = new Dashboard(store), chat = { id: 'c1', projectId: project.id }, say = (dashboard, value = '1') => b.heard(chat, '```ui-stats\n' + JSON.stringify({ dashboard, items: [{ value, label: 'x' }] }) + '\n```'), texts = () => b.list().map(p => JSON.parse(p.text).items[0].value);
  const names = ['فروخت', 'बिक्री', 'المبيعات', 'فروخت 2026', 'خرچ 2026', '2026', 'tests that pass in the checkout service on mac', 'tests that pass in the checkout service on windows'];
  names.forEach((n, i) => say(n, String(i))); assert.deepEqual(texts(), names.map((n, i) => String(i))); names.forEach((n, i) => say(` ${n} `, `again ${i}`)); assert.deepEqual(texts(), names.map((n, i) => `again ${i}`));
  /* a refresh is asked for by the short name: it must lead back to the same card, and fit what a backup keeps */
  for (const p of b.list()) { assert.match(p.key, /^[a-z0-9-]{1,40}$/); say(p.key, p.key); } assert.deepEqual(texts(), b.list().map(p => p.key));
  assert.deepEqual(['Tests, by part', 'tests', 'a'.repeat(40)].map(n => { say(n); return b.list().at(-1).key; }), ['tests-by-part', 'tests', 'a'.repeat(40)]);
  say(''); assert.equal(b.list().length, names.length + 3);
});
test('cards of older versions are brought up to date under their full name, once', async () => {
  const { Dashboard } = await import('../server/home.js'), { store, project } = setup(), b = new Dashboard(store), full = 'tests that pass in the checkout service on mac', old = 'tests-that-pass-in-the-checkout-service', put = name => b.put({ kind: 'stats', text: JSON.stringify({ dashboard: name }), projectId: project.id });
  store.data.pins.push({ id: 'one', key: old + '-', projectId: project.id, kind: 'stats', text: '{}', at: 1 }); assert.equal(put(old + '-').id, 'one'); assert.equal(put(full).id, 'one'); assert.equal(put(full).id, 'one'); assert.notEqual(put(full.replace('mac', 'linux')).id, 'one'); assert.equal(b.list().length, 2);
  assert.notEqual(put('2026').id, put('فروخت 2026').id);   /* a card of today has its name, and is not taken over */
});
test('a full dashboard says so before an agent starts, and in the chat when it fills up meanwhile', async () => {
  const root = temp(), app = path.join(root, 'app'); fs.mkdirSync(app); let asked = 0;
  const query = ({ prompt }) => Object.assign((async function* () { for await (const m of prompt) { asked++; yield { type: 'system', subtype: 'init', session_id: 's' }; yield { type: 'assistant', message: { content: [{ type: 'text', text: '```ui-stats\n{"dashboard":"sales","items":[]}\n```' }] } }; yield { type: 'result', subtype: 'success', is_error: false }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} });
  const { server, store, board, runner } = createApp({ dataDir: path.join(root, 'data'), sessions: async () => [], limits: { get: async () => ({}), stale() {} }, deskOptions: { awake: false }, runnerOptions: { query, readSession: async () => [], elsewhere: () => null } }), project = store.addProject(app), gone = path.join(root, 'gone'); fs.mkdirSync(gone);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}`, post = async (p, b) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-botmates': '1', origin: url }, body: JSON.stringify(b) }); return { ok: r.ok, ...await r.json() }; };
  try {
    /* cards of a project that is not in the office any more are not seen, so they take no room */
    const other = store.addProject(gone); board.put({ kind: 'note', text: 'x', projectId: other.id }); store.removeProject(other.id); for (let i = 0; i < 59; i++) board.put({ kind: 'note', text: `n${i}` });
    const last = board.put({ kind: 'stats', text: '{"dashboard":"sales","items":[1]}', projectId: project.id }), chats = store.data.chats.length, r = await post('/api/pins/ask', { projectId: project.id, text: 'Sales' }); assert.equal(r.ok, false); assert.match(r.error, /dashboard is full/); assert.equal(store.data.chats.length, chats); assert.equal(asked, 0);
    assert.equal((await post('/api/pins/refresh', { id: last.id })).ok, true); await until(() => board.one(last.id).text.includes('[]'));   /* a card that is there needs no room */
    board.remove(last.id); board.put({ kind: 'note', text: 'last' }); const c = store.newChat(project.id, null); await runner.send(c, 'Put sales on my dashboard', 'default'); await until(() => runner.status(c.id) === 'idle'); assert.ok(c.notices?.some(n => /dashboard is full/.test(n.text))); assert.equal(board.list().length, 60);
  } finally { for (const c of store.data.chats) runner.close(c.id); server.close(); }
});
test('a card says that it is being brought up to date only while an agent is at it', async () => {
  const root = temp(), app = path.join(root, 'app'); fs.mkdirSync(app); const gates = [], open = () => gates.shift()();
  const query = ({ prompt }) => { let stop; const stopped = new Promise(r => { stop = r; }); return Object.assign((async function* () { for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 's' }; if (await Promise.race([new Promise(r => gates.push(() => r('ok'))), stopped]) !== 'ok') return; yield { type: 'assistant', message: { content: [{ type: 'text', text: 'I could not find it.' }] } }; yield { type: 'result', subtype: 'success', is_error: false }; } })(), { interrupt: async () => stop(), setPermissionMode: async () => {}, close: () => stop() }); };
  const options = { dataDir: path.join(root, 'data'), sessions: async () => [], limits: { get: async () => ({}), stale() {} }, deskOptions: { awake: false }, runnerOptions: { query, readSession: async () => [], elsewhere: () => null } }, { server, store, board, runner, desk } = createApp(options), project = store.addProject(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}`, post = async (p, b) => (await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-botmates': '1', origin: url }, body: JSON.stringify(b) })).json();
  const pin = board.put({ kind: 'stats', text: '{"dashboard":"sales","items":[]}', projectId: project.id }), busy = async () => (await (await fetch(url + '/api/pins')).json())[0].busy; let told = 0; const was = board.changed; board.changed = () => { told++; was(); };
  try {
    let c = await post('/api/pins/refresh', { id: pin.id }); assert.equal(await busy(), c.id); await until(() => gates.length); assert.equal(runner.status(c.id), 'working'); assert.equal(await busy(), c.id); told = 0; open(); await until(() => runner.status(c.id) === 'idle'); assert.ok(!await busy()); await until(() => told);   /* the page is told to look again */
    c = await post('/api/pins/refresh', { id: pin.id }); await until(() => gates.length); told = 0; await post('/api/stop', { chatId: c.id }); await until(() => runner.status(c.id) === 'idle'); assert.ok(!await busy()); await until(() => told); gates.length = 0;
    /* it waits in line, and is taken away before it starts */
    desk.atOnce = 0; c = await post('/api/pins/refresh', { id: pin.id }); assert.equal(store.chat(c.id).work.state, 'queued'); assert.equal(await busy(), c.id); told = 0; await post('/api/task/remove', { id: c.id }); assert.ok(!await busy()); await until(() => told);
    /* what an older version left in the file, after a restart */
    store.save(true); const again = createApp({ ...options }); assert.equal(again.store.data.pins[0].busy, c.id); assert.ok(!again.board.list()[0].busy); again.previews?.closeAll?.();
  } finally { for (const c of store.data.chats) runner.close(c.id); server.close(); }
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
  await p.start('a', dir, `${node} app.mjs`); assert.equal(p.view('a').state, 'starting'); for (let i = 0; i < 600 && p.view('a').state === 'starting'; i++) await new Promise(r => setTimeout(r, 100)); const { url, state } = p.view('a'); assert.equal(state, 'open'); assert.equal(await (await fetch(url)).text(), 'hello from the copy');
  await p.stop('a'); assert.equal(p.view('a'), null); if (process.platform !== 'win32') await assert.rejects(fetch(url));
  await p.start('b', dir, `${node} -e "console.error('no database');process.exit(1)"`); for (let i = 0; i < 600 && p.view('b').state === 'starting'; i++) await new Promise(r => setTimeout(r, 50)); assert.equal(p.view('b').state, 'failed'); assert.match(p.view('b').error, /no database/);
  await assert.rejects(p.start('c', dir, 'a\nb'), /one line/); await assert.rejects(p.start('c', dir, ''), /Write the command/);
put('public/index.html', '<h1>plain</h1>'); put('public/a.js', '1'); put('public/.env', 'SECRET'); put('secret.txt', 'no'); if (process.platform !== 'win32') { fs.symlinkSync(path.join(dir, 'public/.env'), path.join(dir, 'public/env.txt')); fs.symlinkSync(path.join(dir, 'secret.txt'), path.join(dir, 'public/out.txt')); }
  await p.start('d', dir, ''); const d = p.view('d'), at = new URL(d.url).origin; assert.equal(d.state, 'open'); assert.equal((await fetch(at + '/')).status, 403); assert.equal((await fetch(at + '/?try=x')).status, 403); const first = await fetch(d.url, { redirect: 'manual' }), cookie = first.headers.get('set-cookie').split(';')[0]; assert.equal(first.status, 200); const opening = await first.text(); assert.doesNotMatch(opening, /plain/); assert.match(opening, /rel="icon" href="data:,"/, 'or the browser asks for one, without the right to');
  const see = (u, h = {}) => fetch(at + u, { headers: { cookie, ...h } }); assert.match(await (await see('/')).text(), /plain/); assert.equal((await see('/a.js')).status, 200); assert.equal((await see('/a.js', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors' })).status, 403); for (const u of ['/.env', '/%2eenv', '/env.txt', '/out.txt', '/..%2fsecret.txt', '/x%5c..%5c.env', '/..%5csecret.txt']) assert.equal((await see(u)).status, 404, u); p.closeAll(); assert.equal(p.view('d'), null);
  if (process.platform !== 'win32') { const evil = temp(); fs.symlinkSync(path.join(dir, 'public'), path.join(evil, 'public')); await p.start('e', evil, ''); assert.equal(p.view('e').state, 'failed'); p.closeAll(); }
});
test('a broken connection is tried again, later each time, and never for ever', async () => {
  const { Resume, away } = await import('../server/resume.js'); for (const t of ['API Error: Connection error.', 'Unable to connect to API (ECONNREFUSED)', 'API Error: 529 overloaded_error', 'Request timed out', 'getaddrinfo ENOTFOUND api.anthropic.com']) assert.ok(away(t, null), t);
  assert.ok(away('', 503)); for (const [t, s] of [['invalid api key', 401], ['Connection error', 403], ['prompt is too long', 400], ['The file has 500 lines', null], ['Tests failed', null]]) assert.ok(!away(t, s), t);
  const went = []; let fail = false; const store = { data: { chats: [] }, save() {} }, r = new Resume({ store, busy: () => false, go: async c => { went.push(c.id); if (fail) throw new Error('open elsewhere'); } }), c = { id: 'a', interrupted: 'error' }, min = 60000; store.data.chats.push(c); let now = 1e12;
  for (const m of [1, 5, 15, 30, 60]) { r.lost(c, now); assert.equal(c.goOnAt, now + m * min); await r.tick(now); await r.tick(now += m * min); assert.equal(c.goOnAt, undefined); } assert.equal(went.length, 5); assert.equal(c.goOnTries, undefined, 'a lost connection does not use up the tries for a full plan'); r.lost(c, now); assert.equal(c.goOnAt, undefined);
  /* one good step in between does not begin the count again, only finished work does */ r.clear(c, true); r.lost(c, now); assert.equal(c.goOnAt, undefined); r.settled(c); r.lost(c, now); assert.equal(c.goOnAt, now + min); fail = true; await r.tick(now += min); assert.equal(c.goOnAt, now + 5 * min);
  for (const o of [{ interrupted: 'stopped' }, { interrupted: 'budget' }, { interrupted: 'limit' }, { agent: 'qa', interrupted: 'error' }, {}, { interrupted: 'error', work: { state: 'removed' } }]) { r.lost(o); assert.equal(o.goOnAt, undefined); } store.data.goOn = false; r.settled(c); delete c.goOnAt; r.lost(c); assert.equal(c.goOnAt, undefined);
});
test('the runner tells a broken connection from a mistake', async () => {
  const { Store } = await import('../server/store.js'), { Runner } = await import('../server/runner.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')); fs.mkdirSync(path.join(d, 'app')); const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'app'));
  for (const [last, lost, over] of [[{ type: 'result', subtype: 'success', is_error: true, result: 'API Error: Connection error.' }, true, 'error'], [{ type: 'result', subtype: 'success', is_error: true, result: 'Prompt is too long', api_error_status: 400 }, false, 'error'], [{ type: 'result', subtype: 'success', is_error: false, result: 'ok' }, false, ''], [null, true, 'crashed']]) {
    const said = [], ends = [], r = new Runner(store, () => {}, { elsewhere: () => null, query: ({ prompt }) => Object.assign((async function* () { for await (const m of prompt) { void m; if (!last) throw new Error('killed'); yield { usage: {}, total_cost_usd: 0, session_id: 's', ...last }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }) }); r.lost = c => said.push(c.interrupted); r.over = (c, why) => ends.push(why);
    const c = store.newChat(p.id, null); await r.send(c, 'go'); for (let i = 0; i < 200 && !ends.length; i++) await new Promise(r => setTimeout(r, 10)); await new Promise(r => setTimeout(r, 10)); assert.equal(said.length, lost ? 1 : 0, JSON.stringify(last)); assert.deepEqual(ends, [over]); r.closeAll();
  }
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
  const hand = s.save({ projectId: project.id, text: 'a', every: 'never', at: '09:00' }), h = s.save({ projectId: project.id, text: 'b', every: 'hour', at: '09:00' }); assert.equal(hand.next, null); await s.tick(Date.now() + 9e9); assert.equal(hand.runs, undefined); assert.equal(h.runs.length, 1); assert.ok(h.runs[0].late); assert.equal(h.runs[0].by, 'time');
  ok = false; await s.run(hand); assert.deepEqual([hand.runs[0].by, hand.runs[0].error], ['owner', 'folder is gone']); for (let i = 0; i < 30; i++) await s.run(hand); assert.equal(hand.runs.length, 20);
});

test('the owner hears of the Claude plan at half and at every tenth after it, once each, and only while somebody works', async () => {
  const { PlanWatch } = await import('../server/limits.js'), said = [], store = { data: {}, save() {} }; let left = [80, 90], busy = true, asked = 0;
  const w = new PlanWatch({ store, busy: () => busy, say: t => said.push(t), limits: { get: async () => { asked++; return { windows: [{ id: 'five_hour', left: left[0] }, { id: 'seven_day', left: left[1] }] }; } } }), look = async (a, b = 90) => { left = [a, b]; said.length = 0; await w.look(); return said.map(t => /^(\d+)% .* for (this \w+) is used/.exec(t).slice(1).join(' ')).join(', '); };
  assert.equal(await look(51), ''); assert.equal(await look(50), '50 this session'); assert.equal(await look(45), ''); assert.equal(await look(40), '60 this session'); assert.equal(await look(41), '', 'one point back is no new window'); assert.equal(await look(40), '');
  assert.equal(await look(12, 48), '80 this session, 50 this week', 'only the highest step'); assert.equal(await look(0, 48), '', 'at the end the work itself says that it waits');
  assert.equal(await look(97, 48), '', 'a new session'); assert.equal(await look(49, 48), '50 this session'); busy = false; const n = asked; assert.equal(await look(5), ''); assert.equal(asked, n);
  busy = true; w.limits = { get: async () => ({}) }; await w.look(); w.limits = { get: async () => ({ available: false }) }; await w.look(); w.close();
});
