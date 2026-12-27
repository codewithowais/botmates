/* The limit in dollars: its settings, and the question when it is reached. */
import { tr } from '/lang.js';
const money = n => `$${n.toFixed(2)}`;
export function budgetSettings({ el, api, post, guard, toast, row, box }) {
  return async function fill(b) {
    const r = await api('GET', '/api/budget'), input = (k, name) => { const i = el('input', { type: 'number', min: 0, max: 10000, step: 'any', inputMode: 'decimal', value: r[k] || '', placeholder: 'Off' }); i.setAttribute('aria-label', tr(name)); i.onchange = save; return i; };
    const today = el('small', { className: 'today' }), tell = x => { today.textContent = tr(`Used today: about ${money(x.today)}`); };
    const save = guard(async () => { try { tell(await post('/api/budget', { task: task.value, day: day.value })); toast('Saved.'); } catch (e) { await fill(b); throw e; } });
    const task = input('task', 'Limit for one task in dollars'), day = input('day', 'Limit for one day in dollars'), dollars = i => el('span', { className: 'dollars' }, '$', i); tell(r);
    const each = row('Limit for one task', 'At this price the task finishes its step, stops, and asks you. Empty means no limit.', dollars(task)), all = row('Limit for one day', 'For all work of BotMates together. New tasks wait too.', dollars(day)); all.firstChild.append(today);
    b.replaceChildren(box(each, all), el('p', { className: 'fine' }, 'The price is an estimate at API prices, also with a Claude plan, where you are not billed for each answer. The exact number comes only after a turn, so work can go a little over the limit. Codex and models of other services are not counted.'));
  };
}
/* the two answers: go on with more, or leave it */
export function budgetActions({ act, post, info, id, refresh }) {
  return [info.more && act(`Go on with ${info.more}`, async () => { await post('/api/budget/more', { chatId: id, go: true }); await refresh(); }, true), act('Leave it', async () => { await post('/api/budget/leave', { chatId: id }); await refresh(); })].filter(Boolean);
}
/* a message that could not be sent, because the limit is reached */
export function askBudget({ dialog, post, toast, refresh }, b) {
  dialog('The limit is reached', `${b.words} Nothing was sent.`, [], `Allow ${b.more}`, async () => { await post('/api/budget/more', { chatId: b.chatId }); toast('Allowed. Now send your message again.'); await refresh(); });
}
