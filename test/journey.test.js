/* A whole product in phases (server/journey.js): with the real server, the real copies of the project and a stand-in team. */
import './tidy.mjs';
import { partOf } from '../server/looks.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { again, hooks, Journeys, missing, phasesIn, phaseText, planText, scriptsIn, scriptsNow, startsOf, steers, waitsFor } from '../server/journey.js';
import { toItems } from '../server/messages.js';
import { ROLES, instructionsFor } from '../server/library.js';
import { titled } from '../web/role.js';
import { office, temp } from './browser/office.mjs';

const TEAM = ['product', 'architect', 'frontend', 'reviewer', 'qa'], until = async (what, f, ms = 60000) => { const end = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error(`not seen: ${what}`); await new Promise(r => setTimeout(r, 15)); } };
const PLAN = (...titles) => JSON.stringify({ name: 'Clinic', about: 'Bookings', phases: titles.map(t => ({ title: t, goal: `${t} works`, checks: [`${t} is seen`] })) });
/* does: what the team does with a message, (text, folder, times) => { say, build, review, test }. looks: { began(), ended() }, resolve when the state at the start, or at the end, of every review so far is taken. A fixed wait is no proof of that: with a slow Git a change came before it and was no change. */
function crew(does, looks) {
  const heard = [], answers = [], waits = [];
  return { heard, answers, waits, query: ({ prompt, options }) => {
    let stop, stopped; const again = () => { stopped = new Promise(r => { stop = r; }); }, says = content => ({ type: 'assistant', message: { model: 'claude-opus-5-6', content } }); again(); const own = options.resume || crypto.randomUUID();
    async function* run() { for await (const m of prompt) {
      again(); const text = String(m.message.content), id = crypto.randomUUID().slice(0, 8); heard.push(text); yield { type: 'system', subtype: 'init', session_id: own }; const d = does(text, options.cwd, heard.length) || {}; if (d.ask) for (let n = d.times || 1; n; n--) { const from = Date.now(), r = await options.canUseTool(...d.ask, { signal: new AbortController().signal, suggestions: [], toolUseID: `${id}-ask`, matchedAskRule: { source: 'userSettings', toolName: d.ask[0] } }); answers.push(r); waits.push(Date.now() - from); } if (d.hold) { await stopped; yield { type: 'result', subtype: 'success' }; continue; }
      for (const who of [d.build && 'frontend', d.review && 'reviewer', d.test && 'qa'].filter(Boolean)) { const a = `${id}-${who}`; yield says([{ type: 'tool_use', id: a, name: 'Agent', input: { subagent_type: who, description: who, prompt: 'Do it' } }]); yield { type: 'system', subtype: 'task_started', task_id: `${a}k`, tool_use_id: a }; if (who === 'reviewer') await d.first?.(options); if (who === 'reviewer' && d.during) { await looks.began(); d.during(); } yield { type: 'system', subtype: 'task_notification', task_id: `${a}k`, tool_use_id: a, status: 'completed', summary: who === 'qa' ? `Fine.\nPASS\nTESTED: ${d.test}` : who === 'reviewer' ? d.verdict ?? 'APPROVED' : 'Fine.' }; }
      /* several at once: [[who, what they do, what they report], ...] in groups that follow each other */
      for (const g of d.groups || []) { const n = crypto.randomUUID().slice(0, 8); for (const [i, [who]] of g.entries()) { yield says([{ type: 'tool_use', id: `${n}${i}`, name: 'Agent', input: { subagent_type: who, description: who, prompt: 'x' } }]); yield { type: 'system', subtype: 'task_started', task_id: `${n}${i}k`, tool_use_id: `${n}${i}` }; } await looks.began(); for (const [i, [who, act, report]] of g.entries()) { act?.(); yield { type: 'system', subtype: 'task_notification', task_id: `${n}${i}k`, tool_use_id: `${n}${i}`, status: 'completed', summary: report || (who === 'qa' ? 'PASS\nTESTED: yes' : who === 'reviewer' ? 'APPROVED' : 'Fine.') }; await looks.ended(); } }
      if (d.late) { await looks.ended(); await d.late(); }
      yield says([{ type: 'text', text: d.say || 'Done.' }]); yield { type: 'result', subtype: 'success' };
    } }
    return Object.assign(run(), { interrupt: async () => stop(), setPermissionMode: async () => {}, setModel: async () => {}, supportedModels: async () => [], getContextUsage: async () => ({ totalTokens: 1, maxTokens: 200000, categories: [] }) });
  } };
}
const put = (dir, f, t) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }, plans = t => /^Plan a whole product/.test(t), phase = t => Number(t.match(/^This is phase (\d+)/m)?.[1] || 0), GOOD = { build: true, review: true, test: 'yes', say: 'It works.\nPHASE: complete' };
/* No look at the plan runs or is on its way. A fixed wait is no proof of that: on a slow computer one was still running, and it saw what the test changed afterwards. */
const quiet = async o => { const J = o.desk.journeys; for (let still = 0; still < 10;) { await Promise.all(J.locks.values()); await new Promise(r => setTimeout(r, 30)); still = J.timers.size ? 0 : still + 1; } };
async function place(does, more = {}) {
  /* the messages before are handled when the team is asked for the next one, so every review that began or ended has its mark by now */
  const marks = async what => { const all = [...o.desk.journeys.marks.values()]; await Promise.all(all.map(m => m[what])); return all; };
  const team = crew(does, { began: () => marks('from'), ended: () => marks('end') }), o = await office({ journeyPause: 30, ...more, runnerOptions: { query: team.query } }), post = async (url, b) => { if (url === 'journey/go' && !('seen' in b)) b = { ...b, seen: j().seen }; const r = await fetch(`http://localhost:${o.server.address().port}/api/${url}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://localhost:${o.server.address().port}`, 'x-botmates': '1', 'x-botmates-key': o.key }, body: JSON.stringify(b) }), a = await r.json(); if (!r.ok) throw new Error(a.error || r.status); return a; };
  more.shop?.(o); await post('projects', { path: o.shop }); const p = o.known(), j = () => o.desk.journeys.view(p.id), wait = (what, f) => until(`${what}`, () => f(j())).catch(e => { throw new Error(`${e.message}; it is ${JSON.stringify(j())}`); });
  return { ...o, team, post, p, j, wait, begin: (more = {}) => post('journey/start', { projectId: p.id, text: 'Bookings for clinics', ...more }) };
}

test('an ordinary task has no phase: its reviews make no copy of the project for that, and nothing goes wrong in the log', async () => {
  const o = await place((t, dir) => { put(dir, 'src/a.js', 'export default 1;\n'); return { build: true, review: true, say: 'Done.' }; }), said = [], error = console.error; console.error = (...a) => said.push(a.join(' '));
  try {
    const J = o.desk.journeys, copies = J.desk.copies, checked = copies.checked, saw = J.saw; let copied = 0, reviews = 0; copies.checked = function (...a) { copied++; return checked.apply(this, a); };
    /* only what happens inside saw() counts: a task needs copies for other things too */
    J.saw = function (id, item) { const before = copied; saw.call(this, id, item); if (item.who === 'reviewer') { reviews++; assert.equal(this.marks.size, 0); assert.equal(copied, before, 'a copy for nothing'); } };
    const { id } = await o.post('task', { projectId: o.p.id, text: 'Change a word' }); await until('the review', () => reviews > 1 && o.store.chat(id).work.state !== 'running' && o.runner.status(id) === 'idle'); await new Promise(r => setTimeout(r, 200)); assert.deepEqual(said.filter(l => /after a review/.test(l)), []);
  } finally { console.error = error; await o.close(); }
});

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

