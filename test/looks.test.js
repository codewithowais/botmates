/* What is still open at the end of a phase: many cases by hand, and many orders that a small generator makes up. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { halfAgain, halfAt, HALVES, headOf, looksAt, modulesOf, openIn, touches } from '../server/looks.js';
import { toolItem } from '../server/messages.js';
import { again, halfAlone, missing } from '../server/journey.js';
import { begins, cutOff, told } from '../server/progress.js';
import { toItems } from '../server/messages.js';

const TEAM = ['frontend', 'reviewer', 'security-reviewer', 'qa'], YES = { reviewer: 'APPROVED', 'security-reviewer': 'APPROVED', qa: 'PASS\nTESTED: yes' }, NO = { reviewer: 'CHANGES NEEDED', 'security-reviewer': 'CHANGES NEEDED', qa: 'FAIL\nTESTED: yes' };
/* "who job", one after the other. ! no, ~ no verdict, x cut off, ? nothing tried, < began while somebody built, @a the agent a, | at the same time as the one before, + a repair that began while the look before it was still at work */
const story = (...lines) => { const items = [{ kind: 'user', text: 'Build' }]; lines.forEach((l, k) => { const [, twin, who, agent, mark, job] = /^(\|?)([frsq])(@\w+)?([!~x?<w+]*) (.*)$/.exec(l), full = { f: 'frontend', r: 'reviewer', s: 'security-reviewer', q: 'qa' }[who], id = `i${k}`, agentId = agent || id, was = items.find(i => i.agentId === agentId);
  const t = { kind: 'tool', name: was ? 'SendMessage' : 'Agent', id, agentId, who: full, job: was ? 'Continue with a new message' : job, detail: was ? JSON.stringify({ to: agentId, message: job }, null, 2) : job, status: mark.includes('x') ? 'failed' : 'done', result: mark.includes('w') ? 'FAIL\nNothing was tested on a phone.' : mark === '!?' ? 'FAIL\nTESTED: no' : mark.includes('!') ? NO[full] : mark.includes('~') ? 'Fine.' : mark.includes('?') ? 'Blocked\nTESTED: no' : YES[full] || 'done' };
  begins([], t, was); if (mark.includes('<')) t.early = true; if (twin) t.beside = [items.at(-1).id]; if (mark.includes('+')) t.amid = [items.at(-1).id]; items.push(t); }); return missing([...items, { kind: 'text', text: 'PHASE: complete' }], TEAM); };
const table = rows => { for (const [want, ...lines] of rows) { const got = story(...lines); if (want) assert.match(got, want, lines.join(' / ')); else assert.equal(got, '', lines.join(' / ')); } };

test('each module needs a review and a test after its last change, and one look at everything is enough for all', () => {
  const two = ['f [Orders] screens', '|f [Stock] screens'];
  table([
    [/^Nobody has reviewed the last change of Orders\./, ...two, 'r [Stock] review', 'q [Stock] test'],
    [/^Nobody has tested the last change of Orders\./, ...two, 'r [all] review', 'q [Stock] test'],
    ['', ...two, 'r [all] review', 'q [all] test'], ['', ...two, 'r Review of the phase', 'q Last test'],
    ['', ...two, 'r [Orders] x', '|r [Stock] x', 'q [stock] x', '|q [ORDERS] x'], ['', ...two, 'r [Orders, Stock] x', 'q Orders and Stock: test'],
    ['', 'f Orders: screens', 'f Stock: screens', 'r Everything: last review', 'q Test Orders and Stock'], [/reviewed the last change of Orders\./, 'f Orders: screens', 'f Stock: screens', 'r Stock: review', 'q test'],
    [/reviewed the last change of Orders\./, 'f [Orders] x', 'r< [Orders] x', 'q<? [Orders] x', 'f [Orders] more', 'f [Stock] x', 'r [Stock] x', 'q [Stock] x'],
    [/reviewed the last change of Orders\./, ...two, 'r<x [Orders] x', 'r [Stock] x', 'q [Stock] x'], [/^reviewer \(Orders\) was stopped/, ...two, 'rx [Orders] x', '|r [Stock] x', 'q [all] x'],
    /* a repair of one module: only that one is looked at again. One that joins the parts, or a woken one whose message names another module, touches more */
    ['', ...two, 'r [all] x', 'q [all] x', 'f [Stock] repair', 'r [Stock] x', 'q [Stock] x'], [/reviewed the last change of Orders and Stock/, ...two, 'r [all] x', 'q [all] x', 'f Join the parts'],
    [/reviewed the last change of Orders\./, 'f@o [Orders] x', 'f@s [Stock] x', 'r [all] x', 'q [all] x', 'f@s Repair the total in Orders', 'r [Stock] x', 'q [Stock] x'],
    [/reviewed the last change of Orders and Stock/, ...two, 'f Join the parts', 'r Join the parts: look', 'q [all] x'], ['', 'f Build', 'r Mail: work', 'q Total: work'], [/reviewed the last change of Stock\./, 'f [Stock] x', 'r Mail: work', 'q [all] x'],
    /* a name in brackets that no builder had counts for nothing */
    [/reviewed the last change of Orders and Stock/, ...two, 'r [Order list] review', 'q [all] x'], ['', 'f [Search and filter] x', 'r [Search and filter] x', 'q [search and filter] test'],
  ]);
  const both = story(...two, 's! [all] x', 'f Repair both'); assert.match(both, /^Nobody has reviewed .* Nobody has tested .* security-reviewer still says/, 'all of it at once, not a round for each'); assert.match(again(both), /every point of the phase again/);
  assert.match(story(...two, 'q [all] x'), /begins with "\[all\]"/, 'the way out stands in the message'); assert.match(again('Nobody has reviewed the last change of Orders.'), /descriptions that begin with "\[all\]"/);
});

