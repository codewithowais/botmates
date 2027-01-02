/* A whole product in phases (server/journey.js): with the real server, the real copies of the project and a stand-in team. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { again, missing, phaseText, planText, scriptsNow, startsOf, waitsFor } from '../server/journey.js';
import { ROLES, instructionsFor } from '../server/library.js';
import { titled } from '../web/role.js';
import { temp } from './browser/office.mjs';
import { PLAN, put, quiet, place, until, plans, phase, GOOD } from './crew.mjs';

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