test('what this computer cannot try holds nobody for ever: one more round, then it is finished and the owner reads what is left', async () => {
  const go = async (tests, alone) => { let n = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('Ground')); if (/^Look at the whole|Look at the whole product/m.test(t) && phase(t) === 2) { put(dir, 'src/last.js', ''); return GOOD; } put(dir, 'src/a.js', `${n}`); return { ...GOOD, test: tests[Math.min(n++, tests.length - 1)] }; });
    try { await o.begin({ alone }); if (!alone) { const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id, auto: true }); } const end = await o.wait('the end', j => (j.state === 'done' || j.why === 'open') && j); return { end, heard: o.team.heard.filter(t => /^This phase is not finished/.test(t)) }; } finally { await o.close(); } };
  const real = await go(['partly (two real phones)'], true), silent = await go(['partly'], true), owner = await go(['partly (two real phones)'], false);   /* one after the other: the offices of a test file share the folder of the copies */
  assert.equal(real.end.state, 'done'); assert.deepEqual(real.end.phases[0].untried, ['two real phones']); assert.equal(real.heard.length, 1); assert.match(real.heard[0], /in another way.*names in its last line which part and why/); assert.equal(real.end.phases[1].untried, undefined);
  assert.equal(silent.end.why, 'open', 'who names nothing is asked again'); assert.equal(owner.end.why, 'open', 'who wants to be asked is asked'); assert.equal(owner.heard.length, 2);
});

test('a phase that is not reviewed, not tested or not complete goes on, and after two tries the owner decides', async () => {
  let n = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('Ground')); put(dir, `src/try${++n}.js`, ''); return [{ ...GOOD, review: false }, { ...GOOD, test: 'no' }, { ...GOOD, say: 'PHASE: open: the sign-in fails' }, GOOD][n - 1] || GOOD; });
  try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id, auto: true }); const stuck = await o.wait('the question', j => j.why === 'open' && j);
    assert.equal(stuck.note, 'the sign-in fails'); assert.equal(o.has('src/try1.js'), false, 'nothing unfinished is added'); const nudges = o.team.heard.slice(2); assert.match(nudges[0], /Nobody has reviewed/); assert.match(nudges[1], /test could not be done/); assert.equal(nudges.length, 2);
    await o.post('journey/go', { id }); await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('src/try4.js'));
  } finally { await o.close(); }
});

test('what only the owner can start makes the plan wait at once, for the plan and for a step, and "Go on" continues the same task without using up a try', async () => {
  const WAIT = 'I cannot start it.\nPHASE: waits: the database of the project, `npm run db`'; let up = false; const o = await place((t, dir) => { if (!up) return { say: WAIT }; if (plans(t) || /runs now/.test(t) && !phase(t) && !fs.existsSync(path.join(dir, 'docs/product/phases.json'))) { put(dir, 'docs/product/phases.json', PLAN('Ground')); return { build: true }; } put(dir, 'src/a.js', ''); return GOOD; }, { shop: o => { const f = path.join(o.shop, 'package.json'); let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* none yet */ } fs.writeFileSync(f, JSON.stringify({ ...s, scripts: { ...s.scripts, db: 'node db.mjs' } })); put(o.shop, 'db.mjs', ''); } });
  try {
    await o.begin({ alone: true }); const held = await o.wait('the owner', j => j.why === 'waits' && j); assert.equal(held.note, 'the database of the project'); assert.equal(held.command, 'npm run db'); assert.equal(held.folder, o.store.project(o.p.id).path, 'a script of the project runs in the project'); assert.deepEqual([held.starts, held.since, held.copy], [[{ name: 'db', text: 'node db.mjs' }], 'unknown', false]);
    /* the page shows what is there now, not what was there when the team stopped */
    const pack = path.join(o.shop, 'package.json'), before = fs.readFileSync(pack, 'utf8'); fs.writeFileSync(pack, before.replace('"db":"node db.mjs"', '"db":"node other.js"')); assert.deepEqual([o.j().starts[0].text, o.j().since], ['node other.js', 'changed']); fs.writeFileSync(pack, before); await quiet(o); assert.equal(o.team.heard.length, 1, 'no round for nothing');
    /* pressed too early, more often than there are tries */
    for (let n = 2; n < 6; n++) { await o.post('journey/go', { id: held.id }); await until('the answer', () => o.team.heard.length === n); await o.wait('the owner again', j => j.why === 'waits'); await quiet(o); assert.match(o.team.heard.at(-1), /runs now: `npm run db`/); } assert.equal(o.desk.journeys.one(held.id).tries, undefined);
    const chat = o.j().chatId; up = true; const was = o.team.heard.length; await o.post('journey/go', { id: held.id }); await o.wait('the end', j => j.state === 'done'); assert.match(o.team.heard[was], /runs now/); assert.equal(o.desk.journeys.one(held.id).plan, chat, 'the same task'); assert.equal(o.j().command, undefined);
  } finally { await o.close(); }
});

test('a step waits too, with a command of its own copy, and what was built before the wait does not end it', async () => {
  let up = false; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('Ground')); if (!up) { put(dir, 'src/half.js', ''); return { say: 'PHASE: waits: the database, `docker compose up db`' }; } put(dir, 'src/a.js', ''); return GOOD; });
  try {
    await o.begin({ alone: true }); const held = await o.wait('the owner', j => j.why === 'waits' && j), work = o.store.chat(held.chatId).work; assert.equal(held.state, 'running'); assert.equal(held.folder, work.dir); assert.deepEqual([held.copy, held.since, held.starts], [true, 'unknown', []]); assert.equal(o.desk.journeys.one(held.id).phases[0].tries, undefined);
    await o.desk.add(held.chatId, (await o.desk.copies.checked(work.dir)).tree); await quiet(o); assert.equal(o.j().why, 'waits', 'a half that the owner added is not the whole step'); assert.equal(o.j().phases[0].done, false);
    up = true; await o.post('journey/go', { id: held.id }); await o.wait('the step', j => j.phases[0].done); assert.ok(o.has('src/a.js')); assert.equal(o.j().phases[0].chatId, held.chatId);
  } finally { await o.close(); }
});

test('what the command starts is shown as it is now, and whether it changed since the plan began', () => {
  const dir = temp('starts-'), copy = temp('starts-copy-'), pack = (scripts, at = dir) => put(at, 'package.json', JSON.stringify({ scripts })), of = (command = 'npm run db', at = dir) => startsOf(command, at, began, dir), since = (...a) => of(...a).since;
  const first = { predb: 'node scripts/ready', db: 'node scripts/db.mjs && npm run seed', seed: 'node seed.js', other: 'x' }; pack(first); put(dir, 'scripts/ready.js', '1'); put(dir, 'scripts/db.mjs', '1'); put(dir, 'seed.js', '1'); let began = scriptsNow(dir);
  assert.deepEqual(of(), { starts: [{ name: 'predb', text: first.predb }, { name: 'db', text: first.db }, { name: 'seed', text: first.seed }], files: ['scripts/ready.js', 'scripts/db.mjs', 'seed.js'], copy: false, since: 'unknown' }); for (const c of ['npm run-script db', 'pnpm db', 'yarn db', 'bun run db']) assert.equal(of(c).starts.length, 3, c);
  /* each piece counts: the script, one before it, one it calls, and the files they name */
  for (const s of ['predb', 'db', 'seed']) { pack({ ...first, [s]: `${first[s]} x` }); assert.equal(since(), 'changed', s); } pack({ ...first, postdb: 'x' }); assert.equal(since(), 'changed', 'a new one'); pack({ ...first, other: 'y' }); assert.equal(since(), 'unknown', 'it is not started'); pack(first);
  for (const f of ['scripts/ready.js', 'scripts/db.mjs', 'seed.js']) { put(dir, f, '2'); assert.equal(since(), 'changed', f); put(dir, f, '1'); } assert.equal(since(), 'unknown');
  fs.rmSync(path.join(dir, 'seed.js')); began = scriptsNow(dir); put(dir, 'seed.js', '1'); assert.equal(since(), 'changed', 'a file that was not there'); began = scriptsNow(dir);
  /* a change is seen in any form, and no difference proves nothing */ put(dir, 'seed.js', '2'); for (const c of ['npm  run  db -- y', 'X=1 npm run db | x', 'pnpm db; x']) assert.equal(since(c), 'changed', c); assert.deepEqual(of('npm run db --prefix x').starts, [], 'a script of another folder is not this one'); put(dir, 'seed.js', '1');
  put(dir, 'own.js', '1');
  for (const c of ['docker compose up db', 'cd x && npm run db', 'npm run db --prefix x', 'npm run nothing', 'node seed.js', 'npm run other && node own.js']) assert.equal(since(c), 'unknown', c); assert.equal(startsOf('npm run db', dir, undefined).since, 'unknown', 'a plan from before'); assert.deepEqual(of('node seed.js').files, ['seed.js']);
  if (process.platform !== 'win32') { fs.rmSync(path.join(dir, 'seed.js')); fs.symlinkSync('scripts/db.mjs', path.join(dir, 'seed.js')); began = scriptsNow(dir); assert.equal(since(), 'unknown', 'a link'); fs.rmSync(path.join(dir, 'seed.js')); put(dir, 'seed.js', '1'); assert.equal(since(), 'changed', 'it was a link'); began = scriptsNow(dir); fs.rmSync(path.join(dir, 'seed.js')); fs.symlinkSync('scripts/db.mjs', path.join(dir, 'seed.js')); assert.equal(since(), 'changed', 'now it is one'); fs.rmSync(path.join(dir, 'seed.js')); put(dir, 'seed.js', '1'); }
  put(dir, 'package.json', '{'); assert.equal(since(), 'unknown'); assert.equal(scriptsNow(dir), null); pack(first);
  /* in the copy of the team */
  pack(first, copy); for (const f of ['scripts/ready.js', 'scripts/db.mjs', 'seed.js']) put(copy, f, '1'); assert.deepEqual([since('npm run db', copy), of('npm run db', copy).copy], ['unknown', true]); put(copy, 'seed.js', '2'); assert.equal(since('npm run db', copy), 'changed'); put(copy, 'run.sh', 'x'); assert.equal(since('./run.sh', copy), 'changed', 'only the team has it');
  pack({ db: `a\u202eb\nc${'x'.repeat(700)}` }); const { text } = of().starts[0]; assert.ok(text.startsWith('a\\u{202e}b\\u{a}cx')); assert.match(text, / \u2026 \(\+\d+\)$/, 'what is left out is named');
});

