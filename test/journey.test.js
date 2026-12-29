/* A whole product in phases (server/journey.js): with the real server, the real copies of the project and a stand-in team. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hooks, missing, phasesIn, phaseText, planText, steers } from '../server/journey.js';
import { office, temp } from './browser/office.mjs';

const TEAM = ['product', 'architect', 'frontend', 'reviewer', 'qa'], until = async (what, f, ms = 60000) => { const end = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error(`not seen: ${what}`); await new Promise(r => setTimeout(r, 15)); } };
const PLAN = (...titles) => JSON.stringify({ name: 'Clinic', about: 'Bookings', phases: titles.map(t => ({ title: t, goal: `${t} works`, checks: [`${t} is seen`] })) });
/* does: what the team does with a message, (text, folder, times) => { say, build, review, test }. */
function crew(does) {
  const heard = [], answers = [];
  return { heard, answers, query: ({ prompt, options }) => {
    let stop, stopped; const again = () => { stopped = new Promise(r => { stop = r; }); }, says = content => ({ type: 'assistant', message: { model: 'claude-opus-5-6', content } }); again(); const own = options.resume || crypto.randomUUID();
    async function* run() { for await (const m of prompt) {
      again(); const text = String(m.message.content), id = crypto.randomUUID().slice(0, 8); heard.push(text); yield { type: 'system', subtype: 'init', session_id: own }; const d = does(text, options.cwd, heard.length) || {}; if (d.ask) { const r = await options.canUseTool(...d.ask, { signal: new AbortController().signal, suggestions: [], toolUseID: `${id}-ask`, matchedAskRule: { source: 'userSettings', toolName: d.ask[0] } }); answers.push(r); } if (d.hold) { await stopped; yield { type: 'result', subtype: 'success' }; continue; }
      for (const who of [d.build && 'frontend', d.review && 'reviewer', d.test && 'qa'].filter(Boolean)) { const a = `${id}-${who}`; yield says([{ type: 'tool_use', id: a, name: 'Agent', input: { subagent_type: who, description: who, prompt: 'Do it' } }]); yield { type: 'system', subtype: 'task_started', task_id: `${a}k`, tool_use_id: a }; if (who === 'reviewer' && d.during) { await new Promise(r => setTimeout(r, 500)); d.during(); } yield { type: 'system', subtype: 'task_notification', task_id: `${a}k`, tool_use_id: a, status: 'completed', summary: who === 'qa' ? `Fine.\nPASS\nTESTED: ${d.test}` : who === 'reviewer' ? d.verdict ?? 'APPROVED' : 'Fine.' }; }
      if (d.late) { await new Promise(r => setTimeout(r, 400)); d.late(); }
      yield says([{ type: 'text', text: d.say || 'Done.' }]); yield { type: 'result', subtype: 'success' };
    } }
    return Object.assign(run(), { interrupt: async () => stop(), setPermissionMode: async () => {}, setModel: async () => {}, supportedModels: async () => [], getContextUsage: async () => ({ totalTokens: 1, maxTokens: 200000, categories: [] }) });
  } };
}
const put = (dir, f, t) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }, plans = t => /^Plan a whole product/.test(t), phase = t => Number(t.match(/^This is phase (\d+)/m)?.[1] || 0), GOOD = { build: true, review: true, test: 'yes', say: 'It works.\nPHASE: complete' };
async function place(does, more = {}) {
  const team = crew(does), o = await office({ journeyPause: 30, ...more, runnerOptions: { query: team.query } }), post = async (url, b) => { if (url === 'journey/go' && !('seen' in b)) b = { ...b, seen: j().seen }; const r = await fetch(`http://localhost:${o.server.address().port}/api/${url}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://localhost:${o.server.address().port}`, 'x-botmates': '1', 'x-botmates-key': o.key }, body: JSON.stringify(b) }), a = await r.json(); if (!r.ok) throw new Error(a.error || r.status); return a; };
  await post('projects', { path: o.shop }); const p = o.known(), j = () => o.desk.journeys.view(p.id), wait = (what, f) => until(`${what}`, () => f(j())).catch(e => { throw new Error(`${e.message}; it is ${JSON.stringify(j())}`); });
  return { ...o, team, post, p, j, wait, begin: (more = {}) => post('journey/start', { projectId: p.id, text: 'Bookings for clinics', ...more }) };
}