test('a part may have any name a manager writes, also with a hyphen or signs of a pattern', () => {
  for (const name of ['Setup, database, sign-in', 'sign-in', 'A+B (new) [x', 'C:\\files.*']) assert.doesNotThrow(() => { const m = modulesOf([{ part: name }, { part: 'Screens' }]); looksAt({ part: '', job: `Review of ${name}: please` }, m); touches({ part: '', job: `Repair ${name}` }, m); }, name);
  table([['', 'f [Sign-in] x', '|f [Stock] x', 'r [all] x', 'q [all] x', 'f Repair the sign-in text', 'r Sign-in: the repair', 'q Sign-in: the repair'], ['', 'f [Setup, database, sign-in] x', '|f [Screens] x', 'r Setup, database, sign-in: review', 'r Screens: review', 'q [all] x']]);
});
test('a team without modules is asked for no more than before, whatever stands before a colon', () => {
  for (const [a, b] of [['Review: phase 1', 'Re-review: phase 1'], ['Review: phase 1', 'Second review: phase 1'], ['Orders: review', 'Everything: last review'], ['Orders: review', 'Whole product: last review'], ['Review', 'Last round: review of everything'], ['Total: review', 'Login: check']]) for (const f of ['build', 'Phase 1: build', 'Orders: screens']) assert.equal(story(`f ${f}`, `r! ${a}`, 'f Repair: findings', `r ${b}`, 'q test'), '', `${f} | ${a} | ${b}`);
  table([['', 'f build', 'r review', 'q test'], [/^Nobody has reviewed the last change\.$/, 'f build', 'q test']]);
});

test('a no, a silence and a stop are answered by those who can answer them', () => {
  const b = 'f build', q = 'q test';
  table([
    [/reviewer still says/, b, 'r! x', 'r x', q], ['', b, 'r@a! x', 'r@a x', q], ['', b, 'r! x', b, 'r x', q], [/security-reviewer still says/, b, 's! x', b, 'r x', q], [/still says/, b, 'r! x', b, 'r< x', 's x', q],
    /* not repaired: somebody worked on something else, or looked at something else */ [/reviewer \(Orders\) still says/, 'f [Orders] x', 'f [Stock] x', 'r! [Orders] x', 'f [Stock] x', 'r [all] x', q], [/\(Orders\) still says/, 'f x', 'r! [Orders] x', 'f x', 'r [all] x', 's [Orders] x', 'r! [Orders] x', q],
    /* somebody fresh is enough when nothing was found, but not one who ran beside it */ ['', b, 'r~ x', 'q~ x', 'r x', 'q x'], [/reviewer has no verdict/, b, 'r~ x', '|r x', q], [/^reviewer was stopped/, b, 'rx x', '|r x', q], ['', b, 'rx x', 'r x', q], [/security-reviewer has no verdict/, b, 's~ x', 'r x', q],
    /* the same one, woken with a message about everything or one module */ ['', 'f [Orders] x', 'f [Stock] x', 'r@a [Orders] x', 'q@b [Orders] x', 'r@a [all] Look at everything', 'q@b [all] now everything'], [/^Nobody has reviewed the last change of Stock\. Nobody/, 'f [Orders] x', 'f [Stock] x', 'r@a [Orders] x', 'q@b [Orders] x', 'r@a Look again', 'q@b Look again'],
    [/could not be done/, b, 'r x', 'q? x'], ['', b, 'r x', 'q? x', 'q x'], ['', b, 'r x', 'q@a? x', 'q@a x'], ['', b, 'r~ x', b, 'r x', q], ['', b, 's~ x', b, 'r x', q], [/still says/, b, 'r x', 'q x', 'q! x'],
    /* a clear FAIL stays also beside words about what could not be tried; only the fixed line TESTED: no says that the tester was held up */ [/qa still says/, b, 'r x', 'q!w x', 'q x'], ['', b, 'r x', 'q!? x', 'q x'],
  ]);
});

test('a repair that began while another look was still at work: its report is no yes for the repair, and its no is not answered by a repair that did not know it', () => {
  const b = 'f build', two = ['f [Orders] x', '|f [Stock] x'], S = 'q@a [all: server] x', C = '|q@b [all: screens] x';
  table([
    /* the review said no, the test said yes after the repair had begun: that yes is for the old files */ [/^Nobody has reviewed the last change\. Nobody has tested the last change\. The last report of reviewer/, b, 'r@r! x', 'q@q x', 'f+ Repair'], [/^Nobody has tested the last change\.$/, b, 'r@r! x', 'q@q x', 'f+ Repair', 'r@r again'], ['', b, 'r@r! x', 'q@q x', 'f+ Repair', 'r@r again', 'q@q again'],
    /* only Orders is repaired: for Stock the report still holds */ [/^Nobody has tested the last change of Orders\./, ...two, 'r@r! [all] x', 'q [all] x', 'f+ [Orders] repair', 'r@r [all] x'], ['', ...two, 'r@r! [all] x', 'q [all] x', 'f+ [Orders] repair', 'r@r [all] x', 'q [Orders] x'],
    /* the test found something too, after the repair had begun: somebody fresh takes that back only after a repair that knew it */ [/^The last report of qa still says/, b, 'r@r! x', 'q@q! x', 'f+ Repair', 'r@r x', 'q x'], ['', b, 'r@r! x', 'q@q! x', 'f+ Repair', 'r@r x', 'q@q x'], ['', b, 'r@r! x', 'q@q! x', 'f+ Repair', 'f Repair what the test found', 'r@r x', 'q x'],
    /* one of two testers */ [/the half "\[all: server\]" is missing/, ...two, 'r [all] x', C.replace('q@b', 'q@b!').slice(1), S, 'f+ Repair', 'r [all] x', 'q@b [all: screens] x'], ['', ...two, 'r [all] x', C.replace('q@b', 'q@b!').slice(1), S, 'f+ Repair', 'r [all] x', 'q@b [all: screens] x', '|q@a [all: server] x'],
  ]);
  /* as it is written down, live and read again from the saved chat */
  const t = (id, who, status = 'running') => ({ kind: 'tool', id, agentId: `${id}k`, who, status }), all = [t('f', 'frontend', 'done'), t('r', 'reviewer', 'done'), t('q', 'qa')], g = t('g', 'frontend'); begins(all, g); assert.deepEqual(g.amid, ['q']); all.push(g); told(all, 'gk'); assert.deepEqual(g.amid, ['q'], 'the test has not reported yet'); all[2].status = 'done'; told(all, 'gk'); assert.deepEqual(g.amid, []);
  const use = (id, who) => ({ type: 'assistant', uuid: id, message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, description: 'x', run_in_background: true } }] } }), sent = id => ({ type: 'user', uuid: `${id}s`, message: { content: [{ type: 'tool_result', tool_use_id: id, content: `Async agent launched. agentId: ${id}k` }] } }), over = (id, r) => ({ type: 'user', uuid: `${id}o`, message: { content: `<task-notification><tool-use-id>${id}</tool-use-id><status>completed</status><result>${r}</result></task-notification>` } }), tell = to => ({ type: 'assistant', uuid: 'm', message: { content: [{ type: 'tool_use', id: 'm', name: 'SendMessage', input: { to, message: 'This too' } }] } }), owner = (id, content) => ({ type: 'user', uuid: id, message: { content } }), end = { type: 'assistant', uuid: 'e', message: { content: [{ type: 'text', text: 'PHASE: complete' }] } };
  for (const mid of [false, true]) for (const knows of [false, true]) { const items = toItems([owner('u', 'Build'), use('f', 'frontend'), sent('f'), over('f', 'done'), use('r', 'reviewer'), sent('r'), use('q', 'qa'), sent('q'), over('r', 'CHANGES NEEDED'), ...(mid ? [owner('v', 'How is it going?')] : []), use('g', 'frontend'), sent('g'), over('q', 'FAIL\nTESTED: yes'), ...(knows ? [tell('gk')] : []), over('g', 'done'), use('r2', 'reviewer'), sent('r2'), over('r2', 'APPROVED'), use('q2', 'qa'), sent('q2'), over('q2', 'PASS\nTESTED: yes'), end]);
    assert.deepEqual(items.find(i => i.id === 'g').amid, knows ? [] : ['q'], `${mid} ${knows}`); if (knows) assert.equal(missing(items, TEAM), ''); else assert.match(missing(items, TEAM), /^The last report of qa still says/); }
});

