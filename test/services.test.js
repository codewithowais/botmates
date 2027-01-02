/* Other models: a wrong key, no connection, a model that disappears, an answer cut in the middle, and changing the model in a chat. Nothing here leaves this computer. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { Connections } from '../server/connections.js';
import { codexQuery } from '../server/codex.js';
import { toItems } from '../server/messages.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-'))), notHere = process.platform === 'win32' && { skip: 'uses a script Windows cannot start' } || {};
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (await f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };
const setup = () => { const dir = temp(), store = new Store(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'app')); return { dir, store, project: store.addProject(path.join(dir, 'app')) }; };
const END = { type: 'result', subtype: 'success', is_error: false, usage: {} }, says = text => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } }), delta = text => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
/* a stand-in for the program Claude Code: play gives its messages, or waits until it is stopped */
const program = (play, seen = []) => ({ prompt, options }) => { let halt, off = false; const g = (async function* () { for await (const _ of prompt) { yield { type: 'system', subtype: 'init', session_id: 's1' }; for (const m of play(options)) { if (m === 'wait') { if (!off) await new Promise(r => { halt = r; }); off = false; yield { type: 'result', subtype: 'error_during_execution', is_error: true, usage: {} }; break; } yield m; } } })(); seen.push(options); g.interrupt = g.close = async () => { off = true; halt?.(); }; g.setPermissionMode = async () => {}; g.supportedCommands = async () => []; return g; };
const office = play => { const s = setup(), seen = [], r = new Runner(s.store, () => {}, { query: program(play, seen) }), { id } = r.connections.add({ kind: 'custom', name: 'My service', base: 'http://localhost:9', key: 'k1', models: ['m1', 'm2'] }), c = s.store.newChat(s.project.id, null, { model: `c:${id}:m1` }), ask = async t => { await r.send(c, t); await until(() => r.status(c.id) === 'idle'); return (await r.items(c)).filter(i => i.kind !== 'user').map(i => i.text); }; return { ...s, seen, r, id, c, ask }; };