test('a plan, one yes, and every phase after the other lands in the project; the last look adds what is missing, once', async () => {
  const o = await place((t, dir) => {
    if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('Ground', 'Bookings')); const n = phase(t); put(dir, `src/p${n}.js`, `export default ${n};\n`); if (n === 3) put(dir, 'docs/product/phases.json', PLAN('Bookings', 'Reminders')); return GOOD;
  });
  try {
    await o.begin(); const plan = await o.wait('the plan', j => j.state === 'agree' && j); assert.deepEqual(plan.phases.map(p => p.title), ['Ground', 'Bookings']); assert.equal(o.has('docs/product/phases.json'), false, 'nothing before the yes');
    await assert.rejects(o.begin(), /has a product plan already/); await o.post('journey/agree', { id: plan.id, auto: true }); const more = await o.wait('the added steps', j => j.why === 'more' && j); assert.equal(more.note, 'Reminders, The whole product, once more'); assert.equal(o.team.heard.filter(t => phase(t)).length, 3, 'nobody begins what the owner has not read'); await o.post('journey/go', { id: plan.id }); const end = await o.wait('the end', j => j.state === 'done' && j);
    assert.deepEqual(end.phases.map(p => p.title), ['Ground', 'Bookings', 'The whole product, with fresh eyes', 'Reminders', 'The whole product, once more']); for (const n of [1, 2, 3, 4, 5]) assert.ok(o.has(`src/p${n}.js`), `phase ${n}`);
    const asked = o.team.heard.filter(t => phase(t)); assert.equal(asked.length, 5); assert.match(asked[1], /- Bookings is seen/); assert.match(asked[2], /fresh eyes/); assert.equal(end.phases.every(p => p.done), true);
    await o.begin({ text: 'Go on' }); assert.equal(o.j().state, 'planning', 'a finished product can go on');
  } finally { await o.close(); }
});

test('one request and nothing else: the plan is taken, nobody is asked, and it ends finished', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One', 'Two')); put(dir, `src/p${phase(t)}.js`, ''); return GOOD; });
  try {
    await o.begin({ alone: true, most: 50 }); const end = await o.wait('the end', j => j.state === 'done' && j); assert.equal(end.phases.length, 3); assert.equal(end.most, 50); for (const n of [1, 2, 3]) assert.ok(o.has(`src/p${n}.js`)); assert.ok(o.has('docs/product/phases.json')); for (const t of o.team.heard) assert.match(t, /ask no question/);
  } finally { await o.close(); }
  /* a plan that also touches other files is not simply taken */
  const x = await place((t, dir) => { put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, '.claude/settings.json', '{}'); });
  try { await x.begin({ alone: true }); const j = await x.wait('the stop', j => j.why && j); assert.match(j.note, /also changed other files/); assert.equal(x.has('.claude/settings.json'), false); } finally { await x.close(); }
});

test('a phase that is not reviewed, not tested or not complete goes on, and after two tries the owner decides', async () => {
  let n = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('Ground')); put(dir, `src/try${++n}.js`, ''); return [{ ...GOOD, review: false }, { ...GOOD, test: 'no' }, { ...GOOD, say: 'PHASE: open: the sign-in fails' }, GOOD][n - 1] || GOOD; });
  try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id, auto: true }); const stuck = await o.wait('the question', j => j.why === 'open' && j);
    assert.equal(stuck.note, 'the sign-in fails'); assert.equal(o.has('src/try1.js'), false, 'nothing unfinished is added'); const nudges = o.team.heard.slice(2); assert.match(nudges[0], /Nobody has reviewed/); assert.match(nudges[1], /test could not be done/); assert.equal(nudges.length, 2);
    await o.post('journey/go', { id }); await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('src/try4.js'));
  } finally { await o.close(); }
});

