/* Which waiting task begins next. Tasks begin in the order they were made; the owner can put one first, and a task from a list can wait for the one before it.
   Everything stands on the task itself, so a restart loses nothing: work.after (the task before it), work.past (that one is out of the way), work.first (put first, the highest number wins), and urgent on the chat: urgent ones go before all others. */
import { UserError } from './store.js';
import { titleFrom } from './messages.js';

export const MOST = 20; const LONGEST = 60000;

export class Order {
  /* pause: a stop or a limit shows itself a moment after the work has ended, and then the next one must not begin */
  constructor(desk, pause = 400) { Object.assign(this, { desk, pause }); this.timers = new Map(); this.blind = new Set(); }
  get chats() { return this.desk.store.data.chats; }
  before(c) { return c.work.after && this.chats.find(o => o.id === c.work.after) || null; }
  behind(c) { return this.chats.filter(o => o.work?.after === c.id && ['queued', 'copying', 'failed'].includes(o.work.state)); }
  /* the waiting tasks, the next one first. One that waits for another stands behind it */
  list() {
    const all = this.chats.filter(c => c.work?.state === 'queued').map((c, i) => [c, i]).sort((a, b) => !!b[0].urgent - !!a[0].urgent || (b[0].work.first || 0) - (a[0].work.first || 0) || a[1] - b[1]).map(x => x[0]), out = new Set(), seen = new Set();
    const put = c => { if (seen.has(c)) return; seen.add(c); const a = this.before(c); if (a && all.includes(a)) put(a); out.add(c); }; all.forEach(put); return [...out];
  }
  /* Its work ended by itself, and nothing more goes out to it. */
  quiet(a) { const d = this.desk, l = d.line?.short(a); return a.work.state === 'ready' && !a.interrupted && !!a.work.dir && !a.work.wanted?.length && d.runner.status(a.id) === 'idle' && !d.runner.onTheWay?.(a.id) && !d.fetching.has(a.id) && (!l || !!l.held); }
  /* Why it does not begin yet: '' when it may. Each copy is made from the project as it is, so the work before it has to be in the project. */
  why(c) {
    if (!c.work.after || c.work.past) return ''; const a = this.before(c), s = a?.work?.state; if (!a || s === 'removed') return 'gone'; if (s === 'added') return ''; if (s === 'failed') return 'failed';
    if (this.desk.runner.status(a.id) !== 'idle' || ['queued', 'copying'].includes(s)) return 'works'; if (a.interrupted) return a.goOnAt || a.inTurn ? 'works' : 'stopped';
    return this.quiet(a) && (a.work.files > 0 || this.blind.has(a.id)) || !a.work.dir ? 'add' : 'works';
  }
  view(c) {
    const list = this.list(), i = list.indexOf(c), why = this.why(c), a = this.before(c), first = a?.work.state === 'queued' && !c.work.past || !why && list.slice(0, i).some(o => !!o.urgent === !!c.urgent && !this.why(o));
    return { turn: i + 1, ...(first ? { canFirst: true } : {}), ...(why ? { behind: { why, of: a?.title || '' } } : {}) };
  }

  /* ---- what the owner does ---- */
  waiting(id) { const c = this.desk.task(id); if (c.work.state !== 'queued') throw new UserError('This task does not wait any more.'); return c; }
  top(c) { c.work.first = 1 + Math.max(0, ...this.chats.map(o => o.work?.state === 'queued' && o.work.first || 0)); }
  saved(c) { this.desk.store.save(); this.desk.changed(c.projectId); this.desk.next(); }
  /* In a list where one waits for the other it changes places: it stands before the first one that has not begun, and the rest closes up. */
  first(id) {
    const c = this.waiting(id); let t = c; for (let a; (a = this.before(t)) && a.work.state === 'queued' && !t.work.past;) t = a;
    if (t !== c) { this.move(c); this.copy(t, c); t.work.after = c.id; delete t.work.past; } this.top(c); this.saved(c); return this.afterUrgent(c);
  }
  /* whether urgent tasks still start before this one */
  afterUrgent(c) { const l = this.list(); return !c.urgent && l.slice(0, Math.max(0, l.indexOf(c))).some(o => o.urgent) ? { urgent: true } : {}; }
  urgent(id, on) { const c = this.desk.task(id); if (on) c.urgent = true; else delete c.urgent; this.saved(c); }
  /* now, from the project as it is, without waiting for the one before */
  now(id) { const c = this.waiting(id); delete c.work.after; delete c.work.past; this.top(c); this.saved(c); return { began: c.work.state !== 'queued', ...this.afterUrgent(c) }; }
  copy(from, to) { for (const k of ['after', 'past']) if (from.work[k]) to.work[k] = from.work[k]; else delete to.work[k]; }
  move(c) { for (const o of this.behind(c)) this.copy(c, o); }

  /* Several tasks from one list. What is wrong with the list is said before anything is made; when one fails after that, the answer says how many are there and which one is the last. */
  async many({ projectId, texts, mode, model = '', chain, after }) {
    const all = (Array.isArray(texts) ? texts : []).map(t => String(t || '').trim()).filter(Boolean), d = this.desk, ids = []; if (!all.length) throw new UserError('Write at least one task.'); if (all.length > MOST) throw new UserError(`At most ${MOST} tasks can be made from one list.`); if (all.some(t => t.length > LONGEST)) throw new UserError('One of these tasks is too long. Shorten it to 60,000 characters.');
    let last = chain && after ? d.task(after) : null; if (last && last.projectId !== projectId) throw new UserError('That chat was not found.');
    for (const text of all) try { last = await d.create(projectId, text, mode, model, chain && last ? { after: last.id } : {}); last.title = titleFrom(text.split('\n')[0]); ids.push(last.id); } catch (e) { if (!ids.length) throw e; if (!(e instanceof UserError)) console.error(e); d.store.save(); return { ids, error: e.message }; }
    d.store.save(); d.changed(projectId); return { ids };
  }

  /* ---- what happens around it ---- */
  /* The team has it: what it waited for does not count any more. */
  begun(c) { for (const k of ['after', 'past', 'first']) delete c.work[k]; }
  /* A task is taken away. If it never began, the next one moves up to its place; if its work is in the project, the next one may begin. Otherwise the next one waits and says why: its work may have been needed. */
  gone(c) { if (['queued', 'copying', 'failed'].includes(c.work.state)) this.move(c); else if (c.work.state === 'added') for (const o of this.behind(c)) o.work.past = true; }
  /* A task that ended without changing a file has nothing to add, so the next one need not wait for that. The files are counted for this: the number on the task may be older than its last step. */
  look() {
    for (const c of this.chats) {
      if (c.work?.state !== 'queued' || !c.work.after || c.work.past) continue; const a = this.before(c); if (!a?.work || a.work.files || this.timers.has(a.id) || this.blind.has(a.id) || !this.quiet(a)) continue;
      this.timers.set(a.id, setTimeout(() => this.count(a).catch(e => console.error(e)).finally(() => this.timers.delete(a.id)), this.pause).unref());
    }
  }
  async count(a) {
    const d = this.desk; if (d.closing || !this.quiet(a)) return; let files; try { files = await (a.work.copies ? d.linked.changes(a) : d.copies.changes(a.work.dir)); } catch { this.blind.add(a.id); return d.changed(a.projectId); }
    if (!this.quiet(a)) return; if (files.length) return d.tally(a, files); for (const o of this.behind(a)) o.work.past = true; this.saved(a);
  }
}