test('a message that was cut short may name anything, and work without a name needs a look at everything', () => {
  const long = (head, end) => JSON.stringify({ to: 'o', summary: 'x', message: `${head} ${'word '.repeat(2000)}${end}` }, null, 2).slice(0, 6000) + '\u2026';
  const run = (who, first, detail, ...after) => { const items = [{ kind: 'user', text: 'Build' }], add = (id, w, job, was, detail = '') => { const t = { kind: 'tool', id, agentId: was ? was.agentId : id, who: w, job, detail, status: 'done', result: YES[w] || 'done' }; begins([], t, was); items.push(t); return t; };
    const o = add('o', 'frontend', '[Orders] x'); add('s', 'frontend', '[Stock] x'); const r = add('r', 'reviewer', first), q = add('q', 'qa', '[all] x'); add('w', who, 'Continue with a new message', who === 'frontend' ? o : r, detail); for (const [k, a] of after.entries()) add(`z${k}`, k ? 'qa' : 'reviewer', a); return q && missing([...items, { kind: 'text', text: 'PHASE: complete' }], TEAM); };
  assert.match(run('frontend', '[all] x', long('Repair', 'Stock too'), '[Orders] x', '[Orders] x'), /reviewed the last change of Stock\./); assert.equal(run('frontend', '[all] x', JSON.stringify({ message: 'Repair' }), '[Orders] x', '[Orders] x'), '');
  assert.equal(run('reviewer', '[Orders] x', long('[all] Look', 'x')), ''); assert.match(run('reviewer', '[all] x', '{"to": "o", "summ\u2026'), /^$/); assert.match(run('reviewer', '[Orders] x', long('Look', 'x')), /of Stock/); assert.match(run('reviewer', '[Orders] x', '{"to": "o"}'), /of Stock/);
  assert.match(story('f [Orders] x', 'r [Orders] x', 'q [Orders] x', 'f Repair the findings', 'r [Orders] x', 'q [Orders] x'), /^Nobody has reviewed the last change\. Nobody has tested the last change\./); assert.match(story('f [Orders] x', 'r [Orders] x', 'f [Glue] x', 'f Join it', 'r [Orders] x', 'r [Glue] x', 'q [all] x'), /^Nobody has reviewed the last change\./);
  assert.deepEqual(openIn([{ build: true, scope: null }, { at: 3, who: 'reviewer', id: 'a', scope: ['orders'], said: 'yes' }], [3], ['Orders']).map(x => x.why), ['never']);
});

test('the usual course of large work: the base is reviewed beside the modules, two testers share the last round, and one of them looks at the repair', () => {
  const base = ['f The base', 'r Look at the base', 'f [Orders] x', '|f [Stock] x', 'f Join the parts'];
  table([
    ['', ...base, 'r [all] x', 'q [all] server', '|q [all] screens'], [/still says/, ...base, 'r [all] x', 'q [all] server', '|q! [all] screens'], [/no verdict/, ...base, 'r [all] x', 'q [all] server', '|q~ [all] screens'],
    ['', ...base, 'r@r [all] x', 'q [all] server', '|q@s! [all] screens', 'f Repair the screens', 'r@r [all] the repair', 'q@s [all] the repair'], [/^Nobody has tested the last change of Orders and Stock\./, ...base, 'r@r [all] x', 'q@t [all] server', '|q@s [all] screens', 'f Repair the screens', 'r@r [all] the repair'],
    /* the base was not right: its repair, and one last round of everything, is enough */ ['', 'f The base', 'r! Look at the base', 'f [Orders] x', '|f [Stock] x', 'f Repair the base', 'r [all] x', 'q [all] server', '|q [all] screens'],
  ]);
});