test('a word of an agent that leads out of the folder is noted by its text, and no file is touched', () => {
  const dir = temp(), out = ['\\\\host\\share', '//host/share', '\\/host/share', '/\\host\\share', 'Q:\\host', 'q:host', '/host/x', '../host', 'a/../../host', path.join(path.dirname(dir), 'host')], line = `node a.js ${out.join(' ')} "\\\\host\\quoted" --x=//host/flag`; put(dir, 'a.js', '1');
  if (process.platform !== 'win32') { fs.symlinkSync('/host/share', path.join(dir, 'link')); }
  put(dir, 'package.json', JSON.stringify({ scripts: { db: `${line} link/host` } })); const real = {}, touched = [], inside = f => { const s = String(f); return !/host/.test(s.slice(dir.length)) && (s === dir || s.startsWith(dir + path.sep)); };
  for (const k of ['lstatSync', 'statSync', 'readFileSync', 'realpathSync', 'existsSync', 'openSync', 'readlinkSync', 'accessSync', 'readdirSync']) { real[k] = fs[k]; fs[k] = Object.assign((f, ...a) => { if (!inside(f)) { touched.push(`${k} ${f}`); throw new Error('touched'); } return real[k](f, ...a); }, real[k]); }
  let got, began; try { began = scriptsNow(dir); got = [startsOf('npm run db', dir, began, dir), startsOf(line, dir, began, dir), startsOf(line, dir, began, path.join(dir, 'other'))]; } finally { Object.assign(fs, real); }
  assert.deepEqual(touched, []); for (const w of [...out, '\\\\host\\quoted', '//host/flag']) assert.equal(began.files[w], null, w); assert.equal(Object.keys(began.files).filter(f => began.files[f]).join(), 'a.js'); for (const g of got) { assert.equal(g.since, 'unknown'); assert.ok(g.files.includes('//host/share')); assert.match(g.files.at(-1), /^\u2026 \(\+\d+\)$/, 'the rest is counted'); }
});

