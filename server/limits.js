/* How much of the Claude plan is left. Claude Code is asked for it, without sending a message, so asking uses nothing up. */
import os from 'node:os';
import { kit } from './kit.js';

const FRESH = 4 * 60000, NAMES = { five_hour: 'This session', seven_day: 'This week', seven_day_opus: 'Opus this week', seven_day_sonnet: 'Sonnet this week' };
export function readLimits(u) {
  if (!u?.rate_limits_available || !u.rate_limits) return { available: false, plan: u?.subscription_type || null };
  const windows = Object.entries(NAMES).flatMap(([id, name]) => { const w = u.rate_limits[id]; if (!Number.isFinite(w?.utilization)) return []; const at = Date.parse(w.resets_at || ''); return [{ id, name, left: Math.max(0, Math.min(100, Math.round(100 - w.utilization))), resets: Number.isFinite(at) ? at : null }]; });
  return { available: windows.length > 0, plan: u.subscription_type || null, windows };
}
export class Limits {
  constructor({ query, options, wait = 25000 }) { Object.assign(this, { query, options, wait }); this.last = null; this.job = null; }
  /* a limit was mentioned during the work, so the kept numbers are old */
  stale() { if (this.last) this.last.at = 0; }
  async get(now = false) {
    if (!now && this.last && Date.now() - this.last.at < FRESH) return this.last; if (this.job) return this.job;
    this.job = this.ask().then(r => { if (r.available || !this.last?.available) this.last = { ...r, at: Date.now() }; else this.last = { ...this.last, old: true, at: Date.now() }; return this.last; }).finally(() => { this.job = null; }); return this.job;
  }
  async ask() {
    try { await kit(); } catch { return { available: false }; }
    let open, timer; const hold = new Promise(r => { open = r; }), q = this.query({ prompt: (async function* () { await hold; })(), options: { cwd: os.tmpdir(), settingSources: [], persistSession: false, tools: [], ...this.options() } });
    try {
      const f = q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET; if (typeof f !== 'function') return { available: false };
      return readLimits(await Promise.race([f.call(q, { skipBehaviors: true }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), this.wait); })]));
    } catch { return { available: false }; } finally { clearTimeout(timer); open(); q.close?.(); }
  }
}

/* The work goes on until the Claude plan is used up, and then waits for the next window by itself. So the owner hears in time: at half, and then at every tenth. */
const HALF = 50, STEP = 10, WORDS = {
  five_hour: n => `${n}% of your Claude plan for this session is used. The work goes on until it is used up, and then waits by itself for the next one.`,
  seven_day: n => `${n}% of your Claude plan for this week is used. The work goes on until it is used up, and then waits by itself for the next one.`,
  seven_day_opus: n => `${n}% of your Claude plan for Opus this week is used. The work goes on until it is used up, and then waits by itself for the next one.`,
  seven_day_sonnet: n => `${n}% of your Claude plan for Sonnet this week is used. The work goes on until it is used up, and then waits by itself for the next one.`,
};
export class PlanWatch {
  constructor({ store, limits, busy, say, every = 5 * 60000 }) { Object.assign(this, { store, limits, busy, say }); this.clock = setInterval(() => this.look().catch(() => {}), every); this.clock.unref?.(); }
  close() { clearInterval(this.clock); }
  async look() {
    if (!this.busy()) return; const { windows } = await this.limits.get() || {}, told = this.store.data.planTold ||= {}, out = [];
    for (const w of windows || []) {
      if (!WORDS[w.id]) continue; const used = 100 - w.left, step = Math.floor(used / STEP) * STEP, was = used < (told[w.id] || 0) - STEP / 2 ? told[w.id] = 0 : told[w.id] || 0;   /* a new window has begun */
      if (step >= HALF && step < 100 && step > was) { told[w.id] = step; out.push(WORDS[w.id](step)); }
    }
    if (out.length) this.store.save(); for (const text of out) this.say(text);
  }
}