test('two testers for one test: half counts as half, whoever is missing, says no or is cut off', () => {
  const base = ['f [Orders] x', '|f [Stock] x', 'r@r [all] x'], S = 'q@a [all: server] data', C = '|q@b [all: screens] sizes', fix = ['f Repair the findings', 'r@r [all] the repair'], lacks = h => new RegExp(`^Nobody has tested the last change of Orders and Stock in full: the half "\\[all: ${h}\\]" is missing\\. A look at everything`);
  table([
    ['', ...base, S, C], [lacks('screens'), ...base, S], [lacks('server'), ...base, 'q [all: screens] x'], [lacks('server'), ...base, 'q< [all: server] x', C], [lacks('server'), ...base, 'q [all: rights] x', C], [/^Nobody has tested the last change of Orders and Stock\./, ...base, 'q [all: rights] x', '|q [all: sizes] x'], ['', ...base, 'q [all: server] x', 'q [all: screens] x'],
    /* one no, no verdict, cut off: the other half cannot speak for it */
    [/qa \(server\) still says/, ...base, 'q@a! [all: server] x', C], [/qa \(screens\) was stopped/, ...base, S, '|qx [all: screens] x'], [/qa \(screens\) has no verdict/, ...base, S, '|q@b~ [all: screens] x'], [/qa \(screens\) was stopped/, ...base, '|qx [all: screens] x', S], ['', ...base, S, '|qx [all: screens] x', 'q [all: screens] x'], ['', ...base, S, '|qx [all: screens] x', 'q [all] x'],
    /* after a repair: both halves, or one whole look, by a woken one or a new one */
    [lacks('server'), ...base, S, '|q@b! [all: screens] x', ...fix, 'q@b Look again'], [lacks('server'), ...base, S, '|q@b! [all: screens] x', ...fix, 'q@b [all: screens] the repair'], ['', ...base, S, '|q@b! [all: screens] x', ...fix, 'q@b Look again', '|q@a Look again'], ['', ...base, S, '|q@b! [all: screens] x', ...fix, 'q@b [all] the repair of the screens'], ['', ...base, S, '|q@b! [all: screens] x', ...fix, 'q [all] x'], ['', ...base, S, '|q@b! [all: screens] x', ...fix, 'q@a [all] x'],
    [/screens\]" is missing\. .*qa \(screens\) still says/, ...base, S, '|q@b! [all: screens] x', ...fix, 'q@a Look again'], [/qa \(screens\) still says/, ...base, '|q@b! [all: screens] x', ...fix, 'q@a [all: server] x', '|q@c~ [all: screens] x'], ['', ...base, '|q@b! [all: screens] x', ...fix, 'q@a [all: server] x', '|q@c [all: screens] x'],
    /* a no under a name that nobody knows is about everything */ [/qa \(rights\) still says/, ...base, 'q! [all: rights] x', S, C], ['', ...base, 'q! [all: rights] x', ...fix, S, C], [/qa \(rights\) still says/, ...base, 'q! [all: rights] x', ...fix, S, '|q@b~ [all: screens] x'],
    /* the same without modules, in words as managers write them, and for reviewers */
    [/^Nobody has tested the last change in full: the half "\[all: screens\]" is missing\. A look/, 'f Build', 'r x', 'q [all] server: data, also behind the screens'], ['', 'f Build', 'r x', 'q [all server] x', '|q [all] the screens'], [/server\]" is missing\. The last report of qa still says/, ...base, 'q Test the screens', '|q@b! Test the server', ...fix, 'q@z Test the screens'], [/server\]" is missing/, 'f Build', 'r x', 'q@a Test the server', '|q@b! Test the screens', 'f Repair', 'r x', 'q@b Look again'], ['', 'f Build', 'r x', 'q Test the screens'],
    [/^Nobody has reviewed the last change of Orders and Stock in full: the half "\[all: screens\]" is missing\./, 'f [Orders] x', '|f [Stock] x', 'r [all: server] x', 'q [all] x'], ['', 'f [Orders] x', '|f [Stock] x', 'r [all: server] x', '|r [all: screens] x', 'q [all] x'], [/reviewer \(server\) still says/, 'f [Orders] x', '|f [Stock] x', 'r! [all: server] x', '|r [all: screens] x', 'q [all] x'],
    [/screens\]" is missing/, ...base, S, C, ...fix, 'q Test the server'], [/^Nobody has tested the last change\./, 'f Login: x', 'f Total: x', 'f [all: server] y', 'r [all] x', 'q Login: x', 'q Total: x'],
    /* one by one, and then only one of them */ [/screens\]" is missing/, ...base, 'q [all: server] x', 'q [all: screens] x', ...fix, 'q Test the server'],
    /* half of one module */ [/qa \(Orders: screens\) still says/, ...base, 'q! [Orders: screens] x'], [/^Nobody has tested the last change of Orders in full: the half "\[all: server\]" is missing\./, ...base, 'q [Stock] x', 'q [Orders: screens] x'], [/tested the last change of Orders\./, ...base, 'q [Stock] x', 'q [Orders: scrns] x'], ['', ...base, 'q [Stock] x', 'q [Orders: screens] x', 'q [Orders: server] x'], [/last change of Stock in full/, ...base, 'q [Orders] x', 'q [Stock] server', '|q@b [Stock] the screens', 'f [Stock] y', 'r [all] x', 'q@b Look again'],
  ]);
  assert.deepEqual(openIn([{ build: true, scope: null }, { at: 3, who: 'r', id: '1', scope: null, half: 'server', said: 'yes' }], [3, 4]).map(x => [x.at, x.why, x.half]), [[4, 'never', undefined], [3, 'half', 'screens']]);
  assert.match(again(story(...base, S)), /Now that nobody builds/);
});

