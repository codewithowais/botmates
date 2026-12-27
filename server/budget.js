/* A limit in dollars, for one task and for one day. Claude Code says what a turn cost only when the turn is over, and a turn can be hours of work.
   So the price is estimated from the tokens each answer reports on its way, and put right with the real total when it comes. */
import { dayOf } from './extras.js';
import { UserError } from './store.js';

/* Dollars for a million tokens: read, written, read from the cache. A new kind of model counts like a dear one. */
const PRICES = [[/(fable|mythos)-5-2/, 8, 40, .2], [/fable|mythos/, 10, 50, 1], [/opus-5-[56]/, 4, 20, .2], [/opus/, 5, 25, .5], [/sonnet-5-/, 2, 10, .1], [/sonnet-5/, 2, 10, .2], [/sonnet/, 3, 15, .3], [/haiku-5/, .1, .5, .01], [/haiku/, 1, 5, .1], [/./, 5, 25, .5]];
export function priceOf(model, u = {}, written = 0) {
  const [, read, write, kept] = PRICES.find(p => p[0].test(model || '?')), long = u.cache_creation?.ephemeral_1h_input_tokens || 0, n = v => Number(v) || 0;
  /* Haiku 5.5 costs five times as much for a question of more than 100,000 tokens; each question counts by itself */
  const dear = /haiku-5/.test(model) && n(u.input_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens) > 1e5 ? 5 : 1;
  return dear * (n(u.input_tokens) * read + Math.max(n(u.output_tokens), written) * write + n(u.cache_read_input_tokens) * kept + (n(u.cache_creation_input_tokens) - long) * read * 1.25 + long * read * 2) / 1e6;
}
export const amount = v => { if (v === '' || v == null || Number(v) === 0) return 0; const n = Math.round(Number(v) * 100) / 100; if (!Number.isFinite(n) || n < .01 || n > 10000) throw new UserError('Write an amount between 0.01 and 10,000 dollars, or leave it empty.'); return n; };
export const money = n => `$${n.toFixed(2)}`;
const NEAR = .8;