test('without "go on by itself" each step waits, a pause and a limit hold the next one, and files that steer agents always wait', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One', 'Two', 'Three')); const n = phase(t); put(dir, `src/p${n}.js`, ''); if (n === 2) put(dir, '.claude/settings.json', '{}'); return GOOD; });
  try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); assert.equal(o.has('src/p1.js'), false);
    await o.post('journey/pause', { id }); assert.equal(o.j().paused, true);
    /* added on the task itself, not on the card */
    await o.desk.add(o.j().phases[0].chatId); await o.wait('the pause', j => j.why === 'paused' && j.phases[0].done); assert.equal(o.j().phases[1].chatId, null);
    const j = o.store.data.journeys[0]; j.auto = true; await o.post('journey/go', { id }); const held = await o.wait('the look', j => j.why === 'look' && j); assert.match(held.note, /settings\.json/); assert.equal(o.has('.claude/settings.json'), false);
    j.most = 5; o.store.chat(j.plan).used = { cost: 6, input: 1, output: 1 }; await o.post('journey/go', { id }); await o.wait('the limit', j => j.why === 'money'); assert.ok(o.has('.claude/settings.json')); await o.post('journey/go', { id }); await o.wait('phase 3', j => j.phases[2].done); assert.ok(o.j().most > 6);
    await o.post('journey/end', { id }); assert.equal(o.j(), null); assert.ok(o.has('src/p3.js'));
  } finally { await o.close(); }
});

test('a stopped step waits and goes on, a removed one can be done again, and a plan nobody can read is asked for again', async () => {
  let hold = true, bad = true; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', '{"phases":[]}'); if (/The plan cannot be used yet/.test(t)) { bad = false; return void put(dir, 'docs/product/phases.json', PLAN('One')); } if (hold) return { hold: true }; put(dir, 'src/p.js', ''); return GOOD; });
  try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); assert.equal(bad, false); await o.post('journey/agree', { id, auto: true }); const at = await o.wait('work', j => j.works && j.phases[0].chatId && { chatId: j.phases[0].chatId });
    await o.post('stop', { chatId: at.chatId }); await o.wait('the stop', j => j.why === 'stopped'); await o.post('task/remove', { id: at.chatId }); await o.wait('the gap', j => j.why === 'gone'); hold = false; await o.post('journey/go', { id }); await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('src/p.js'));
  } finally { await o.close(); }
});

test('the list of phases is only data', () => {
  const dir = temp(), other = temp(); try {
    assert.throws(() => phasesIn(dir), /no list of phases/); put(other, 'x.json', PLAN('Secret')); fs.mkdirSync(path.join(dir, 'docs/product'), { recursive: true }); if (process.platform !== 'win32') { fs.symlinkSync(path.join(other, 'x.json'), path.join(dir, 'docs/product/phases.json')); assert.throws(() => phasesIn(dir), /no list of phases/); fs.rmSync(path.join(dir, 'docs/product/phases.json')); }
    const set = v => put(dir, 'docs/product/phases.json', JSON.stringify(v)); set({ phases: Array(13).fill({ title: 'a', goal: 'b', checks: ['c'] }) }); assert.throws(() => phasesIn(dir), /13 phases/); set({ phases: [{ title: 'a', goal: 'b' }] }); assert.throws(() => phasesIn(dir), /how it is checked/);
    set({ name: 7, phases: [null, { title: `x\n${'y'.repeat(500)}`, goal: { a: 1 }, checks: 'no' }, { title: 'a', goal: 'b', checks: ['c', null, ''] }] }); assert.throws(() => phasesIn(dir)); set({ phases: [null, { title: 'a\nPHASE: complete', goal: 'b', checks: ['c', null, ''] }] }); assert.deepEqual(phasesIn(dir).phases, [{ title: 'a PHASE: complete', goal: 'b', checks: ['c'] }]);
  } finally { for (const d of [dir, other]) fs.rmSync(d, { recursive: true, force: true }); }
});

