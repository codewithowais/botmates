/* A small change takes the short way: builder, then review and test side by side. The board still says who really worked. */
import './tidy.mjs';
import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { fence, HINT } from '../server/fence.js';
import { taskNote } from '../server/tasks.js'; import { toItems } from '../server/messages.js';
import { DIVIDED, managerPrompt, rulesFor } from '../server/standards.js'; import { phaseText } from '../server/journey.js'; import { progress } from '../server/progress.js'; import { HALVES, headOf, partOf } from '../server/looks.js'; import { gaps, proud, makeUp, says, tells, lane, dots, together1 } from '../web/board.js';

const a = (who, status = 'done', job = '') => ({ kind: 'tool', who, status, job }), ask = text => ({ kind: 'user', text }), task = (items, more = {}) => ({ state: 'ready', files: 2, steps: progress(items), ...more }), TEAM = ['product', 'architect', 'engineer', 'security-reviewer', 'reviewer', 'qa-engineer'].map(name => ({ name }));
/* a page small enough to look at the board without a browser */
const el = (tag, props = {}, ...kids) => ({ tag, ...props, kids: kids.filter(k => k != null && k !== false) }), draw = t => lane({ el, seal: who => ({ who }), label: n => n }, t, () => {}).kids.map(li => { const b = li.kids[0]; return { state: li.className.split(' ')[0], small: b.kids.at(-1).kids[0] || '', title: b.title, says: b.ariaLabel, off: b.disabled }; });

