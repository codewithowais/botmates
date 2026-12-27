import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Store } from '../server/store.js';
import { countAside, countUse, dayOf, usage } from '../server/extras.js';
import { OnThisComputer, countRecords, modelName, readRecords } from '../server/usage.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-usage-'))), now = Date.now(), DAY = 86400000;
const answer = (id, out, { at = now, model = 'claude-opus-5-6', text = 'SECRET WORDS' } = {}) => JSON.stringify({ type: 'assistant', timestamp: new Date(at).toISOString(), message: { id, model, content: [{ type: 'text', text }], usage: { input_tokens: 1, cache_read_input_tokens: 10, cache_creation_input_tokens: 100, output_tokens: out } } }) + '\n';
const place = () => { const dir = temp(), root = path.join(dir, 'projects'), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); return path.join(root, f); }; return { dir, root, file: path.join(dir, 'usage-seen.json'), put }; };
const r = (cost, input, output) => ({ total_cost_usd: cost, modelUsage: { a: { inputTokens: input, outputTokens: output } } });

test('the count in BotMates knows the service, and work from before stays', () => {
  const dir = temp(), store = new Store(path.join(dir, 'data')); store.data.usage = { [dayOf(now)]: { p1: { cost: 2, input: 50, output: 20, turns: 3 } } };
  countUse(store, { projectId: 'p1' }, { ...r(1, 100, 10), service: 'claude' }); countUse(store, { projectId: 'p1' }, { ...r(0, 7, 5), service: 'ollama' }); countAside(store, 'p1', r(9, 1, 2), 'kilo'); countAside(store, 'p1', r(.5, 1, 1), 'claude');
  const u = usage(store), by = Object.fromEntries(u.services.map(s => [s.id, s])); assert.deepEqual([u.total.cost, u.total.output, u.total.turns], [3.5, 38, 7]);
  assert.deepEqual([by.claude.output, by.claude.turns, by.claude.cost, by.claude.priced], [11, 2, 1.5, true]); assert.deepEqual([by.ollama.name, by.ollama.output, by.ollama.priced], ['Ollama', 5, false]); assert.deepEqual([by.kilo.cost, by.kilo.output], [0, 2]);
  assert.deepEqual([u.services.at(-1).name, by.before.output, by.before.turns, by.before.cost], ['Before this version', 20, 3, 2]); assert.deepEqual(u.days.at(-1).by, { claude: 11, ollama: 5, kilo: 2, before: 20 });
});

test('each answer counts once, by day, over all files, and broken lines are left out', () => {
  const { root, file, put } = place(), old = now - 20 * DAY;
  put('a/one.jsonl', `{"type":"user","message":{"content":"SECRET WORDS"}}\n${answer('m1', 1)}${answer('m1', 40)}{"type":"assistant", broken\n${answer('m2', 5, { at: now - DAY, model: 'qwen3' })}${answer('m3', 900, { at: old })}`);
  put('b/deep/agent-1.jsonl', answer('m1', 40) + answer('m4', 3).trimEnd()); put('b/notes.txt', answer('m9', 1000)); fs.utimesSync(put('c/old.jsonl', answer('m5', 700)), old / 1000, old / 1000);
  const c = countRecords({ root, file, now }); assert.deepEqual(c.total, { input: 333, output: 48, turns: 3 }); assert.equal(c.days.length, 14); assert.deepEqual([c.days.at(-1).output, c.days.at(-2).output, c.files, c.left], [43, 5, 2, 0]);
  assert.deepEqual(c.models.map(m => [m.name, m.output]), [['Claude Opus 5.6', 43], ['qwen3', 5]]);
  const kept = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(kept, /SECRET|one\.jsonl|agent-1|m1/); assert.ok(!kept.includes(root));
  assert.deepEqual(countRecords({ root, file, now }), c);
});

test('later only what was added is read, and a file written anew is read again', () => {
  const { root, file, put } = place(), f = put('a/one.jsonl', answer('m1', 10)); countRecords({ root, file, now });
  /* the part that was read before is made unreadable, all but its end: it is not needed again */
  const half = answer('m2', 7), t = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, ' '.repeat(t.length - 80) + t.slice(-80) + half.slice(0, 90)); assert.equal(countRecords({ root, file, now }).total.output, 10);
  fs.appendFileSync(f, half.slice(90)); assert.equal(countRecords({ root, file, now }).total.output, 17);
  fs.writeFileSync(f, answer('m3', 4) + answer('m4', 2, { text: 'x'.repeat(2000) })); assert.equal(countRecords({ root, file, now }).total.output, 6);
  fs.writeFileSync(file, '{"format":1,"models":[],"files":{"1":"x"'); assert.equal(countRecords({ root, file, now }).total.output, 6);
});

test('lines longer than a piece are read, lines without an end are not kept', () => {
  const { put } = place(), f = put('a.jsonl', answer('m1', 1, { text: 'y'.repeat(5000) }) + answer('m2', 2) + answer('m3', 3, { text: 'z'.repeat(90000) }) + answer('m4', 4)), fd = fs.openSync(f, 'r'), got = [];
  assert.equal(readRecords(fd, 0, (...a) => got.push(a[4]), 256, 20000), fs.statSync(f).size); fs.closeSync(fd); assert.deepEqual(got, [1, 2, 4]);
});

test('a missing folder is no error, the look runs beside the server, and two pages share one', async () => {
  const { dir, root, put } = place(), none = await new OnThisComputer(dir, { root: () => path.join(dir, 'none'), codex: () => path.join(dir, 'codex') }).get(); assert.deepEqual([none.there, none.total.turns, none.codex], [false, 0, false]);
  put('a/one.jsonl', Array.from({ length: 4000 }, (_, i) => answer(`m${i}`, 2)).join('')); const o = new OnThisComputer(dir, { root: () => root, codex: () => dir }), a = o.get(), b = o.get(); assert.equal(a, b); const c = await a; assert.deepEqual([c.total.output, c.codex], [8000, true]); assert.equal(await o.get(), c);
});

test('names of models', () => { assert.deepEqual(['claude-opus-5-6', 'claude-haiku-4-5-20251001', 'claude-sonnet-5', 'claude-3-5-sonnet-20241022', 'glm-5.4'].map(modelName), ['Claude Opus 5.6', 'Claude Haiku 4.5', 'Claude Sonnet 5', 'Claude Sonnet 3.5', 'glm-5.4']); });

test('the kind of a service, also when its connection is gone', async () => {
  const { Runner } = await import('../server/runner.js'), dir = temp(), store = new Store(path.join(dir, 'data')), run = new Runner(store, () => {}, {}); run.connections.all = [{ id: 'x1', kind: 'ollama', name: 'My own name', models: ['m'] }];
  assert.deepEqual(['', 'opus', 'codex:gpt', 'c:x1:m', 'c:x2:m'].map(c => run.kindOf(c)), ['claude', 'claude', 'codex', 'ollama', 'gone']); store.data.usual = 'codex'; assert.equal(run.asideKind(), 'claude'); store.data.usual = 'c:x1:m'; assert.equal(run.asideKind(), 'ollama');
});