test('a half that is named in the words of a real manager, or only in the order itself, is still a half', () => {
  for (const [job, half] of [['QA server: data, rights, long checks', 'server'], ['QA screens in the browser', 'screens'], ['Phase 9 server side', 'server'], ['Re-test the screens', 'screens'], ['QA of the plan page', ''], ['QA the repair of the screens', '']]) assert.equal(halfAt({ job }, true), half, job);
  const base = ['f [Orders] x', '|f [Stock] x', 'r@r [all] x']; assert.match(story(...base, 'q@a QA server: data', '|q@b QA screens in the browser', 'f Repair the screens', 'r@r [all] the repair', 'q@b Look again'), /in full: the half "\[all: server\]" is missing/);
  const job = (description, prompt) => toolItem({ id: '1', name: 'Agent', input: { subagent_type: 'qa', description, prompt } }).job; assert.equal(job('QA one', '[all: server] Test the data'), '[all: server] QA one'); assert.equal(job('[Orders] x', '[all: server] y'), '[Orders] x'); assert.equal(job('QA one', 'Read [all: server] first'), 'QA one');
});
test('the name of a half: the fixed form and what is near to it, and a name that nobody knows is never the whole', () => {
  const m = { sure: ['Orders', 'Stock'], more: [], cut: true }, both = null;
  for (const [job, half, scope] of [['[all: server] x', 'server', both], ['[all: screens]', 'screens', both], ['[ALL:Screens] x', 'screens', both], ['[all - screens] x', 'screens', both], ['[all screens] x', 'screens', both], ['[whole product: backend] x', 'server', both], ['[all: server and rights] x', 'server', both], ['[all] server', 'server', both], ['[all] Server: data, not the screens', 'server', both], ['[all] test the screens', 'screens', both],
    ['[all] x', '', both], ['[all: server and screens] x', '', both], ['[all] last look at server and screens', '', both], ['[all] the repair of the screens', '', both], ['[all modules] x', '', both], ['[all: rights] x', '?', []], ['[all: srever] x', '?', []], ['[all: all but screens] x', '?', []], ['[all: ] x', '?', []], ['[all rights] x', '', []], ['[all but screens] x', '', []],
    ['[all: screens of Orders] x', 'screens', ['orders']], ['[all: Orders] x', '?', ['orders']], ['[Orders: screens] x', 'screens', ['orders']], ['[Orders: scrns] x', '?', []], ['[Orders] the screens', '', ['orders']], ['Test the screens', '', both]]) { assert.equal(halfAt({ job }), half, job); assert.deepEqual(looksAt({ job }, m), scope, job);
    /* as it is kept in the chat, it says the same */ const t = { id: '1', who: 'qa', job }; begins([], t); assert.equal(halfAt(t), half, `kept: ${job}`); assert.deepEqual(looksAt(t, m), scope, `kept: ${job}`); const w = { id: '2', who: 'qa', job: 'Continue' }; begins([], w, t); assert.equal(halfAt(w), half, `woken: ${job}`); }
  assert.equal(halfAgain({ job: '[all: screens] x' }, 'Look again'), 'screens'); assert.equal(halfAgain({ job: '[all: screens] x' }, '[all] the repair'), ''); assert.equal(halfAgain({ job: '[all] x' }, '[all: server] x'), 'server');
  /* a module may have a name like that */ assert.deepEqual(looksAt({ job: '[Orders: total] x' }, { sure: ['Orders total', 'Server'], more: [] }), ['orders total']); assert.equal(looksAt({ job: '[all: server] x' }, { sure: ['Orders', 'Server'], more: [] }), null);
  assert.deepEqual(modulesOf([{ build: true, job: '[Orders] x' }, { build: true, job: '[all: server] x' }]).more, []);
});

test('a PASS after a FAIL takes the no back, also when a part could not be tested; that part stays open', () => {
  const build = { build: true, scope: null }, qa = (id, said, fine, more) => ({ at: 4, who: 'qa', id, agent: 'q', scope: null, said, fine, ...more }), why = (...l) => openIn([build, qa('1', 'no', false), build, ...l], [4]).map(x => x.why);
  assert.deepEqual(why(qa('2', 'part', true)), ['part']); assert.deepEqual(why(qa('2', 'part', false)), ['no', 'part'].sort((a, b) => (a === 'part' ? -1 : 1)), 'without a verdict nothing is taken back');
  assert.deepEqual(why(qa('2', 'part', true, { early: true })), ['never', 'no']); assert.deepEqual(why(qa('2', 'part', true), qa('3', 'yes', true)), []);
});

test('in any order: never finished while a module lacks a look or a yes, and one fresh look at everything always finishes', () => {
  let seed = 7; /* imul: a plain product is not exact and soon goes round in a small circle */ const any = n => (seed = Math.imul(seed, 1103515245) + 12345 & 0x7fffffff, (seed >>> 16) % n), of = a => a[any(a.length)], MODULES = ['orders', 'stock', 'mail']; let done = 0, open = 0, amidst = 0;
  for (let round = 0; round < 120000; round++) {
    const modules = MODULES.slice(0, any(4)), scope = () => !modules.length || !any(3) ? null : [of(any(5) ? modules : ['other'])], list = [], agents = [];
    for (let k = 0, n = 1 + any(9); k < n; k++) { const id = `${k}`; if (!any(3)) { const amid = list.slice(-3).filter(x => x.at && !any(3)).map(x => x.id); list.push({ build: true, scope: scope(), ...(amid.length ? { amid } : {}) }); if (amid.length) amidst++; continue; }
      const old = agents.length && !any(4) && of(agents), at = old ? old.at : 3 + any(2), x = { at, who: old ? old.who : at === 4 ? 'qa' : 'reviewer', id, agent: old ? old.agent : id, scope: old ? old.scope : scope(), half: any(3) ? '' : of(HALVES), said: of(['yes', 'yes', 'yes', 'yes', 'no', 'mute', 'cut', ...(at === 4 ? ['none', 'part'] : [])]), early: !any(5) }; x.fine = x.said === 'yes' || x.said === 'part' && !!any(2); if (list.at(-1)?.at === at && !any(4)) x.beside = [list.at(-1).id]; agents.push(x); list.push(x); }
    const left = openIn(list, [3, 4], modules), say = () => JSON.stringify({ modules, list, left });
    if (left.length) open++; else { done++;
      for (const at of [3, 4]) { for (const m of modules.length ? modules : [null]) for (const h of HALVES) { const has = x => (!x.half || x.half === h) && (!x.scope || m !== null && x.scope.includes(m)), from = list.reduce((a, x, k) => x.build && has(x) ? k : a, -1); assert.ok(list.some((x, k) => k > from && x.at === at && x.said === 'yes' && !x.early && has(x)), `no yes for ${m}, ${h}: ${say()}`); }
        list.forEach((a, k) => { if (a.at === at && a.said === 'no') for (const h of a.half ? [a.half] : HALVES) assert.ok(list.some((b, n) => n > k && b.at === at && (!b.half || b.half === h) && (b.said === 'yes' || b.said === 'part' && b.fine) && !b.early && (b.agent === a.agent || list.slice(k, n).some(x => x.build && !x.amid?.includes(a.id)))), `a no is left: ${say()}`); }); } }
    /* one fresh review and one fresh test; after a repair, when somebody said no */
    const end = [...list, ...(left.some(x => x.why === 'no') ? [{ build: true, scope: null }] : []), { at: 3, who: 'reviewer', id: 'x', agent: 'x', scope: null, said: 'yes' }, { at: 4, who: 'qa', id: 'y', agent: 'y', scope: null, said: 'yes' }]; assert.deepEqual(openIn(end, [3, 4], modules), [], say());
  }
  assert.ok(done > 1000 && open > 1000 && amidst > 1000, `${done} ${open} ${amidst}`);
});

