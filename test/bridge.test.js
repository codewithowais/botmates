/* Services that speak OpenAI's language: what is asked, what comes back, and who may ask. Nothing here leaves this computer. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ask, answer, events, plain, pour, wrong } from '../server/bridge.js';
import { Connections, KINDS } from '../server/connections.js';
import { Store, parseAgent } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { rulesBeside, rulesFor } from '../server/standards.js';
import { ROLES, instructionsFor } from '../server/library.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const all = async g => { const out = []; for await (const x of g) out.push(x); return out; }, from = async function* (list) { yield* list; };

test('a request keeps its words, pictures, tools and their results, in the right order', () => {
  const long = 'mcp__' + 'x'.repeat(90), { body, names } = ask({ model: 'm', max_tokens: 64000, stream: true, system: [{ type: 'text', text: 'Rules' }], tool_choice: { type: 'any' }, tools: [{ name: long, description: 'd', input_schema: { type: 'object', additionalProperties: false, properties: { format: { type: 'string', format: 'uri' }, default: { const: 1 } }, required: ['format'] } }, { type: 'web_search_20250305', name: 'web_search' }],
    messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'I look' }, { type: 'tool_use', id: 't1', name: long, input: { format: 'a' } }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: [{ type: 'text', text: 'gone' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA' } }] }, { type: 'text', text: 'Go on' }] }] });
  assert.deepEqual(body.messages.map(m => m.role), ['system', 'user', 'assistant', 'tool', 'user']); assert.equal(body.messages[1].content, 'Hi'); assert.equal(body.messages[2].content, 'I look'); assert.equal(body.messages[3].content, 'Error: gone'); assert.deepEqual(body.messages[4].content.map(p => p.type), ['image_url', 'text']);
  assert.equal(body.tools.length, 1); const n = body.tools[0].function.name; assert.equal(n.length, 64); assert.equal(names.get(n), long); assert.equal(body.messages[2].tool_calls[0].function.name, n); assert.equal(body.tool_choice, 'required'); assert.equal(body.max_tokens, 16000);
  assert.deepEqual(body.tools[0].function.parameters, { type: 'object', properties: { format: { type: 'string' }, default: { enum: [1] } }, required: ['format'] }); assert.deepEqual(plain(null), null);
});
test('a model that reads only text gets a note and no picture, and one refusal is enough to know it', async () => {
  const seen = [], pic = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(400000) } }, says = { m: [404, 'No endpoints found that support image input'], n: [400, 'This model supports text input only. This conversation contains an image.'], broken: [503, 'image service away'] };
  const s = http.createServer(async (q, r) => { let t = ''; for await (const b of q) t += b; const b = JSON.parse(t), has = t.includes('image_url'); seen.push([b.model, has, t.includes('this model cannot see pictures')]); const no = (has || b.model === 'broken') && says[b.model]; r.writeHead(no ? no[0] : 200, { 'content-type': 'application/json' }); r.end(JSON.stringify(no ? { error: { message: no[1] } } : { choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] })); }); await new Promise(f => s.listen(0, '127.0.0.1', f));
  const c = new Connections(path.join(temp(), 'data')), { id } = c.add({ kind: 'openai', name: 'Mine', base: `http://127.0.0.1:${s.address().port}/v1`, key: 'k', models: ['m', 'n', 'eyes', 'told', 'broken'] }); await c.across(); c.one(id).blind = ['told'];
  const go = async (model, content = [{ type: 'tool_result', tool_use_id: 't', content: [pic] }]) => { const r = await fetch(`http://127.0.0.1:${c.bridge.port}/${id}/v1/messages`, { method: 'POST', headers: { authorization: `Bearer ${c.bridge.token}` }, body: JSON.stringify({ model, messages: [{ role: 'user', content }] }) }); return r.status; };
  for (const m of ['m', 'm', 'n', 'eyes', 'told', 'broken']) assert.equal(await go(m), m === 'broken' ? 503 : 200, m); assert.equal(await go('n', 'Hi'), 200);
  assert.deepEqual(seen, [['m', true, false], ['m', false, true], ['m', false, true], ['n', true, false], ['n', false, true], ['eyes', true, false], ['told', false, true], ['broken', true, false], ['n', false, false]]);
  const n = await (await fetch(`http://127.0.0.1:${c.bridge.port}/${id}/v1/messages/count_tokens`, { method: 'POST', headers: { authorization: `Bearer ${c.bridge.token}` }, body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: [pic] }] }) })).json(); assert.ok(n.input_tokens < 2000, String(n.input_tokens));
  s.closeAllConnections(); s.close(); c.bridge.close();
});
test('an answer comes piece by piece, also a tool whose words are cut anywhere', async () => {
  const kept = new Map(), sign = { google: { thought_signature: 's' } }, bytes = new TextEncoder().encode(['{"choices":[{"delta":{"content":"Gr\u00fc\u00dfe"}}]}', '{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"Read","arguments":"{\\"a\\""}}]}}]}', '{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":":1}"}},{"index":1,"id":"c2","function":{"name":"Bash","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}', '{"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":3,"prompt_tokens_details":{"cached_tokens":4}}}', '[DONE]'].map(l => `data: ${l}\n\n`).join(''));
  const out = await all(pour(events(from([...bytes].map(b => Uint8Array.of(b)))), 'm', new Map([['Read', 'Read']]), kept, 7)), of = t => out.filter(x => x[0] === t).map(x => x[1]);
  assert.equal(of('content_block_delta')[0].delta.text, 'Gr\u00fc\u00dfe'); assert.deepEqual(of('content_block_start').map(b => b.content_block.name), [undefined, 'Read', 'Bash']); assert.deepEqual(of('content_block_start').map(b => b.index), [0, 1, 2]); assert.deepEqual(JSON.parse(of('content_block_delta')[1].delta.partial_json), { a: 1 });
  assert.equal(of('message_delta')[0].delta.stop_reason, 'tool_use'); assert.deepEqual([of('message_delta')[0].usage.input_tokens, of('message_delta')[0].usage.cache_read_input_tokens, of('message_delta')[0].usage.output_tokens], [6, 4, 3]); assert.equal(out.at(-1)[0], 'message_stop');
  assert.equal((await all(pour(from([]), 'm', new Map(), kept, 1))).at(-1)[0], 'error');   /* an empty answer is told, not taken for a finished one */
  const a = answer({ choices: [{ message: { content: null, tool_calls: [{ id: 'g1', extra_content: sign, function: { name: 'Read', arguments: 'not json' } }] } }] }, 'm', new Map(), kept); assert.equal(a.stop_reason, 'tool_use'); assert.match(a.content[0].input.broken_arguments, /not json/);
  assert.deepEqual(ask({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'g1', name: 'Read', input: {} }] }] }, { kept, gemini: true }).body.messages[0].tool_calls[0].extra_content, sign);   /* Gemini wants its sign back */
});
test('the way there is only for Claude Code on this computer, and the key goes nowhere else', async () => {
  const seen = []; let play = r => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: {} })); };
  const s = http.createServer((q, r) => { q.resume(); q.on('end', () => { seen.push([q.url, q.headers.authorization]); play(r); }); }); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const c = new Connections(path.join(temp(), 'data')), { id } = c.add({ kind: 'openai', name: 'Mine', base: `http://127.0.0.1:${s.address().port}/v1/chat/completions`, key: 'sk-owner', models: ['m1'] }), way = `c:${id}:m1`; assert.ok(c.valid(way)); await c.across();
  const { env } = c.resolve(way); assert.ok(!JSON.stringify(env).includes('sk-owner')); assert.match(env.ANTHROPIC_BASE_URL, /^http:\/\/127\.0\.0\.1:\d+\//); assert.ok(!JSON.stringify(c.list()).includes('sk-owner'));
  const go = (headers, url = `${env.ANTHROPIC_BASE_URL}/v1/messages`) => fetch(url, { method: 'POST', headers, body: JSON.stringify({ model: 'm1', messages: [{ role: 'user', content: 'Hi' }] }) }), ok = { authorization: `Bearer ${env.ANTHROPIC_AUTH_TOKEN}` };
  for (const h of [{}, { authorization: 'Bearer x' }, { ...ok, origin: 'https://example.com' }]) assert.equal((await go(h)).status, 401); assert.equal(seen.length, 0); assert.equal((await go(ok, `http://127.0.0.1:${c.bridge.port}/other/v1/messages`)).status, 404);
  assert.equal((await (await go(ok)).json()).content[0].text, 'ok'); assert.deepEqual(seen, [['/v1/chat/completions', 'Bearer sk-owner']]); assert.deepEqual(await c.test(id, 'm1'), { ok: true });
  play = r => { r.writeHead(429, { 'retry-after': '7' }); r.end('[{"error":{"message":"Too many"}}]'); }; const busy = await go(ok); assert.equal(busy.status, 429); assert.equal(busy.headers.get('retry-after'), '7'); assert.deepEqual((await busy.json()).error, { type: 'rate_limit_error', message: 'Too many' });
  play = r => { r.writeHead(502); r.end('<html>x</html>'); }; assert.ok(!/html/.test(await (await go(ok)).text())); s.closeAllConnections(); s.close(); assert.equal((await go(ok)).status, 502); c.bridge.close();
});
test('a talk that has become too long is said in the words Claude Code knows, so that it shortens it', () => {
  assert.match(wrong(400, "This model's maximum context length is 32768 tokens").error.message, /^prompt is too long/); assert.doesNotMatch(wrong(400, 'max_tokens is too large').error.message, /^prompt/); assert.equal(wrong(429, 'x').error.type, 'rate_limit_error');
});
test('each service with free models says what is free and where to get a key', () => {
  const free = Object.values(KINDS).filter(k => k.free); assert.ok(free.length >= 6); for (const k of free) { assert.match(k.free, /^Free/); assert.match(k.site, /^https:/); assert.match(k.base, /^https:/); assert.ok(k.models.length); }
  assert.throws(() => new Connections(temp()).add({ kind: 'cloudflare', key: 'k', models: ['m'] }), /account ID/);
});
test('an agent is not told the same rules twice, but always the ones its file does not have', () => {
  const role = ROLES.find(r => r.name === 'backend-engineer'), full = instructionsFor(role), all = rulesFor(role.name, '/p'); assert.equal(rulesBeside({ instructions: full }, role.name, '/p'), ''); assert.equal(rulesBeside(null, role.name, '/p'), all); assert.equal(rulesBeside({ instructions: 'My own words' }, role.name, '/p'), all);
  const old = full.split('\n').filter(l => !/skills that fit this task/.test(l)).join('\n'), left = rulesBeside({ instructions: old }, role.name, '/p'); assert.match(left, /skills that fit this task/); assert.ok(left.length < all.length / 3, String(left.length));
});
test('the skills of an agent are read in each way they can be written', () => {
  for (const s of ['skills: a, b', 'skills: [a, "b"]', 'skills:\n  - a\n  - b\nmodel: opus', 'skills:\r\n  - a\r\n  - b']) assert.deepEqual(parseAgent(`---\nname: x\n${s}\n---\nHi`, 'x').skills, ['a', 'b'], s); assert.deepEqual(parseAgent('---\nname: x\n---\nHi', 'x').skills, []); assert.deepEqual(parseAgent('Hi', 'x').skills, []);
});
test('with another service a team starts light and is shortened in time', async () => {
  const d = temp(); fs.mkdirSync(path.join(d, 'app')); const store = new Store(path.join(d, 'data')), p = store.addProject(path.join(d, 'app')), seen = [], q = ({ options }) => { seen.push(options); return Object.assign((async function* () {})(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); }, r = new Runner(store, () => {}, { query: q, elsewhere: () => null }), { id } = r.connections.add({ kind: 'custom', name: 'S', base: 'http://localhost:9', key: 'k', models: ['m'] }); store.data.light = false;   /* the owner switched it off for Claude */
  for (const model of ['', `c:${id}:m`]) await r.send(store.newChat(p.id, null, model ? { model } : undefined), 'hi', 'default'); r.closeAll?.();
  assert.equal(seen[0].skills, undefined); assert.ok(Array.isArray(seen.at(-1).skills)); assert.equal(seen.at(-1).env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '128000'); if (!process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) assert.equal(seen[0].env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '200000');
});
test('who writes or reviews code is told where good practice stands, and nobody else', async () => {
  const { codeRules, mayRead, skillIn, SHELF } = await import('../server/skills.js'), d = temp(), file = path.join(SHELF, 'code-well.md'); for (const n of ['backend-engineer', 'frontend-engineer', 'engineer', 'reviewer']) assert.ok(codeRules(n, d).includes(file), n); for (const n of ['qa-engineer', 'product', 'ux-designer', 'technical-writer']) assert.equal(codeRules(n, d), '', n);
  assert.ok(fs.existsSync(file)); assert.equal(skillIn('Read', { file_path: file }), 'Code well'); assert.equal((await mayRead()({ tool_name: 'Read', tool_input: { file_path: file } })).hookSpecificOutput.permissionDecision, 'allow');
  const own = path.join(d, '.claude/skills/code-well/SKILL.md'); fs.mkdirSync(path.dirname(own), { recursive: true }); fs.writeFileSync(own, 'x'); assert.ok(codeRules('engineer', d).includes(own));
});