export class Budget {
  constructor({ store, runner, tell = () => {}, changed = () => {} }) { Object.assign(this, { store, runner, tell, changed }); }
  get data() { return this.store.data.budget ||= { task: 0, day: 0 }; }
  read(now) { return { task: this.data.task, day: this.data.day, today: this.today(now) }; }
  save(b) { const task = amount(b.task), day = amount(b.day); Object.assign(this.data, { task, day }); delete this.data.told; for (const c of this.store.data.chats) delete c.told; this.store.save(); this.changed(); }
  /* ---- how much was used ---- */
  running(chat) { return this.runner.live.get(chat.id)?.bill?.sum || 0; }
  spent(chat) { return (chat.spent ?? chat.used?.cost ?? 0) + (chat.loose?.cost || 0) + this.running(chat); }
  today(now = Date.now()) {
    const day = dayOf(now); let sum = 0; for (const u of Object.values(this.store.data.usage?.[day] || {})) sum += u.cost || 0;
    for (const c of this.store.data.chats) if (c.loose?.day === day) sum += c.loose.cost; for (const l of this.runner.live.values()) sum += l.bill?.sum || 0; return sum;
  }
  limits(chat, now = Date.now()) {
    const d = this.data, out = [], more = d.more?.day === dayOf(now) ? d.more.to : 0;
    if (d.task && chat?.work) { const limit = Math.max(d.task, chat.allowed || 0); out.push({ kind: 'task', used: this.spent(chat), limit, step: d.task }); }
    if (d.day) { const limit = Math.max(d.day, more); out.push({ kind: 'day', used: this.today(now), limit, step: d.day }); }
    return out;
  }
  over(chat, now) { return this.limits(chat, now).filter(l => l.used >= l.limit); }
  /* today's money is used, so no new task begins */
  full(now) { return this.over(null, now).length > 0; }
  /* ---- the question to the owner ---- */
  offer(chat, over = this.over(chat)) {
    if (!over.length) return null; const words = over.map(l => l.kind === 'task' ? `This task has used about ${money(l.used)}. Its limit is ${money(l.limit)}.` : `All work today has used about ${money(l.used)}. The limit for one day is ${money(l.limit)}.`);
    return { chatId: chat.id, words: words.join(' '), more: over.map(l => `${money(l.step)} more${l.kind === 'day' ? ' today' : over.length > 1 ? ' for this task' : ''}`).join(' and ') };
  }
  view(chat) { return chat.interrupted === 'budget' ? this.offer(chat) || { chatId: chat.id, words: '', more: '' } : chat.work?.state === 'queued' ? this.offer(chat, this.over(null)) : null; }
  allow(chat, now = Date.now()) {
    for (const l of this.over(chat, now)) { const to = Math.max(l.used, l.limit) + l.step; if (l.kind === 'task') { chat.allowed = to; delete chat.told; } else { this.data.more = { day: dayOf(now), to }; delete this.data.told; } }
    this.store.save(); this.changed();
  }
  /* The owner leaves it where it is. It can still go on later, and is asked about again then. */
  leave(chat) { if (chat.interrupted === 'budget') { chat.interrupted = 'stopped'; this.store.save(); this.changed(chat); } }
  /* Before any message, also one that BotMates sends by itself. */
  gate(chat) {
    const offer = this.offer(chat); if (!offer) return;
    if (chat.interrupted) { chat.interrupted = 'budget'; delete chat.goOnAt; this.store.save(); this.changed(chat); }
    throw Object.assign(new UserError(offer.words), { budget: offer });
  }
  /* ---- listening to the work ---- */
  hear(l, m) {
    const b = l.bill ||= { by: new Map(), sum: 0 }, e = m.type === 'stream_event' && !m.parent_tool_use_id ? m.event : null;
    if (l.priced) {
      if (e?.type === 'message_start' && e.message?.id) { b.now = { id: e.message.id, model: e.message.model, usage: e.message.usage || {} }; this.note(b, b.now.id, b.now.model, b.now.usage); }
      else if (e?.type === 'message_delta' && b.now) this.note(b, b.now.id, b.now.model, b.now.usage = { ...b.now.usage, ...Object.fromEntries(Object.entries(e.usage || {}).filter(([, v]) => v != null)) });
      else if (m.type === 'assistant' && m.message?.id && m.message.usage) this.note(b, m.message.id, m.message.model, m.message.usage, m.message.content);
    }
    if (m.type === 'result') { for (const x of b.by.values()) x.done = x.cost; b.sum = 0; }   /* the real total is known now */
    this.check(l, m);
  }
  note(b, id, model, usage, content = []) {
    const x = b.by.get(id) || { cost: 0, done: 0, letters: 0 }; b.by.set(id, x);
    /* an agent's messages come in pieces, and the count of what it wrote is only right in the last one */
    for (const c of Array.isArray(content) ? content : []) x.letters += c.type === 'text' ? c.text.length : c.type === 'tool_use' ? JSON.stringify(c.input || {}).length : 0;
    const cost = Math.max(x.cost, priceOf(model, usage, x.letters / 4)); b.sum += Math.max(0, cost - x.done) - Math.max(0, x.cost - x.done); x.cost = cost;
  }
  /* It ended without a total: the estimate is kept until the next total shows whether it holds this part. */
  closed(l) { const sum = l.bill?.sum; if (!sum) return; l.bill.sum = 0; for (const x of l.bill.by.values()) x.done = x.cost; const c = l.chat; c.loose = { cost: (c.loose?.cost || 0) + sum, day: dayOf(Date.now()) }; this.store.save(); }
  check(l, m) {
    if (!this.data.task && !this.data.day) { l.broke = false; return; } if (m.type === 'stream_event' && !/^message_/.test(m.event?.type || '')) return;
    const { chat } = l, all = this.limits(chat), over = all.filter(x => x.used >= x.limit);
    for (const x of all) {
      if (x.used < x.limit * NEAR || x.used >= x.limit) continue; const mark = `${dayOf(Date.now())} ${x.limit}`, has = x.kind === 'task' ? chat.told === x.limit : this.data.told === mark; if (has) continue;
      if (x.kind === 'task') chat.told = x.limit; else this.data.told = mark; this.store.save();
      const text = x.kind === 'task' ? `This task has used about ${money(x.used)} of its limit of ${money(x.limit)}.` : `All work today has used about ${money(x.used)} of the limit of ${money(x.limit)} for one day.`; this.runner.add(l, { kind: 'notice', id: crypto.randomUUID(), text }); this.tell(chat, x.kind === 'task' ? `Close to its limit, about ${money(x.used)} of ${money(x.limit)} used` : `Close to the limit for today, about ${money(x.used)} of ${money(x.limit)} used`);
    }
    if (!over.length) { l.broke = false; return; }
    if (!l.working) { const held = l.broke && l.held; l.broke = l.held = false; if (held) this.stopped(l, over); return; }   /* it gave up because its next step was refused */
    if (l.stopping) return; l.broke = true;
    /* The step that is running may finish. When none is, nothing is cut in half. */
    const pause = m.type === 'user' || m.type === 'result' || m.subtype === 'task_notification', runs = [...l.tools.values(), ...l.inner.values()].some(t => !t.who && t.status === 'running');
    if (pause && !runs && !l.pending.size) { const why = this.words(over); l.broke = l.held = false; this.mark(chat); this.runner.stop(chat.id, why).catch(() => {}).finally(() => this.mark(chat)); }
  }
  words(over) { return `${over.map(x => x.kind === 'task' ? `This task reached its limit of ${money(x.limit)}, with about ${money(x.used)} used.` : `The limit of ${money(x.limit)} for one day is reached, with about ${money(x.used)} used.`).join(' ')} The last step was finished, and everything done so far is saved.`; }
  stopped(l, over) { this.runner.add(l, { kind: 'notice', id: crypto.randomUUID(), text: this.words(over) }); this.mark(l.chat); }
  /* only the owner starts it again */
  mark(chat) { chat.interrupted = 'budget'; delete chat.goOnAt; this.store.save(); this.changed(chat); }
  refuse(l) { if (!l.broke) return ''; l.held = true; return 'The owner\u2019s limit in dollars is reached. Start no further step. Stop now; the owner decides whether this goes on.'; }
}