test('the manager has a short way for small changes, and risky work keeps the full one', () => {
  for (const skill of [true, false]) {
    const m = managerPrompt(TEAM, skill), short = m.slice(m.indexOf('SHORT WAY'), m.indexOf('FULL WAY'));
    assert.match(short, /No product manager, no architect/); assert.match(short, /start reviewer and qa-engineer at the same time, both in one message/); for (const w of ['money', 'sign-in', 'security', 'private data', 'saved data', 'dependencies', 'publishing']) assert.ok(short.includes(w), w);
    assert.match(m, /FULL WAY, for everything else and whenever you are in doubt/); assert.match(m, /but never the review or the test when code changed/); assert.match(m, /Product check, on the full way/);
  }
  assert.match(managerPrompt([{ name: 'engineer' }, { name: 'security-reviewer' }], false), /start security-reviewer and the test at the same time/); assert.match(managerPrompt([{ name: 'engineer' }], false), /start the review and the test at the same time/);
});
test('one review and one test of the whole, one round of repairs, and only what breaks something asked for opens it', () => {
  for (const skill of [true, false]) {
    const m = managerPrompt(TEAM, skill), last = m.slice(m.indexOf('- When code changed, somebody')).split('\n')[0]; assert.match(last, /one review and one test of the whole, when everything is built/); assert.match(last, /each finding to the builder whose file it is, these builders at the same time; then the same reviewer reads the fix and the same QA repeats what it touches/); assert.match(m, /give all that one report finds to its builders at once\.[^\n]*holds their changes until a running test has ended\.[^\n]*The second look begins when all reports are there and repaired/); assert.match(last, /is not repaired, only reported\. Code that changes after the last look, even one line, is looked at again/);
    assert.match(m, /Build by the table that ends the design[^\n]*each row has its own builder, the expert named there, all started in one message, at most \d at once; only a row that needs another part waits[^\n]*tried with the real other ones/); assert.match(m, /Product check, on the full way, once: [^\n]*after a repair, at the same time as the second look\.[^\n]*only when it is ACCEPTED and the second look has passed/);
    /* what only several builders on one side need stands in a file of its own */
    assert.match(m, /When several build the server or the screens, read /); assert.doesNotMatch(m, /four or more/); assert.ok(m.includes(DIVIDED)); assert.doesNotMatch(m, /in brackets|\[all|two testers|finished module/); assert.ok(m.length < 9000, String(m.length));
  }
  const far = fs.readFileSync(DIVIDED, 'utf8'); assert.equal(headOf(far.match(/"(\[Orders\][^"]*)"/)[1]).part, 'Orders'); assert.equal(headOf(`${far.match(/review of the whole, "(\[all\])"/)[1]} x`).all, true);
  /* the longest step is shared by two, only where there is much of both, and each knows that its half is enough */
  const phase = phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0); for (const t of [far, phase]) { assert.match(t, /two testers/); assert.match(t, /[Aa]fter (a )?repairs?/); for (const h of HALVES) assert.ok(t.includes(`"[all: ${h}]"`), h); } assert.match(phase, /When server and screens both changed, two testers start together/); assert.match(rulesFor('qa', '/p'), /only the server or only the screens, the other half is not missing/);
  assert.match(phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0), /one review and one test of the whole at the same time/);
  assert.match(rulesFor('qa', '/p'), /a port, a database and a new temporary folder of your own/); assert.match(rulesFor('architect'), /fix each address between them, the fields sent and answered/); assert.match(rulesFor('engineer'), /no stand-in server, and are tried on the real one/); assert.match(rulesFor('product'), /NOT ACCEPTED is only for what the owner asked for/);
});
test('what the user cannot see is a fault, and both halves look again after any repair', () => {
  assert.match(rulesFor('qa', '/p'), /when the user cannot see what it says, such as an error outside the visible part of a phone\. The rest is a note/); assert.match(phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0), /both look again at the same time, each at its half, also when the repair touched only one half/);
});
test('two that work side by side do not touch the files of the project', () => {
  assert.match(rulesFor('reviewer'), /Change no file of the project/); assert.match(rulesFor('qa', '/p'), /Never put an older version into the project's files/);
});
test('a new folder is made in a way that works in the sandbox, long output goes into it, long checks are split, and QA runs everything once', () => {
  for (const r of [rulesFor('engineer'), rulesFor('qa', '/p')]) { assert.ok(r.includes('Keep long output in a new folder of your own (mktemp -d "${TMPDIR:-/tmp}/bm.XXXXXX")')); assert.match(r, /A command ends after 10 minutes: split a check of more than 3, or run its parts at the same time, in the background while you go on\. Wait for one at most 4 minutes at a time\. Stop it when what it checks has changed\./); assert.match(r, /any other long check of the whole \(mutations, load, speed with a lot of data\)[^\n]*QA runs it once, on the finished change\. A builder runs only the part of its change/); assert.match(r, /First see whether the project's own answers already\. Use only the one that the project itself names/); }
  /* once a speed measurement held up review and test for 36 minutes */ assert.match(rulesFor('engineer'), /names the long check that is left for QA: review and test never wait for a measurement/); assert.match(rulesFor('engineer'), /Speed is measured once: [^.]*does not run it again\. After a repair, time only the one query or page that it changed/); assert.doesNotMatch(rulesFor('engineer'), /your long checks last/);
  assert.match(managerPrompt(TEAM, false), /repeats what it touches, of long checks too\. What a builder says its repair made worse is repaired before that look/); assert.match(rulesFor('qa', '/p'), /Test all the owner asked for with it, first of all/);
  const phase = phaseText({ name: 'A', text: 'b', phases: [{ title: 'One', goal: 'g', checks: ['c'] }] }, 0); assert.match(phase, /QA runs all its tests and long checks once, at the end, and after a later repair only what that touches/); assert.doesNotMatch(phase, /at the start and at the end/); assert.match(managerPrompt(TEAM, false), /Never wait with a command/);
  /* the bare command fails there on a Mac */
  const shelf = new URL('../library/skills/', import.meta.url); for (const t of [...['engineer', 'reviewer', 'architect', 'product'].map(n => rulesFor(n)), rulesFor('qa', '/p'), managerPrompt(TEAM, true), ...fs.readdirSync(shelf).filter(f => f.endsWith('.md')).map(f => fs.readFileSync(new URL(f, shelf), 'utf8'))]) assert.doesNotMatch(t, /mktemp(?! -d "\$\{TMPDIR:-\/tmp\}\/)/);
});
test('failures of the sandbox have a name, and nobody is told to switch it off', () => {
  for (const r of [rulesFor('engineer'), rulesFor('qa', '/p')]) { assert.match(r, /EPERM/); assert.match(r, /not a mistake in the project/); assert.match(r, /Do not turn the sandbox off to make tests pass/); }
  const m = managerPrompt(TEAM, false); assert.match(m, /no fault of the project/); for (const t of [m, rulesFor('engineer'), rulesFor('qa', '/p')]) assert.doesNotMatch(t, /dangerouslyDisable|without the sandbox|outside the sandbox/i);
});
test('what was reviewed before somebody built again does not count for the last change', () => {
  const first = [ask('fix it'), a('engineer'), a('reviewer'), a('qa-engineer')], t = task(first); assert.equal(gaps(t), ''); assert.equal(proud(t), 'Built, reviewed and tested'); assert.equal(makeUp(t), null);
  const fixed = [...first, a('engineer')]; assert.equal(gaps(task(fixed)), 'Last change not reviewed and not tested'); assert.equal(says(task(fixed), n => n), 'Last change not reviewed and not tested, 2 files to add');
  const seen = [...fixed, a('reviewer')]; assert.equal(gaps(task(seen)), 'Last change not tested'); assert.equal(proud(task(seen)), 'Built, reviewed and tested. Last change not tested'); assert.equal(makeUp(task(seen)).words, 'Test it now'); assert.match(makeUp(task(seen)).text, /Nobody has tested the last changes/);
  /* the words go to an agent as they are: every mix of missing and outdated must read as a sentence */
  for (const r of [null, { state: 'done' }, { state: 'done', old: true }]) for (const q of [null, { state: 'done' }, { state: 'done', old: true }]) { const m = makeUp({ state: 'ready', files: 1, steps: [null, null, { state: 'done' }, r, q] }); if (!m) continue; assert.doesNotMatch(m.text, /\$\{|undefined|null/); if (!r || r.old) assert.match(m.text, r ? /reviewed the last changes of/ : /reviewed the changes of/); }
  assert.equal(gaps(task([...seen, a('qa-engineer')])), ''); assert.equal(gaps(task([ask('fix it'), a('engineer'), a('qa-engineer'), a('engineer')])), 'Not reviewed. Last change not tested');
  assert.equal(gaps(task([...first, a('Explore')])), '', 'a helper that only reads changes nothing'); assert.equal(gaps(task([...first, a('tech-writer')])), 'Last change not reviewed and not tested');
});
test('a small change that is done has no desk that looks unfinished, and a missing review does', () => {
  const small = draw(task([ask('fix it'), a('engineer'), a('reviewer'), a('qa-engineer')]));
  assert.deepEqual(small.map(d => d.state), ['skipped', 'skipped', 'done', 'done', 'done', 'skipped']); assert.equal(small[0].small, 'Skipped'); assert.equal(small[0].title, 'Plan: no agent did this'); assert.ok(small[0].off);
  const bare = draw(task([ask('fix it'), a('engineer'), a('qa-engineer')])); assert.equal(bare[3].state, 'missing'); assert.equal(bare[3].small, 'Not done'); assert.equal(bare[3].title, 'Review: not done');
  /* at work: what may still come is open */
  const now = draw(task([ask('fix it'), a('engineer', 'running')], { state: 'working', now: { who: 'engineer' } })); assert.deepEqual(now.map(d => d.state), ['skipped', 'skipped', 'running', 'todo', 'todo', 'todo']);
  assert.deepEqual(draw(task([ask('what is this?')], { files: 0 })).map(d => d.state), Array(6).fill('todo')); assert.deepEqual(draw(task([ask('plan it'), a('product')], { files: 0 })).map(d => d.state), ['done', ...Array(5).fill('todo')]);
  const old = draw(task([ask('fix it'), a('engineer'), a('reviewer'), a('qa-engineer'), a('engineer')])); assert.equal(old[3].small, 'Outdated'); assert.match(old[3].says, /Before the last change/);
  assert.deepEqual(dots(el, task([ask('fix it'), a('engineer'), a('reviewer'), a('qa-engineer')])).kids.map(i => i.className), ['skipped', 'skipped', 'done', 'done', 'done', 'skipped']);
});
test('two at work are both named', () => {
  const t = task([ask('fix it'), a('engineer'), a('reviewer', 'running'), a('qa-engineer', 'running')], { state: 'working', now: { who: 'qa-engineer' } });
  assert.equal(says(t, n => n), 'Review and test at the same time'); assert.equal(tells(t, n => n), 'reviewer reads the changes while qa-engineer tries out the result'); assert.deepEqual(draw(t).map(d => d.state), ['skipped', 'skipped', 'done', 'running', 'running', 'todo']);
});
test('two builders at once, or a review beside a builder: everybody at work is named, at the right desk', () => {
  const work = (items, who) => task([ask('build it'), ...items], { state: 'working', now: { who, text: 'x' } }), name = n => n, b = a('backend-engineer', 'running'), f = a('frontend-engineer', 'running');
  let t = work([b, f], 'frontend-engineer'); assert.equal(says(t, name), 'At work together: backend-engineer and frontend-engineer'); assert.equal(tells(t, name), '2 agents work at the same time, each on a part'); assert.equal(draw(t)[2].small, '2 at work'); assert.match(draw(t)[2].title, /^backend-engineer, frontend-engineer: open/);
  /* the one who began last is finished, the first is not */
  t = work([b, a('frontend-engineer')], 'backend-engineer'); assert.deepEqual([t.steps[2].state, t.steps[2].who, t.steps[2].all], ['running', 'backend-engineer', undefined]); assert.equal(says(t, name), 'Build: backend-engineer');
  t = work([a('backend-engineer'), f, { ...a('reviewer', 'running'), early: true }], 'reviewer'); assert.equal(says(t, name), 'At work together: frontend-engineer and reviewer'); assert.deepEqual(draw(t).slice(2, 5).map(d => d.state), ['running', 'running', 'todo']); assert.equal(dots(el, t).kids[2].className, 'now');
  /* the desk is that of the one who is told, not the last one in the row */
  t = work([a('reviewer', 'done'), f, a('reviewer')], 'frontend-engineer'); assert.equal(says(t, name), 'Build: frontend-engineer'); assert.equal(tells(t, name), 'frontend-engineer builds it');
});
test('several of one role are told apart by their module, and one that was cut off is not hidden by the others', () => {
  const f = (part, status = 'running', agentId = part) => ({ ...a('frontend-engineer', status), part, agentId }), work = (items, crew) => task([ask('build it'), ...items], { state: 'working', now: { who: 'frontend-engineer', part: items.at(-1).part }, crew }), name = n => n;
  assert.deepEqual(['Orders: the screens', 'Orders screens', 'Stock', undefined, `${'x'.repeat(50)}: y`].map(partOf), ['Orders', '', '', '', '']);
  assert.deepEqual(['Or\u202eders\u200b: x', '<b>Money</b> `rm`: x', '\u0622\u0631\u0688\u0631\u0632: x', 'Orders, stock & mail (2): x', `Za${'\u0301'.repeat(20)}: x`, '***: x'].map(partOf), ['Orders', 'bMoney/b rm', '\u0622\u0631\u0688\u0631\u0632', 'Orders, stock & mail (2)', 'Z\u00e1\u0301\u0301\u0301', '']);
  let t = work([f('Orders'), f('Stock'), f('Money')]); assert.equal(says(t, name), 'At work together: frontend-engineer: Orders, frontend-engineer: Stock and frontend-engineer: Money'); assert.equal(draw(t)[2].small, '3 at work'); assert.match(draw(t)[2].title, /Orders, frontend-engineer: Stock, /);
  assert.equal(says(work([f('Orders'), f('Stock'), f('Money'), f('Mail')]), name), '4 agents are at work together'); assert.equal(says(work([f('Orders', 'done'), f('Stock')]), name), 'Build: frontend-engineer: Stock');
  /* a line for each, and only the words that changed are written again */
  const list = { replaceChildren(...k) { this.children = k; this.made = (this.made || 0) + 1; } }, small = (tag, p, ...k) => { const n = { ...p, textContent: k.filter(x => typeof x === 'string').join(''), children: k.filter(x => typeof x === 'object') }; Object.defineProperties(n, { firstChild: { get: () => n.children[0] }, lastChild: { get: () => n.children.at(-1) } }); return n; }, rows = texts => together1({ el: small, seal: () => ({}), label: name }, list, { ...t, crew: texts.map((text, i) => ({ id: i, who: 'frontend-engineer', part: ['Orders', 'Stock'][i], text })) }, () => {}), read = () => list.children.map(li => li.firstChild.lastChild.children.map(n => n.textContent).join(' | '));
  rows(['a', 'b']); assert.deepEqual(read(), ['frontend-engineer: Orders | a', 'frontend-engineer: Stock | b']); rows(['a', 'c']); assert.deepEqual([read()[1], list.made, list.hidden], ['frontend-engineer: Stock | c', 1, false]); rows(['a']); assert.equal(list.hidden, true);
  /* cut off, then done again by another one */
  const state = items => progress([ask('x'), ...items])[2].state; assert.equal(state([f('Orders', 'failed'), f('Stock', 'done')]), 'failed'); assert.equal(state([f('Orders', 'failed'), f('Stock', 'done'), f('Orders', 'done', 'new')]), 'done');
  const q = (part, result) => ({ ...a('qa-engineer'), part, agentId: part, result }); assert.equal(progress([ask('x'), a('engineer'), q('Orders', 'TESTED: no'), q('Stock', 'TESTED: yes')])[4].tried, 'none');
});
test('a review that began while somebody still built says nothing about the last change, also when the chat is read again', () => {
  const use = (id, who) => ({ type: 'assistant', uuid: id, message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, run_in_background: true } }] } }), sent = id => ({ type: 'user', uuid: `${id}s`, message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'Async agent launched. agentId: x' }] } }), over = id => ({ type: 'user', uuid: `${id}o`, message: { content: `<task-notification><tool-use-id>${id}</tool-use-id><status>completed</status><result>APPROVED</result></task-notification>` } }), go = { type: 'user', uuid: 'u', message: { content: 'Build it' } };
  const early = toItems([go, use('1', 'backend-engineer'), sent('1'), over('1'), use('2', 'frontend-engineer'), sent('2'), use('3', 'reviewer'), sent('3'), use('4', 'qa-engineer'), sent('4'), over('3'), over('2'), over('4')]); assert.deepEqual(early.filter(i => i.early).map(i => i.who), ['reviewer', 'qa-engineer']); assert.equal(gaps(task(early)), 'Last change not reviewed and not tested');
  const last = toItems([go, use('1', 'frontend-engineer'), sent('1'), use('2', 'reviewer'), sent('2'), over('1'), over('2'), use('3', 'reviewer'), sent('3'), over('3'), use('4', 'qa-engineer'), over('4')]); assert.equal(gaps(task(last)), '');
  /* who writes the papers changes no code: a review beside it counts */ assert.equal(toItems([go, use('1', 'tech-writer'), sent('1'), use('2', 'reviewer'), sent('2')]).some(i => i.early), false);
  /* a builder who was cut off never reports: that does not spoil every later review */
  assert.equal(toItems([go, use('1', 'frontend-engineer'), sent('1'), { ...go, uuid: 'v' }, use('2', 'reviewer'), sent('2'), over('2')]).some(i => i.early), false);
});
test('an agent hears about the sandbox when its output shows the sign, once, and nobody else does', async () => {
  const f = fence(), at = (agent_id, tool_response) => f({ hook_event_name: 'PostToolUse', agent_id, tool_response });
  assert.deepEqual(await at('a', { stdout: '12 failures: expected 3 to be 4' }), {}); const r = await at('a', { stdout: '', stderr: "Error: EPERM: operation not permitted, mkdir '/tmp/x'" }); assert.equal(r.hookSpecificOutput.hookEventName, 'PostToolUse'); assert.match(r.hookSpecificOutput.additionalContext, /not a mistake in the project/);
  assert.deepEqual(await at('a', 'EPERM again'), {}); assert.ok((await at('b', 'listen EPERM')).hookSpecificOutput);
  const g = await fence()({ hook_event_name: 'PostToolUseFailure', error: 'Exit code 1\n<sandbox_violations>\ndeny' }); assert.equal(g.hookSpecificOutput.hookEventName, 'PostToolUseFailure'); assert.doesNotMatch(HINT, /disable|outside the sandbox/i);
});
test('looking at the changes of a task writes nothing, so two can look at the same moment', () => {
  const note = taskNote({ path: '/p' }, '/copy'); assert.doesNotMatch(note, /git add/); assert.match(note, /--no-optional-locks diff --ignore-submodules=all refs\/botmates\/base/); assert.match(note, /ls-files --others --exclude-standard/); assert.ok(note.includes("git --git-dir='/.botmates-git' --work-tree='/copy' --no-optional-locks diff"));
  const m = managerPrompt(TEAM, false); /* a real run once took a change of rounding for small, because it was one line */ assert.match(m, /money \(also a price, a total, tax, a discount or rounding\)/); assert.match(m, /takes a picture in this first round\. Only when a browser cannot run here/); assert.match(m, /That happens once\. A second time only when/);
});
