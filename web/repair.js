/* The switch under a pull request: failed checks are repaired without a press each time. What it does is said before it is on. */
import { tr } from '/lang.js';

export function repairSwitch({ el, post, guard, dialog, refresh }, t, free) {
  const r = t.pull.pr.repair, on = !!r?.on, turn = async v => { await post('/api/task/pull/repair', { id: t.id, on: v }); await refresh(); };
  const say = on ? r.team ? `Try ${r.tries} of 3: the team repairs the failed checks. Then the fix goes to GitHub.` : r.tries ? `It is on. ${r.tries} of 3 tries are used. BotMates looks at the checks.` : 'It is on. When checks fail, the team repairs them and the fix goes to GitHub.' : r?.why ? `It has switched itself off. ${r.why}` : 'Off. Nothing goes to the team or to GitHub before you press a button.';
  const ask = () => dialog('Repair failed checks by itself?', 'This is only for this pull request. You can switch it off at any time.', [el('ul', { className: 'plainlist' },
    el('li', {}, 'When checks fail on GitHub, the team gets their names and logs and repairs the cause in its own copy.'), el('li', {}, 'When the team has finished, BotMates sends the fix to this pull request without asking you again. That happens at most 3 times.'), el('li', {}, 'It stops and tells you why when the review or the test says no, when nothing changes, when the same check fails in the same way again, or when something needs your eyes.'),
    el('li', {}, 'Comments of other people are never acted on by itself. Merging stays with you.')), el('p', { className: 'fine' }, 'The logs come from GitHub, and other programs may have written them. So the team may ask you before some of its steps. It uses your Claude plan like any other work.'), el('p', { className: 'fine' }, 'The fix runs in the checks on GitHub before you have read it, with the keys those checks may use. Leave this off where that is too much.')], 'Switch it on', () => turn(true));
  const box = el('input', { type: 'checkbox', className: 'switch', checked: on, disabled: !on && !free, onchange: guard(async () => { if (!box.checked) return turn(false).catch(e => { box.checked = true; throw e; }); box.checked = false; ask(); }) });
  return el('label', { className: `byself${r?.why && !on ? ' ended' : ''}` }, el('span', {}, el('b', {}, 'Repair failed checks by itself'), el('small', {}, tr(say))), box);
}
