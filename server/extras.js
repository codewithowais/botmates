/* Work that starts by itself, files the owner adds to a message, and what the work has used. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { UserError } from './store.js';
import { KINDS } from './connections.js';

const EVERY = new Set(['hour', 'day', 'weekdays', 'week', 'never']), MODES = new Set(['default', 'acceptEdits', 'auto', 'plan']);

/* The next time a schedule is due, in the time zone of this computer. */
export function nextTime({ every, day = 1, at }, from = Date.now()) {
  if (every === 'never') return null;   /* only when the owner presses Run now */
  const [h, m] = at.split(':').map(Number), d = new Date(from); if (every === 'hour') { d.setMinutes(m, 0, 0); let t = d.getTime(); while (t <= from) t += 3600000; return t; }   /* when clocks go back, an hour comes twice */ d.setHours(h, m, 0, 0);
  for (let i = 0; i < 9; i++) { const w = d.getDay(); if (d.getTime() > from && (every === 'day' || (every === 'weekdays' ? w > 0 && w < 6 : w === day))) return d.getTime(); d.setDate(d.getDate() + 1); d.setHours(h, m, 0, 0); }
  throw new UserError('That time could not be used.');
}

/* The clock of this computer was ahead and has been put right: a time further away than the next one can be would leave the work out for days. */
const LONGEST = { hour: 1, day: 25, weekdays: 73, week: 169 };
export const tooFar = (s, now) => !!s.next && s.next - now > (LONGEST[s.every] + 1) * 3600000;

/* The owner has travelled: nine o'clock is nine o'clock there. "next" was worked out in the zone before, and would come in the middle of the night or hours too late. Says so once, and keeps the new zone in "of". */
export function newZone(of) { const z = Intl.DateTimeFormat().resolvedOptions().timeZone, was = of.zone; if (was === z) return false; of.zone = z; return !!was; }

export class Schedules {
  /* say: a word to the owner, who may not look at this page for weeks */
  constructor(store, start, changed = () => {}, say = () => {}) { Object.assign(this, { store, start, changed, say }); store.data.schedules ||= []; }
  /* those of a project that is off the list wait, and come back with it */
  list() { const ids = new Set(this.store.data.projects.map(p => p.id)); return this.store.data.schedules.filter(s => ids.has(s.projectId)); }
  one(id) { const s = this.list().find(s => s.id === id); if (!s) throw new UserError('That schedule was not found.'); return s; }
  save(b) {
    const text = String(b.text || '').trim(), every = String(b.every || ''), at = String(b.at || ''), day = Number(b.day ?? 1);
    if (!text) throw new UserError('Write what should be done.');
    if (!EVERY.has(every) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at) || !Number.isInteger(day) || day < 0 || day > 6) throw new UserError('Choose the days and the time.');
    if (this.store.project(b.projectId).personal) throw new UserError('Schedules are for projects.');
    const s = b.id ? this.one(b.id) : { id: randomUUID(), on: true, last: null };
    Object.assign(s, { projectId: b.projectId, text, every, day, at, mode: MODES.has(b.mode) ? b.mode : 'default' }); s.next = nextTime(s);
    if (!b.id) this.store.data.schedules.push(s); this.store.save(); this.changed(); return s;
  }
  turn(id, on) { const s = this.one(id); s.on = !!on; if (s.on) s.next = nextTime(s); this.store.save(); this.changed(); }
  remove(id) { this.one(id); this.store.data.schedules = this.store.data.schedules.filter(s => s.id !== id); this.store.save(); this.changed(); }
  async run(s, now = Date.now(), by = 'owner') {
    /* the next time is saved first, so a problem can never start the same work again and again */
    const late = by === 'time' && now - s.next > 10 * 60000; s.next = nextTime(s, now); s.last = { at: now, by, ...(late ? { late } : {}) }; const mine = s.last; s.runs = [mine, ...(s.runs || [])].slice(0, 20); this.store.save();
    try { mine.chatId = (await this.start(s)).id; } catch (e) { mine.error = e.message; }
    this.store.save(); this.changed(); if (mine.error && by === 'time') this.say(s, mine.error); return mine;
  }
  /* A time that passed while BotMates was closed counts once. */
  async tick(now = Date.now()) {
    const here = this.list(); for (const s of this.store.data.schedules) if (!here.includes(s) && s.next && s.next <= now) s.next = nextTime(s, now);   /* what passed without its project is not made up for */
    const moved = newZone(this.store.data); for (const s of here) { if (s.on && (tooFar(s, now) || moved && s.next > now)) { s.next = nextTime(s, now); this.store.save(); } if (s.on && s.next && s.next <= now && this.list().includes(s)) await this.run(s, now, 'time'); }
  }
}

