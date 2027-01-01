/* Work that stopped because the Claude plan is used up goes on by itself when the plan is full again. */
const FULL = /(hit|reached) your (?:[\w-]+ ){0,4}limit|usage limit (?:is )?reached|(?:session|weekly|5-hour) limit reached/i, MOST = 3;
/* A start that failed, for example because the chat was still open somewhere: soon again, and then the owner is asked. */
const MISSED = [1, 5, 15].map(m => m * 60000);
/* The way to Claude was gone, or Claude had a fault of its own. Nothing here is wrong with the task, so it is worth another try. A wrong key or a missing right is not. */
const AWAY = /connection (?:error|was|lost|closed|reset)|unable to connect|network error|fetch failed|socket hang up|timed? ?out|\b(?:ECONN\w+|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|EPIPE)\b|overloaded|internal server error|\b(?:API Error|status)[: ]+(?:5\d\d)\b|service unavailable/i;
export const away = (text, status) => status >= 500 || !(status >= 400) && AWAY.test(String(text || ''));
const WAITS = [1, 5, 15, 30, 60].map(m => m * 60000);
export const usedUp = text => FULL.test(String(text || ''));
/* The latest moment at which every used-up part of the plan is full again. */
export function fullAgain(text, limits, now = Date.now()) {
  const said = Number(String(text).match(/limit reached\|(\d{10,13})/)?.[1] || 0), at = said ? said < 1e12 ? said * 1000 : said : Math.max(0, ...(limits?.windows || []).filter(w => w.left <= 1 && w.resets).map(w => w.resets));
  return at > now && at < now + 8 * 86400000 ? at : 0;
}
export class Resume {
  constructor({ store, limits, go, busy, changed = () => {}, room = () => true }) { Object.assign(this, { store, limits, go, busy, changed, room }); }
  get on() { return this.store.data.goOn !== false; }
  turn(on) { this.store.data.goOn = !!on; if (!on) for (const c of this.store.data.chats) if (c.goOnAt) { delete c.goOnAt; delete c.goOnMissed; delete c.inTurn; this.changed(c); } this.store.save(); }
  async hit(chat, text) {
    if (chat.agent || !this.on || chat.interrupted === 'budget') return; chat.interrupted = 'limit'; this.store.save(); this.changed(chat); if ((chat.goOnTries || 0) >= MOST) return;
    let l = null; try { l = await this.limits(); } catch { /* without a time it waits for the owner */ }
    const at = fullAgain(text, l); if (!at || chat.interrupted !== 'limit' || this.busy(chat) || chat.work?.state === 'removed') return; chat.goOnAt = at + 60000; this.store.save(); this.changed(chat);
  }
  /* The connection broke, or Claude Code ended in the middle. A few tries, each later than the last; they count until the whole work has ended well, so it can never go round for ever. */
  lost(chat, now = Date.now()) {
    if (chat.agent || !this.on || !chat.interrupted || ['budget', 'limit', 'stopped'].includes(chat.interrupted) || chat.work?.state === 'removed') return; const n = chat.lostTries || 0; if (n >= WAITS.length) return;
    chat.lostTries = n + 1; chat.goOnAt = now + WAITS[n]; this.store.save(); this.changed(chat);
  }
  settled(chat) { if (chat.lostTries) { delete chat.lostTries; this.store.save(); } }
  /* any other start of this chat, or finished work, ends the waiting */
  clear(chat, done) { if (!chat.goOnAt && !chat.goOnWhy && !(done && chat.goOnTries)) return; delete chat.goOnAt; delete chat.goOnWhy; delete chat.goOnMissed; delete chat.inTurn; if (done) delete chat.goOnTries; this.store.save(); this.changed(chat); }
  /* Everything that stopped without the owner's wish goes on, as many at once as there is room for; the rest waits for its turn. */
  async all(now = Date.now()) { const some = this.store.data.chats.filter(c => this.stranded(c)); for (const c of some) { c.goOnAt = now; c.inTurn = true; } if (some.length) { this.store.save(); for (const c of some) this.changed(c); await this.tick(now); } return some.length; }
  stranded(c) { return !!(c.work && c.interrupted && !c.goOnAt && !['budget', 'stopped'].includes(c.interrupted) && ['ready', 'added'].includes(c.work.state) && !this.busy(c)); }
  async tick(now = Date.now()) { if (this.ticking) return; this.ticking = true; try { await this.pass(now); } finally { this.ticking = false; } }
  /* It did not even start. The owner reads why, and what may be over in a moment is tried again. */
  missed(c, e, full, now) {
    if (e.halted) { c.interrupted = 'stopped'; delete c.goOnMissed; delete c.goOnWhy; return; } c.goOnWhy = String(e.why || e.message || '').slice(0, 300); if (c.lostTries) return this.lost(c, now);
    if (!full || e.budget || e.trust || !this.on) return; c.goOnTries--; const n = c.goOnMissed || 0; if (n < MISSED.length) { c.goOnMissed = n + 1; c.goOnAt = now + MISSED[n]; } else delete c.goOnMissed;
  }
  async pass(now) {
    for (const c of this.store.data.chats.toSorted((a, b) => !!b.urgent - !!a.urgent)) {
      if (!c.goOnAt || c.goOnAt > now) continue; if (c.inTurn && !this.busy(c) && !this.room()) continue; delete c.goOnAt; delete c.inTurn; if (this.busy(c) || c.work?.state === 'removed' || c.interrupted === 'budget') { this.store.save(); continue; }
      const full = c.interrupted === 'limit'; if (full) c.goOnTries = (c.goOnTries || 0) + 1; this.store.save();   /* counted first, so it can never go round for ever; a lost connection has its own count */
      try { await this.go(c); delete c.goOnMissed; delete c.goOnWhy; } catch (e) { console.error('Could not go on by itself:', e.message); this.missed(c, e, full, now); } this.store.save(); this.changed(c);
    }
  }
}
