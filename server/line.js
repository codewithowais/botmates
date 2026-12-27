/* Messages that wait in line behind the work of a chat, and go out one after another when the step before is finished.
   The line is kept with the chat, so a restart does not lose it. A message leaves the line in the very moment the team gets it (runner.send, "take"), so it can never go out twice. */
import { randomUUID } from 'node:crypto';
import { UserError } from './store.js';

const MOST = 20, LONGEST = 60000, LEASE = 45000;
export const WHY = {
  stopped: 'You stopped the team.', circle: 'BotMates stopped the work, because the same step kept repeating.', budget: 'The limit in dollars is reached.', limit: 'Your Claude plan is used up.',
  crashed: 'Claude Code stopped in the middle of the work.', closed: 'BotMates was closed in the middle of the work.', error: 'The last step did not finish.',
};
const reasonOf = c => c.interrupted === true ? 'closed' : c.interrupted || '';

export class Line {
  /* send: (chat, text, take) => what runner.send answers. pause: the moment in which a stop, a limit or a new question can still show itself */
  constructor({ store, runner, send, changed = () => {}, closing = () => false, pause = 400 }) { Object.assign(this, { store, runner, sendOn: send, changed, closing, pause }); this.going = new Map(); this.open = new Map(); this.timers = new Map(); }
  of(c) { return c.line || []; }
  view(c) { return this.of(c).length ? { items: c.line.map(({ id, text, n }) => ({ id, text, n })), held: c.lineHeld || '' } : null; }
  /* for the lists of tasks: only how many, why they wait, and how the first one begins */
  short(c) { return this.of(c).length ? { n: c.line.length, held: c.lineHeld || '', first: c.line[0].text.replace(/\s+/g, ' ').slice(0, 90) } : null; }
  save(c) { if (c.line && !c.line.length) { delete c.line; delete c.lineHeld; } this.store.save(); this.changed(c); }
  chat(id) { const c = this.store.chat(id); if (c.agent) throw new UserError('Only a task or a chat with the manager can have messages in line.'); if (c.work && ['removed', 'failed', 'cloud'].includes(c.work.state)) throw new UserError('This task cannot take messages any more.'); return c; }
  one(c, id) { const x = this.of(c).find(x => x.id === id); if (!x) throw new UserError('This message is not in line any more. It was sent or removed.'); return x; }
  clean(text) { const t = String(text || '').trim(); if (!t) throw new UserError('Write a message first.'); if (t.length > LONGEST) throw new UserError('This message is too long to wait in line. Shorten it to 60,000 characters.'); return t; }

  /* ---- what the owner does ---- */
  add(chatId, text) { const c = this.chat(chatId), t = this.clean(text); if (this.of(c).length >= MOST) throw new UserError(`Up to ${MOST} messages can wait in line.`); (c.line ||= []).push({ id: randomUUID(), text: t, n: 1, at: Date.now() }); this.save(c); this.soon(c); return this.view(c); }
  /* While the owner changes a message it does not go out. The page says again and again that it is still open. */
  touch(chatId, id, on) { const c = this.chat(chatId); if (on) { this.one(c, id); this.open.set(id, Date.now() + LEASE); } else { this.open.delete(id); this.soon(c); } }
  edit(chatId, id, text, n) { const c = this.chat(chatId), x = this.one(c, id), t = this.clean(text); if (x.n !== Number(n)) throw new UserError('This message was changed on another page meanwhile. Look at it again.'); x.text = t; x.n++; this.open.delete(id); this.save(c); this.soon(c); return this.view(c); }
  move(chatId, ids) { const c = this.chat(chatId), at = x => { const i = (Array.isArray(ids) ? ids : []).indexOf(x.id); return i < 0 ? 1e9 : i; }; if (c.line) { c.line = c.line.map((x, i) => [x, at(x), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]); this.save(c); } return this.view(c); }
  remove(chatId, id) { const c = this.chat(chatId); this.one(c, id); c.line = c.line.filter(x => x.id !== id); this.open.delete(id); this.save(c); return this.view(c); }
  /* right now, into the work that is going on, in the same way as a message from the message box */
  async now(chatId, id) { const c = this.chat(chatId); this.one(c, id); if (this.asks(c)) throw new UserError('The team has asked you something. Answer that first.'); const was = c.lineHeld, r = await this.give(c, id, () => !this.asks(c) && c.lineHeld === was); if (r.elsewhere) throw new UserError(this.away(r)); if (r.off && this.of(c).some(x => x.id === id)) throw new UserError('It was not sent. The team was stopped, has asked you something, or the message was changed.'); return this.view(c); }
  /* the owner lets the line go on after it was held */
  async go(chatId) {
    const c = this.chat(chatId); if (!this.of(c).length) return this.view(c); const was = c.lineHeld; delete c.lineHeld; this.save(c); if (this.runner.status(c.id) !== 'idle') return this.view(c);
    try { const r = await this.give(c, c.line[0].id, () => this.runner.status(c.id) === 'idle'); if (r.elsewhere) throw new UserError(this.away(r)); return this.view(c); } catch (e) { if (this.of(c).length) { c.lineHeld ||= e.budget ? 'budget' : was || e.message; this.save(c); } throw e; }
  }
  away(r) { return `This chat is open in ${r.elsewhere.app}. Close it there first.`; }
  asks(c) { return this.runner.status(c.id) === 'waiting'; }

