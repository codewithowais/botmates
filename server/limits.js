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