test('the line that waits: one command that can be shown whole, and only what was said last counts', () => {
  const user = { kind: 'user', text: 'x' }, say = text => ({ kind: 'text', text }), of = (...t) => waitsFor([user, ...t.map(say)]);
  assert.deepEqual(of('**PHASE: waits:** the database, `npm run db`'), { what: 'the database', command: 'npm run db' }); assert.deepEqual(of('PHASE: waits: Redis (`redis-server`).'), { what: 'Redis', command: 'redis-server' }); assert.equal(of(`PHASE: waits: x, \`${'a'.repeat(200)}\``).command.length, 200);
  for (const t of ['PHASE: waits: the database', 'PHASE: waits: a `x` or `y`', `PHASE: waits: x, \`${'a'.repeat(201)}\``, 'PHASE: waits: x, `npm run \u202edb`', 'PHASE: waits: x, `npm\u200b run db`', 'PHASE: waits: x, `npm\u00a0run db`', 'PHASE: waits: x, `a\tb`', 'PHASE: waits: x, ` `', 'PHASE: complete', 'All good']) assert.equal(of(t), null, t);
  assert.equal(of('PHASE: waits: x, `a`', 'PHASE: complete'), null); assert.equal(waitsFor([user, say('PHASE: waits: x, `a`'), user, { kind: 'tool', name: 'Edit', summary: 'Edit a.js', status: 'done' }, say('Done.')]), null, 'the team went on'); assert.equal(waitsFor([user, { ...say('PHASE: waits: x, `a`'), who: 'qa' }]), null, 'only the manager speaks for the team');
  assert.equal(of('PHASE: waits: x, `a`').command, waitsFor([user, say('PHASE: waits: x, `a`'), user, say('It is Postgres.')]).command, 'a question of the owner in between changes nothing');
  assert.match(missing([user, say('PHASE: waits: the database')], []), /one command of at most 200 signs/);
  /* asked for the last line, the team only has to say it: no tool is needed for that */
  const did = { kind: 'tool', name: 'Bash', summary: 'Look', status: 'done' }; assert.equal(missing([user, did, say('I wait for the review.'), user, say('PHASE: complete')], []), ''); assert.match(missing([user, did, say('PHASE: complete'), user, say('PHASE: open: no backup')], []), /no backup/);
  assert.match(missing([user, did, say('I wait for the review.'), user, say('It is Postgres.')], []), /does not say/); assert.match(missing([user, did, say('PHASE: open: no backup'), { kind: 'user', text: 'Explain the changes' }, say('PHASE: complete')], []), /no backup/, 'an explanation is no last word');
  for (const t of [planText('x'), planText('x', true), phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0), again('x')]) assert.ok(of(t.match(/PHASE: waits: [^`]*`[^`]+`/)[0]), 'what the team is told is what is read');
});

test('an expert that the plan names joins the team by itself, in the words of BotMates, and is there for the next step', async () => {
  const plan = (team, ...t) => JSON.stringify({ ...JSON.parse(PLAN(...t)), team }), BAD = ['queue-engineer', '../../evil', 'my-own-agent', { name: 'x' }, 'reviewer', 'QUEUE-ENGINEER'], mine = o => path.join(o.shop, '.claude/agents'); let there = [];
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', plan(BAD, 'Ground', 'Mail')); const n = phase(t); if (n === 1) { there = fs.readdirSync(path.join(dir, '.claude/agents')); fs.rmSync(path.join(mine(o), 'queue-engineer.md')); put(dir, 'docs/product/phases.json', plan(['queue-engineer', 'data-engineer'], 'Ground', 'Mail')); } put(dir, `src/p${n}.js`, `export default ${n};\n`); return GOOD; });
  try {
    await o.begin({ alone: true }); assert.match((await until('the request', () => o.team.heard[0])), /"team": the experts[^\n]*queue-engineer, [^\n]*They join with the plan/); assert.doesNotMatch(o.team.heard[0], /these names, or \[\]:[^\n]*[ ,]reviewer[,.]/, 'who is there is not offered');
    await o.wait('the end', j => j.state === 'done'); assert.ok(there.includes('queue-engineer.md'), 'the copy of the first step has it'); const now = fs.readdirSync(mine(o)); assert.ok(now.includes('data-engineer.md'), 'named by a step, for the next one'); assert.ok(!now.includes('queue-engineer.md'), 'taken out again: it does not come back'); assert.ok(!now.some(f => /evil|my-own/.test(f)));
    const text = fs.readFileSync(path.join(mine(o), 'data-engineer.md'), 'utf8'), r = ROLES.find(r => r.name === 'data-engineer'); assert.ok(text.includes(instructionsFor(r))); const asked = o.team.heard.filter(t => phase(t)); assert.match(asked[0], /lets it join after this one: [^\n]*data-engineer/); assert.doesNotMatch(asked[0], /after this one: [^\n]*queue-engineer/); assert.doesNotMatch(asked.at(-1), /lets it join/);
    assert.ok(o.store.data.chats.some(c => c.work?.notes?.some(n => n.text === 'Queue Engineer joined the team, because the plan needs this work.')));
  } finally { await o.close(); }
});
test('a plan that named nobody gets the experts that the words of a step ask for, before that step begins, and once', async () => {
  const there = {}, steps = [['Ground', 'People can sign in', ['It works']], ['Running it', 'The operator can deploy and roll back', ['A load test with 50 users passes', 'A backup is restored']], ['The phone app', 'Agents work in an app on iPhone and Android.', ['It opens']]], plan = more => JSON.stringify({ name: 'Shop', about: 'x', phases: steps.map(([title, goal, checks]) => ({ title, goal, checks })), ...more });
  const run = async (more, begin) => { const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', plan(more)); const n = phase(t); there[n] = fs.readdirSync(path.join(dir, '.claude/agents')).map(f => f.slice(0, -3)).filter(f => /^(devops|performance|mobile)-/.test(f)).sort(); if (n === 2) fs.rmSync(path.join(o.shop, '.claude/agents/devops-engineer.md'), { force: true }); put(dir, `src/p${n}.js`, `export default ${n};\n`); return GOOD; });
    try { await begin(o); await o.wait('the end', j => j.state === 'done'); return o.store.data.chats.flatMap(c => (c.work?.notes || []).filter(n => /joined the team/.test(n.text)).map(n => `${c.title}: ${n.text}`)); } finally { await o.close(); } }, alone = o => o.begin({ alone: true });
  const told = await run({}, alone); assert.deepEqual(there[1], []); assert.deepEqual(there[2], ['devops-engineer', 'performance-engineer'], 'in the copy of that very step'); assert.deepEqual(there[3], ['mobile-engineer', 'performance-engineer'], 'who was taken out does not come back'); assert.deepEqual(told.sort(), ['1. Ground: Security Reviewer joined the team, because the plan needs this work.', '2. Running it: DevOps Engineer, Performance Engineer joined the team, because the plan needs this work.', '3. The phone app: Mobile Engineer joined the team, because the plan needs this work.'].map(t => t.replace('DevOps', titled('devops-engineer').split(' ')[0])));
  await run({ team: ['queue-engineer'] }, alone); assert.deepEqual(there[3], [], 'a plan that named its experts is left as it is');
  await run({}, async o => { await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id, auto: true }); }); assert.deepEqual(there[3], [], 'who agreed to a team is asked, not surprised');
});
test('the owner reads which experts would join before the yes, and nobody joins without it', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', JSON.stringify({ ...JSON.parse(PLAN('Ground')), team: ['queue-engineer', 'ai-engineer'] })); return { hold: true }; }), file = n => fs.existsSync(path.join(o.shop, `.claude/agents/${n}.md`));
  try {
    o.store.project(o.p.id).noNeed = ['ai-engineer']; await o.begin(); const j = await o.wait('the plan', j => j.state === 'agree' && j); assert.deepEqual(j.joins, ['Queue Engineer'], 'not whom the owner does not need'); assert.equal(file('queue-engineer'), false);
    await o.post('journey/agree', { id: j.id, seen: j.seen }); assert.equal(file('queue-engineer'), true); assert.equal(file('ai-engineer'), false); await o.wait('the step', j => j.works); assert.deepEqual(o.j().joins, []);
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
    j.most = 5; o.store.chat(j.plan).used = { cost: 6, input: 1, output: 1 }; await o.post('journey/go', { id }); await o.wait('the limit', j => j.why === 'money'); assert.ok(o.has('.claude/settings.json')); /* a limit that is still too low changes nothing, a higher one lets it go on */ await o.post('journey/limit', { id, most: 5.5 }); assert.equal(o.j().why, 'money'); await o.post('journey/limit', { id, most: 7 }); await o.wait('phase 3', j => j.phases[2].done); assert.equal(o.j().most, 7);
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
  /* the same address three times: one wait and not three */
  const net = await place((t, dir) => plans(t) ? void put(dir, 'docs/product/phases.json', PLAN('One')) : (put(dir, `src/p${phase(t)}.js`, ''), { ...GOOD, ask: ['SandboxNetworkAccess', { host: 'a.example' }], times: 3 }), { journeyPatience: 2000 }); try { await net.begin({ alone: true }); await net.wait('the end', j => j.state === 'done'); assert.ok(net.team.answers.length >= 3); assert.ok(net.team.answers.every(a => a.behavior === 'deny' && /was not allowed/.test(a.message))); assert.equal(net.team.waits.filter(ms => ms > 1000).length, net.team.waits.length / 3, `${net.team.waits}`); } finally { await net.close(); }
  const x = await place(team, { journeyPatience: 100 }); try { await x.begin(); const { id } = await x.wait('the plan', j => j.state === 'agree' && j); await x.post('journey/agree', { id, auto: true }); await x.wait('the question', j => j.asks); await new Promise(r => setTimeout(r, 500)); assert.equal(x.j().asks, true, 'an owner who is there is waited for'); } finally { await x.close(); }
});

test('an address that was refused because nobody was there is refused at once when a program asks again, for ten minutes and in this chat only', () => {
  const at = (id, title, tool = 'SandboxNetworkAccess') => ({ id, title, tool }); let open = [at('1', 'Connect to a.example?'), at('2', 'Run x', 'Bash')]; const t = 1e12, c = { id: 'c', work: { state: 'ready' } }, runner = { requests: () => open, answer: () => {} }, j = new Journeys({ store: { data: { chats: [c], journeys: [{ id: 'j', alone: true, state: 'planning', plan: 'c' }] } }, desk: { tell: () => {} }, runner });
  try {
    assert.equal(j.again(c, open[0], t), '', 'the first one waits for the owner'); j.nobody(t); j.nobody(t + 60000); assert.match(j.again(c, at('3', 'Connect to a.example?'), t + 61000), /was not allowed/);
    assert.equal(j.again(c, at('4', 'Connect to b.example?'), t + 61000), ''); assert.equal(j.again({ id: 'd' }, at('5', 'Connect to a.example?'), t + 61000), ''); assert.equal(j.again(c, at('6', 'Run x', 'Bash'), t + 61000), '', 'a command may be another one'); assert.equal(j.again(c, at('7', 'Connect to a.example?'), t + 660001), '', 'then the owner is asked once more');
    assert.equal(typeof runner.unheard, 'function');
  } finally { j.close(); }
});

test('a permission waits one minute, a question three', () => {
  let open = [{ id: 'may' }, { id: 'which', question: true }]; const said = [], c = { id: 'c', work: { state: 'ready' } }, store = { data: { chats: [c], journeys: [{ id: 'j', alone: true, state: 'planning', plan: 'c' }] } }, j = new Journeys({ store, desk: { tell: () => {} }, runner: { requests: () => open, answer: (_, id) => { said.push(id); open = open.filter(r => r.id !== id); } } });
  try { for (const [s, want] of [[0, []], [59, []], [60, ['may']], [179, ['may']], [180, ['may', 'which']]]) { j.nobody(1e12 + s * 1000); assert.deepEqual(said, want, `after ${s} seconds`); } } finally { j.close(); }
});

test('only the look at the last change is missing: only that is asked for, and a look that began too early does not count', () => {
  const did = (who, more) => ({ kind: 'tool', name: 'Agent', who, status: 'done', result: /review/.test(who) ? 'APPROVED' : 'PASS\nTESTED: yes', ...more }), end = { kind: 'text', text: 'PHASE: complete' }, all = (r, q) => missing([{ kind: 'user', text: 'Build' }, did('backend'), did('frontend'), did('reviewer', r), did('qa', q), end], TEAM);
  assert.equal(all(), ''); assert.match(all({ early: true }), /reviewed the last change/); assert.match(all({}, { early: true }), /tested the last change/); assert.match(all({ early: true, result: 'CHANGES NEEDED' }), /reviewed/);
  for (const why of [all({ early: true }), all({}, { early: true }), all({ result: 'Fine.' }), 'These files were changed after the review: src/a.js.']) { assert.match(again(why), /what changed last, and what it touches/, why); assert.doesNotMatch(again(why), /every point of the phase/); }
  for (const why of ['mail is missing', 'Only a part of it was tested.', all({ result: 'CHANGES NEEDED' })]) assert.match(again(why), /every point of the phase again/, why); for (const why of ['mail', all({ early: true })]) assert.match(again(why), /"PHASE: complete" or "PHASE: open: "/);
});

