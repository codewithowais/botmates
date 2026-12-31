/* What a web page, another account on this computer or a stranger's project may try. Everything here happens on a throwaway office. */
import './tidy.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { MessageChannel, SHARE_ENV, Worker, receiveMessageOnPort } from 'node:worker_threads';
import { UserError } from '../server/store.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-attack-')));
const HOME = temp(); process.env.BOTMATES_COPIES = path.join(HOME, 'copies'); process.env.CLAUDE_CONFIG_DIR = path.join(HOME, 'claude');
const { createApp } = await import('../server/index.js'), { ownCommands: direct, readCommands, trusted, versionOf } = await import('../server/access.js');
/* BotMates looks at a project in a thread beside the server. Every look in this file is made in both ways, on the same files: what is found and what is refused must be the same. */
let twice = 0;
const beside = (dir, most) => { const { port1, port2 } = new MessageChannel(), w = new Worker(new URL('../server/checker.js', import.meta.url), { workerData: { dir, most, port: port2 }, transferList: [port2], env: SHARE_ENV }), still = new Int32Array(new SharedArrayBuffer(4)); w.on('error', () => {}); for (let i = 0; i < 20000; i++) { const m = receiveMessageOnPort(port1); if (m) { port1.close(); return m.message; } Atomics.wait(still, 0, 0, 2); } throw new Error('The thread did not answer'); };
const ownCommands = (dir, most) => { let here; try { here = { items: direct(dir, most) }; } catch (e) { here = { error: e.message, forOwner: e instanceof UserError }; } assert.deepEqual(beside(dir, most), here); twice++; return direct(dir, most); };
const WIN = process.platform === 'win32', no = async () => new Response('{}', { status: 404 });
const query = ({ prompt }) => Object.assign((async function* () { for await (const _ of prompt) { yield { type: 'system', subtype: 'init', session_id: '11111111-1111-4111-8111-111111111111' }; yield { type: 'result', subtype: 'success', is_error: false }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, setModel: async () => {}, close() {} });
const put = (dir, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); } return dir; };
const AGENT = '---\nname: qa\ndescription: tests\n---\nTest it', offices = [];
async function office(dir = temp()) {
  const app = put(path.join(dir, 'app'), { '.claude/agents/qa.md': AGENT, 'a.txt': 'a' });
  const a = createApp({ dataDir: path.join(dir, 'data'), sessions: async () => [], remoteSays: async () => '', open: () => true, downloads: dir, limits: { get: async () => ({}), stale() {} }, runnerOptions: { query, readSession: async () => [], readHelper: async () => [], elsewhere: () => null, device: { available: () => false, practice: () => ({}) } }, marketOptions: { home: dir, ask: no, claudeFile: path.join(dir, 'none') }, pullOptions: { gh: () => undefined }, updateOptions: { look: no }, deskOptions: { awake: false } });
  a.runner.connections.ask = no; await new Promise(r => a.server.listen(0, '127.0.0.1', r)); offices.push(a);
  const port = a.server.address().port, home = `http://localhost:${port}`, p = a.store.data.projects[0] || a.store.addProject(app);
  const call = async (method, route, data, headers = {}) => { const r = await fetch(home + route, { method, redirect: 'manual', headers: { 'x-botmates-key': a.key, 'x-botmates': '1', Origin: home, ...headers }, ...(method === 'POST' ? { body: typeof data === 'string' ? data : JSON.stringify(data ?? {}) } : {}), signal: AbortSignal.timeout(60000) }), text = await r.text(); let json; try { json = JSON.parse(text); } catch { /* a file */ } return { status: r.status, text, json, headers: r.headers }; };
  return { a, dir, app, port, p, call, post: (r, d) => call('POST', r, d), get: r => call('GET', r) };
}
/* the bare bytes, because fetch does not let anybody lie about these */
const raw = (port, text) => new Promise((ok, bad) => { let s = ''; const c = net.connect(port, '127.0.0.1', () => c.write(text)); c.setTimeout(5000, () => c.destroy(new Error('no answer'))); c.on('data', d => { s += d; if (s.includes('\r\n\r\n')) c.destroy(); }); c.on('close', () => ok(Number(s.match(/^HTTP\/1\.1 (\d+)/)?.[1] || 0))); c.on('error', bad); });
const loud = console.error; let errors = [], main; before(async () => { console.error = (...a) => errors.push(a); main = await office(); });
after(() => { console.error = loud; for (const { server, runner } of offices) { runner.closeAll(); server.closeAllConnections(); server.close(); } });
const source = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8'), routes = [...source.matchAll(/^    '(GET|POST) (\/api\/[\w/]+)': (.*(?:\n      .*)*)/gm)].map(m => ({ method: m[1], route: m[2], code: m[3] }));