/* Steps the owner uses again and again. Each run is a normal task whose text spells out the steps. */
export class Workflows {
  constructor(store, start, changed = () => {}) { Object.assign(this, { store, start, changed }); store.data.workflows ||= []; }
  list() { const ids = new Set(this.store.data.projects.map(p => p.id)); return this.store.data.workflows.filter(w => ids.has(w.projectId)); }
  one(id) { const w = this.list().find(w => w.id === id); if (!w) throw new UserError('That workflow was not found.'); return w; }
  save(b) {
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60), p = this.store.project(b.projectId), team = new Set(this.store.agents(p).map(a => a.name));
    const steps = (Array.isArray(b.steps) ? b.steps : []).map(s => ({ who: String(s?.who || ''), text: String(s?.text || '').trim().slice(0, 2000), ask: !!s?.ask })).filter(s => s.text);
    if (!name) throw new UserError('Give the workflow a name.'); if (!steps.length) throw new UserError('Write at least one step.'); if (steps.length > 12) throw new UserError('A workflow can have up to 12 steps.');
    if (p.personal) throw new UserError('Workflows are for projects.'); const gone = steps.find(s => s.who && !team.has(s.who)); if (gone) throw new UserError(`${gone.who} is not on the team of this project.`);
    const w = b.id ? this.one(b.id) : { id: randomUUID() }; Object.assign(w, { projectId: p.id, name, steps, mode: MODES.has(b.mode) ? b.mode : 'default' });
    if (!b.id) this.store.data.workflows.push(w); this.store.save(); this.changed(); return w;
  }
  remove(id) { this.one(id); this.store.data.workflows = this.store.data.workflows.filter(w => w.id !== id); this.store.save(); this.changed(); }
  text(w, note = '') {
    const about = String(note || '').trim().slice(0, 4000);
    return `${w.name}${about ? `: ${about}` : ''}\n\nThis is a saved workflow. Do exactly these steps in this order, in place of the usual process. Give each step the results of the steps before it.\n${w.steps.map((s, i) => `${i + 1}. ${s.ask ? 'First show the owner the results so far and ask for approval with the AskUserQuestion tool. Go on only after a yes. Then: ' : ''}${s.who ? `Give this to the ${s.who} agent: ` : ''}${s.text}`).join('\n')}\n\nIf a step fails, stop and say which one and why.`;
  }
  async run(id, note) { const w = this.one(id), c = await this.start(w, this.text(w, note)); w.last = { at: Date.now(), chatId: c.id }; this.store.save(); this.changed(); return w.last; }
}

/* How the owner wants an agent to look. The drawings are in web/people.js. */
const BODIES = new Set(['block', 'round', 'cat', 'bunny', 'bear', 'cloud', 'drop', 'star', 'hex', 'tall', 'wide', 'shield', 'ghost', 'flower']), WEARS = new Set(['none', 'glasses', 'bow', 'helmet', 'cap', 'crown', 'party', 'beret', 'phones', 'tie']);
const INKS = new Set(['blue', 'sky', 'teal', 'mint', 'green', 'lime', 'yellow', 'sand', 'orange', 'coral', 'red', 'pink', 'magenta', 'violet', 'navy', 'brown', 'slate', 'cream']);
export function setLook(store, { name, shape, color, wear = 'none', reset }) {
  name = String(name || ''); if (!/^[\w-]{0,64}$/.test(name) || name === '__proto__') throw new UserError('That agent was not found.'); const looks = store.data.looks ||= {};
  if (reset) delete looks[name]; else { if (!BODIES.has(shape) || !WEARS.has(wear) || !(INKS.has(color) || /^#[0-9a-f]{6}$/.test(color))) throw new UserError('Choose a body and a colour.'); looks[name] = { shape, color, wear }; } store.save();
}

/* Files the owner adds. They go beside the project, not into it. */
export function keepFile(dir, name, data, max = 15e6) {
  const bytes = Buffer.from(String(data || ''), 'base64'); if (!bytes.length) throw new UserError('That file is empty.');
  if (bytes.length > max) throw new UserError('That file is too large. The limit is 15 MB.');
  const clean = path.basename(String(name || 'file')).normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[.-]+/, '').slice(-80) || 'file';
  fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, `${randomUUID().slice(0, 8)}-${clean}`); fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 }); return file;
}

/* Claude Code reports a running total for each chat; only what is new since the last report is counted. */
export const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/* Each project's part of a day also says which service it was, beside the sums: what an older BotMates wrote has only the sums, and an older BotMates still reads these.
   Dollars are real only for Claude. Claude Code gives a price for other models too, but it is one of Claude's. */
