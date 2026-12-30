/* What is still open at the end of a phase: many cases by hand, and many orders that a small generator makes up. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { headOf, looksAt, modulesOf, openIn, touches } from '../server/looks.js';
import { again, missing } from '../server/journey.js';
import { begins, cutOff } from '../server/progress.js';
import { toItems } from '../server/messages.js';

const TEAM = ['frontend', 'reviewer', 'security-reviewer', 'qa'], YES = { reviewer: 'APPROVED', 'security-reviewer': 'APPROVED', qa: 'PASS\nTESTED: yes' }, NO = { reviewer: 'CHANGES NEEDED', 'security-reviewer': 'CHANGES NEEDED', qa: 'FAIL\nTESTED: yes' };
/* "who job", one after the other. ! no, ~ no verdict, x cut off, ? nothing tried, < began while somebody built, @a the agent a, | at the same time as the one before */
const story = (...lines) => { const items = [{ kind: 'user', text: 'Build' }]; lines.forEach((l, k) => { const [, twin, who, agent, mark, job] = /^(\|?)([frsq])(@\w+)?([!~x?<w]*) (.*)$/.exec(l), full = { f: 'frontend', r: 'reviewer', s: 'security-reviewer', q: 'qa' }[who], id = `i${k}`, agentId = agent || id, was = items.find(i => i.agentId === agentId);
  const t = { kind: 'tool', name: was ? 'SendMessage' : 'Agent', id, agentId, who: full, job: was ? 'Continue with a new message' : job, detail: was ? JSON.stringify({ to: agentId, message: job }, null, 2) : job, status: mark.includes('x') ? 'failed' : 'done', result: mark.includes('w') ? 'FAIL\nNothing was tested on a phone.' : mark === '!?' ? 'FAIL\nTESTED: no' : mark.includes('!') ? NO[full] : mark.includes('~') ? 'Fine.' : mark.includes('?') ? 'Blocked\nTESTED: no' : YES[full] || 'done' };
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
    [/reviewed the last change of Orders and Stock/, ...two, 'f Join the parts', 'r Join the parts: look', 'q [all] x'], ['', 'f Build', 'r Mail: work', 'q Total: work'], [/reviewed the last change of Stock\./, 'f [Stock] x', 'r Mail: work', 'q [all] x'],
    /* a name in brackets that no builder had counts for nothing */
    [/reviewed the last change of Orders and Stock/, ...two, 'r [Order list] review', 'q [all] x'], ['', 'f [Search and filter] x', 'r [Search and filter] x', 'q [search and filter] test'],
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
    /* the same one, woken with a message about everything or one module */ ['', 'f [Orders] x', 'f [Stock] x', 'r@a [Orders] x', 'q@b [Orders] x', 'r@a [all] Look at everything', 'q@b [all] now everything'], [/^Nobody has reviewed the last change of Stock\. Nobody/, 'f [Orders] x', 'f [Stock] x', 'r@a [Orders] x', 'q@b [Orders] x', 'r@a Look again', 'q@b Look again'],
    [/could not be done/, b, 'r x', 'q? x'], ['', b, 'r x', 'q? x', 'q x'], ['', b, 'r x', 'q@a? x', 'q@a x'], ['', b, 'r~ x', b, 'r x', q], ['', b, 's~ x', b, 'r x', q], [/still says/, b, 'r x', 'q x', 'q! x'],
    /* a clear FAIL stays also beside words about what could not be tried; only the fixed line TESTED: no says that the tester was held up */ [/qa still says/, b, 'r x', 'q!w x', 'q x'], ['', b, 'r x', 'q!? x', 'q x'],
  ]);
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
    ['', ...base, 'r@r [all] x', 'q [all] server', '|q@s! [all] screens', 'f Repair the screens', 'r@r [all] the repair', 'q@s [all] the repair'], [/has tested the last change/, ...base, 'r@r [all] x', 'q@t [all] server', '|q@s [all] screens', 'f Repair the screens', 'r@r [all] the repair'],
    /* the base was not right: its repair, and one last round of everything, is enough */ ['', 'f The base', 'r! Look at the base', 'f [Orders] x', '|f [Stock] x', 'f Repair the base', 'r [all] x', 'q [all] server', '|q [all] screens'],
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

test('names of any kind, on builders, looks and messages: never finished too early, and one fresh or woken round of "[all]" always finishes', () => {
  let seed = 11; const any = n => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % n), of = a => a[any(a.length)]; let done = 0, open = 0, woken = 0;
  const ODD = ['Repair', 'Fix', 'Shared', 'Join', 'Glue', 'Navigation', 'Aakhri kaam'];
  for (let round = 0; round < 12000; round++) {
    const M = ['Orders', 'Stock', 'Mail'].slice(0, any(4)), some = () => of(M).toLowerCase(), items = [{ kind: 'user', text: 'Build' }], real = [], agents = []; let n = 0, ending = false;
    /* what is really touched or looked at stands beside the words, so the reading of the words is what is tried */
    const add = (who, job, scope, said = 'yes', was) => { const id = `t${n++}`, t = { kind: 'tool', name: was ? 'SendMessage' : 'Agent', id, agentId: was ? was.agent : id, who, job: was ? 'Continue with a new message' : job, detail: was ? JSON.stringify({ to: was.agent, message: job }) : '', status: said === 'cut' ? 'failed' : 'done', result: said === 'no' ? NO[who] : said === 'mute' ? 'Fine.' : said === 'none' ? 'Blocked\nTESTED: no' : YES[who] || 'done' };
      begins([], t, was && items.find(i => i.id === was.id)); const x = { who, id: was ? was.id : id, agent: t.agentId, scope, said, at: who === 'qa' ? 4 : who === 'frontend' ? 2 : 3 }; if (x.at > 2 && !ending && !any(8)) x.early = t.early = true; if (!was) agents.push(x); items.push(t); real.push(x); return x; };
    const build = () => { const m = M.length && some(), old = agents.filter(x => x.at === 2); if (old.length && !any(4)) { const w = of(old), [text, more] = of([['Go on', []], ['[all] Repair the findings', null], [`[${of(ODD)}] Repair the findings`, null], ['x'.repeat(10), []], ...(m ? [[`Repair ${m} too`, [m]]] : [])]); return add('frontend', text, w.scope && more && [...w.scope, ...more], 'yes', w); }
      const [job, scope] = of([['Repair the findings', null], [`[${of(ODD)}] the findings`, null], [`${of(ODD)}: total`, null], ['Integration: join the parts', null], ...(m ? [[`[${m}] x`, [m]], [`[${m}] y`, [m]], [`[${m}] z`, [m]], [`Repair the total in ${m}`, [m]], [`[${of(ODD)}] total in ${m}`, null]] : [])]); return add('frontend', job, scope); };
    const look = () => { const m = M.length && some(), said = of(['yes', 'yes', 'yes', 'yes', 'yes', 'no', 'mute', 'cut']), old = agents.filter(x => x.at > 2); if (old.length && !any(4)) { const w = of(old), [text, scope] = of([['Look again', w.scope], ['[all] Look again', null], ['[Nobody] Look again', []], ...(m ? [[`[${m}] Look again`, [m]]] : [])]); return add(w.who, text, scope, said, w); }
      const odd = of(ODD), [job, scope] = of([['[all] x', null], ['Last look', null], ['Acceptance check: all flows', null], ['[Nobody] x', []], ...(real.some(x => x.at === 2) && !items.some(i => i.who === 'frontend' && i.part?.toLowerCase() === odd.toLowerCase()) && !/Repair|Fix|Join/.test(odd) ? [[`[${odd}] x`, []]] : []), ...(m ? [[`[${m}] x`, [m]], [`${m}: x`, [m]], [`Check ${m} once more`, [m]]] : [])]); return add(of(['reviewer', 'security-reviewer', 'qa']), job, scope, said); };
    const say = got => `${got}\n${items.slice(1).map((i, k) => `${i.who}${i.name === 'Agent' ? '' : `@${i.agentId}`} ${i.fixed ? '[]' : ''}${i.all ? '[all]' : ''}${i.name === 'Agent' ? i.job : i.detail} ${real[k].said}${i.early ? ' early' : ''} ${JSON.stringify(real[k].scope)}`).join('\n')}`, verdict = () => missing([...items, { kind: 'text', text: 'PHASE: complete' }], TEAM);
    /* sometimes a base first, then the division, then anything */
    if (M.length > 1 && !any(3)) { add('frontend', 'The base', null); add('reviewer', 'Look at the base', null); } if (M.length) for (const m of M) add('frontend', `[${m}] screens`, [m.toLowerCase()]); else add('frontend', 'Build it', null);
    for (let k = any(8); k > 0; k--) any(5) < 2 ? build() : look(); if (any(2)) for (const w of ['reviewer', 'qa']) add(w, '[all] x', null);
    const got = verdict(); if (got) open++; else { done++;
      for (const at of [3, 4]) { const has = (x, u) => !x.scope || x.scope.includes(u); for (const u of M.length ? M.map(x => x.toLowerCase()) : ['*']) { const from = real.findLastIndex(x => x.at === 2 && has(x, u)); assert.ok(real.some((x, k) => k > from && x.at === at && x.said === 'yes' && !x.early && has(x, u)), `no yes for ${u}: ${say(got)}`);
        real.forEach((a, k) => { if (a.at === at && a.said === 'no' && (has(a, u) || !a.scope.length)) assert.ok(real.some((b, j) => j > k && b.at === at && b.said === 'yes' && !b.early && has(b, u) && (b.agent === a.agent || b.who === a.who && real.slice(k, j).some(x => x.at === 2))), `a no is left on ${u}: ${say(got)}`); }); } } }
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