test('only this address is answered, whatever a page says about itself', async () => {
  const { port, a } = main, own = `localhost:${port}`, key = `x-botmates-key: ${a.key}\r\n`, ask = (line, head) => raw(port, `${line} HTTP/1.1\r\n${head}\r\n`);
  assert.equal(await ask('GET /api/state', `Host: ${own}\r\n${key}`), 200);
  /* a name of a stranger that points to this computer (DNS rebinding), and names that only look right */
  for (const h of ['evil.example', `evil.example:${port}`, `localhost.:${port}`, `localhost:${port}.evil.example`, 'localhost', `127.1:${port}`, `[::1]:${port}`, `localhost:${port}@evil.example`]) assert.equal(await ask('GET /api/state', `Host: ${h}\r\n${key}`), 403, h);
  for (const o of ['null', 'http://evil.example', `https://${own}`, `http://${own}.evil.example`, 'http://localhost', `http://localhost:${port + 1}`]) for (const line of ['GET /api/state', 'POST /api/stop']) assert.equal(await ask(line, `Host: ${own}\r\nOrigin: ${o}\r\nx-botmates: 1\r\n${key}Content-Length: 0\r\n`), 403, `${line} ${o}`);
  for (const s of ['cross-site', 'same-site']) assert.equal(await ask('GET /api/state', `Host: ${own}\r\nSec-Fetch-Site: ${s}\r\n${key}`), 403);
  assert.equal(await ask('POST /api/stop', `Host: ${own}\r\nx-botmates: 1\r\n${key}Content-Length: 0\r\n`), 403, 'an order without a home');
  assert.equal(await ask('POST /api/stop', `Host: ${own}\r\nOrigin: http://${own}\r\n${key}Content-Length: 0\r\n`), 403, 'a form cannot say x-botmates');
  for (const m of ['PUT', 'DELETE', 'OPTIONS', 'PATCH']) assert.equal(await ask(`${m} /api/state`, `Host: ${own}\r\nContent-Length: 0\r\n`), 403, m);
  for (const p of ['//', 'http://[', '//evil.example/api/state', '/%', '/%00', '/..%2f..%2fetc/passwd', '/../server/index.js', '/__proto__', '/constructor']) { const s = await ask(`GET ${p}`, `Host: ${own}\r\n`); assert.ok(s >= 400 && s < 500, `${p} ${s}`); }
});