  /* ---- what happens around it ---- */
  hold(c, why) { if (!this.of(c).length || c.lineHeld === why) return; c.lineHeld = why; this.save(c); }
  free(c) { if (c.lineHeld) { delete c.lineHeld; this.save(c); } }
  drop(c) { if (c.line) { c.line = []; this.save(c); } }
  /* A step ended. Without a reason it ended well. */
  over(c, why = '') { if (c.agent || !this.of(c).length) return; if (why) this.hold(c, ['budget', 'limit', 'crashed'].includes(c.interrupted) ? c.interrupted : why); else this.soon(c); }
  soon(c) { if (!this.of(c).length || this.timers.has(c.id)) return; this.timers.set(c.id, setTimeout(() => { this.timers.delete(c.id); this.next(c).catch(e => console.error('A message in line could not go out:', e)); }, this.pause)); }
  tick() { for (const c of this.store.data.chats) if (c.line?.length) this.next(c).catch(e => console.error('A message in line could not go out:', e)); }
  ready(c) { return !this.closing() && !c.lineHeld && this.runner.status(c.id) === 'idle' && !['queued', 'copying'].includes(c.work?.state) && this.store.data.projects.some(p => p.id === c.projectId); }
  async next(c) {
    if (!this.of(c).length || this.going.has(c.id)) return; if (c.work?.state === 'removed') return this.drop(c); if (!this.ready(c)) return; if (c.work && !c.work.dir) return;
    if (c.interrupted) return this.hold(c, reasonOf(c)); const x = c.line[0]; if ((this.open.get(x.id) || 0) > Date.now()) return;
    try { const r = await this.give(c, x.id, () => this.ready(c) && !c.interrupted && c.line?.[0]?.id === x.id && !((this.open.get(x.id) || 0) > Date.now())); if (r.elsewhere) this.hold(c, this.away(r)); else if (r.off) this.soon(c); }
    catch (e) { if (!(e instanceof UserError)) console.error(e); this.hold(c, e.budget ? 'budget' : e.message); }
  }
  /* One at a time for each chat. "may" is asked in the last moment, after everything that takes time: the owner may have changed the line, or the team may have asked something. */
  async give(c, id, may) {
    if (this.going.has(c.id)) throw new UserError('A message is being sent right now. Wait a moment.'); const x = this.one(c, id), text = x.text; this.going.set(c.id, id); this.changed(c);
    try { return await this.sendOn(c, text, () => { if (!may() || !this.of(c).includes(x) || x.text !== text) return false; c.line = c.line.filter(o => o !== x); this.open.delete(id); if (!c.line.length) { delete c.line; delete c.lineHeld; } return true; }) || {}; }
    finally { this.going.delete(c.id); this.changed(c); }
  }
  closeAll() { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }
}