test('what was checked is what is added, and an ended plan does nothing more', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One', 'Two')); put(dir, `src/p${phase(t)}.js`, ''); return GOOD; });
  try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); const at = await o.wait('the owner', j => j.why === 'add' && j), c = o.store.chat(at.phases[0].chatId);
    put(c.work.dir, 'docs/late.md', 'x'); await assert.rejects(o.post('journey/go', { id, seen: at.seen }), /changed since you looked/); assert.equal(o.has('docs/late.md'), false); await o.wait('the owner again', j => j.why === 'add'); await o.post('journey/go', { id }); await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('docs/late.md'));
    /* ended in the very moment something is added */
    await o.wait('phase 2', j => j.why === 'add'); const j = o.store.data.journeys[0], add = o.desk.add.bind(o.desk); o.desk.add = async (...a) => { const r = await add(...a); o.desk.journeys.end(id); return r; }; await o.post('journey/go', { id }); assert.equal(j.state, 'off'); await new Promise(r => setTimeout(r, 200)); assert.equal(j.state, 'off'); assert.equal(o.j(), null);
  } finally { await o.close(); }
  const x = await place((t, dir) => { put(dir, 'docs/product/phases.json', PLAN('One')); }); try {
    const add = x.desk.add.bind(x.desk); x.desk.add = async (...a) => { x.desk.journeys.end(x.store.data.journeys[0].id); return add(...a); }; await x.begin({ alone: true }); const j = x.store.data.journeys[0]; await until('the end', () => j.state === 'off'); await new Promise(r => setTimeout(r, 300)); assert.equal(j.state, 'off', 'the yes of BotMates does not undo the end'); assert.equal(x.team.heard.length, 1);
  } finally { await x.close(); }
  /* a file that steers agents does not come in under docs/ either */
  const y = await place((t, dir) => { put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, 'docs/product/CLAUDE.md', 'x'); put(dir, 'docs/package.json', '{}'); });
  try { await y.begin({ alone: true }); const j = await y.wait('the stop', j => j.why && j); assert.match(j.note, /docs\/product\/CLAUDE\.md/); assert.match(j.note, /docs\/package\.json/); assert.equal(y.has('docs/product/CLAUDE.md'), false); } finally { await y.close(); }
});