test('names of any kind, on builders, looks and messages: never finished too early, and one fresh or woken round of "[all]" always finishes', () => {
  let seed = 11; const any = n => (seed = Math.imul(seed, 1103515245) + 12345 & 0x7fffffff, (seed >>> 16) % n), of = a => a[any(a.length)]; let done = 0, open = 0, woken = 0;
  const ODD = ['Repair', 'Fix', 'Shared', 'Join', 'Glue', 'Navigation', 'Aakhri kaam'];
  for (let round = 0; round < 12000; round++) {
    const M = ['Orders', 'Stock', 'Mail'].slice(0, any(4)), some = () => of(M).toLowerCase(), items = [{ kind: 'user', text: 'Build' }], real = [], agents = []; let n = 0, ending = false, from = Infinity;
    /* what is really touched or looked at stands beside the words, so the reading of the words is what is tried */
    const add = (who, job, scope, said = 'yes', was, half = '') => { const id = `t${n++}`, t = { kind: 'tool', name: was ? 'SendMessage' : 'Agent', id, agentId: was ? was.agent : id, who, job: was ? 'Continue with a new message' : job, detail: was ? JSON.stringify({ to: was.agent, message: job }) : '', status: said === 'cut' ? 'failed' : 'done', result: said === 'no' ? NO[who] : said === 'mute' ? 'Fine.' : said === 'none' ? 'Blocked\nTESTED: no' : YES[who] || 'done' };
      begins([], t, was && items.find(i => i.id === was.id)); const x = { who, id: was ? was.id : id, agent: t.agentId, scope, half, said, at: who === 'qa' ? 4 : who === 'frontend' ? 2 : 3 }; if (x.at > 2 && !ending && !any(8)) x.early = t.early = true; const beside = real.at(-1); if (x.at > 2 && !ending && beside?.who === who && beside.agent !== x.agent && !any(2)) t.beside = [beside.id]; x.item = id; if (x.at === 2 && !ending) { const amid = real.slice(-3).filter(r => r.at > 2 && !any(3)).map(r => r.item); if (amid.length) t.amid = x.amid = amid; } if (!was) agents.push(x); items.push(t); real.push(x); return x; };
    const build = () => { /* before the first look every name is a module, also an odd one */ const m = M.length && some(), ODDS = real.slice(from).some(x => x.at > 2) ? ODD : ['Repair', 'Fix', 'Join'], old = agents.filter(x => x.at === 2); if (old.length && !any(4)) { const w = of(old), [text, more] = of([['Go on', []], ['[all] Repair the findings', null], [`[${of(ODDS)}] Repair the findings`, null], ['x'.repeat(10), []], ...(m ? [[`Repair ${m} too`, [m]]] : [])]); return add('frontend', text, w.scope && more && [...w.scope, ...more], 'yes', w); }
      const [job, scope] = of([['Repair the findings', null], [`[${of(ODDS)}] the findings`, null], [`${of(ODDS)}: total`, null], ['Integration: join the parts', null], ...(m ? [[`[${m}] x`, [m]], [`[${m}] y`, [m]], [`[${m}] z`, [m]], [`Repair the total in ${m}`, [m]], [`[${of(ODDS)}] total in ${m}`, null]] : [])]); return add('frontend', job, scope); };
    const look = () => { const m = M.length && some(), said = of(['yes', 'yes', 'yes', 'yes', 'yes', 'no', 'mute', 'cut']), old = agents.filter(x => x.at > 2); if (old.length && !any(4)) { const w = of(old), [text, scope, half = ''] = of([['Look again', w.scope, w.half], ['[all] Look again', null], ['[all: screens] Look again', null, 'screens'], ['[all] server', null, 'server'], ['[all: rights] Look again', []], ['[Nobody] Look again', []], ...(m ? [[`[${m}] Look again`, [m]]] : [])]); return add(w.who, text, scope, said, w, half); }
      const odd = of(ODD), [job, scope, half] = of([['[all] x', null], ...HALVES.flatMap(h => [[`[all: ${h}] x`, null, h], [`[all: ${h}] x`, null, h], [`[all] the ${h}`, null, h]]), ['[all: rights] x', []], ...(m ? [[`[${m}: screens] x`, [m], 'screens'], [`[${m}: server] x`, [m], 'server'], [`[${m}: scrns] x`, []]] : []), ['Last look', null], ['Acceptance check: all flows', null], ['[Nobody] x', []], ...(real.some(x => x.at === 2) && !items.some(i => i.who === 'frontend' && i.part?.toLowerCase() === odd.toLowerCase()) && !/Repair|Fix|Join/.test(odd) ? [[`[${odd}] x`, []]] : []), ...(m ? [[`[${m}] x`, [m]], [`${m}: x`, [m]], [`Check ${m} once more`, [m]]] : [])]); return add(of(['reviewer', 'security-reviewer', 'qa', 'qa']), job, scope, said, undefined, half); };
    const say = got => `${got}\n${items.slice(1).map((i, k) => `${i.who}${i.name === 'Agent' ? '' : `@${i.agentId}`} ${i.fixed ? '[]' : ''}${i.all ? '[all]' : ''}${i.name === 'Agent' ? i.job : i.detail} ${real[k].said}${i.early ? ' early' : ''}${i.beside ? ' beside' : ''}${i.amid ? ` amid ${i.amid}` : ''} ${JSON.stringify(real[k].scope)} ${real[k].half}`).join('\n')}`, verdict = () => missing([...items, { kind: 'text', text: 'PHASE: complete' }], TEAM);
    /* sometimes a base first, then the division, then anything */
    if (M.length > 1 && !any(3)) { add('frontend', 'The base', null); add('reviewer', 'Look at the base', null); } if (M.length) for (const m of M) add('frontend', `[${m}] screens`, [m.toLowerCase()]); else add('frontend', 'Build it', null); from = 0; if (M.length > 1) from = real.findIndex(x => x.scope);
    for (let k = any(8); k > 0; k--) any(5) < 2 ? build() : look(); if (any(2)) for (const w of ['reviewer', 'qa']) if (any(2)) add(w, '[all] x', null); else for (const h of HALVES) if (any(6)) add(w, `[all: ${h}] x`, null, any(6) ? 'yes' : of(['no', 'cut']), undefined, h);
    /* a repair after halves: one of them looks again, or both, or one at everything */
    if (!any(3)) { add('frontend', 'Repair the findings', null); for (const w of ['reviewer', 'security-reviewer', 'qa']) { const old = agents.filter(x => x.who === w); for (const o of old.slice(-2)) if (any(4)) { const all = !any(3); add(w, all ? '[all] the repair' : 'Look again', all ? null : o.scope, 'yes', o, all ? '' : o.half); } } }
    const got = verdict(); if (got) open++; else { done++;
      for (const at of [3, 4]) { for (const h of HALVES) for (const u of M.length ? M.map(x => x.toLowerCase()) : ['*']) { const has = (x, u) => (!x.half || x.half === h) && (!x.scope || x.scope.includes(u)); const from = real.findLastIndex(x => x.at === 2 && has(x, u)); assert.ok(real.some((x, k) => k > from && x.at === at && x.said === 'yes' && !x.early && has(x, u)), `no yes for ${u}, ${h}: ${say(got)}`);
        real.forEach((a, k) => { if (a.at === at && a.said === 'no' && (has(a, u) || a.scope?.length === 0)) assert.ok(real.some((b, j) => j > k && b.at === at && b.said === 'yes' && !b.early && has(b, u) && (b.agent === a.agent || b.who === a.who && real.slice(k, j).some(x => x.at === 2 && !x.amid?.includes(a.item)))), `a no is left on ${u}, ${h}: ${say(got)}`); }); } } }
    ending = true; const fix = agents.filter(x => x.at === 2); /* one repair under any name, new or woken, then one look of each, new or woken */
    if (!any(3)) { woken++; add('frontend', '[all] Repair the findings', null, 'yes', of(fix)); } else add('frontend', of(['Repair the findings', '[all] findings', '[Repair] findings', '[Whatever] findings', 'Glue: findings', `[Shared] total in ${M[0] || 'it'}`]), null);
    for (const w of ['reviewer', 'security-reviewer', 'qa']) { const old = agents.filter(x => x.who === w); add(w, '[all] Look at everything', null, 'yes', any(2) && old.length ? of(old) : undefined); } const end = verdict(); assert.equal(end, '', say(end));
  }
  assert.ok(done > 1000 && open > 1000 && woken > 1000, `${done} ${open} ${woken}`);
});

