/* Runs several tasks side by side: makes their copies, keeps the rest in line, and adds finished work to the project. */
import { openFile } from './editor.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, keepAwake } from './platform.js';
import { Copies, copiesRoot, unsolved } from './tasks.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { findPatch, teleport, tell } from './cloud.js';
import { mustTrust } from './access.js';
import { UserError } from './store.js';
import { progress, proofOf } from './progress.js';
import { titleFrom, wordsOf } from './messages.js';
import { guess, pageIn } from './preview.js';
import { shared } from './owndata.js';
import { Linked } from './linked.js';
import { Order } from './order.js';
import { Needs } from './needs.js';
import { Branches } from './branches.js';
import { childEnv } from './shell.js';

const NAP = 30000, POINTS = 30, keyOf = t => createHash('sha256').update(String(t || '').trim()).digest('hex').slice(0, 16);

const AT_ONCE = Math.max(1, Number(process.env.BOTMATES_TASKS) || (os.totalmem() < 12e9 ? 2 : 3));   /* more would slow the Mac down */

export class Desk {
  constructor({ store, runner, dataDir, changed, news = () => {}, atOnce = AT_ONCE, copies = new Copies(copiesRoot(dataDir)), awake = true, load = teleport, tellCloud = tell }) {
    this.tellCloud = tellCloud;
    Object.assign(this, { store, runner, changed, news, atOnce, copies, awake, load }); this.fetching = new Set(); this.sending = new Map(); this.closing = false; this.dataDir = dataDir; this.keeper = null; this.jobs = new Set(); this.holds = new Map(); this.linked = new Linked(this); this.order = new Order(this); this.needs = new Needs(this); this.branches = new Branches(this);
    /* these were working when BotMates was closed */
    for (const c of store.data.chats) {
      if (c.work?.state === 'copying') { if (c.open || (c.work.dir && c.work.text === undefined)) { c.work.state = 'ready'; delete c.work.text; } else { if (c.work.dir) this.copies.remove(c.id); delete c.work.dir; c.work.state = 'queued'; } }   /* it never got its first message */
      if (c.open || c.work?.wanted?.length) { c.interrupted ||= true; delete c.open; }
    }
    store.save(); this.linked.recover();
    for (const c of store.data.chats) if (c.work?.dir && !c.work.copies && fs.existsSync(copies.noteOf(c.work.dir)) && store.data.projects.some(p => p.id === c.projectId)) this.mending = Promise.all([this.mending, this.mend(c).catch(e => { this.tell(c, e.message); store.save(true); console.error('A step that was cut off could not be put right:', e.message); })]);
  }
  task(id) { const c = this.store.chat(id); if (!c.work) throw new UserError('That is not a task.'); return c; }
  /* The project's own manager chat is listed too once it has given work to the team. */
  list(projectId) {
    const direct = this.store.data.chats.findLast(c => c.projectId === projectId && !c.agent && !c.work && (this.runner.live.has(c.id) || c.steps));
    return this.store.data.chats.filter(c => c.projectId === projectId && (c === direct && (this.steps(c).some(Boolean) || this.runner.status(c.id) !== 'idle') || c.work && c.work.state !== 'removed')).map(c => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, projectId, ...this.view(c) })).reverse();
  }
  steps(c) { const l = this.runner.live.get(c.id); return l ? progress(l.items, this.runner.status(c.id) !== 'idle') : c.steps || []; }
  proof(c) { const l = this.runner.live.get(c.id); return l ? proofOf(l.items, this.runner.status(c.id) !== 'idle') : c.proof || []; }
  view(c) { const v = this.seen(c); return { ...v, ...this.needs.task(c, v) }; }
  seen(c) {
    const s = this.runner.status(c.id), w = c.work || { state: 'done' }, l = this.runner.live.get(c.id), t = l?.items.findLast(i => i.who && i.status === 'running');
    return { ...(c.way ? { way: c.way } : {}), ...(w.copies ? { linked: w.copies.map(k => ({ id: k.id, key: k.key, name: k.name, files: k.files || 0 })) } : {}), state: s !== 'idle' ? s : w.wanted?.length && !c.interrupted && w.state !== 'removed' ? 'copying' : ['ready', 'done', 'added'].includes(w.state) && c.interrupted ? 'interrupted' : w.state, files: w.files || 0, error: w.error || '', undo: !!w.undo, ...(w.from ? { from: this.branches.view(c) } : {}), ...(this.times(w) > 1 ? { times: this.times(w) } : {}), link: w.state === 'cloud' ? this.link(c) : '', ...(w.state === 'cloud' && w.told ? { told: w.told } : {}), fetching: this.fetching.has(c.id), stopped: ['stopped', 'crashed', 'limit', 'budget', 'error'].includes(c.interrupted), budget: this.budget?.view(c) || null, back: !!c.work?.back?.undo, retry: w.state === 'failed' && !!w.text, ...(w.state === 'queued' ? this.order.view(c) : {}), line: this.line?.short(c) || null, direct: !c.work, limit: c.interrupted === 'limit', goOnAt: c.goOnAt || 0, goOnWhy: c.goOnWhy || '', starting: this.runner.onTheWay?.(c.id) || false, ...(c.interrupted === 'stopped' ? { byOwner: true } : {}), ...(c.inTurn ? { inTurn: true } : {}), used: this.usedNow(c, s), light: !!w.light, canTry: !!c.work?.dir && !w.copies && !w.light, app: this.previews?.view(c.id) || null, pull: this.pulls?.view(c) || null, opinion: this.opinions?.view(c) || null, mode: c.mode || 'default', steps: this.steps(c), proof: this.proof(c), learned: this.lessons?.view(c) || [], skills: c.skills || [], since: s !== 'idle' ? l?.since || 0 : 0,
      /* everybody who is at work: several may have the same name, so each comes with its module */
      crew: s === 'idle' ? [] : (l?.items || []).filter(i => i.who && i.status === 'running').map(i => ({ id: i.id, who: i.who, part: i.part || '', text: i.now || i.job || '' })),
      now: s === 'idle' ? null : { who: t?.who || null, ...(t?.part ? { part: t.part } : {}), text: l?.retrying ? l.retrying.text : s === 'waiting' ? '' : t ? t.now || t.job : '' }, asks: this.runner.requests(c.id).length };
  }
  /* A turn can take half an hour, and its real price comes at the end: until then the estimate is shown, in whole cents. The last count alone may be only a part: after another model, or a new start, Claude Code counts from zero. */
  usedNow(c, s) { const n = s !== 'idle' && this.budget?.running(c) || 0; return n ? { input: 0, output: 0, ...c.used, cost: Math.round(100 * this.budget.spent(c)) / 100 } : c.used ? { ...c.used, cost: Math.round(100 * ((c.spent ?? c.used.cost) + (c.loose?.cost || 0))) / 100 } : null; }
  dirs(projectId) { return this.store.data.chats.filter(c => c.projectId === projectId && c.work?.dir).flatMap(c => [c.work.dir, ...(c.work.copies || []).map(k => k.dir)]); }
  /* the place in the project that belongs to a file of a task's copy */
  home(project, file) { const r = path.relative(this.copies.root, file).split(path.sep); return this.copies.inside(file) ? path.join(project.path, ...r.slice(2)) : file; }
  /* ---- tasks in Claude's cloud: BotMates only knows the link, the work is followed there ---- */
  cloudLog(id) { return path.join(this.dataDir, 'cloud', `${id}.log`); }
  cloud(projectId, text) {
    const c = this.store.newChat(projectId, null, { title: text.replace(/\s+/g, ' ').slice(0, 80), work: { state: 'cloud', nonce: randomBytes(16).toString('hex') } }); fs.mkdirSync(path.dirname(this.cloudLog(c.id)), { recursive: true });
    let n = 0; const look = setInterval(() => { if (++n > 200 || c.work.state !== 'cloud') return clearInterval(look); if (this.link(c)) { clearInterval(look); this.changed(projectId); } }, 3000); look.unref();
    /* the project as it is sent, so the cloud's change fits exactly when it comes back */
    this.sending.set(c.id, this.copies.make(this.store.project(projectId), c.id).then(({ dir }) => { if (c.work.state !== 'cloud') return this.copies.remove(c.id); c.work.dir = dir; this.store.save(); }).catch(() => {}).finally(() => this.sending.delete(c.id)));
    this.changed(projectId); return c;
  }
  /* A message into the chat in the cloud. What was sent is kept, so the card can show it. */
  async say(id, text) {
    const c = this.task(id), link = this.link(c); text = String(text || '').trim(); if (!text) throw new UserError('Write a message first.'); if (text.length > 8000) throw new UserError('That is too long for the cloud. Shorten it to 8,000 characters.');
    if (c.work.state !== 'cloud' || !link) throw new UserError('This task has no cloud session yet.'); if (this.fetching.has(id)) throw new UserError('This task is already on its way back.');
    await this.tellCloud(link.split('/').pop(), text); if (c.work.state !== 'cloud') return {};
    c.work.told = [...(c.work.told || []), { text, at: Date.now() }].slice(-20); c.updatedAt = Date.now(); this.store.save(); this.changed(c.projectId); return {};
  }
  /* The finished cloud work becomes an ordinary task here: its own copy, the changes to look at, the chat to go on with. */
  async fetch(id) {
    const c = this.task(id), link = this.link(c); if (c.work.state !== 'cloud' || !link) throw new UserError('This task has no cloud session yet.');
    if (this.fetching.has(id)) throw new UserError('This task is already on its way back.');
    this.fetching.add(id); this.changed(c.projectId);
    try {
      await this.sending.get(id);
      if (!c.work.dir || !fs.existsSync(c.work.dir)) c.work.dir = (await this.copies.make(this.store.project(c.projectId), id)).dir;
      const session = await this.load(link.split('/').pop(), c.work.dir), patch = findPatch(JSON.stringify(await this.runner.readSession(session)), c.work.nonce);
      if (!patch) throw new UserError('The cloud has not finished, or it changed no files. Open it on claude.ai to see. When it is finished, press Bring it back again.');
      try { await this.copies.apply(c.work.dir, patch); } catch (e) { throw new UserError(`The cloud\u2019s change does not fit the project here: ${e.message}`); }
      if (c.work.state !== 'cloud') return { files: 0 };
      Object.assign(c, { sessionId: session }); c.work.state = 'ready'; c.updatedAt = Date.now(); this.store.save(); return { files: (await this.count(c)).length };
    } finally { this.fetching.delete(id); this.changed(c.projectId); }
  }
  link(c) {
    if (c.work.link) return c.work.link; let t; try { t = fs.readFileSync(this.cloudLog(c.id), 'utf8'); } catch { return ''; }
    const id = t.match(/\b(session_[A-Za-z0-9]{10,}|cse_[A-Za-z0-9]{10,})/)?.[1]; if (!id) return '';
    c.work.link = `https://claude.ai/code/${id}`; this.store.save(); return c.work.link;
  }
  busy() { return this.store.data.chats.filter(c => c.work && this.runner.status(c.id) === 'working').length + this.jobs.size; }

  async create(projectId, text, mode, model = '', { way, ...more } = {}) {
    const p = this.store.project(projectId); text = String(text || '').trim();
    if (!text) throw new UserError('Write what should be done.'); if (p.personal) throw new UserError('Tasks are for projects.'); await (p.linked ? this.linked.check(p, model) : mustTrust(p)); this.store.project(projectId);
    const c = this.store.newChat(projectId, null, { title: titleFrom(wordsOf(text).split('\n\nThis is a saved workflow.')[0]), mode: mode || 'default', ...(model ? { model } : {}), ...(way ? { way } : {}), work: { state: 'queued', text, ...more } });
    this.next(); return c;
  }
  /* Starts waiting tasks while there is room. */
  next() {
    this.order.look();
    for (const c of this.order.list()) {
      if (this.closing || this.busy() >= this.atOnce || this.budget?.full()) break;   /* the money for today is used: the rest waits */
      if (c.work.state !== 'queued' || this.jobs.has(c.id) || this.order.why(c)) continue;
      c.work.state = 'copying'; this.jobs.add(c.id); this.store.save(); this.changed(c.projectId); this.begin(c);
    }
  }
  async begin(c) {
    try {
      const project = this.store.project(c.projectId), tip = c.work.from ? await this.branches.ready(project, c.work.from) : '', { dir } = project.linked ? this.linked.begin(c) : await this.copies.make(project, c.id); if (c.work.from) await this.branches.begin(c, dir, tip);
      if (c.work.state !== 'copying') return this.copies.remove(c.id);   /* taken back meanwhile */
      c.work.dir = dir; delete c.work.error; const text = c.work.text; this.store.save();
      /* The text is kept until the team has it. Until then the owner can still take the task back. */
      const r = await this.runner.send(c, text, c.mode); if (r?.elsewhere) throw new UserError(`This chat is open in ${r.elsewhere.app}.`);
      if (c.work.state !== 'copying') { await this.runner.stop(c.id); this.runner.close(c.id); this.drop(c); return; }
      delete c.work.text; this.order.begun(c); c.work.state = 'ready'; this.store.save();
      /* The first count reads every file of the new copy, which takes seconds in a large project. Made now, while the team begins, it is not waited for at the end. Windows reads them all each time anyway. */
      if (!WIN && !c.work.copies) this.copies.changes(dir).catch(() => {});
    } catch (e) {
      const wanted = c.work.state !== 'removed'; this.runner.close(c.id);
      /* A branch can bring commands of its own. They stand only in this copy, so it stays until the owner has read them (retry). */
      try { if (!(wanted && e.trust && c.work.from && c.work.dir)) this.drop(c); } catch (x) { console.error('A copy could not be removed:', x.message); }
      if (wanted && e.budget) c.work.state = 'queued'; else if (wanted) { c.work.state = 'failed'; c.work.error = e.message; c.ended = Date.now(); } this.store.save();
    }
    finally { this.jobs.delete(c.id); this.changed(c.projectId); this.next(); }
  }
  /* the copy and everything that belongs to it */
  drop(c) { this.opinions?.gone(c); delete c.opinion; this.copies.remove(c.id); for (const k of ['dir', 'undo', 'points', 'back', 'notes', 'copies', 'wanted', ...(c.work.from ? ['pr', 'given'] : [])]) delete c.work[k]; }
  /* A task that could not start gets another try, with the same text. */
  async retry(id) { const c = this.task(id), can = () => { if (c.work.state !== 'failed' || !c.work.text) throw new UserError('This task cannot be started again. Start a new one.'); }; can(); const p = this.store.project(c.projectId); await (p.linked ? this.linked.check(p, c.model) : mustTrust(p)); if (c.work.from && c.work.dir && fs.existsSync(c.work.dir)) await mustTrust(p, c.work.dir, c.id); this.store.project(c.projectId); can(); if (c.work.from) this.drop(c); c.work.state = 'queued'; delete c.work.error; this.store.save(); this.changed(c.projectId); this.next(); }
  cancel(id) { const c = this.store.chat(id); if (!c.work || !['queued', 'copying'].includes(c.work.state)) return false; if (this.linked.halt(c)) return true; this.order.gone(c); c.work.state = 'removed'; this.store.save(); this.changed(c.projectId); queueMicrotask(() => this.next()); return true; }

  status(chatId, status) {
    const c = this.store.data.chats.find(c => c.id === chatId); if (!c || this.closing) return;
    const open = status !== 'idle';
    if (!!c.open !== open) { if (open) { c.open = true; delete c.later; delete c.interrupted; delete c.goOnAt; delete c.goOnWhy; delete c.inTurn; } else { delete c.open; c.ended = Date.now(); } this.store.save(); }
    if (!c.agent && this.runner.live.has(c.id)) { c.steps = this.steps(c); c.proof = this.proof(c); }
    if (!open) this.lessons?.hear(c, this.runner.live.get(c.id)?.items || []);
    this.stayAwake();
    if (!c.agent) this.changed(c.projectId); if (!c.work) return;
    if (status !== 'working') this.next();
    if (!open) this.count(c);
  }
  /* The owner stopped it, so it is not finished. */
  halted(c) { if (this.runner.status(c.id) !== 'idle') return; c.interrupted = 'stopped'; this.store.save(); this.changed(c.projectId); }
  /* Small live news about one task, at most a few times a second. */
  tick(chatId) {
    this.ticks ||= new Map(); if (this.ticks.has(chatId)) return;
    this.ticks.set(chatId, setTimeout(() => { this.ticks.delete(chatId); const c = this.store.data.chats.find(c => c.id === chatId); if (c && !c.agent) this.news(c.projectId, { id: c.id, ...this.view(c) }); }, 250).unref());
  }
  /* What is going on inside a task right now, for a look without opening the chat */
  async peek(id) {
    const c = this.store.chat(id), v = this.view(c), who = v.now?.who || null, work = who ? (await this.runner.work(c)).get(who) || [] : await this.runner.items(c);
    const lines = work.filter(i => ['tool', 'text', 'notice', 'user'].includes(i.kind) && !i.who).slice(-6), short = (t, n) => t.length > n ? t.slice(0, n).trimEnd() + '\u2026' : t;
    /* while somebody writes, the newest words; when it is finished, the answer from its beginning */
    return { who, lines: lines.map((i, n) => ({ id: i.id, kind: i.kind, status: i.status || '', text: i.kind === 'text' && v.now ? i.text.slice(-900) : short(String(i.kind === 'tool' ? i.summary : i.text), i.kind === 'text' && n === lines.length - 1 ? 3000 : 900) })).concat(v.state === 'interrupted' && v.budget?.words ? [{ id: 'budget', kind: 'notice', status: '', text: `${v.budget.words} Everything done so far is saved.` }] : []), requests: this.runner.requests(id) };
  }
  tally(c, f) { if (f.length !== c.work.files) { c.work.files = f.length; this.store.save(); this.changed(c.projectId); } }
  /* What is still to be taken over. A task that began from a branch is always compared with that start, so the state it gave back last says whether there is more. */
  async left(c) { if (!c.work.from) return this.copies.changes(c.work.dir); const { tree, files } = await this.copies.seen(c.work.dir); return c.work.given?.seen === tree ? [] : files; }
  gave(c, given) { c.work.given = given; c.work.state = 'added'; c.work.files = 0; this.store.save(true); this.changed(c.projectId); }
  async count(c) {
    if (!c.work.dir || !fs.existsSync(c.work.dir)) return [];
    try { const f = await (c.work.copies ? this.linked.changes(c) : this.left(c)); this.tally(c, f); if (!c.work.copies) this.pulls?.stale(c).catch(e => console.error('Could not compare a task with its pull request:', e.message)); this.opinions?.check(c).catch(e => console.error('Could not compare a task with its second opinion:', e.message)); return f; } catch (e) { if (c.work.state !== 'removed') console.error('Could not read the changes of a task:', e.message); return []; }
  }
  /* The Mac does not fall asleep by itself while somebody is working. Closing the lid still puts it to sleep. */
  stayAwake() {
    const busy = !this.closing && (this.store.data.chats.some(c => this.runner.status(c.id) === 'working') || this.opinions?.jobs.size > 0), need = this.awake && busy;
    if (need && !this.keeper) { this.keeper = keepAwake(); }
    else if (!need && this.keeper) { this.keeper.kill(); this.keeper = null; }
    if (busy && !this.clock) { this.nap = { at: Date.now(), ms: 0, calm: 0, tasks: new Set() }; this.clock = setInterval(() => this.slept(), NAP).unref(); }
    else if (!busy && this.clock) { this.slept(); clearInterval(this.clock); this.clock = null; this.woke(); }
  }
  /* The clock of a computer that sleeps goes on, a timer does not: a look every half minute that comes much too late was a sleep.
     With its lid closed a Mac wakes for some seconds again and again, a whole night long. That is one sleep, so it is told when the computer has stayed awake for five minutes. */
  slept(now = Date.now()) {
    const n = this.nap, gap = now - n.at - NAP; n.at = now;
    if (gap > 2 * NAP) { n.ms += gap; n.calm = 0; for (const c of this.store.data.chats) if (c.work && !c.agent && this.runner.status(c.id) === 'working') n.tasks.add(c.id); }
    else if (n.ms && ++n.calm >= 10) this.woke();
  }
  /* A few minutes are not worth a word. */
  woke() {
    const n = this.nap, min = Math.round(n.ms / 60000), hours = Math.round(min / 60), text = min < 120 ? `The computer slept for ${min} minutes, so nothing was done in that time.` : `The computer slept for ${hours} hours, so nothing was done in that time.`; let told = false;
    if (min >= 5) for (const id of n.tasks) { const c = this.store.data.chats.find(c => c.id === id); if (c?.work && c.work.state !== 'removed') { this.tell(c, text); told = true; } } if (told) this.store.save();
    n.ms = n.calm = 0; n.tasks.clear();
  }

  /* One thing at a time with the files of a task: two open pages, or a message and a button, must not meet in the middle. */
  async hold(id) { let free; const was = this.holds.get(id), mine = new Promise(r => { free = () => { if (this.holds.get(id) === mine) this.holds.delete(id); r(); }; }); this.holds.set(id, mine); await was; return free; }
  async alone(id, job) { const free = await this.hold(id); try { return await job(); } finally { free(); } }

  /* how often it was added and not taken out */
  times(w) { let n = 0; if (w.copies) for (let u = w.undo; u; u = u.last) n++; else n = w.undo ? Math.max(1, w.parts?.length || 0) : 0; return n; }
  /* What of this task was already added to the project, one entry for each time */
  parts(c) { return c.work.parts ?? (c.work.undo ? [c.work.undo] : []); }
  /* ---- going back to before a message ---- */
  /* Called before each message to a task: keeps its files as they are now. Without a point the message is still sent. */
  async before(c, shown) {
    if (!c.work?.dir) return null;
    const free = await this.hold(c.id), w = c.work; if (w.copies) try { await this.linked.mend(c); await this.linked.ready(c); } catch (e) { free(); throw e; }
    const n = (w.points?.at(-1)?.n || 0) + 1, parts = this.parts(c); let kept = false;
    if (w.copies) try { kept = await this.linked.keep(c, n); } catch (e) { console.error('Could not keep the files as they were:', e.message); }
    else if (w.dir && fs.existsSync(w.dir)) try { await this.copies.point(w.dir, `point/${n}`, !w.points && !c.sessionId && !c.kin /* it did not begin with the files of the project */); kept = true; } catch (e) { console.error('Could not keep the files as they were:', e.message); }
    return { free, wanted: () => w.state !== 'removed', point: kept ? n : 0, note: w.back ? `The owner has set the files in this folder back to how they were ${w.back.said}. What you remember about later changes is not true any more: read a file again before you rely on it.` : this.clashes(this.undecided(c).filter(x => !String(shown).includes(x.file))).trim(),
      sent: () => {
        if (kept) { w.points = [...(w.points || []), { n, key: keyOf(shown), at: Date.now(), parts }]; for (const p of w.points.splice(0, Math.max(0, w.points.length - POINTS))) this.forget(w, `point/${p.n}`).catch(() => {}); }
        if (w.back) { if (w.back.undo) this.forget(w, 'undo').catch(() => {}); delete w.back; }
      } };
  }
  forget(w, name) { return w.copies ? this.linked.forget(w, name) : this.copies.forget(w.dir, name); }
  /* Which message belongs to which point. Messages read from a saved chat have other names than live ones, so their text says it, from the newest back. */
  marked(c, items) {
    if (!c.work?.dir) return items; const at = new Map(), points = c.work.points || [], live = new Map(items.map((i, k) => [i.point, k]).filter(x => x[0])); let end = items.length;
    for (const p of [...points].reverse()) { let k = live.get(p.n) ?? -1; if (k < 0) for (k = end - 1; k >= 0; k--) if (items[k].kind === 'user' && !items[k].point && keyOf(items[k].text) === p.key) break; if (k >= 0) { at.set(k, p.n); end = k; } }
    const out = items.map((i, k) => at.has(k) ? { ...i, point: at.get(k) } : i.point ? { ...i, point: 0 } : i);
    for (const n of c.work.notes || []) { const k = out.findIndex(i => i.at > n.at); out.splice(k < 0 ? out.length : k, 0, n); }
    return out;
  }
  tell(c, text) { const n = { kind: 'notice', id: randomUUID(), text, at: Date.now() }; c.work.notes = [...(c.work.notes || []), n].slice(-POINTS); this.said?.(c, n); }
  pointOf(c, n) { if (!c.work.points?.some(p => p.n === Number(n))) throw new UserError('There is no way back to this message any more.'); return `point/${Number(n)}`; }
  /* what going back would change, for the owner to read first */
  behind(id, n) { return this.alone(id, async () => { const c = this.settled(id), name = this.pointOf(c, n); return c.work.copies ? this.linked.behind(c, name) : this.copies.behind(c.work.dir, name); }); }
  back(id, n, tree) {
    return this.alone(id, async () => {
      const c = this.settled(id), name = this.pointOf(c, n), p = c.work.points.find(p => p.n === Number(n)), r = await (c.work.copies ? this.linked.back(c, name, tree, 'undo') : this.copies.back(c.work.dir, name, String(tree || '')));
      /* what was in the project at that time, for a pull request with all of the task */
      const parts = this.parts(c); c.work.parts = p.parts || parts;
      c.work.back = { undo: true, tree: r.tree, parts, said: `on ${new Date(p.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}, before an earlier message` };
      this.tell(c, 'You set the files back to how they were before an earlier message. The chat stays as it is, and the team is told with your next message.'); this.store.save(true); await this.count(c); this.changed(c.projectId); return {};
    });
  }
  /* Once, and only until the next message: after that the team has built on the older files. */
  ahead(id) {
    return this.alone(id, async () => {
      const c = this.settled(id), b = c.work.back; if (!b?.undo) throw new UserError('There is nothing to undo any more.');
      const many = !!c.work.copies, { tree } = await (many ? this.linked.behind(c, 'undo') : this.copies.behind(c.work.dir, 'undo')); if (tree !== b.tree) throw new UserError('The files were changed since you went back, so this cannot be undone any more.');
      if (many) { await this.linked.back(c, 'undo', tree, 'redo'); await this.forget(c.work, 'redo'); } else await this.copies.back(c.work.dir, 'undo', tree, null); await this.forget(c.work, 'undo'); if (b.parts) c.work.parts = b.parts; delete c.work.back;
      this.tell(c, 'You undid going back. The files are as the team left them.'); this.store.save(true); await this.count(c); this.changed(c.projectId); return {};
    });
  }

  settled(id) {
    const c = this.task(id); if (!c.work.dir || !fs.existsSync(c.work.dir)) throw new UserError('This task has no copy of the project any more.');
    if (this.runner.status(id) !== 'idle' || c.work.copies && c.work.state === 'copying') throw new UserError('The team is still working on this task. Wait until it is finished, or stop it first.');
    return c;
  }
  async look(id) { const c = this.settled(id); if (c.work.copies) return this.linked.look(c); await this.mend(c); const p = this.store.project(c.projectId), { tree, files } = await this.copies.seen(c.work.dir); this.tally(c, c.work.from && c.work.given?.seen === tree ? [] : files); return { tree, files, ...(c.work.from ? { from: await this.branches.offer(c) } : {}), moved: c.work.from ? [] : await this.copies.moved(p, c.work.dir), undo: !!c.work.undo, proof: (c.work.proof || []).map(({ command, ok, at }) => ({ command, ok, at })), latest: await this.latest(c, tree, files) }; }
  /* Only what came after the owner's last message, so that after a correction nobody has to read everything again. Nothing for the first message, and nothing when it would be the same list. */
  async latest(c, tree, all) {
    const p = c.work.points?.at(-1); if (!p || p.n < 2 || c.work.back) return null;
    try { const files = await this.copies.sincePoint(c.work.dir, `point/${p.n}`, tree); return files?.length && JSON.stringify(files) !== JSON.stringify(all) ? { n: p.n, files } : null; } catch (e) { console.error('The changes since the last message could not be read:', e.message); return null; }
  }
  single(c) { if (c.work.copies) throw new UserError('This does not work for linked projects yet.'); }
  /* ---- trying the app of a task before it is added ---- */
  trying(id) { const c = this.settled(id); this.single(c); return { command: this.store.project(c.projectId).tryWith ?? guess(c.work.dir), page: !!pageIn(c.work.dir), own: !this.store.project(c.projectId).tryUsual, shared: shared(c.work.dir, childEnv()) }; }
  async try(id, command, own = true) {
    const c = this.settled(id), p = this.store.project(c.projectId); this.single(c); await mustTrust(p, c.work.dir, c.id); this.settled(id); command = String(command || '').trim(); await this.previews.start(id, c.work.dir, command, own ? path.join(path.dirname(c.work.dir), '.try') : '');
    if (command) { if (own) delete p.tryUsual; else p.tryUsual = true; }
    if (command !== guess(c.work.dir)) p.tryWith = command; else delete p.tryWith; this.store.save(); this.changed(c.projectId);
  }
  /* the file as it lies in the copy of the task, for the owner's own editor */
  edit(id, file, project) { const c = this.settled(id); return openFile(c.work.copies ? this.linked.one(c, project).dir : c.work.dir, file); }
  diff(id, file, project, n) { const c = this.settled(id); if (n) this.single(c); return this.copies.diff(c.work.copies ? this.linked.one(c, project).dir : c.work.dir, String(file || ''), n ? this.pointOf(c, n) : ''); }
  /* The open files of the project stand at another commit than the work of such a task. */
  apart(c) { if (c.work.from) throw new UserError(c.work.from.kind === 'pull' ? 'This task began from a pull request, so its work goes there and not into your open files.' : 'This task began from a branch, so its work goes to a branch and not into your open files.'); }
  /* Nobody may be changing the project's own files at that moment. */
  free(c) {
    const p = this.store.project(c.projectId);
    if (this.store.data.chats.some(o => o.projectId === p.id && !o.work && this.runner.status(o.id) !== 'idle')) throw new UserError('Somebody is working directly in this project right now. Try again when that is finished.');
    return p;
  }
  /* want: the state that was looked at. When the files are different by now, nothing is added ("moved"). */
  add(id, want) { return this.alone(id, async () => { const c = this.settled(id); this.apart(c); if (!c.work.copies) await this.mend(c); return c.work.copies ? this.linked.add(c, want) : this.join(id, want); }).finally(() => this.next()); }   /* what waited for it in the project may begin */
  async join(id, want) {
    const c = this.settled(id); if (c.work.state === 'added' && c.work.undo && !(await this.count(c)).length) return { conflicts: [] };   /* added already, from another page */
    this.solved(c); const r = await this.copies.add(this.free(c), c.work.dir, this.record(c), want); return r.moved ? r : { conflicts: r.conflicts };
  }
  undo(id) { return this.alone(id, async () => { const c = this.settled(id); if (!c.work.copies) await this.mend(c); return c.work.copies ? this.linked.undo(c) : this.takeOut(id); }); }
  async takeOut(id) {
    const c = this.settled(id); if (!c.work.undo) throw new UserError('There is nothing to take back.');
    const r = await this.copies.undo(this.free(c), c.work.dir, c.work.undo, this.record(c)); if (!r.conflicts.length) { await this.count(c); this.changed(c.projectId); }
    return r;
  }
  /* Writes down that a step is done, also when it was BotMates' last one before it was closed. "false": it is not on the disk yet. */
  record(c) {
    return (kind, at) => {
      const w = c.work, parts = this.parts(c);
      /* the parts that went into the project: for a pull request with all of the task, and to take them out one after the other */
      if (kind === 'add') { if (w.undo?.after !== at.after) { w.parts = [...parts, at]; w.undo = at; } w.state = 'added'; w.files = 0; }
      else if (w.undo?.after === at.after) { w.parts = parts.filter(p => p.after !== at.after); if (w.parts.length) w.undo = w.parts.at(-1); else delete w.undo; w.state = 'ready'; }
      this.store.save(true); this.changed(c.projectId); return !this.store.trouble;
    };
  }
  /* A step that was cut off is put right before anything else happens with the task. */
  async mend(c) { const said = await this.copies.mend(this.store.project(c.projectId), c.work.dir, this.record(c)); if (said) { this.tell(c, said); this.store.save(true); this.changed(c.projectId); this.next(); } }
  /* Files that two changes clashed in and nobody has chosen for yet. Their marks must not go into the project as if they were finished work. */
  undecided(c) {
    const w = c.work; if (!w?.clash) return []; w.clash = w.clash.filter(x => { const dir = x.id ? w.copies?.find(k => k.id === x.id)?.dir : w.dir; try { return !!dir && unsolved(dir, x); } catch { return false; } });
    const left = w.clash; if (!left.length) delete w.clash; return left;
  }
  solved(c) { const left = this.undecided(c); if (left.length) throw new UserError(`The team has not finished with the files that were changed on both sides: ${left.slice(0, 5).map(x => x.name || x.file).join(', ')}. Write "Finish the files with conflicts" to the team, then add it.`); }
  /* what the team has to know about them */
  clashes(list) {
    const say = (l, one) => l.length ? `${one(l)} ` : '', n = x => x.name || x.file, by = f => list.filter(f), under = x => x.id && x.beside ? n(x).slice(0, n(x).length - x.file.length) + x.beside : x.beside;
    return say(by(x => !x.beside && !x.gone), l => `These files were changed on both sides and have conflict marks: ${l.map(n).join(', ')}. Give them to the right expert, who keeps what both sides wanted.`)
      + say(by(x => x.beside), l => `These were changed on both sides and have no lines to mark: ${l.map(x => `${n(x)} is the version of this task and ${under(x)} is the one of the project`).join('; ')}. Decide which one is right, or ask the owner. Keep it under the first name and delete the second file.`)
      + say(by(x => x.gone), l => `These were deleted or renamed on one side and changed on the other: ${l.map(n).join(', ')}. Decide whether each of them stays.`);
  }
  /* kept at once: whatever happens next, these are not forgotten */
  clashed(c, list) { const l = [...this.undecided(c), ...list.filter(x => !x.gone)]; if (l.length) c.work.clash = l; else delete c.work.clash; this.store.save(true); }
  /* The project has moved on: bring that into the copy and let the team check its work against it. */
  async refresh(id) {
    const c = this.settled(id); this.apart(c); const r = await this.alone(id, async () => { this.settled(id); if (c.work.copies) return this.linked.refresh(c); await this.mend(c); const r = await this.copies.refresh(this.free(c), c.work.dir); this.clashed(c, r.clash); return r; });
    const sent = await this.runner.send(c, `The project has changed since this task started, and those changes are now in this copy. ${this.clashes([...this.undecided(c), ...(r.clash || []).filter(x => x.gone)])}Then have the reviewer and QA check this task together with the new changes, with only the tests that fit, and finish with the product check.`, c.mode || 'default');
    if (sent?.elsewhere) throw new UserError('The newer files are in the task, but the team does not know it yet, because this chat is open somewhere else. Close it there, then write to the team here.');
    return { conflicts: r.conflicts };
  }
  /* The work is in the project and nobody needs the copy: its folder can go to make room. The chat, the report and the pictures stay. */
  canSpare(c) { const w = c.work; return w?.state === 'added' && !!w.dir && !w.light && !w.copies && !w.files && this.runner.status(c.id) === 'idle' && !this.opinions?.has(c.id) && !this.fetching.has(c.id) && !(w.pr?.number && !['merged', 'closed'].includes(w.pr.state)) && !this.line?.short(c) && !this.previews?.view(c.id) && fs.existsSync(w.dir); }
  /* the note says "added", but the project itself is asked */
  async inProject(c) { try { if (c.work.from) return await this.branches.holds(c); return await this.copies.holds(this.store.project(c.projectId), c.work.dir, this.parts(c)); } catch { return false; } }
  spareCopy(id) {
    return this.alone(id, async () => {
      const c = this.store.chat(id); if (!this.canSpare(c)) return false;
      /* asked directly: when Git cannot say what is in the copy, it stays */
      let left; try { left = await this.left(c); } catch { return false; } if (left.length || !await this.inProject(c) || !this.canSpare(c)) return false;
      this.runner.close(id); this.copies.remove(id); for (const k of ['undo', 'points', 'back', 'parts']) delete c.work[k]; c.work.light = true; this.store.save(true); this.changed(c.projectId); return true;
    });
  }
  async remove(id) {
    const c = this.task(id); if (this.cancel(id)) return; if (this.fetching.has(id)) throw new UserError('This task is on its way back. Wait a moment.');
    await this.sending.get(id);
    await this.alone(id, async () => {
      if (this.runner.status(id) !== 'idle') throw new UserError('The team is still working on this task. Stop it first.');
      if (c.work.copies) await this.linked.mend(c);   /* what goes back needs the copies */
      await this.previews?.stop(id); this.runner.close(id); fs.rmSync(this.cloudLog(id), { force: true }); this.drop(c); delete c.work.text; delete c.work.parts; delete c.goOnAt; this.order.gone(c); c.work.state = 'removed'; this.store.save(true); this.changed(c.projectId); this.next();
    });
  }
}