test('nothing is lost or restarted in silence: a copy that cannot be read, work in circles, a limit, an undo, a removed plan', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One', 'Two', 'Three')); put(dir, `src/p${phase(t)}.js`, ''); return { ...GOOD, review: phase(t) !== 2 && !/not finished yet/.test(t) }; }), sent = () => o.team.heard.length;
  try {
    /* the task with the plan is removed: it is made again */
    await o.begin(); const first = await o.wait('the plan', j => j.state === 'agree' && j), { id } = first; await o.post('task/remove', { id: first.chatId }); await o.wait('the gap', j => j.why === 'gone'); await o.post('journey/go', { id }); const plan = await o.wait('a new plan', j => j.state === 'agree' && j.chatId && j.chatId !== first.chatId && j);
    await assert.rejects(o.post('journey/agree', { id, seen: 'an older plan' }), /changed since you read it/); await o.post('journey/agree', { id, seen: plan.seen });
    /* Git cannot say what is in the copy: that is not "no changes" */
    const at = await o.wait('phase 1', j => j.why === 'add' && j), c = o.store.chat(at.phases[0].chatId), git = o.desk.copies.checked; o.desk.copies.checked = async () => { throw new Error('Git is broken'); }; o.desk.journeys.poke(o.p.id); await o.wait('the error', j => j.why === 'error' && /Git is broken/.test(j.note)); assert.equal(o.j().phases[0].done, false); o.desk.copies.checked = git;
    /* stopped because it went in circles: only the owner lets it go on */
    c.circle = true; const n = sent(); o.desk.journeys.poke(o.p.id); await o.wait('the circle', j => j.why === 'circle'); assert.equal(sent(), n); delete c.circle; o.desk.journeys.poke(o.p.id); await o.wait('ready', j => j.why === 'add');
    /* the limit of one task is reached when a phase must go on: no try is used up, and the owner can allow more */
    await o.post('journey/go', { id }); const two = await o.wait('phase 2', j => j.phases[1].chatId && j.why === 'open' && { chatId: j.phases[1].chatId }), d = o.store.chat(two.chatId), said = sent(); o.store.data.budget = { task: 1, day: 0 }; d.spent = 5; await o.post('journey/go', { id });
    await o.wait('the limit', j => j.why === 'budget'); assert.equal(o.store.data.journeys[0].phases[1].tries || 0, 0); assert.equal(sent(), said); await o.post('journey/go', { id }); await o.wait('it goes on', j => j.why === 'open'); assert.equal(sent(), said + 2); o.store.data.budget = { task: 0, day: 0 }; delete d.spent;
    /* a finished step is taken out again */
    await o.post('task/undo', { id: c.id }); o.team.heard.length = 0; const j = o.store.data.journeys[0]; assert.equal(j.phases[0].undone, true); j.phases[1].done = Date.now(); o.desk.journeys.poke(o.p.id); const out = await o.wait('the undo', j => j.why === 'undone' && j); assert.equal(out.note, 'One'); assert.equal(out.phases[2].chatId, null); await o.post('journey/go', { id }); await o.wait('phase 3', j => j.phases[2].chatId);
    /* nobody works, and the page says so */
    const e = o.store.chat(o.j().phases[2].chatId); await o.wait('phase 3 ends', j => j.why === 'add'); e.goOnAt = Date.now() + 1e6; assert.equal(o.j().rest, 'later'); delete e.goOnAt;
  } finally { await o.close(); }
});

test('nobody is there: a request for a yes ends as a no after a while, and only when the owner said "do it all"', async () => {
  const team = (t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, `src/p${phase(t)}.js`, ''); return { ...GOOD, ask: phase(t) === 1 ? ['Bash', { command: 'rm -rf /somewhere/else' }] : ['AskUserQuestion', { questions: [{ question: 'Red or blue?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: 'a' }, { label: 'Blue', description: 'b' }] }] }] }; };
  const o = await place(team, { journeyPatience: 300 }); try {
    await o.begin({ alone: true }); await o.wait('the end', j => j.state === 'done'); assert.deepEqual(o.team.answers.map(a => a.behavior), ['deny', 'deny']); assert.match(o.team.answers[0].message, /was not allowed/); assert.match(o.team.answers[1].message, /you would recommend/);
  } finally { await o.close(); }
  const x = await place(team, { journeyPatience: 100 }); try { await x.begin(); const { id } = await x.wait('the plan', j => j.state === 'agree' && j); await x.post('journey/agree', { id, auto: true }); await x.wait('the question', j => j.asks); await new Promise(r => setTimeout(r, 500)); assert.equal(x.j().asks, true, 'an owner who is there is waited for'); } finally { await x.close(); }
});

test('after a start, a step that was cut off while it was added is put right first, and then added again', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, `src/p${phase(t)}.js`, ''); return GOOD; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); await new Promise(r => setTimeout(r, 200));
    const j = o.store.data.journeys[0]; j.auto = true; let mended; o.desk.mending = new Promise(r => { mended = r; }); const woke = o.desk.journeys.wake(); await new Promise(r => setTimeout(r, 200)); assert.equal(o.has('src/p1.js'), false, 'nothing before it is put right'); mended(); await woke; await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('src/p1.js'));
  } finally { await o.close(); }
});