test('the name of a module: the fixed form, a name before a colon, and words that are none', () => {
  assert.deepEqual(headOf('[Orders] the screens'), { part: 'Orders', fixed: true, job: 'Orders: the screens' }); assert.deepEqual(headOf('[all] last look'), { part: '', all: true, job: 'last look' }); assert.equal(headOf('[Or\u202eders\u200b] x').part, 'Orders');
  for (const j of ['Re-review: x', 'Second review: x', 'Whole product: x', 'Everything: x', 'Phase 2: x', 'Follow-up: x', 'Fix 3: x', 'no colon']) assert.equal(headOf(j).part, '', j); assert.equal(headOf('Login page: x').part, 'Login page');
  /* a look is written as ! (it said no), + (it said yes) */
  const names = (...jobs) => { const m = modulesOf(jobs.map(job => job === '+' ? { said: 'yes' } : job === '!' ? { said: 'no' } : { build: true, job })); return [m.sure.join(), m.more.join()]; };
  for (const [want, ...jobs] of [[['Login', ''], '[Login] x'], [['Login', ''], 'Login: x'], [['', 'Login,Total'], 'Login: x', 'Total: x', 'login: y', 'Fix: z'], [['', 'Login'], 'Login: x', 'Build'], [['A1,B1', ''], '[A1] x', '[B1] x', '[A1 and B1] x'],
    /* after the first look a new name is no module, whatever it says; a base may be approved before the modules begin */
    [['A1,B1', 'Glue,Mail'], '[A1] x', '[B1] x', '+', '[Glue] x', '[Mail] x'], [['A1,B1', ''], 'The base', '+', '[A1] x', '[B1] x', '+'], [['', 'A1,B1'], 'The base', '!', '[A1] x', '[B1] x'], [['', 'Join'], 'Build', '+', '[Join] x', '+'], [['A1', 'Fix'], '[A1] x', '[Fix] x'], [['', 'A1'], 'The base', '+', '[A1] x']]) assert.deepEqual(names(...jobs), want, jobs.join(' / '));
  const m = { sure: ['Orders', 'Stock'], more: ['Glue'] }, all = null, o = ['orders'], both = ['orders', 'stock'];
  for (const [job, want] of [['[Orders] x', o], ['Orders: x', o], ['[Stock] the total that Orders shows', ['stock', 'orders']], ['[Orders and Stock] join', both], ['Repair the total in Orders', o], ['[Glue] Orders', all], ['Glue: Orders', all], ['[Repair] total in Orders', all], ['Integration: Orders', all], ['Repair the findings', all], ['Repair everything after Orders', all], ['Check reorders', all], ['[all] Orders', all], ['Repair Orders and Glue', all], ['Repair Orders and the\u2026', all]]) assert.deepEqual(touches({ job }, m), want, `builder: ${job}`);
  for (const [job, want] of [['[Orders] x', o], ['orders: x', o], ['Check Orders again', o], ['[Orders, Stock] x', both], ['[Orders review] x', o], ['Review: Orders', o], ['[Review] Orders', o], ['[Glue] x', ['glue']], ['Glue: x', ['glue']], ['[Mail] x', []], ['[Integration] x', []], ['Mail: x', []], ['Look at all screens of Orders', o], ['Complete review of Orders', o], ['Review the whole Orders module', o], ['Review everything except Orders', []],
    ...['[all] x', '[All modules] x', '[Final review] x', '[Whole phase] x', 'Acceptance test: all flows', 'E2E test: all screens', 'Design review: x', 'Abnahme: everything', 'Integration review: everything', 'Whole product: Orders first', 'Final review of the whole phase after the Orders fix', 'Review the complete diff, Orders repair included', 'Aakhri review: sab kuch', 'Letzter Blick', 'Check reorders'].map(j => [j, all])]) assert.deepEqual(looksAt({ job }, m), want, `look: ${job}`);
});