test('when two testers divide the last round, each of them must have tested and said yes', () => {
  const at = (who, id, job, result, more) => ({ kind: 'tool', name: 'Agent', id, agentId: id, who, job, part: partOf(job), status: 'done', result, ...more }), yes = 'PASS\nTESTED: yes', all = (...tests) => missing([{ kind: 'user', text: 'Build' }, at('frontend', 'f', '[Orders] screens', ''), at('reviewer', 'r', '', 'APPROVED'), ...tests, { kind: 'text', text: 'PHASE: complete' }], TEAM), two = (first, second, more) => [at('qa', 'a', '[Orders] test', first, more), at('qa', 'b', '[Stock] test', second, { beside: ['a'] })];
  assert.equal(all(...two(yes, yes)), ''); assert.match(all(...two('PASS\nTESTED: no', yes)), /could not be done/); assert.match(all(...two('Fine\nTESTED: yes', yes)), /qa \(Orders\) has no verdict/); assert.match(all(...two('FAIL\nTESTED: yes', yes)), /qa \(Orders\) still says/);
  const cut = all(...two('', yes, { status: 'failed' })); assert.match(cut, /^qa \(Orders\) was stopped/); assert.match(again(cut), /what changed last/); assert.equal(all(...two('', yes, { status: 'failed' }), at('qa', 'c', '[Orders] test', yes)), ''); assert.equal(all(...two('', yes, { status: 'failed' }), at('qa', 'c', 'Everything', yes)), '');
  assert.match(all(...two('', yes, { status: 'failed' }), at('qa', 'b', 'Continue with a new message', yes)), /was stopped/, 'the other one looked again, and not at this part'); assert.equal(all(...two('PASS\nTESTED: partly', yes), at('qa', 'a', 'Continue with a new message', yes)), '');
  /* one after the other is not two at once: the later one speaks for the role, as before */
  assert.equal(all(at('qa', 'a', '', 'PASS\nTESTED: partly'), at('qa', 'b', '', yes)), ''); assert.equal(all(at('qa', 'a', '', '', { status: 'failed', agentId: undefined }), at('qa', 'b', '', yes)), '', 'one that never began');
  /* a no is over when that module was built and tested again, not when the other one was */
  const fixed = (...t) => all(...two('FAIL\nTESTED: yes', yes), at('frontend', 'f2', '[Orders] repair', ''), at('reviewer', 'r2', '', 'APPROVED'), ...t); assert.match(fixed(at('qa', 'c', '[Stock] again', yes)), /^Nobody has tested the last change of Orders\. The last report of qa \(Orders\) still says/); assert.equal(fixed(at('qa', 'c', '[Orders] again', yes)), ''); assert.equal(fixed(at('qa', 'c', 'Everything once more', yes)), '');
});

test('after a start, a step that was cut off while it was added is put right first, and then added again', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, `src/p${phase(t)}.js`, ''); return GOOD; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); await quiet(o);
    const j = o.store.data.journeys[0], add = o.desk.add.bind(o.desk); let adds = 0, mended; o.desk.add = (...x) => { adds++; return add(...x); }; j.auto = true; o.desk.mending = new Promise(r => { mended = r; }); const woke = o.desk.journeys.wake(); await new Promise(r => setTimeout(r, 200)); assert.equal(adds, 0, 'nothing before it is put right'); assert.equal(o.has('src/p1.js'), false); mended(); await woke; await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('src/p1.js'));
  } finally { await o.close(); }
});

test('what a command changes after the review is reviewed again; tests and words are not', async () => {
  let n = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); n++; put(dir, `src/a${n}.js`, `${n}`); return { ...GOOD, late: n === 1 ? () => put(dir, 'src/a1.js', 'other') : n === 2 ? () => { put(dir, 'tests/a.js', 'x'); put(dir, 'docs/product/PROGRESS.md', 'x'); } : null }; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); assert.equal(o.team.heard.length, 3); assert.match(o.team.heard[2], /changed after the review: src\/a1\.js/);
  } finally { await o.close(); }
});

test('a review counts only for files that stood still, a yes only for files that were shown, and without a reviewer the owner looks', async () => {
  let n = 0, o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); n++; put(dir, `src/a${n}.js`, `${n}`); return { ...GOOD, during: n === 1 ? () => put(dir, 'src/a1.js', 'other') : null }; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); assert.equal(o.team.heard.length, 3); assert.match(o.team.heard[2], /changed while the review ran, so it does not count: src\/a1\.js/);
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
    if (process.platform !== 'win32') { fs.symlinkSync('{}', path.join(dir, 'package.json')); const l = await o.desk.copies.checked(dir); assert.equal(await l.read('package.json'), ''); const h = await hooks(l.files, l.read, o.shop, l.packages); assert.ok(h.includes('package.json')); assert.equal(h.length, l.files.length, 'what cannot be read is not guessed'); }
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
  assert.match(missing([ask, did('frontend'), said('reviewer', 'APPROVED\nCHANGES NEEDED server/a.js: a hole'), qa, end], TEAM), /reviewer still says/, 'a no with a file behind it is a no');
  for (const t of ['CHANGES NEEDED before the change goes in', 'FAIL without the fix: the sign-in is open']) assert.match(missing([ask, did('frontend'), said('reviewer', t), qa, end], TEAM), /still says/, t);
  assert.match(missing([ask, did('frontend'), { ...said('reviewer', 'I saw something odd.'), agentId: 'a', id: 'a' }, { ...said('reviewer', 'APPROVED'), agentId: 'b', beside: ['a'] }, qa, end], TEAM), /reviewer has no verdict/, 'the yes of one does not hide the other');
  for (const t of ['**Final verdict:** APPROVED', 'Verdict: **APPROVED**', '## APPROVED', 'reviewer: APPROVED']) assert.equal(missing([ask, did('frontend'), said('reviewer', t), qa, end], TEAM), '', t);
  assert.match(missing([ask, did('frontend'), did('reviewer'), said('qa', 'FAIL\nTypes: PASS\nPASS tests/a.test.js\nTESTED: yes'), end], TEAM), /qa still says/, 'one part that passes is not the verdict');
  assert.equal(missing([...all, end, user, say('It keeps the data for a year.')], TEAM), '', 'an answer changes nothing'); assert.match(missing([...all, say('PHASE: complete except the sign-in')], TEAM), /except the sign-in/);
  { const again = r => missing([ask, did('frontend'), did('reviewer'), { ...said('qa', 'FAIL\nTESTED: yes'), agentId: 'q', id: 'q1' }, did('frontend'), did('reviewer'), { ...said('qa', r), agentId: 'q', id: 'q2' }, end], TEAM); assert.equal(again('PASS\nTESTED: partly'), 'Only a part of it was tested.', 'it does not say that QA still says no'); assert.match(again('TESTED: partly'), /still says/); assert.equal(again('PASS\nTESTED: yes'), ''); }
  assert.match(missing([ask, did('frontend'), did('reviewer'), did('qa', 'done', 'TESTED: partly'), end], TEAM), /part/); assert.match(missing([ask, did('frontend'), did('reviewer'), did('qa', 'done', 'FAIL: it breaks\nTESTED: yes'), end], TEAM), /qa still says/);
  assert.match(missing([...all, { kind: 'tool', name: 'Edit', summary: 'Edit a.js', status: 'done' }, end], TEAM), /reviewed/); assert.equal(missing([...all, { kind: 'tool', name: 'Edit', summary: 'Edit PROGRESS.md', status: 'done' }, end], TEAM), '');
  assert.match(missing([ask, qa, end], TEAM, [{ file: 'src/a.js' }]), /reviewed/, 'files changed, whoever did it'); assert.equal(missing([ask, qa, end], TEAM, [{ file: 'docs/a.txt' }]), '');
  assert.equal(steers(['AGENTS.override.md', '.agents/x', '.github/actions/a.yml', '.gitlab-ci.yml', '.envrc', '.npmrc', '.devcontainer/devcontainer.json', 'lefthook.yml', 'docs/CLAUDE.md', 'binding.gyp', '.yarn/releases/a.cjs', '.pnp.cjs', 'app/.anything', 'mise.toml', 'bunfig.toml', 'web/.prettierrc']).length, 16); assert.equal(steers(['src/agents.md.js', 'src/github/a.js', '.gitignore', '.env.example', 'docs/product/PLAN.md']).length, 0);
  const b = temp(); try {
    const h = async t => (await hooks([{ file: 'package.json' }], async () => t, b)).length; put(b, 'package.json', '{"scripts":{"test":"y"}}'); assert.equal(await h('{"scripts":{"test":"x","postinstall":"node a.js"}}'), 1); assert.equal(await h('{"scripts":{"test":"x"}}'), 0); assert.equal(await h('\uFEFF{"scripts":{"install":"x"}}'), 1); assert.equal(await h('{ broken'), 1); assert.equal(await h('null'), 0); assert.equal(await h(null), 0); assert.equal(await h('other/package.json'), 1, 'a link is only the name of its goal');
    const P = scripts => JSON.stringify({ scripts }), hooked = (scripts, changed, more = {}) => { put(b, 'package.json', P(scripts)); const all = { 'package.json': P(scripts), ...more }; return hooks(changed, async f => all[f] ?? null, b, Object.keys(more)); };
    for (const c of ['node scripts/setup.js', 'npm run build', 'make', 'husky', 'tsc']) assert.deepEqual(await hooked({ prepare: c }, ['src/a.js', 'data.md']), ['src/a.js', 'data.md'], `what it reaches is not guessed: ${c}`);
    assert.deepEqual(await hooked({ build: 'node a.js', test: 'x' }, ['src/a.js', 'package.json']), []);
    assert.deepEqual(await hooked({}, ['lib/a.js'], { 'apps/x/package.json': P({ postinstall: 'node ../../lib/a.js' }) }), ['lib/a.js'], 'a package elsewhere'); assert.deepEqual(await hooked({}, ['lib/a.js'], { 'apps/x/package.json': '' }), ['lib/a.js'], 'one that cannot be read');
  } finally { fs.rmSync(b, { recursive: true, force: true }); }
  assert.deepEqual(steers(['.claude/agents/a.md', 'src/a.js', 'app/CLAUDE.md', '.github/workflows/x.yml', 'docs/claude.txt'].map(file => ({ file }))), ['.claude/agents/a.md', 'app/CLAUDE.md', '.github/workflows/x.yml']);
  assert.ok(fs.existsSync(planText('x').match(/Read (\S+whole-product\.md)/)[1])); assert.match(phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0), /PHASE: complete/);
  /* one missing program stops only the part that needs it, and the owner hears of it with the plan */
  assert.match(phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0), /that part alone waits: build and test everything else first/); assert.match(planText('x'), /which programs of the whole plan this computer lacks/);
  /* the whole product is looked at side by side in every third step and in the last one */
  const four = { name: 'A', text: 'b', phases: [1, 2, 3, 4].map(k => ({ title: `S${k}`, goal: 'g', checks: ['c'], last: k === 4 })) }; for (const [n, yes] of [[0, false], [1, false], [2, true], [3, true]]) { const f = phaseText(four, n).match(/second part of (\S+new-look\.md)/)?.[1]; assert.equal(!!f, yes, `step ${n + 1}`); assert.match(phaseText(four, n), n === 3 ? /speed with a lot of data is run once more too/ : /speed with a lot of data is one of them only when this phase changed the data structure, a query/); if (f) assert.ok(fs.existsSync(f)); }
});