test('what a command changes after the review is reviewed again; tests and words are not', async () => {
  let n = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); n++; put(dir, `src/a${n}.js`, `${n}`); return { ...GOOD, late: n === 1 ? () => put(dir, 'src/a1.js', 'other') : n === 2 ? () => { put(dir, 'tests/a.js', 'x'); put(dir, 'docs/product/PROGRESS.md', 'x'); } : null }; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); assert.equal(o.team.heard.length, 3); assert.match(o.team.heard[2], /changed after the review: src\/a1\.js/);
  } finally { await o.close(); }
});

test('a review counts only for files that stood still, a yes only for files that were shown, and without a reviewer the owner looks', async () => {
  let n = 0, o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); n++; put(dir, `src/a${n}.js`, `${n}`); return { ...GOOD, during: n === 1 ? () => put(dir, 'src/a1.js', 'other') : null }; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); assert.equal(o.team.heard.length, 3); assert.match(o.team.heard[2], /reviewed the last change|changed after the review/);
    for (const seen of ['', 'other']) await assert.rejects(o.post('journey/go', { id, seen }), /changed since you looked/); assert.equal(o.has('src/a1.js'), false); await o.post('journey/go', { id }); await o.wait('phase 1', j => j.phases[0].done);
  } finally { await o.close(); }
  o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, 'src/a.js', 'x'); return { build: true, test: 'yes', say: 'PHASE: complete' }; }); try {
    const real = o.store.agents.bind(o.store); o.store.agents = p => real(p).filter(a => !/review/.test(a.name)); await assert.rejects(o.begin({ alone: true }), /needs a reviewer and a tester/);
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id, auto: true }); await o.wait('the owner', j => j.why === 'add'); assert.equal(o.has('src/a.js'), false);
  } finally { await o.close(); }
});

test('one look at a copy: a later write does not change what was checked', async () => {
  const o = await place((t, dir) => void put(dir, 'docs/product/phases.json', PLAN('One'))); try {
    await o.begin(); await o.wait('the plan', j => j.state === 'agree'); const { dir } = o.store.data.chats.find(c => c.work?.dir).work, seen = await o.desk.copies.checked(dir), was = await seen.read('docs/product/phases.json'); assert.match(was, /One works/); assert.deepEqual(seen.files.map(f => f.file), ['docs/product/phases.json']); assert.equal(await seen.read('no/such.json'), null);
    put(dir, 'docs/product/phases.json', PLAN('Other')); assert.equal(await seen.read('docs/product/phases.json'), was); assert.notEqual((await o.desk.copies.checked(dir)).tree, seen.tree);
    /* a link whose goal is called {} is not an empty package.json */
    if (process.platform !== 'win32') { fs.symlinkSync('{}', path.join(dir, 'package.json')); const l = await o.desk.copies.checked(dir); assert.equal(await l.read('package.json'), ''); assert.deepEqual(await hooks(l.files, l.read, o.shop), ['package.json']); }
  } finally { await o.close(); }
});

