/* What is still open at the end of a phase: many cases by hand, and many orders that a small generator makes up. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { headOf, modulesOf, openIn, scopeOf } from '../server/looks.js';
import { again, missing } from '../server/journey.js';
import { begins, cutOff } from '../server/progress.js';
import { toItems } from '../server/messages.js';

const TEAM = ['frontend', 'reviewer', 'security-reviewer', 'qa'], YES = { reviewer: 'APPROVED', 'security-reviewer': 'APPROVED', qa: 'PASS\nTESTED: yes' }, NO = { reviewer: 'CHANGES NEEDED', 'security-reviewer': 'CHANGES NEEDED', qa: 'FAIL\nTESTED: yes' };
/* "who job", one after the other. ! no, ~ no verdict, x cut off, ? nothing tried, < began while somebody built, @a the agent a, | at the same time as the one before */
const story = (...lines) => { const items = [{ kind: 'user', text: 'Build' }]; lines.forEach((l, k) => { const [, twin, who, agent, mark, job] = /^(\|?)([frsq])(@\w+)?([!~x?<]*) (.*)$/.exec(l), full = { f: 'frontend', r: 'reviewer', s: 'security-reviewer', q: 'qa' }[who], id = `i${k}`, agentId = agent || id, was = items.find(i => i.agentId === agentId);
  const t = { kind: 'tool', name: was ? 'SendMessage' : 'Agent', id, agentId, who: full, job: was ? 'Continue with a new message' : job, detail: job, status: mark.includes('x') ? 'failed' : 'done', result: mark.includes('!') ? NO[full] : mark.includes('~') ? 'Fine.' : mark.includes('?') ? 'Blocked\nTESTED: no' : YES[full] || 'done' };
  begins([], t, was); if (mark.includes('<')) t.early = true; if (twin) t.beside = [items.at(-1).id]; items.push(t); }); return missing([...items, { kind: 'text', text: 'PHASE: complete' }], TEAM); };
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
    /* a name that no builder had counts for itself only */
    [/reviewed the last change of Orders and Stock/, ...two, 'r Order list: review', 'q [all] x'], ['', 'f [Search and filter] x', 'r [Search and filter] x', 'q [search and filter] test'],
  ]);
  const both = story(...two, 's! [all] x', 'f Repair both'); assert.match(both, /^Nobody has reviewed .* Nobody has tested .* security-reviewer still says/, 'all of it at once, not a round for each'); assert.match(again(both), /every point of the phase again/);
  assert.match(story(...two, 'q [all] x'), /begins with "\[all\]"/, 'the way out stands in the message'); assert.match(again('Nobody has reviewed the last change of Orders.'), /descriptions that begin with "\[all\]"/);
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
    [/could not be done/, b, 'r x', 'q? x'], ['', b, 'r x', 'q? x', 'q x'], ['', b, 'r x', 'q@a? x', 'q@a x'], ['', b, 'r~ x', b, 'r x', q], ['', b, 's~ x', b, 'r x', q], [/still says/, b, 'r x', 'q x', 'q! x'],
  ]);
});

test('in any order: never finished while a module lacks a look or a yes, and one fresh look at everything always finishes', () => {
  let seed = 7; const any = n => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % n), of = a => a[any(a.length)], MODULES = ['orders', 'stock', 'mail']; let done = 0, open = 0;
  for (let round = 0; round < 30000; round++) {
    const modules = MODULES.slice(0, any(4)), scope = () => !modules.length || !any(3) ? null : [of(any(5) ? modules : ['other'])], list = [], agents = [];
    for (let k = 0, n = 1 + any(9); k < n; k++) { const id = `${k}`; if (!any(3)) { list.push({ build: true, scope: scope() }); continue; }
      const old = agents.length && !any(4) && of(agents), at = old ? old.at : 3 + any(2), x = { at, who: old ? old.who : at === 4 ? 'qa' : 'reviewer', id, agent: old ? old.agent : id, scope: old ? old.scope : scope(), said: of(['yes', 'yes', 'yes', 'yes', 'no', 'mute', 'cut', ...(at === 4 ? ['none', 'part'] : [])]), early: !any(5) }; if (list.at(-1)?.at === at && !any(4)) x.beside = [list.at(-1).id]; agents.push(x); list.push(x); }
    const left = openIn(list, [3, 4], modules), say = () => JSON.stringify({ modules, list, left });
    if (left.length) open++; else { done++;
      for (const at of [3, 4]) { for (const m of modules.length ? modules : [null]) { const has = x => !x.scope || m !== null && x.scope.includes(m), from = list.reduce((a, x, k) => x.build && has(x) ? k : a, -1); assert.ok(list.some((x, k) => k > from && x.at === at && x.said === 'yes' && !x.early && has(x)), `no yes for ${m}: ${say()}`); }
        list.forEach((a, k) => { if (a.at === at && a.said === 'no') assert.ok(list.some((b, n) => n > k && b.at === at && b.said === 'yes' && !b.early && (b.agent === a.agent || list.slice(k, n).some(x => x.build))), `a no is left: ${say()}`); }); } }
    /* one fresh review and one fresh test; after a repair, when somebody said no */
    const end = [...list, ...(left.some(x => x.why === 'no') ? [{ build: true, scope: null }] : []), { at: 3, who: 'reviewer', id: 'x', agent: 'x', scope: null, said: 'yes' }, { at: 4, who: 'qa', id: 'y', agent: 'y', scope: null, said: 'yes' }]; assert.deepEqual(openIn(end, [3, 4], modules), [], say());
  }
  assert.ok(done > 300 && open > 1000, `${done} ${open}`);
});

test('the name of a module: the fixed form, a name before a colon, and words that are none', () => {
  assert.deepEqual(headOf('[Orders] the screens'), { part: 'Orders', fixed: true, job: 'Orders: the screens' }); assert.deepEqual(headOf('[all] last look'), { part: '', all: true, job: 'last look' }); assert.equal(headOf('[Or\u202eders\u200b] x').part, 'Orders');
  for (const j of ['Re-review: x', 'Second review: x', 'Whole product: x', 'Everything: x', 'Phase 2: x', 'Follow-up: x', 'Fix 3: x', 'no colon']) assert.equal(headOf(j).part, '', j); assert.equal(headOf('Login page: x').part, 'Login page');
  const names = (...jobs) => modulesOf(jobs.map(job => ({ job }))); assert.deepEqual(names('Login: x'), []); assert.deepEqual(names('[Login] x'), ['Login']); assert.deepEqual(names('Login: x', 'Total: x', 'login: y', 'Fix: z'), ['login', 'Total']); assert.deepEqual(names('[A1] x', '[B1] x', '[A1 and B1] x'), ['A1', 'B1']);
  assert.deepEqual(scopeOf({ job: 'Check Orders again' }, ['Orders', 'Stock']), ['orders']); assert.equal(scopeOf({ job: 'Check reorders' }, ['Orders', 'Stock']), null);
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