test('read again from the saved chat: who looked while somebody built stays too early, also when the owner wrote in between', () => {
  const use = (id, who, d) => ({ type: 'assistant', uuid: id, message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, description: d, run_in_background: true } }] } }), sent = id => ({ type: 'user', uuid: `${id}s`, message: { content: [{ type: 'tool_result', tool_use_id: id, content: `Async agent launched. agentId: ${id}k` }] } }), over = (id, r) => ({ type: 'user', uuid: `${id}o`, message: { content: `<task-notification><tool-use-id>${id}</tool-use-id><status>completed</status><result>${r}</result></task-notification>` } }), owner = (id, content) => ({ type: 'user', uuid: id, message: { content } }), end = { type: 'assistant', uuid: 'e', message: { content: [{ type: 'text', text: 'PHASE: complete' }] } };
  for (const mid of [false, true]) { const items = toItems([owner('u', 'Build'), use('f', 'frontend', '[Orders] x'), sent('f'), ...(mid ? [owner('v', 'How is it going?')] : []), use('r', 'reviewer', 'Review'), sent('r'), use('q', 'qa', 'Test'), sent('q'), over('r', 'APPROVED'), over('q', 'PASS\nTESTED: yes'), over('f', 'done'), end]);
    assert.deepEqual(items.filter(i => i.early).map(i => i.who), ['reviewer', 'qa'], String(mid)); assert.match(missing(items, TEAM), /reviewed the last change of Orders/); assert.equal(items.find(i => i.who).job, 'Orders: x'); }
});

test('after a stop the manager hears of each agent that was cut off, not of one for each name', () => {
  const at = (id, part, status, more) => ({ kind: 'tool', who: 'frontend', id, agentId: id, part, job: `${part ? `${part}: ` : ''}screens`, status, ...more }), say = (...x) => cutOff([{ kind: 'user', text: 'Build' }, ...x]);
  assert.match(say(at('a', 'Orders', 'failed'), at('b', 'Stock', 'failed'), at('c', 'Mail', 'done')), /report: frontend \(Orders: screens\), frontend \(Stock: screens\)\. That/); assert.equal(say(at('a', 'Orders', 'failed'), at('b', 'Orders', 'done')), '', 'done again'); assert.match(say(at('a', 'Orders', 'failed'), at('b', 'Stock', 'done')), /Orders/);
  assert.equal(say(at('a', 'Orders', 'failed'), at('c', 'Orders', 'done', { agentId: 'a', job: 'Continue with a new message' })), ''); assert.match(say(at('a', 'Orders', 'done'), at('c', 'Orders', 'failed', { agentId: 'a', job: 'Continue with a new message' })), /Orders: Continue/); assert.match(say(at('a', '', 'failed'), at('b', '', 'done', { beside: ['a'] })), /stopped/);
});

/* In a trial the manager had only one half look after a repair, twice. It was told at the end of the phase, and the other half then took an hour of its own. */
test('the half that nobody has begun is named while the other one is at work', async () => {
  const { Runner } = await import('../server/runner.js'), item = (id, who, job, status = 'done', more = {}) => ({ kind: 'tool', name: 'Agent', id, agentId: `a-${id}`, who, job, status, result: YES[who] || 'done', ...headOf(job).half ? { half: headOf(job).half } : {}, ...more }), call = (id, to, message, more = {}) => ({ kind: 'tool', name: 'SendMessage', id, detail: JSON.stringify({ to, message }), status: 'running', ...more });
  const build = item('f', 'frontend', 'Build'), S = item('s', 'qa', '[all: server] data'), C = item('c', 'qa', '[all: screens] sizes'), fix = item('g', 'frontend', 'Repair'), run = x => ({ ...x, status: 'running', result: undefined });
  for (const [want, ...items] of [['screens', build, run(S)], ['server', build, run(C)], ['', build, run(S), run(C)], ['', build, S, C], ['screens', build, S, C, fix, { ...run(S), id: 's2' }], ['screens', build, S, C, fix, call('m', 'a-s', 'Look again')], ['', build, S, C, fix, call('m', 'a-s', 'Look again'), call('n', 'a-c', 'Look again')],
    ['', build, run(item('q', 'qa', '[all] everything'))], ['', build, S, C, run(fix), call('m', 'a-s', 'Look again')], ['', run(S)], ['', build, item('r', 'reviewer', '[all] x')], ['', build, S, C, fix, call('m', 'nobody', 'Look again')], ['', build, S, C, fix, call('m', 'a-s', 'Look again', { status: 'failed' })]]) assert.equal(halfAlone(items), want, JSON.stringify(items.map(i => [i.job || i.detail, i.status])));
  /* the manager reads it before it rests, once for each repair, and only in a phase of a product */
  const rests = Runner.prototype.rests, l = (items, more = {}) => ({ chat: { phase: true }, items, tools: new Map(items.filter(i => i.status === 'running').map(i => [i.id, i])), ...more }), started = { tool_name: 'Agent', tool_use_id: 's', tool_input: { run_in_background: true } }, woke = { tool_name: 'SendMessage', tool_use_id: 'm', tool_input: {} };
  const a = l([build, run(S)]); assert.match(rests(a, started).hookSpecificOutput.additionalContext, /Start "\[all: screens\]" now as well/); assert.equal(rests(a, started).continue, false, 'said once'); assert.equal(rests(l([build, run(S)], { chat: {} }), started).continue, false); assert.equal(rests(l([build, run(S), run(C)]), started).continue, false);
  const b = l([build, S, C, fix, call('m', 'a-s', 'Look again')]); assert.match(rests(b, woke).hookSpecificOutput.additionalContext, /all: screens/); assert.deepEqual(rests(b, woke), {}); assert.deepEqual(rests(l([build, S, C, fix, call('m', 'a-s', 'x'), call('n', 'a-c', 'x')]), woke), {}, 'the other message is still on its way');
});