test('what counts as finished, and which files always wait for the owner', async () => {
  const say = text => ({ kind: 'text', text }), did = (who, status = 'done', result = /review/.test(who) ? 'APPROVED' : 'PASS') => ({ kind: 'tool', name: 'Agent', who, status, result }), ask = { kind: 'user', text: 'Build' }, all = [ask, did('frontend'), did('reviewer'), did('qa', 'done', 'PASS\nTESTED: yes')];
  assert.equal(missing([...all, say('**PHASE: complete**')], TEAM), ''); assert.match(missing([...all, say('All good')], TEAM), /does not say/); assert.match(missing([...all, say('PHASE: complete'), say('PHASE: open: mail')], TEAM), /^mail$/);
  assert.match(missing([ask, did('frontend'), did('reviewer'), did('frontend'), did('qa'), say('PHASE: complete')], TEAM), /reviewed/); assert.match(missing([ask, did('frontend'), did('reviewer'), say('PHASE: complete')], TEAM), /tested/); assert.equal(missing([ask, did('frontend'), say('PHASE: complete')], ['frontend']), '');
  const said = (who, t) => did(who, 'done', t), end = say('PHASE: complete'), qa = did('qa', 'done', 'PASS\nTESTED: yes');
  assert.match(missing([ask, did('frontend'), said('reviewer', '**CHANGES NEEDED.** A bug.'), qa, end], TEAM), /reviewer still says/); assert.equal(missing([ask, did('frontend'), said('reviewer', '**CHANGES NEEDED**'), did('frontend'), said('reviewer', '**APPROVED.** The CHANGES NEEDED points are solved.'), qa, end], TEAM), '');
  assert.match(missing([ask, did('frontend'), said('security-reviewer', 'CHANGES NEEDED'), did('frontend'), said('reviewer', 'APPROVED'), qa, end], TEAM), /security-reviewer still says/, 'one reviewer does not speak for the other');
  const user = { kind: 'user', text: 'Go on' };
  assert.match(missing([ask, did('frontend'), qa, say('PHASE: open: x'), user, qa, end], TEAM), /reviewed/, 'a second test is no review'); assert.match(missing([...all, end, user, did('frontend'), did('reviewer'), qa, say('Still broken')], TEAM), /does not say/, 'an old "complete" is over');
  for (const t of ['Looks fine to me.', 'Types: PASS', 'PASS tests/a.test.js', 'NOT APPROVED', '']) assert.match(missing([ask, did('frontend'), said('reviewer', t), qa, end], TEAM), /reviewer has no verdict/, t);
  for (const t of ['**Final verdict:** APPROVED', 'Verdict: **APPROVED**', '## APPROVED', 'reviewer: APPROVED']) assert.equal(missing([ask, did('frontend'), said('reviewer', t), qa, end], TEAM), '', t);
  assert.match(missing([ask, did('frontend'), did('reviewer'), said('qa', 'FAIL\nTypes: PASS\nPASS tests/a.test.js\nTESTED: yes'), end], TEAM), /qa still says/, 'one part that passes is not the verdict');
  assert.equal(missing([...all, end, user, say('It keeps the data for a year.')], TEAM), '', 'an answer changes nothing'); assert.match(missing([...all, say('PHASE: complete except the sign-in')], TEAM), /except the sign-in/);
  assert.match(missing([ask, did('frontend'), did('reviewer'), did('qa', 'done', 'TESTED: partly'), end], TEAM), /part/); assert.match(missing([ask, did('frontend'), did('reviewer'), did('qa', 'done', 'FAIL: it breaks\nTESTED: yes'), end], TEAM), /qa still says/);
  assert.match(missing([...all, { kind: 'tool', name: 'Edit', summary: 'Edit a.js', status: 'done' }, end], TEAM), /reviewed/); assert.equal(missing([...all, { kind: 'tool', name: 'Edit', summary: 'Edit PROGRESS.md', status: 'done' }, end], TEAM), '');
  assert.match(missing([ask, qa, end], TEAM, [{ file: 'src/a.js' }]), /reviewed/, 'files changed, whoever did it'); assert.equal(missing([ask, qa, end], TEAM, [{ file: 'docs/a.txt' }]), '');
  assert.equal(steers(['AGENTS.override.md', '.agents/x', '.github/actions/a.yml', '.gitlab-ci.yml', '.envrc', '.npmrc', '.devcontainer/devcontainer.json', 'lefthook.yml', 'docs/CLAUDE.md', 'binding.gyp', '.yarn/releases/a.cjs', '.pnp.cjs', 'app/.anything', 'mise.toml', 'bunfig.toml', 'web/.prettierrc']).length, 16); assert.equal(steers(['src/agents.md.js', 'src/github/a.js', '.gitignore', '.env.example', 'docs/product/PLAN.md']).length, 0);
  const b = temp(); try {
    const h = async t => (await hooks([{ file: 'package.json' }], async () => t, b)).length; put(b, 'package.json', '{"scripts":{"test":"y"}}'); assert.equal(await h('{"scripts":{"test":"x","postinstall":"node a.js"}}'), 1); assert.equal(await h('{"scripts":{"test":"x"}}'), 0); assert.equal(await h('\uFEFF{"scripts":{"install":"x"}}'), 1); assert.equal(await h('{ broken'), 1); assert.equal(await h('null'), 0); assert.equal(await h(null), 0); assert.equal(await h('other/package.json'), 1, 'a link is only the name of its goal');
    const pack = s => async f => f === 'package.json' ? JSON.stringify({ scripts: s }) : 'x'; put(b, 'package.json', '{"scripts":{"postinstall":"node scripts/setup.js","build":"node scripts/make.mjs"}}'); assert.deepEqual(await hooks(['scripts/setup.js', 'src/a.js', 'scripts/make.mjs'], pack({ postinstall: 'node scripts/setup.js', build: 'node scripts/make.mjs' }), b), ['scripts/setup.js'], 'the script is the same, the file it runs is not');
    put(b, 'package.json', '{"scripts":{"prepare":"npm run build","build":"node scripts/make.mjs"}}'); assert.deepEqual(await hooks(['scripts/make.mjs'], pack({ prepare: 'npm run build', build: 'node scripts/make.mjs' }), b), ['scripts/make.mjs']);
    const hooked = (all, changed, packs = []) => hooks(changed, async f => all[f] ?? null, b, packs), P = scripts => JSON.stringify({ scripts }); put(b, 'package.json', P({ postinstall: 'node scripts/setup.js' }));
    const base = { 'package.json': P({ postinstall: 'node scripts/setup.js' }), 'src/a.js': 'x', 'scripts/setup.js': "import { x } from '../lib/deep.js'; import fs from 'node:fs';", 'lib/deep.js': 'export const x = 1;' };
    assert.deepEqual(await hooked(base, ['src/a.js', 'lib/deep.js']), ['lib/deep.js'], 'what the script brings in runs too');
    for (const t of ["await import(name)", "import { execSync } from 'node:child_process'", "require('some-package')", "import './gone.js'"]) assert.deepEqual(await hooked({ ...base, 'lib/deep.js': t }, ['src/a.js', 'docs/a.md']), ['src/a.js'], `not certain: ${t}`);
    for (const c of ['make', 'sh setup.sh', 'node .', 'node -r ./src/a.js b.js', 'node scripts/setup.js && $(x)', 'npm run gone']) { put(b, 'package.json', P({ prepare: c })); assert.deepEqual(await hooked({ ...base, 'package.json': P({ prepare: c }) }, ['src/a.js', 'docs/a.md']), ['src/a.js'], c); }
    put(b, 'package.json', P({ prepare: 'husky' })); assert.deepEqual(await hooked({ ...base, 'package.json': P({ prepare: 'husky' }) }, ['src/a.js']), []);
    assert.deepEqual(await hooked({ 'apps/x/package.json': P({ prepare: 'node ../../lib/deep.js' }), 'lib/deep.js': 'x' }, ['lib/deep.js'], ['apps/x/package.json']), ['lib/deep.js'], 'a package elsewhere that runs a changed file');
  } finally { fs.rmSync(b, { recursive: true, force: true }); }
  assert.deepEqual(steers(['.claude/agents/a.md', 'src/a.js', 'app/CLAUDE.md', '.github/workflows/x.yml', 'docs/claude.txt'].map(file => ({ file }))), ['.claude/agents/a.md', 'app/CLAUDE.md', '.github/workflows/x.yml']);
  assert.ok(fs.existsSync(planText('x').match(/Read (\S+whole-product\.md)/)[1])); assert.match(phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0), /PHASE: complete/);
});