const DONE = 'PHASE: complete', building = (dir, f) => ['frontend', () => put(dir, f, crypto.randomUUID())];
test('the no of one reviewer is not covered by the yes of another who looked at the same time', async () => {
  const o = await place((t, dir) => plans(t) ? void put(dir, 'docs/product/phases.json', PLAN('One')) : { groups: [[building(dir, 'src/a.js')], [['reviewer', null, 'Anyone can read all patients.\nCHANGES NEEDED'], ['reviewer', null, 'The styles are fine.\nAPPROVED'], ['qa']]], say: DONE });
  try { await o.begin({ alone: true }); const j = await o.wait('the stop', j => (j.why || j.phases[0]?.done) && j); assert.equal(j.why, 'open'); assert.match(j.note, /reviewer still says/); assert.equal(o.has('src/a.js'), false); } finally { await o.close(); }
  const did = (who, result, agentId) => ({ kind: 'tool', name: 'Agent', who, status: 'done', result, agentId }), ask = { kind: 'user', text: 'x' }, end = { kind: 'text', text: DONE }, qa = did('qa', 'PASS\nTESTED: yes', 'q'), no = did('reviewer', 'CHANGES NEEDED', 'r1'), yes = id => did('reviewer', 'APPROVED', id), built = did('frontend', 'x', 'f');
  assert.match(missing([ask, built, no, yes('r2'), qa, end], TEAM), /still says/); assert.equal(missing([ask, built, no, yes('r1'), qa, end], TEAM), '', 'the same one looked again'); assert.equal(missing([ask, built, no, built, yes('r2'), qa, end], TEAM), '', 'built again, and looked at again');
  /* the same after a restart, from the saved chat: who was woken by a message has worked and looked */
  const use = (id, name, input) => ({ type: 'assistant', uuid: id, message: { content: [{ type: 'tool_use', id, name, input }] } }), got = (id, content) => ({ type: 'user', uuid: `${id}r`, message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } }), over = (id, result) => ({ type: 'user', uuid: `${id}n`, message: { content: `<task-notification><tool-use-id>${id}</tool-use-id><status>completed</status><result>${result}</result></task-notification>` } });
  const items = toItems([{ type: 'user', uuid: 'u', message: { content: 'Build' } }, use('a', 'Agent', { subagent_type: 'frontend' }), got('a', 'ok\nagentId: f1'), use('b', 'Agent', { subagent_type: 'reviewer' }), got('b', 'CHANGES NEEDED\nagentId: r1'), use('c', 'SendMessage', { to: 'f1' }), got('c', '{"success":true,"resumedAgentId":"f1"}'), over('c', 'Repaired'), use('d', 'SendMessage', { to: 'r1' }), got('d', '{"success":true,"resumedAgentId":"r1"}'), over('d', 'APPROVED'), use('e', 'Agent', { subagent_type: 'qa' }), got('e', 'PASS\nTESTED: yes\nagentId: q1'), { type: 'assistant', uuid: 'z', message: { content: [{ type: 'text', text: DONE }] } }]);
  assert.deepEqual(items.filter(i => i.who).map(i => [i.who, i.result]), [['frontend', 'ok'], ['reviewer', 'CHANGES NEEDED'], ['frontend', 'Repaired'], ['reviewer', 'APPROVED'], ['qa', 'PASS\nTESTED: yes']]); assert.equal(missing(items, TEAM), '');
});

test('the list of an earlier plan is no answer to a new request', async () => {
  let second = false; const o = await place((t, dir) => { if (plans(t)) return second ? { say: 'Who are the customers?' } : void put(dir, 'docs/product/phases.json', PLAN('One')); const id = t.match(/"request": "(\w+)"/)?.[1]; if (id) return void put(dir, 'docs/product/phases.json', JSON.stringify({ ...JSON.parse(PLAN('Payments')), request: id })); put(dir, `src/p${phase(t)}.js`, t.slice(0, 20)); return GOOD; });
  try {
    await o.begin({ alone: true }); await o.wait('the end', j => j.state === 'done'); second = true; o.team.heard.length = 0; await o.begin({ text: 'Now payments' }); const j = await o.wait('the new plan', j => j.state === 'agree' && j); assert.deepEqual(j.phases.map(p => p.title), ['Payments']); assert.match(o.team.heard[1], /still the one from before this request/); assert.ok(!o.team.heard.some(t => phase(t)));
    /* added by the owner on its own task: its copy has nothing new, and it is still the plan */
    await o.desk.add(j.chatId); await new Promise(r => setTimeout(r, 400)); assert.equal(o.j().state, 'agree'); await o.post('journey/agree', { id: j.id }); assert.equal(o.j().state, 'running');
  } finally { await o.close(); }
});