const PRICED = new Set(['claude', 'anthropic']), PARTS = ['cost', 'input', 'output', 'turns'];
const byService = (p, service, was) => { if (!service) return; const s = (p.by ||= {})[service] ||= { cost: 0, input: 0, output: 0, turns: 0 }; for (const k of PARTS) s[k] += p[k] - was[k]; };
const NAMED = { claude: 'Claude', codex: 'Codex', gone: 'A connection that was removed', before: 'Before this version' }, serviceName = id => NAMED[id] || KINDS[id]?.name || id;
export function countUse(store, chat, m, now = Date.now()) {
  const t = { cost: m.total_cost_usd || 0, input: 0, output: 0 }; for (const u of Object.values(m.modelUsage || {})) { t.input += (u.inputTokens || 0) + (u.cacheReadInputTokens || 0) + (u.cacheCreationInputTokens || 0); t.output += u.outputTokens || 0; }
  if (!t.cost && !t.input && !t.output) return;
  const was = chat.used || { cost: 0, input: 0, output: 0 }, fresh = !!chat.anew || t.input < was.input || t.output < was.output; delete chat.anew;   /* a new count began, also after another service took over */
  const day = ((store.data.usage ||= {})[dayOf(now)] ||= {}), p = day[chat.projectId] ||= { cost: 0, input: 0, output: 0, turns: 0 }, had = { ...p };
  /* a chat that began outside BotMates arrives with an earlier total: do not count that as today's work */
  let cost = m.guess || 0; if (chat.used || !m.resumed) { cost = Math.max(0, t.cost - (fresh ? 0 : was.cost)); for (const k of ['cost', 'input', 'output']) p[k] += Math.max(0, t[k] - (fresh ? 0 : was[k])); } p.turns++;
  /* Work that ended without a total was only estimated. This total holds it, or it never will. */
  if (chat.loose) { if (cost < (m.guess || 0) + chat.loose.cost / 2) { cost += chat.loose.cost; p.cost += chat.loose.cost; } delete chat.loose; }
  byService(p, m.service, had); chat.spent = (chat.spent ?? was.cost) + cost;
  chat.used = t; store.save();
}
/* Small questions outside a chat, for example which experts a project needs. They count for the day too. */
export function countAside(store, projectId, m, service = '', now = Date.now()) {
  const p = ((store.data.usage ||= {})[dayOf(now)] ||= {})[projectId] ||= { cost: 0, input: 0, output: 0, turns: 0 }, had = { ...p }; p.cost += !service || PRICED.has(service) ? m.total_cost_usd || 0 : 0; p.turns++;
  for (const u of Object.values(m.modelUsage || {})) { p.input += (u.inputTokens || 0) + (u.cacheReadInputTokens || 0) + (u.cacheCreationInputTokens || 0); p.output += u.outputTokens || 0; } byService(p, service, had); store.save();
}
export function usage(store, days = 14, now = Date.now()) {
  const list = Array.from({ length: days }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - (days - 1 - i)); return dayOf(d.getTime()); }), all = store.data.usage || {}, add = (a, b) => { for (const k of ['cost', 'input', 'output', 'turns']) a[k] = (a[k] || 0) + (b?.[k] || 0); return a; }, by = {}, served = {};
  /* what no service is written for was counted before there was a place for it */
  const parts = u => { const out = Object.entries(u.by || {}), rest = add({}, u); for (const [, s] of out) for (const k of PARTS) rest[k] -= s[k] || 0; if (rest.turns > 0 || rest.output > 0 || rest.input > 0) out.push(['before', rest]); return out; };
  const each = list.map(day => { const of = {}; return { day, ...Object.entries(all[day] || {}).reduce((sum, [id, u]) => { add(by[id] ||= {}, u); for (const [s, x] of parts(u)) { add(of[s] ||= {}, x); add(served[s] ||= {}, x); } return add(sum, u); }, add({}, {})), by: Object.fromEntries(Object.entries(of).map(([s, u]) => [s, u.output])) }; });
  return { days: each, projects: Object.entries(by).map(([id, u]) => ({ name: store.data.projects.find(p => p.id === id)?.name || 'Removed project', ...u })).sort((a, b) => b.output - a.output), total: each.reduce(add, add({}, {})),
    services: Object.entries(served).map(([id, u]) => ({ id, name: serviceName(id), priced: id === 'before' || PRICED.has(id), ...u })).sort((a, b) => (a.id === 'before') - (b.id === 'before') || b.output - a.output) };
}