test('a key that is not accepted ends the work at once, and the next message uses the new key', async () => {
  let bad = true; const { r, id, c, ask, seen } = office(() => bad ? [1, 2].map(attempt => ({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, error_status: 401, error: 'authentication_failed' })).concat('wait') : [says('Hello'), END]);
  const said = await ask('go'); assert.equal(said.filter(t => /did not accept the key\. Open Models/.test(t)).length, 1); assert.equal(c.interrupted, 'error'); assert.ok(!said.some(t => /Trying again/.test(t)));
  bad = false; r.connections.add({ id, key: 'k2', models: ['m1', 'm2'] }); assert.equal((await ask('again')).at(-1), 'Hello'); assert.equal(seen.at(-1).env.ANTHROPIC_AUTH_TOKEN || seen.at(-1).env.ANTHROPIC_API_KEY, 'k2');
  const n = seen.length; await ask('more'); assert.equal(seen.length, n); r.connections.add({ id, key: 'k3', models: ['m1', 'm2'] }); await ask('and more'); assert.equal(seen.length, n + 1); r.closeAll();   /* an open chat takes the new key too */
});
test('a model that disappeared is named, in words of BotMates and only once', async () => {
  const words = "There's an issue with the selected model (m1). It may not exist or you may not have access to it.", { r, c, ask } = office(() => [{ ...says(words), error: 'model_not_found' }, { ...END, is_error: true, result: words, api_error_status: 404 }]);
  assert.deepEqual(await ask('go'), ['My service does not have the model m1 any more, or it is not loaded. Choose another model under the message box.']); assert.equal(c.interrupted, 'error'); r.closeAll();
});
test('no connection names the service, and an answer that was cut off is not written twice', async () => {
  const again = attempt => ({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, error_status: null, error: 'unknown' }), start = { type: 'stream_event', event: { type: 'message_start' } }; const { r, c } = office(() => [start, delta('The first '), again(1), again(2), 'wait']);
  await r.send(c, 'go'); await until(async () => (await r.items(c)).some(i => /^My service cannot be reached.*2 of 10/.test(i.text))); await r.stop(c.id); r.closeAll();
  const b = office(() => [start, delta('The first '), again(2), start, delta('The first and the second.'), says('The first and the second.'), END]); assert.deepEqual((await b.ask('go')).sort(), ['The connection to My service was gone for a while and is back.', 'The first and the second.']); b.r.closeAll();
});
test('what a service says is told, but never a whole web page', async () => {
  const dir = temp(), c = new Connections(dir), { id } = c.add({ kind: 'custom', name: 'S', base: 'http://localhost:9', key: 'k', models: ['m'] }), way = `c:${id}:m`;
  assert.equal(c.explain(way, 'API Error: 402 Insufficient credits', 402), 'S answered: Insufficient credits'); assert.equal(c.explain(way, 'API Error: 502 <html><body>nginx</body></html>', 502), 'S answered: error 502'); assert.match(c.explain(way, 'Not logged in · Please run /login'), /did not accept the key/); assert.match(c.explain(way, 'API Error: Connection error.'), /cannot be reached/); assert.equal(c.explain('', 'Something'), 'Something');
  const server = http.createServer((q, s) => { if (q.url.endsWith('messages')) { s.writeHead(502, { 'content-type': 'text/html' }); s.end('<html><title>502</title></html>'); } else { s.writeHead(200, { 'content-length': 500 }); s.write('{"data":['); setTimeout(() => s.destroy(), 20); } }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://localhost:${server.address().port}`; c.add({ id, key: 'k', base, models: ['m'] });
  await assert.rejects(c.test(id, 'm'), { message: 'S answered: error 502' }); await assert.rejects(c.models({ kind: 'ollama', base }), { message: `Ollama is not running at ${base}.` });   /* cut off in the middle of the list */
});
test('Codex says what to do: sign in, check the internet, or go on', notHere, async () => {
  const { dir, store, project } = setup(), bin = path.join(dir, 'codex'), r = new Runner(store, () => {}, { codex: o => codexQuery({ ...o, file: bin }) }), c = store.newChat(project.id, null, { model: 'codex' });
  fs.writeFileSync(bin, `#!${process.execPath}\nconst t=require('fs').readFileSync(0,'utf8'),o=x=>console.log(JSON.stringify(x)),is=w=>new RegExp('^'+w+'$','m').test(t);o({type:'thread.started',thread_id:'t1'});if(is('out')){console.error('Not logged in');process.exit(1)}else if(is('net')){o({type:'error',message:'stream disconnected before completion: error sending request for url (https://example.com/auth/responses)'});process.exit(1)}else if(is('cut')){o({type:'item.started',item:{id:'i1',type:'command_execution',command:'npm test',status:'in_progress'}});setTimeout(()=>process.kill(process.pid,'SIGKILL'),100)}else{o({type:'error',message:'Reconnecting... 1/5'});o({type:'item.completed',item:{id:'i2',type:'agent_message',text:'Done'}});o({type:'turn.completed',usage:{input_tokens:1,output_tokens:1}})}\n`, { mode: 0o755 });
  const last = async t => { await r.send(c, t); await until(() => r.status(c.id) === 'idle'); return (await r.items(c)).at(-1).text; };
  assert.match(await last('out'), /signed out.*codex login/); assert.equal(c.interrupted, 'error'); delete c.interrupted; assert.match(await last('net'), /no connection to its service/); delete c.interrupted; assert.equal(await last('fine'), 'Done'); assert.ok(!c.interrupted); assert.match(await last('cut'), /stopped in the middle.*Send a message and it goes on/); assert.equal((await r.items(c)).findLast(i => i.kind === 'tool').status, 'failed'); r.closeAll();
});
test('a note the program writes to itself after a stop is not shown as an answer', () => {
  const m = (text, model) => ({ type: 'assistant', uuid: text, message: { model, content: [{ type: 'text', text }] } }); assert.deepEqual(toItems([m('No response requested.', '<synthetic>'), m('No response requested.', 'claude'), m('Hi', '<synthetic>')]).map(i => i.text), ['No response requested.', 'Hi']);
});
test('a card is not shown as code in the list of the team', () => {
  const { store, project } = setup(), r = new Runner(store, () => {}, {}), c = store.newChat(project.id, null); r.note(c, 'All good.\n```ui-stats\n{"items":[]}\n```\nNext?'); assert.match(c.preview, /^All good\.\s+Next\?$/); r.note(c, '```ui-stats\n{"items":[]}\n```'); assert.ok(!/items|```/.test(c.preview || ''));
});