test('what changes while the review runs is named; what a test run leaves behind, and tests, change nothing', async () => {
  const run = async (f, more) => { const o = await place((t, dir) => plans(t) ? void put(dir, 'docs/product/phases.json', PLAN('One')) : { groups: [[building(dir, 'src/a.go')], [['qa', () => { for (const x of f) put(dir, x, crypto.randomUUID()); }], ['reviewer']]], say: DONE }, more); try { await o.begin({ alone: true }); return await o.wait('the end of the step', j => (j.why || j.phases[0]?.done) && j); } finally { await o.close(); } };
  const j = await run(['src/b.go', 'src/coverage/rules.json', 'coverage/tool.js']); assert.equal(j.why, 'open'); assert.match(j.note, /changed while the review ran.*coverage\/tool\.js, src\/b\.go, src\/coverage\/rules\.json/);
  const ok = await run(['data/dev.sqlite', 'data/dev.sqlite-wal', 'coverage/lcov.info', 'coverage/lcov-report/sorter.js', 'test-results/.last-run.json', 'playwright-report/index.html', 'src/a_test.go', 'test_login.py', 'src/__snapshots__/a.snap']); assert.equal(ok.phases[0].done, true, JSON.stringify(ok));
  const own = await run(['data/shop.db'], { shop: o => put(o.shop, 'data/shop.db', 'x') }); assert.equal(own.why, 'open', 'a database of the project itself is a change'); assert.match(own.note, /data\/shop\.db/);
});

test('a reviewer reads nothing before the state at the start is taken; when that takes too long, the review does not count and is asked for again', async () => {
  let n = 0, free, log = []; const step = (options, who, signal) => options.hooks.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: `${n}` }, agent_id: 'r1', agent_type: who, tool_use_id: crypto.randomUUID(), cwd: '/' }, 'x', { signal: signal || new AbortController().signal });
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); n++; put(dir, `src/a${n}.js`, `${n}`); return { ...GOOD, first: async options => {
    const J = o.desk.journeys, m = [...J.marks.values()].at(-1);
    if (n === 1) { let read = false; const was = await m.from; m.ready = false; J.hold = Date.now() - m.at + 600; m.from = new Promise(r => { free = r; }).then(() => was); const p = step(options, 'reviewer').then(() => { read = true; }); await step(options, 'qa'); const stop = new AbortController(), cut = step(options, 'reviewer', stop.signal); await new Promise(r => setTimeout(r, 100)); assert.equal(read, false, 'it waits'); stop.abort(); await cut; log.push('a stop ends the wait'); assert.ok(!m.late);
      await p; assert.equal(m.late, true); log.push('late'); free(); }   /* it takes too long */
    else { J.hold = 30000; await step(options, 'reviewer'); assert.equal(m.ready, true); const t = performance.now(); for (let i = 0; i < 100; i++) await J.still(m.chatId, 'reviewer'); log.push('ready'); assert.ok(performance.now() - t < 100, 'no cost when it is there'); }
  } }; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); await o.wait('the owner', j => j.why === 'add'); assert.deepEqual(log, ['a stop ends the wait', 'late', 'ready']); assert.equal(o.team.heard.length, 3); assert.match(o.team.heard[2], /could not be taken in time, so that review does not count/);
  } finally { await o.close(); }
});

test('a verdict is free in its form and strict in its meaning', () => {
  const did = (who, result) => ({ kind: 'tool', name: 'Agent', who, status: 'done', result }), check = (review, qa = 'PASS\nTESTED: yes') => missing([{ kind: 'user', text: 'x' }, did('frontend', ''), did('reviewer', review), did('qa', qa), { kind: 'text', text: DONE }], TEAM);
  for (const t of ['PASS 14/14 checks', 'PASS\n\nPASS: 14\nFAIL: 0', 'PASS\nFAIL without the fix, as expected', 'PASS\nBefore: FAIL', '\u2705 PASS', 'Pass.', 'Result: pass']) assert.equal(check('APPROVED', `${t}\nTESTED: yes`), '', t);
  for (const t of ['APPROVED\n\nCHANGES NEEDED: none', '\u2705 APPROVED', 'Verdict \u2014 APPROVED', 'Verdict: approved', 'Approved', '**Approved.**']) assert.equal(check(t), '', t);
  for (const t of ['PASS 13/14 checks', 'PASS 3/14', 'PASS 14/14/a.js', 'Types \u2014 PASS', 'PASS: 0', '    pass', '\u274C PASS']) assert.match(check('APPROVED', `${t}\nTESTED: yes`), /qa has no verdict/, t);
  for (const t of ['PASS\nFAIL: 2', 'PASS\nFAIL: 0 of 3 work', 'PASS\nFAIL before the fix and after it', 'PASS\nFAIL tests/a.test.js', 'PASS\nSign-in: FAIL']) assert.match(check('APPROVED', `${t}\nTESTED: yes`), /qa still says/, t);
  for (const t of ['NOT APPROVED', 'Verdict: NOT APPROVED', 'APPROVED: no', 'not approved', 'Styles: approved']) assert.match(check(t), /reviewer has no verdict/, t); for (const t of ['APPROVED\nCHANGES NEEDED: no test for the sign-in', 'Changes needed.']) assert.match(check(t), /reviewer still says/, t);
  const long = toItems([{ type: 'assistant', uuid: 'a', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'reviewer' } }] } }, { type: 'user', uuid: 'b', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: `${'One finding.\n'.repeat(2000)}CHANGES NEEDED` }] } }])[0].result; assert.ok(long.length <= 12010); assert.match(check(long), /reviewer still says/, 'a long report keeps its end');
});

test('who only writes the papers after the review does not undo it', () => {
  const did = (who, result) => ({ kind: 'tool', name: 'Agent', who, status: 'done', result }), all = who => missing([{ kind: 'user', text: 'x' }, did('frontend', ''), did('reviewer', 'APPROVED'), did('qa', 'PASS\nTESTED: yes'), did(who, ''), { kind: 'text', text: DONE }], TEAM);
  assert.equal(all('tech-writer'), ''); assert.match(all('software-engineer'), /reviewed/); assert.match(all('query-writer'), /reviewed/);
});

test('a limit in dollars is called a limit, Codex and "Plan only" do not begin what cannot end, and a step in line does not begin after the end', async () => {
  const o = await place((t, dir) => plans(t) ? void put(dir, 'docs/product/phases.json', PLAN('One')) : { hold: true }); try {
    await assert.rejects(o.begin({ model: 'codex' }), /Codex works alone/); o.store.data.usual = 'codex'; await assert.rejects(o.begin(), /Codex works alone/); delete o.store.data.usual;
    await o.begin({ mode: 'plan' }); assert.equal(o.store.data.journeys[0].mode, 'default'); const { id, chatId } = await o.wait('the plan', j => j.state === 'agree' && j); assert.equal(o.store.chat(chatId).mode, 'default');
    await o.post('journey/agree', { id }); const c = o.store.chat((await o.wait('work', j => j.works && j)).chatId); c.interrupted = 'budget'; o.runner.stop(c.id, 'This task reached its limit.').finally(() => { c.interrupted = 'budget'; }); await o.wait('the limit', j => j.why === 'budget'); assert.equal(c.circle, true, 'it was BotMates that stopped it');
    const at = o.desk.atOnce; o.desk.atOnce = 0; await o.post('task/remove', { id: c.id }); await o.wait('the gap', j => j.why === 'gone'); await o.post('journey/go', { id }); const line = (await o.wait('the line', j => j.rest === 'line' && j)).chatId, n = o.team.heard.length; await o.post('journey/end', { id }); o.desk.atOnce = at; o.desk.next(); await new Promise(r => setTimeout(r, 500)); assert.equal(o.team.heard.length, n); assert.equal(o.store.chat(line).work.state, 'removed');
  } finally { await o.close(); }
});

