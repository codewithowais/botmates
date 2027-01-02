/* What waits for the owner, in all projects: a question, a request for a yes, work that stopped, finished work, a product plan. And what was put aside for later.
   Everything stands on the chat or the plan itself, so a restart loses nothing: later = { until, kind, is }. "is" names what waited at that moment: as soon as something else waits there, it is back.
   Putting aside only hides a row. It answers nothing, stops nothing and changes nothing on the task. */
import { UserError } from './store.js';
import { laterAt } from '../web/needs.js';

const short = (t, n = 300) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).trimEnd() + '\u2026' : t; }, HALF = 30 * 60000;

export class Needs {
  constructor(desk) { this.desk = desk; this.arm(); }
  get chats() { return this.desk.store.data.chats; }
  get plans() { return this.desk.store.data.journeys || []; }
  /* A task of a plan that is not done: the plan speaks for it, so the same thing is not said twice. Also for a step that stands aside: its files look finished, and are not. */
  planned(c) { return this.plans.some(j => { if (['done', 'off'].includes(j.state)) return false; const steps = j.state === 'running' ? j.phases.filter(p => !p.done && p.chatId) : []; return steps.length ? steps.some(p => p.chatId === c.id) : j.plan === c.id; }); }
  /* v: the task as the page sees it. "is" stays here, the page gets one word for it. */
  of(c, v) {
    const at = Math.max(c.ended || 0, c.updatedAt || 0), end = c.ended || 0;
    if (v.state === 'waiting') {
      const all = this.desk.runner.requests(c.id), r = all[0]; if (!r) return null;
      return { kind: r.question ? 'question' : 'yes', at: r.at || at, is: all.map(x => x.id), ask: r.question ? { text: short(r.questions?.[0]?.question) } : { title: short(r.title), plain: r.plain, helper: r.helper, part: r.part } };
    }
    if (!c.work || this.planned(c)) return v.state === 'interrupted' && !c.work && !v.goOnAt ? { kind: 'stopped', at, is: [`${c.interrupted} ${end}`] } : null;
    if (v.state === 'failed') return { kind: 'stopped', at, is: [`failed ${end} ${v.error}`] };
    if (v.state === 'interrupted') return v.goOnAt || v.inTurn ? null : { kind: 'stopped', at, is: [`${c.interrupted} ${end} ${v.goOnWhy}`] };   /* one that goes on by itself waits for nobody */
    if (v.state === 'queued') return v.behind?.why === 'gone' ? { kind: 'stopped', at, is: ['gone'] } : null;
    if (!['ready', 'added'].includes(v.state) || !v.files || v.fetching || v.line && !v.line.held || v.pull?.pr && !v.from) return null;
    if (c.way && this.chats.some(o => o !== c && o.way?.id === c.way.id && o.work?.state === 'added')) return null;   /* another way was taken already */
    return { kind: 'finished', at, is: [`${v.files} ${end}`] };
  }
  /* idle: nobody works on the plan right now */
  ofPlan(j, idle) { return idle && (j.why || j.state === 'agree') ? { kind: 'plan', at: j.since || j.at || 0, is: [`${j.why || ''} ${j.state} ${j.since || 0}`] } : null; }
  /* still the same as when it was put aside: one request less is nothing new, one more is */
  aside(o, n, now = Date.now()) { const l = o.later; return l && n && l.until > now && l.kind === n.kind && n.is.every(x => l.is.includes(x)) ? l.until : 0; }
  /* need: null is said too, because the page keeps what it is not told */
  view(o, n) { if (!n) return { need: null, later: 0 }; const { is, ...rest } = n; return { need: { ...rest, seen: [n.kind, ...is].join(' ') }, later: this.aside(o, n) }; }
  task(c, v) { const n = this.of(c, v), done = ['added', 'done', 'ready'].includes(v.state) && !v.files; return { ...this.view(c, n), urgent: !!c.urgent && !done }; }
  /* The agents' own chats are no tasks, but what they ask waits for the owner all the same. */
  asking(projectId, listed) { return this.chats.filter(c => c.projectId === projectId && !listed.has(c.id) && this.desk.runner.status(c.id) === 'waiting').map(c => ({ id: c.id, title: c.title || '', agent: c.agent, projectId, updatedAt: c.updatedAt, ...this.desk.view(c) })); }

  /* seen: what the page showed. A question that came a moment ago must not be put aside unread. */
  put({ id, plan, when, seen }) {
    const o = plan ? this.plans.find(j => j.id === plan) : this.desk.store.chat(id); if (!o) throw new UserError('This product plan is not there any more.');
    if (!when) delete o.later;
    else {
      const until = laterAt(when); if (!until) throw new UserError('Choose another time.');
      const n = plan ? this.ofPlan(o, this.desk.journeys.idle(o)) : this.of(o, this.desk.view(o)); if (!n) throw new UserError('This does not wait for you any more.');
      if (seen !== [n.kind, ...n.is].join(' ')) throw new UserError('Something new has happened here. Look at it first.');
      o.later = { until, kind: n.kind, is: n.is };
    }
    this.desk.store.save(); this.desk.changed(o.projectId); this.arm(); return { until: o.later?.until || 0 };
  }
  /* The next one comes back by itself. A timer stands still while the computer sleeps, so it looks at least every half hour; the page looks too. */
  arm() {
    clearTimeout(this.timer); const all = [...this.chats, ...this.plans].filter(o => o.later); if (!all.length) return;
    this.timer = setTimeout(() => this.back(), Math.min(HALF, Math.max(0, Math.min(...all.map(o => o.later.until)) - Date.now()) + 50)).unref();
  }
  back(now = Date.now()) {
    if (this.desk.closing) return; const due = [...this.chats, ...this.plans].filter(o => o.later && o.later.until <= now); for (const o of due) delete o.later;
    if (due.length) { this.desk.store.save(); for (const id of new Set(due.map(o => o.projectId))) this.desk.changed(id); } this.arm();
  }
}