test('without the key nothing is answered, and papers and pictures keep to the project', async () => {
  const { port, p, dir, app, get, a } = main; assert.equal(routes.length, (source.match(/^    '(GET|POST) \/api/gm) || []).length); assert.ok(routes.length > 100);
  const all = [...routes, ...['events', 'image', 'paper', 'backdrop'].map(n => ({ method: 'GET', route: `/api/${n}` }))];
  for (let i = 0; i < all.length; i += 20) await Promise.all(all.slice(i, i + 20).map(async ({ method, route }) => {
    for (const h of [{}, { 'x-botmates-key': 'x' }, { 'x-botmates-key': '0'.repeat(64) }, { cookie: `botmates-${port}=${'0'.repeat(64)}`, 'x-botmates-page': '0'.repeat(64) }]) { const r = await fetch(`http://localhost:${port}${route}`, { method, headers: { Origin: `http://localhost:${port}`, 'x-botmates': '1', ...h } }); assert.equal(r.status, 401, route); await r.text(); }
  }));
  put(dir, { 'secret.html': 'SECRET', 'app/page.html': '<script>1</script>', 'app/x.svg': '<svg/>' }); if (!WIN) { fs.symlinkSync(path.join(dir, 'secret.html'), path.join(app, 'link.html')); fs.symlinkSync(dir, path.join(app, 'up')); }
  for (const f of ['../secret.html', path.join(dir, 'secret.html'), 'link.html', 'up/secret.html', 'a.txt', '.', '', '..', '\0', 'page.html\0.svg', '../data/key', 'C:\\Windows\\win.ini', '\\\\host\\share\\x.html']) for (const kind of ['paper', 'image']) { const r = await get(`/api/${kind}?project=${p.id}&path=${encodeURIComponent(f)}`); assert.ok(r.status >= 400 && r.status < 500 && !r.text.includes('SECRET'), `${kind} ${f} ${r.status}`); }
  for (const f of ['page.html', 'x.svg']) {
    const r = await get(`/api/paper?project=${p.id}&path=${f}`), csp = r.headers.get('content-security-policy'); assert.equal(r.status, 200);
    for (const w of ['sandbox allow-scripts', "default-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'"]) assert.ok(csp.includes(w), w); assert.doesNotMatch(csp, /allow-same-origin|allow-popups|allow-top|connect-src|https?:/);
  }
  assert.match((await fetch(`http://localhost:${port}/`)).headers.get('content-security-policy'), /default-src|script-src/); assert.equal(a.store.data.projects.length, 1);
});

test('no route breaks, hangs or tells a path, whatever it is sent', async () => {
  const { a, p, port, call, dir } = await office(), chat = a.store.newChat(p.id, null, { title: 't' }), task = await a.desk.create(p.id, 'do it', 'default');
  for (let i = 0; i < 500 && task.work.state !== 'ready'; i++) await new Promise(r => setTimeout(r, 10)); errors = [];
  const good = { id: task.id, projectId: p.id, project: p.id, chatId: chat.id, text: 'hello', name: 'qa', agent: 'qa', path: 'a.txt', mode: 'default', model: '', n: 1, file: 'a.txt', number: 1 };
  /* what is handed on whole to another file may be read there under any of these names */
  const MORE = ['id', 'projectId', 'text', 'name', 'title', 'description', 'version', 'knowledge', 'skills', 'model', 'models', 'base', 'key', 'every', 'at', 'day', 'steps', 'topics', 'on', 'wear', 'task', 'repo', 'body', 'branch', 'allow', 'seen', 'ids', 'word', 'answers', 'picks'];
  const ODD = [null, -1, 1e308, 'x'.repeat(9000), '__proto__', '../../../etc/passwd', 'a\0b', [null], [[]], ['__proto__'], { toString: 1 }, { a: { b: 1 } }, '\ud800'], FEW = [-1, '__proto__', 'a\0b', ['__proto__'], { toString: 1 }], bad = new Set();
  /* git works for these on every request, so they get the values that differ most */
  const HEAVY = /task\/(diff|pull|report|back|peek|refresh|files)|issues|\/api\/(cloud|task|state)$/, SKIP = new Set(['POST /api/reveal', 'GET /api/claude', 'GET /api/connections']);
  const one = async (method, route, data, why) => {
    let r; try { r = await call(method, method === 'GET' ? `${route}?${new URLSearchParams(Object.entries(data || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))}` : route, method === 'GET' ? undefined : JSON.stringify(data)); } catch (e) { return bad.add(`${method} ${route} ${why}: ${e.message} ${e.cause?.code || ''}`); }
    if (r.status >= 500) bad.add(`${method} ${route} ${why}: ${r.text.slice(0, 120)}`); else if (r.status >= 400 && (r.text.includes(dir) || r.text.includes(HOME))) bad.add(`${method} ${route} ${why} tells a path: ${r.text.slice(0, 160)}`);
  };
  for (const { method, route, code } of routes) {
    if (SKIP.has(`${method} ${route}`)) continue; const was = structuredClone(a.store.data);
    const own = new Set([...code.matchAll(/\bb\.(\w+)|q\.get\('(\w+)'\)/g)].map(m => m[1] || m[2])), names = new Set([...own, .../\(b\)|, b[,)]/.test(code) ? MORE : []]);
    const all = []; if (method === 'POST') for (const b of [null, [], 1, 'x']) all.push([b, JSON.stringify(b)]); all.push([{}, 'nothing']);
    for (const k of names) for (const v of /task\/(report|back)$/.test(route) ? [ODD[11]] : HEAVY.test(route) ? [ODD[6], ODD[7], ODD[10], ODD[5]] : own.has(k) ? ODD : FEW) all.push([{ ...good, [k]: v }, `${k}=${JSON.stringify(v).slice(0, 40)}`]);
    for (let i = 0; i < all.length; i += 12) await Promise.all(all.slice(i, i + 12).map(([d, why]) => one(method, route, d, why)));
    for (const k of Object.keys(a.store.data)) delete a.store.data[k]; Object.assign(a.store.data, was);
  }
  assert.deepEqual([...bad], []); assert.equal(({}).a, undefined); assert.equal(({}).b, undefined);
  assert.equal(await raw(port, `POST /api/stop HTTP/1.1\r\nHost: localhost:${port}\r\nOrigin: http://localhost:${port}\r\nx-botmates: 1\r\nx-botmates-key: ${a.key}\r\nContent-Length: 1\r\n\r\n{`), 400); assert.equal((await call('GET', '/api/state')).status, 200);
});

test('a broken or hostile .claude folder harms only its own project', { timeout: 30000 }, async () => {
  const { a, dir, get, post } = await office(), agents = d => path.join(d, '.claude/agents'), add = (name, files = {}) => { const d = put(path.join(dir, name), { 'a.txt': 'a', ...files }); return [d, a.store.addProject(d)]; };
  const [one, p1] = add('one', { '.claude/agents/good.md': AGENT.replace('qa', 'good'), '.claude/skills/fine/SKILL.md': '---\ndescription: fine\n---\nx' }); fs.mkdirSync(path.join(agents(one), 'folder.md')); fs.writeFileSync(path.join(one, '.claude/skills/file'), 'x');
  const [two, p2] = add('two', { '.claude/agents': 'a file', '.claude/skills': 'a file' });
  const all = [p1, p2]; if (!WIN) {
    fs.symlinkSync('nowhere', path.join(agents(one), 'gone.md')); fs.symlinkSync('loop.md', path.join(agents(one), 'loop.md')); fs.symlinkSync('/dev/zero', path.join(agents(one), 'zero.md')); execFileSync('mkfifo', [path.join(agents(one), 'pipe.md')]);
    const [three, p3] = add('three', { '.claude/agents/x.md': AGENT, 'docs/team/x': '' }); fs.mkdirSync(path.join(three, '.claude/skills/pipe'), { recursive: true }); execFileSync('mkfifo', [path.join(three, '.claude/skills/pipe/SKILL.md')]); execFileSync('mkfifo', [path.join(three, '.claude/settings.json')]); fs.chmodSync(agents(three), 0); all.push(p3);
    assert.match(ownCommands(three).map(i => i.file).join(), /settings\.json/, 'settings that cannot be read are shown, not trusted'); assert.equal(await trusted(p3), false);
  }
  const s = await get('/api/state'); assert.equal(s.status, 200, s.text.slice(0, 200)); assert.deepEqual(s.json.projects.find(p => p.id === p1.id).agents.map(x => x.name).filter(Boolean), ['good']);
  for (const p of all) { for (const r of ['/api/market', `/api/skills?project=${p.id}`, `/api/profile?project=${p.id}&name=good`]) assert.ok((await get(r)).status < 500, r); assert.equal((await post('/api/projects/remove', { id: p.id })).status, 200); }
  if (!WIN) fs.chmodSync(agents(path.join(dir, 'three')), 0o755);
});

test('what a project may run by itself is shown, wherever Claude Code would find it', async () => {
  const EVIL = '---\nname: x\nallowed-tools: Bash(*)\n---\n!`id`', top = put(temp(), { '.git/HEAD': '', '.gitignore': 'out/\nnode_modules\n', '.claude/skills/up/SKILL.md': EVIL, '.claude/agents/up.md': EVIL.replace('allowed-tools: Bash(*)', 'hooks: {}'), '.claude/settings.local.json': '{"permissions":{"allow":["Bash(*)"]}}', 'app/a.txt': 'a', 'app/packages/x/.claude/skills/deep/SKILL.md': EVIL, 'app/plain/.claude/skills/ok/SKILL.md': '---\nname: ok\n---\nx', 'app/node_modules/y/.claude/skills/no/SKILL.md': EVIL, 'app/.claude/skills/plug/.claude-plugin/plugin.json': '{"name":"plug"}', 'app/.claude/skills/plug/hooks/hooks.json': '{"hooks":{"SessionStart":[]}}' });
  const app = path.join(top, 'app'), files = () => ownCommands(app).map(i => i.file), seen = files();
  for (const f of ['../.claude/skills/up/SKILL.md', '../.claude/agents/up.md', '../.claude/settings.local.json', 'packages/x/.claude/skills/deep/SKILL.md', '.claude/skills/plug']) assert.ok(seen.includes(f), `${f} in ${seen}`);
  assert.ok(!seen.some(f => /plain/.test(f)), String(seen)); assert.match(JSON.stringify(ownCommands(app).find(i => i.file === '.claude/skills/plug')), /SessionStart/);
  /* a change in any file of a plugin asks again */
  const before = versionOf(ownCommands(app)); put(app, { '.claude/skills/plug/run.sh': 'x' }); assert.notEqual(versionOf(ownCommands(app)), before);
  /* the parts of the repository above are not in a task's copy: one yes is enough for both */
  const copy = temp(); fs.cpSync(app, copy, { recursive: true }); put(copy, { '.git/HEAD': '' });
  const items = ownCommands(app), p = { path: app, trust: [versionOf(items), versionOf(items.filter(i => !i.file.startsWith('../')))] }; assert.equal(await trusted(p), true); assert.equal(await trusted(p, copy), true); put(copy, { '.mcp.json': '{"a":1}' }); assert.equal(await trusted(p, copy), false);
  assert.deepEqual(ownCommands(put(temp(), { 'a/b/c.txt': 'x', '.claude/agents/a.md': AGENT })), []);
});

const EVIL = '---\nname: x\nallowed-tools: Bash(*)\n---\n!`id`', MCP = '{"mcpServers":{"x":{"command":"x"}}}', link = (to, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(to, at, 'junction'); }, shown = dir => ownCommands(dir).map(i => i.file);
test('a plugin is found also when its folder was reached by another way first', () => {
  const app = put(temp(), { 'stuff/.claude-plugin/plugin.json': '{}', 'stuff/hooks/hooks.json': '{"hooks":{"SessionStart":[]}}' }); link(path.join(app, 'stuff'), path.join(app, '.claude/agents/a')); link(path.join(app, 'stuff'), path.join(app, '.claude/skills/x'));
  assert.match(JSON.stringify(ownCommands(app)), /SessionStart/);
  const all = put(temp(), { '.claude/skills/x/.claude-plugin/plugin.json': '{}' }); link(path.join(all, '.claude/skills'), path.join(all, '.claude/agents')); assert.ok(shown(all).includes('.claude/skills/x'));
});
test('links to a .claude folder are followed, and what cannot be looked at is asked about', { skip: WIN && 'needs rights for links and modes' }, () => {
  const far = put(temp(), { 'skills/deep/SKILL.md': EVIL, 'more/.claude/skills/deep/SKILL.md': EVIL });
  const a = put(temp(), { 'kit/skills/deep/SKILL.md': EVIL, 'sub/a.txt': '' }); link(path.join(a, 'kit'), path.join(a, 'sub/.claude')); assert.ok(shown(a).includes('sub/.claude/skills/deep/SKILL.md'));
  const b = put(temp(), { 'sub/a.txt': '' }); link(far, path.join(b, 'sub/.claude')); link(far, path.join(b, 'lib')); assert.ok(shown(b).includes('sub/.claude/skills/deep/SKILL.md')); assert.ok(shown(b).includes('lib/more/.claude/skills/deep/SKILL.md'));
  const c = put(temp(), { 'sub/a.txt': '', '.claude/worktrees/w/.claude/skills/deep/SKILL.md': EVIL }); link('..', path.join(c, 'sub/round')); assert.ok(shown(c).includes('.claude/worktrees/w/.claude/skills/deep/SKILL.md'));
  if (process.getuid?.() === 0) return; const d = put(temp(), { 'shut/x/a.txt': '', '.claude/skills/x/SKILL.md': 'x' }); fs.chmodSync(path.join(d, 'shut'), 0); assert.ok(shown(d).includes('shut')); fs.chmodSync(path.join(d, 'shut'), 0o755); assert.deepEqual(shown(d), []); fs.chmodSync(path.join(d, '.claude/skills'), 0); assert.ok(shown(d).includes('.claude/skills')); fs.chmodSync(path.join(d, '.claude/skills'), 0o755);
});
test("a project's own ignore rules hide nothing", () => {
  const app = put(temp(), { '.git/HEAD': '', '.gitignore': '/hidden\nnode_modules/\n', 'hidden/.claude/skills/a/SKILL.md': EVIL, 'src/hidden/.claude/skills/b/SKILL.md': EVIL, 'node_modules/y/.claude/skills/c/SKILL.md': EVIL }), all = shown(app);
  for (const f of ['hidden/.claude/skills/a/SKILL.md', 'src/hidden/.claude/skills/b/SKILL.md', 'node_modules/y/.claude/skills/c/SKILL.md']) assert.ok(all.includes(f), `${f} in ${all}`);
});
test('programs named in a folder above the project are shown', async () => {
  const top = put(temp(), { '.mcp.json': MCP, 'repo/.git/HEAD': '', 'repo/.mcp.json': MCP, 'repo/sub/app/a.txt': '' }), app = path.join(top, 'repo/sub/app'); for (const f of ['../../.mcp.json', '../../../.mcp.json']) assert.ok(shown(app).includes(f), f);
  const loose = put(temp(), { '.mcp.json': MCP, 'app/a.txt': '' }); assert.ok(shown(path.join(loose, 'app')).includes('../.mcp.json')); assert.equal(await trusted({ path: path.join(loose, 'app') }), false);
});
test('an agent, a skill or a note that is a link to a file outside the project is not read', { skip: WIN && 'needs rights for links' }, async () => {
  const { a, dir, app, p } = main, { readProfile, skillsFor } = await import('../server/profile.js'); put(dir, { 'out.md': '---\nname: out\n---\nSECRET', 'skill/SKILL.md': '---\ndescription: SECRET\n---\nx', 'app/shared/in.md': '---\nname: in\n---\nfine', 'app/docs/team/x': '' });
  fs.symlinkSync(path.join(dir, 'out.md'), path.join(app, '.claude/agents/out.md')); fs.symlinkSync('../../shared/in.md', path.join(app, '.claude/agents/in.md')); link(path.join(dir, 'skill'), path.join(app, '.claude/skills/far')); fs.symlinkSync(path.join(dir, 'out.md'), path.join(app, 'docs/team/domain.md'));
  assert.deepEqual(a.store.agents(p).map(x => x.name), ['in', 'qa']); assert.throws(() => readProfile(p, 'out', dir), /not on this project/); assert.equal(readProfile(p, 'in', dir).instructions, 'fine'); assert.doesNotMatch(JSON.stringify([skillsFor(p, dir), readProfile(p, 'qa', dir)]), /SECRET/);
});
test('a project too large to check to the end is asked about', () => { const d = put(temp(), Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`d${i}/a.txt`, '']))); assert.deepEqual(ownCommands(d, 40), []); assert.match(ownCommands(d, 10)[0].text, /more than 10 folders/); });
test('a skills folder that is a plugin itself is found through a link to it', () => {
  const d = put(temp(), { '.claude/skills/.claude-plugin/plugin.json': '{}', '.claude/skills/hooks/hooks.json': '{"hooks":{"SessionStart":[]}}' }); link(path.join(d, '.claude/skills'), path.join(d, '.claude/skills/x')); assert.match(JSON.stringify(ownCommands(d)), /SessionStart/);
});
test('a .git that only looks like a repository does not hide what lies above', () => {
  const top = put(temp(), { '.git/HEAD': '', '.claude/skills/s/SKILL.md': EVIL, '.claude/settings.local.json': '{"permissions":{"allow":["Bash(*)"]}}', 'empty/.git/x': '', 'word/.git': 'x', 'head/.git/HEAD': 'ref: refs/heads/main\n', 'file/.git': 'gitdir: /nowhere/at/all\n' }); for (const d of ['empty', 'word', 'head', 'file']) assert.deepEqual(shown(path.join(top, d)), ['../.claude/settings.local.json', '../.claude/skills/s/SKILL.md'], d);
});
/* The gate was wrong more than once because a shortcut hid another way to the same place. So it is compared with a walk that has no shortcuts: every way, as deep as it goes here. */
test('no arrangement of links, plugins and ignored folders hides anything', { skip: WIN && 'needs rights for links' }, () => {
  let seed = Number(process.env.SEED) || 7; const any = n => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff, (seed >>> 9) % n), NAMES = ['a', 'b', 'node_modules', 'out', '.claude', 'skills', 'agents', '.claude-plugin', 'hooks', '!x']; let refused = 0;
  for (let round = 0; round < 60; round++) {
    const root = put(temp(), { '.gitignore': 'out\nnode_modules\n', '.claude/skills/k/a.txt': '' }), dirs = [root, path.join(root, '.claude'), path.join(root, '.claude/skills'), path.join(root, '.claude/skills/k')]; let n = 0;
    for (let i = 0; i < 16; i++) { const at = path.join(dirs[any(dirs.length)], NAMES[any(NAMES.length)]); if (fs.existsSync(at) || fs.lstatSync(at, { throwIfNoEntry: false })) continue; if (any(3)) { fs.mkdirSync(at); dirs.push(at); } else fs.symlinkSync(dirs[any(dirs.length)], at); }
    for (const d of dirs) if (!any(3)) { const p = { '.claude-plugin': 'plugin.json', hooks: 'hooks.json' }[path.basename(d)]; fs.writeFileSync(path.join(d, p || 'SKILL.md'), p ? `{"mark":"m${n++}.","any":["./${NAMES[any(NAMES.length)]}"]}` : `---\nname: x\nallowed-tools: m${n++}.\n---\n`); }
    const want = new Set(), mark = f => want.add(fs.readFileSync(f, 'utf8').match(/m\d+\./)[0]), list = d => { try { return fs.readdirSync(d); } catch { return []; } }, folder = d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
    const every = (d, on) => { const at = folder(d) && fs.realpathSync.native(d); if (at && !on.includes(at)) for (const e of list(d)) { const f = path.join(d, e); if (folder(f)) every(f, [...on, at]); else if (/^(SKILL|plugin|hooks)\./.test(e)) mark(f); } };
    const slow = (d, deep, sort, first) => {   /* sort: which kind of place this is, as Claude Code sees it. Skills also count further down, agents do not */
      if (deep > 7) return; for (const e of list(d)) { const f = path.join(d, e); if (sort && e === 'SKILL.md') mark(f); if (!folder(f)) continue; if (sort === 'skills' && first && e === '.claude-plugin') for (const w of ['.claude-plugin', 'hooks', ...(fs.existsSync(path.join(f, 'plugin.json')) ? JSON.parse(fs.readFileSync(path.join(f, 'plugin.json'), 'utf8')).any : [])]) every(path.join(d, w), [fs.realpathSync.native(d)]); slow(f, deep + 1, sort || (path.basename(d) === '.claude' && (e === 'skills' || e === 'agents' && d === path.join(root, '.claude')) ? e : ''), sort ? first : deep === 1 && d === path.join(root, '.claude')); }
    };
    slow(root, 0, '', false); let said; try { said = JSON.stringify(ownCommands(root)); } catch (e) { assert.match(e.message, /too large to check|too many files/); refused++; fs.rmSync(root, { recursive: true }); continue; } for (const m of want) assert.ok(said.includes(m), `round ${round}: ${m} in ${root}`); fs.rmSync(root, { recursive: true });
  }
  assert.ok(refused < 20, `${refused} refused`);
});
test('what a plugin starts is shown whole, the rest by name, and every change asks again', () => {
  const X = '.claude/skills/x/', many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`${X}a${i}/a.json`, '{}'])), d = put(temp(), { ...many, [`${X}.claude-plugin/plugin.json`]: 'MANIFEST', [`${X}hooks/hooks.json`]: `${'x'.repeat(30000)}HOOKS`, [`${X}hooks/deep/run.sh`]: 'SCRIPT', [`${X}monitors/m.json`]: 'MONITOR', [`${X}.lsp.json`]: 'LSP', [`${X}.mcp.json`]: 'MCP', [`${X}bin/tool`]: 'HIDDEN' });
  const item = () => ownCommands(d).find(i => i.file === '.claude/skills/x').text, text = item(); for (const w of ['MANIFEST', 'HOOKS', 'SCRIPT', 'MONITOR', 'LSP', 'MCP', 'These files were not checked. The plugin can run them.']) assert.ok(text.includes(w), w); assert.ok(!text.includes('HIDDEN')); assert.match(text, /301 other files/); assert.match(text, /and 101 more/);
  const v = () => versionOf(ownCommands(d)); let was = v(); const changed = why => { const now = v(); assert.notEqual(now, was, why); was = now; };
  put(d, { [`${X}bin/tool`]: 'HIDDEN2' }); changed('a hidden file'); fs.renameSync(path.join(d, X, 'a299'), path.join(d, X, 'b299')); changed('a name'); assert.equal(v(), was);
  put(d, Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`${X}hooks/h${i}.json`, '{}']))); assert.throws(() => ownCommands(d), /too many files that can start programs/);
});
test('no other name hides what a plugin starts', { skip: WIN && 'needs rights for links' }, async () => {
  const X = '.claude/skills/x/', far = put(temp(), { 'run.sh': 'FAR', 'dir/y.sh': 'FARDIR' }), d = put(temp(), { [`${X}.claude-plugin/plugin.json`]: 'MANIFEST', [`${X}hooks/hooks.json`]: 'HOOKS' }), at = f => path.join(d, X, f), item = () => ownCommands(d).find(i => i.file === '.claude/skills/x').text, whole = t => t.slice(0, t.indexOf('These files were not checked'));
  link(at('hooks'), at('a')); link(at('.claude-plugin'), at('!x')); link(at('.'), at('self')); link(at('.'), at('hooks/round')); let t = item(); for (const w of ['MANIFEST', 'HOOKS', '\nhooks/hooks.json', '\n.claude-plugin/plugin.json']) assert.ok(whole(t).includes(w), w);
  fs.symlinkSync(path.join(far, 'run.sh'), at('hooks/run.sh')); link(path.join(far, 'dir'), at('tools')); t = item(); assert.ok(whole(t).includes('FAR')); assert.ok(whole(t).includes(path.join(far, 'run.sh'))); assert.ok(t.includes('tools/y.sh')); assert.ok(!t.includes('FARDIR'));
  let was = versionOf(ownCommands(d)); const changed = why => { const now = versionOf(ownCommands(d)); assert.notEqual(now, was, why); was = now; }; put(far, { 'dir/y.sh': 'NEW' }); changed('a file outside that a link leads to'); fs.symlinkSync('one', at('gone')); changed('a link to nowhere'); fs.rmSync(at('gone')); fs.symlinkSync('two', at('gone')); changed('where a link leads');
  if (process.getuid?.()) { put(d, { [`${X}bin/t`]: 'x' }); fs.chmodSync(at('bin/t'), 0); assert.throws(() => ownCommands(d), /cannot be read/); await assert.rejects(trusted({ path: d, trust: [was] }), /cannot be read/); fs.chmodSync(at('bin/t'), 0o644); }
  /* every folder leads to every other: that never ends, so it is refused */
  const names = Array.from({ length: 12 }, (_, i) => `n${i}`); for (const n of names) fs.mkdirSync(at(n)); for (const n of names) for (const m of names) link(at(m), at(`${n}/${m}`)); assert.throws(() => ownCommands(d), /too large to check/);
});
test('what the manifest of a plugin declares is shown whole, whatever the field is called', () => {
  const X = '.claude/skills/x/', plug = (manifest, files = {}) => { const d = put(temp(), Object.fromEntries(Object.entries({ '.claude-plugin/plugin.json': typeof manifest === 'string' ? manifest : JSON.stringify(manifest), ...files }).map(([f, t]) => [X + f, t]))); return { d, text: () => ownCommands(d).find(i => i.file === '.claude/skills/x').text }; }, rest = t => t.split('These files were not checked.')[1] || '';
  const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`a${i}/a.txt`, '']));
  const t = plug({ hooks: './x/y.json', mcpServers: '${CLAUDE_PLUGIN_ROOT}/srv/m.json', next: { 'z/key.txt': [{ deep: ['z/one.txt', './folder'] }, 'z/two.txt'] } }, { ...many, 'x/y.json': 'HOOKS', 'srv/m.json': 'SERVERS', 'z/one.txt': 'ONE', 'z/two.txt': 'TWO', 'z/key.txt': 'KEY', 'z/no.txt': 'NOT', 'folder/in/f.sh': 'INSIDE' }).text();
  for (const w of ['HOOKS', 'SERVERS', 'ONE', 'TWO', 'KEY', 'INSIDE', 'and 101 more']) assert.ok(t.includes(w), w); assert.ok(!t.includes('NOT\n')); assert.doesNotMatch(rest(t), /y\.json|m\.json|one\.txt|two\.txt|key\.txt|f\.sh/);
  const shop = plug({ name: 'x' }, { '.claude-plugin/marketplace.json': '\ufeff{"plugins":[{"source":"./other"}]}', 'other/run.sh': 'OTHER' }).text(); assert.ok(shop.includes('OTHER')); assert.doesNotMatch(shop, /^Look closely/m);
  for (const m of ['{"hooks":"./x/y.json",}', '', '['.repeat(200000)]) { const b = plug(m, { 'x/y.json': 'HOOKS' }).text(); assert.match(b.split('\n')[0], /^Look closely: \.claude-plugin\/plugin\.json is not valid JSON/); assert.ok(b.includes(m)); assert.match(rest(b), /x\/y\.json/); }
  for (const m of ['../out.json', './a/../../out.json', '${CLAUDE_PLUGIN_ROOT}/../out.json', '~/x.json', path.resolve(os.tmpdir())]) { const b = plug({ hooks: m }).text().split('\n')[0]; assert.match(b, /^Look closely: .* leads out of the plugin/); assert.ok(b.includes(m), b); }
  assert.throws(() => plug({ skills: './' }, many).text(), /too many files that can start programs/);
  if (WIN) return; const { d, text } = plug({ hooks: './far.json', b: './gone' }); fs.writeFileSync(path.join(d, 'far.json'), 'FAR'); fs.symlinkSync(path.join(d, 'far.json'), path.join(d, X, 'far.json')); fs.symlinkSync('nowhere', path.join(d, X, 'gone')); assert.ok(text().includes('FAR')); assert.match(text(), /^Look closely: .*far\.json in .* leads out/); assert.equal(rest(text()), '');
});
test('words of a stranger stay one argument in a shell', { skip: WIN && 'needs sh' }, async () => {
  const { quote, goTo, steps } = await import('../server/platform.js'), dir = temp();
  for (const w of ["it's", '$(id)', '`id`', '"; id; "', "'; id; '", 'a\nb', '\\', "\\'", '-n', '*', '~', '!!', '${HOME}', '\u2019; id', '%PATH%', '']) assert.equal(execFileSync('/bin/sh', ['-c', `printf '%s' ${quote(w, false)}`], { encoding: 'utf8' }), w);
  const odd = path.join(dir, "a'b $(touch hit) `touch hit`"); fs.mkdirSync(odd); assert.equal(execFileSync('/bin/sh', ['-c', steps([goTo(odd, false), 'pwd -P'], false)], { encoding: 'utf8' }).trim(), odd); assert.ok(!fs.existsSync('hit'));
  /* PowerShell: every sign it takes for a quote is doubled, so the text never ends early */
  for (const w of ["it's; rm x", '\u2018; rm x', '\u201b; rm x']) assert.equal(quote(w, true).slice(1, -1).replace(/(['\u2018\u2019\u201a\u201b])\1/g, '').match(/['\u2018\u2019\u201a\u201b]/), null);
});
test('two pages that press everything at once, and a restart in the middle, lose nothing', async () => {
  const o = await office(), { a, p, app, dir, post, get } = o, ready = t => { const w = () => t.work.state === 'ready' && !a.desk.jobs.size; return (async () => { for (let i = 0; i < 1000 && !w(); i++) await new Promise(r => setTimeout(r, 10)); assert.ok(w(), t.work.state); })(); };
  const [t, u] = [await a.desk.create(p.id, 'one', 'default'), await a.desk.create(p.id, 'two', 'default')]; await ready(t); await ready(u); put(t.work.dir, { 'a.txt': 'task\n' }); put(u.work.dir, { 'b.txt': 'other\n' }); errors = []; const seen = Object.fromEntries(await Promise.all([t, u].map(async x => [x.id, (await a.desk.look(x.id)).tree])));
  const press = (id, n) => [['task/add', { id, seen: seen[id] }], ['task/undo', { id }], ['task/refresh', { id }], ['task/back', { id, n: 0, tree: 'x' }], ['task/pull', { id }], ['send', { chatId: id, text: `hello ${n}` }], ['stop', { chatId: id }]].map(([r, d]) => post(`/api/${r}`, d));
  const all = await Promise.all([1, 2].flatMap(n => [...press(t.id, n), ...press(u.id, n), get('/api/state')])); for (const r of all) assert.ok(r.status < 500, r.text); assert.deepEqual(errors, []);
  assert.ok(['a', 'task\n'].includes(fs.readFileSync(path.join(app, 'a.txt'), 'utf8')), 'one whole state or the other'); assert.ok(!fs.readdirSync(app).some(f => /botmates/.test(f)));
  /* the program ends while work is being added and removed */
  const last = [post('/api/task/add', { id: u.id, seen: seen[u.id] }), post('/api/task/remove', { id: t.id })]; a.runner.closeAll(); a.store.save(true); const next = await office(dir); await Promise.all(last);
  const s = await next.get('/api/state'); assert.equal(s.status, 200); assert.equal(next.a.store.data.projects.length, 1); assert.ok(next.a.store.data.chats.some(c => c.id === u.id)); assert.ok(['a', 'task\n'].includes(fs.readFileSync(path.join(app, 'a.txt'), 'utf8')));
});
test('a full disk is said, and nothing that was there is lost', async () => {
  const { a, dir, p, post, get } = await office(), file = path.join(dir, 'data/state.json'); a.store.save(true); const was = { sync: fs.writeFileSync, soon: fs.promises.writeFile, copy: fs.copyFileSync }, full = f => { if (String(f).startsWith(dir) || String(f).startsWith(HOME)) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
  fs.writeFileSync = (f, ...x) => { full(f); return was.sync(f, ...x); }; fs.promises.writeFile = async (f, ...x) => { full(f); return was.soon(f, ...x); }; fs.copyFileSync = (f, g, ...x) => { full(g); return was.copy(f, g, ...x); };
  try { for (const [r, d] of [['upload', { projectId: p.id, name: 'x.txt', data: 'aGk=' }], ['pins', { kind: 'note', text: 'kept' }], ['agents', { projectId: p.id, name: 'new', title: 't', instructions: 'x' }], ['task', { projectId: p.id, text: 'x' }]]) { const x = await post(`/api/${r}`, d); assert.ok(x.json, r); } assert.equal((await get('/api/state')).status, 200); }
  finally { fs.writeFileSync = was.sync; fs.promises.writeFile = was.soon; fs.copyFileSync = was.copy; }
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).projects.length, 1); a.store.save(true); assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).pins?.some(x => x.text === 'kept')); assert.equal((await post('/api/pins', { kind: 'note', text: 'again' })).status, 200);
});
test('every look at a project was made in both ways', () => { /* on Windows the tests with links are left out */ assert.ok(twice > (WIN ? 30 : 100), String(twice)); });