test('the owner puts the steps into another order, also the one that was begun, and nothing done is lost', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One', 'Phone', 'Three')); const p = phase(t) || 9; put(dir, `src/${p}-${o?.team.heard.length || 0}.js`, 'export default 1;\n'); return /^Phone/m.test(t) && !/PHASE: waits: x/.test(t) ? { build: true, say: 'PHASE: waits: x, `npm run x`' } : GOOD; });
  try {
    await o.begin({ alone: true }); const at = await o.wait('the second step waits', j => j.why === 'waits' && j), list = at.phases.map((x, i) => ({ at: i, title: x.title })).filter(x => !at.phases[x.at].done); assert.deepEqual(list.map(x => x.title), ['Phone', 'Three', 'The whole product, with fresh eyes']);
    const say = async l => o.post('journey/order', { id: at.id, steps: l }).then(() => '', e => e.message); for (const l of [undefined, [], list.slice(1), [...list, { at: 0, title: 'One' }], [list[0], list[0], list[1]], [{ at: 1, title: 'Three' }, list[1], list[2]], [{ at: 0, title: 'One' }, list[1], list[2]], ['x', null, 3]]) assert.match(await say(l), /steps have changed/, JSON.stringify(l)); assert.equal(o.j().phases[1].title, 'Phone');
    const began = at.chatId; assert.equal(await say([list[1], list[2], list[0]]), ''); assert.deepEqual(o.j().phases.map(x => x.title), ['One', 'Three', 'The whole product, with fresh eyes', 'Phone']); assert.equal(o.j().phases[0].done, true); assert.notEqual(o.j().why, 'waits');
    const again = await o.wait('the phone is last and begins anew', j => j.why === 'waits' && j); assert.deepEqual(again.phases.map(x => x.done), [true, true, true, false]); assert.notEqual(again.chatId, began); const old = o.store.data.chats.find(c => c.id === began); assert.ok(old && old.work.state !== 'removed', 'the task of the first try stays'); assert.ok(o.desk.journeys.spent(o.desk.journeys.of(o.p.id)) >= 0);
  } finally { await o.close(); }
});
test('a part that the owner adds from a stopped step does not finish the step', async () => {
  let hold = true; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); if (hold) { put(dir, 'src/half.js', 'x'); return { hold: true }; } put(dir, 'src/rest.js', 'x'); return GOOD; }); try {
    await o.begin(); const { id } = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id }); const { chatId } = await o.wait('work', j => j.works && j); await new Promise(r => setTimeout(r, 300)); await o.post('stop', { chatId }); await o.wait('the stop', j => j.why === 'stopped');
    await o.post('task/add', { id: chatId, seen: (await o.desk.look(chatId)).tree }); await new Promise(r => setTimeout(r, 600)); assert.ok(o.has('src/half.js')); assert.equal(o.j().phases[0].done, false); assert.equal(o.j().why, 'stopped'); hold = false; await o.post('journey/go', { id }); await o.wait('the rest', j => j.why === 'add'); await o.post('task/add', { id: chatId, seen: (await o.desk.look(chatId)).tree }); await o.wait('the end of it', j => j.phases[0].done); assert.ok(o.has('src/rest.js'));
  } finally { await o.close(); }
});

test('a script that npm starts by itself has a reason of its own, and is said before the start', async () => {
  const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('One')); put(dir, 'src/a.js', 'x'); return GOOD; }, { shop: o => put(o.shop, 'package.json', '{"scripts":{"prepare":"husky","test":"x"}}') }); try {
    assert.equal(scriptsIn(o.shop), 'package.json (prepare)'); await o.begin({ alone: true }); const j = await o.wait('the owner', j => j.phases.length && j.why && j); assert.equal(j.why, 'script'); assert.equal(j.note, 'package.json (prepare)'); assert.equal(o.has('src/a.js'), false); await assert.rejects(o.post('journey/go', { id: j.id, seen: '' }), /changed since you looked/); await o.post('journey/go', { id: j.id }); await o.wait('phase 1', j => j.phases[0].done); assert.ok(o.has('src/a.js'));
  } finally { await o.close(); }
  const dir = temp(); try { put(dir, 'apps/web/package.json', '{"scripts":{"postinstall":"x"}}'); put(dir, 'node_modules/a/package.json', '{"scripts":{"postinstall":"x"}}'); put(dir, 'b/package.json', '{ broken'); assert.equal(scriptsIn(dir), 'apps/web/package.json (postinstall), b/package.json (cannot be read)'); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('what the planner left lying is taken out again by the team, without the owner', async () => {
  const o = await place((t, dir) => { if (plans(t)) { put(dir, 'coverage/lcov.info', 'x'); return void put(dir, 'docs/product/phases.json', PLAN('One')); } if (/do not belong to a plan: coverage\/lcov\.info/.test(t)) return void fs.rmSync(path.join(dir, 'coverage'), { recursive: true }); put(dir, 'src/a.js', 'x'); return GOOD; });
  try { await o.begin({ alone: true }); await o.wait('phase 1', j => j.phases[0]?.done); assert.equal(o.has('coverage'), false); } finally { await o.close(); }
  let n = 0; const x = await place((t, dir) => { n++; put(dir, 'src/a.js', 'x'); put(dir, 'docs/product/phases.json', PLAN('One')); }); try { await x.begin({ alone: true }); const j = await x.wait('the owner', j => j.why && j); assert.equal(j.why, 'open'); assert.equal(n, 3, 'not for ever'); } finally { await x.close(); }
});

test('a long request reaches every phase whole, and a plan that leaves a part of it out goes back to the team', async () => {
  const long = `Bookings for clinics\n\n${Array.from({ length: 900 }, (_, i) => `- rule ${i + 1} of the owner`).join('\n')}\nThe last wish: a receipt as a PDF`; assert.ok(long.length > 20000);
  const plan = (covers, more = {}) => JSON.stringify({ name: 'Clinic', asked: ['Bookings', 'Receipt as a PDF', 'A list of doctors'], there: [3], phases: [{ title: 'Ground', goal: 'g', checks: ['c'], covers }], ...more });
  const tries = [PLAN('Ground'), plan([1, 9, 'x']), plan([2, 1, 1])], back = []; let n = 0;
  const o = await place((t, dir) => { if (plans(t) || t.startsWith('The plan cannot be used yet')) { if (n) back.push(t); return void put(dir, 'docs/product/phases.json', tries[n++]); } put(dir, `src/p${phase(t)}.js`, 'export default 1;\n'); return GOOD; });
  try {
    await o.begin({ text: long }); const j = await o.wait('the plan', j => j.state === 'agree' && j); assert.equal(back.length, 2); assert.match(back[0], /does not list what the owner asked for/); assert.match(back[1], /No phase covers what the owner asked for here: 2\. Receipt as a PDF\./);
    assert.deepEqual(j.asked, [{ text: 'Bookings', steps: [1] }, { text: 'Receipt as a PDF', steps: [1] }, { text: 'A list of doctors', steps: [] }]);
    await o.post('journey/agree', { id: j.id, auto: true }); await o.wait('the end', j => j.state === 'done'); const told = o.team.heard.filter(t => phase(t)); assert.equal(told.length, 2);
    for (const t of told) assert.ok(t.includes(long), 'the whole request, with its lines'); assert.match(told[0], /this phase answers for these[^\n]*\n- 1\. Bookings\n- 2\. Receipt as a PDF\n(?!- 3)/); assert.match(told[1], /Everything the owner asked for[^\n]*\n- 1\. Bookings\n- 2\. Receipt as a PDF\n- 3\. A list of doctors\n/);
  } finally { await o.close(); }
});

test('a phase is not complete while the last run of its tests failed, whatever the team says', async () => {
  let tried = 0; const o = await place((t, dir) => { if (plans(t)) return void put(dir, 'docs/product/phases.json', PLAN('Ground')); put(dir, `src/p${tried}.js`, 'export default 1;\n'); const c = o.store.data.chats.find(c => c.work?.dir === dir); tried++; c.work.proof = [{ key: ' npm test', command: 'npm test', ok: tried !== 1, at: 1 }]; return GOOD; });
  try {
    await o.begin(); const j = await o.wait('the plan', j => j.state === 'agree' && j); await o.post('journey/agree', { id: j.id, auto: true }); await o.wait('the end', j => j.state === 'done');
    assert.equal(o.team.heard.filter(t => /^This phase is not finished yet: BotMates saw that the last run of "npm test" failed\./.test(t)).length, 1);
  } finally { await o.close(); }
});
