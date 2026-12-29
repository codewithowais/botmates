/* One file with what the owner made in BotMates, to keep or to take to another computer. Keys, sign-ins and tickets are never read here.
   A file that comes back is treated like a letter from a stranger: only known fields, checked one by one, and nothing in it can start a program. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { UserError, slug } from './store.js';
import { dayOf, setLook } from './extras.js';
import { amount } from './budget.js';
import { LONG, MOST as EACH, clean, soundsLikeRights } from './lessons.js';

const FORMAT = 1, APP = 3e6, SAVED = 300e3, NOTES = 200e3, ALL = 60e6, MOST = { projects: 1000, looks: 500, workflows: 500, schedules: 500, cards: 60, apps: 300, lessons: 500 };
export const KINDS = ['projects', 'looks', 'workflows', 'schedules', 'cards', 'settings', 'notes', 'lessons', 'apps'];
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, WHO = /^[A-Za-z0-9_-]{0,64}$/, AT = /^([01]\d|2[0-3]):[0-5]\d$/, EVERY = ['hour', 'day', 'weekdays', 'week', 'never'], CARDS = ['chart', 'stats', 'checks', 'steps', 'files', 'note'], TOPICS = ['answers', 'ready', 'stuck', 'ideas'];
const own = (o, k) => o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined, text = (v, max) => typeof v === 'string' && v.length <= max && !v.includes('\0') ? v : null, line = (v, max) => { const t = text(v, max); return t === null || /[\r\n]/.test(t) ? null : t.trim(); };
const list = (o, k) => { const v = own(o, k); if (v === undefined) return []; if (!Array.isArray(v) || v.length > MOST[k]) throw new UserError('This backup is damaged, or it was not made by BotMates.'); return v; };
const read = (f, max) => { try { return fs.statSync(f).size <= max * 4 ? text(fs.readFileSync(f, 'utf8'), max) : null; } catch { return null; } };
const put = (f, data) => { fs.writeFileSync(`${f}.new`, data, { mode: 0o600 }); fs.renameSync(`${f}.new`, f); };
/* A folder here, or one of another computer. A network folder is left out: only looking at it would sign in there. */
const folder = v => { const p = line(v, 1000); return p && !/^[\\/]{2}/.test(p) && (path.isAbsolute(p) || /^([A-Za-z]:[\\/]|\/)/.test(p)) ? p : null; };
/* Free text can ask an agent for things, but the right to do them without a question is given only here. */
const mode = v => v === 'plan' ? 'plan' : 'default';

export class Backup {
  constructor({ store, studio, connections, dataDir, version = '', busy = () => false, changed = () => {}, taught = () => {} }) { Object.assign(this, { store, studio, connections, version, busy, changed, taught }); this.dir = path.join(dataDir, 'before-restore'); this.data = fs.existsSync(dataDir) ? fs.realpathSync.native(dataDir) : path.resolve(dataDir); }
  get personal() { return this.store.data.projects.find(p => p.personal && !p.studio); }
  notesFile() { const p = this.personal; return p ? path.join(p.path, 'memory.md') : ''; }

  /* ---- saving ---- */
  make(page) {
    const d = this.store.data, mine = this.personal?.id, place = id => id && id === mine ? 'personal' : id || '', left = [], pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined && o[k] !== null).map(k => [k, o[k]]));
    const apps = []; let size = 0;
    for (const c of this.studio.chats()) { if (apps.length >= MOST.apps) { left.push(c.title || 'An app'); continue; } const html = read(path.join(c.dir, 'app.html'), APP), saved = read(path.join(c.dir, 'saved.json'), SAVED); if (html === null || (size += html.length + (saved?.length || 0)) > ALL / 2) { if (html !== null || fs.existsSync(path.join(c.dir, 'app.html'))) left.push(c.title || 'An app'); continue; } apps.push({ id: c.id, title: c.title || '', html, ...(saved !== null ? { saved } : {}) }); }
    const parts = {
      projects: d.projects.filter(p => !p.personal && !p.studio && !p.linked).map(p => pick(p, ['id', 'name', 'path', 'group'])), looks: d.looks || {},
      workflows: (d.workflows || []).map(w => pick(w, ['id', 'projectId', 'name', 'steps', 'mode'])), schedules: (d.schedules || []).map(s => pick(s, ['id', 'projectId', 'text', 'every', 'day', 'at', 'mode'])),
      cards: (d.pins || []).map(p => ({ ...pick(p, ['id', 'kind', 'text', 'key', 'ask', 'at']), projectId: place(p.projectId) })),
      settings: { ...pick(d, ['usual', 'goOn']), ...(d.checkin ? { checkin: pick(d.checkin, ['every', 'at', 'topics', 'reminders']) } : {}), ...(d.budget ? { budget: pick(d.budget, ['task', 'day']) } : {}), page: this.page(page) },
      notes: (this.notesFile() && read(this.notesFile(), NOTES)) || '', apps,
      lessons: (d.lessons || []).map(l => ({ ...pick(l, ['id', 'text', 'names', 'at']), projectId: place(l.projectId), all: !l.projectId })),
    };
    /* never more than a restore reads */
    for (const k of Object.keys(MOST)) if (Array.isArray(parts[k])) parts[k] = parts[k].slice(-MOST[k]);
    return { file: { app: 'BotMates', format: FORMAT, version: this.version, at: Date.now(), parts }, left };
  }
  /* How this browser looks and behaves. The page checks each value again before it uses one. */
  page(p) { const out = {}; for (const [k, v] of Object.entries(p && typeof p === 'object' ? p : {}).slice(0, 60)) if (/^[a-z-]{1,30}$/.test(k) && typeof v === 'string' && v.length <= 200) out[k] = v; return out; }

  /* ---- reading a file ---- */
  parse(raw) {
    const bad = () => new UserError('This is not a backup of BotMates, or it is damaged.'); if (typeof raw !== 'string' || raw.length > ALL) throw new UserError('This file is too large for a backup.');
    let f; try { f = JSON.parse(raw); } catch { throw bad(); } if (own(f, 'app') !== 'BotMates' || !Number.isInteger(own(f, 'format')) || typeof own(f, 'parts') !== 'object' || !f.parts) throw bad();
    if (f.format > FORMAT) throw new UserError('This backup was made by a newer BotMates. Update BotMates first.');
    const p = f.parts, skipped = {}, take = (k, make) => { const seen = new Set(), out = []; for (const x of list(p, k)) { const y = x && typeof x === 'object' && ID.test(own(x, 'id')) && !seen.has(x.id) ? make(x) : null; if (y) { seen.add(x.id); out.push({ id: x.id, ...y }); } else skipped[k] = (skipped[k] || 0) + 1; } return out; };
    const place = x => { const id = own(x, 'projectId'); return ID.test(id) || id === 'personal' ? id : ''; };
    const out = {
      projects: take('projects', x => { const name = line(own(x, 'name'), 200), dir = folder(own(x, 'path')), group = line(own(x, 'group') ?? '', 100); return name && dir ? { name: name.slice(0, 60), path: dir, ...(group ? { group: group.slice(0, 30) } : {}) } : null; }),
      workflows: take('workflows', x => {
        const name = line(own(x, 'name'), 200), steps = own(x, 'steps'); if (!name || !ID.test(place(x)) || !Array.isArray(steps) || !steps.length || steps.length > 12) return null;
        const s = steps.map(s => ({ who: text(own(s, 'who') ?? '', 64), text: text(own(s, 'text'), 2000)?.trim(), ask: own(s, 'ask') === true })); return s.every(s => s.text && s.who !== null && WHO.test(s.who)) ? { projectId: x.projectId, name: name.slice(0, 60), steps: s, mode: mode(own(x, 'mode')) } : null;
      }),
      schedules: take('schedules', x => { const t = text(own(x, 'text'), 50000)?.trim(), every = own(x, 'every'), day = own(x, 'day') ?? 1, at = own(x, 'at'); return t && ID.test(place(x)) && EVERY.includes(every) && Number.isInteger(day) && day >= 0 && day <= 6 && typeof at === 'string' && AT.test(at) ? { projectId: x.projectId, text: t, every, day, at, mode: mode(own(x, 'mode')) } : null; }),
      cards: take('cards', x => {
        const kind = own(x, 'kind'), t = text(own(x, 'text'), 20000), ask = text(own(x, 'ask') ?? '', 4000), at = own(x, 'at'); if (!CARDS.includes(kind) || !t?.trim() || ask === null) return null;
        if (kind !== 'note') try { const d = JSON.parse(t); if (!d || typeof d !== 'object') return null; } catch { return null; }
        return { kind, text: t, key: slug(text(own(x, 'key') ?? '', 100)).slice(0, 40), projectId: place(x), at: Number.isFinite(at) && at > 0 ? Math.min(at, Date.now()) : Date.now(), ...(ask ? { ask } : {}) };
      }),
      apps: take('apps', x => { const html = text(own(x, 'html'), APP), saved = own(x, 'saved') === undefined ? undefined : text(own(x, 'saved'), SAVED), title = line(own(x, 'title') ?? '', 1000); return html && saved !== null && title !== null ? { title: title.slice(0, 80) || 'App', html, ...(saved !== undefined ? { saved } : {}) } : null; }),
      /* Words that agents will read. They are cleaned as if somebody typed them now, and it never counts in more places than the file says. How often it was followed belongs to the other computer. */
      lessons: take('lessons', x => {
        const raw = text(own(x, 'text'), 5000), t = raw === null ? '' : clean(raw, 5000), names = own(x, 'names'), all = own(x, 'all') === true, at = own(x, 'at'); if (!t || t.length > LONG || !Array.isArray(names) || !names.length || names.length > 40 || !names.every(n => typeof n === 'string' && WHO.test(n)) || !all && !place(x)) return null;
        return { text: t, names: [...new Set(names)], projectId: all ? '' : place(x), at: Number.isFinite(at) && at > 0 ? Math.min(at, Date.now()) : Date.now() };
      }),
      looks: {}, settings: {}, notes: '',
    };
    const looks = own(p, 'looks'); if (looks && typeof looks === 'object') for (const [name, l] of Object.entries(looks).slice(0, MOST.looks)) try { const box = { data: { looks: {} }, save() {} }; setLook(box, { name, shape: own(l, 'shape'), color: own(l, 'color'), wear: own(l, 'wear') ?? 'none' }); if (name !== '__proto__') Object.assign(out.looks, box.data.looks); } catch { skipped.looks = (skipped.looks || 0) + 1; }
    const s = own(p, 'settings');
    if (s && typeof s === 'object') {
      const usual = own(s, 'usual'), c = own(s, 'checkin'), b = own(s, 'budget'); if (typeof usual === 'string' && usual && this.connections.valid(usual)) out.settings.usual = usual; if (typeof own(s, 'goOn') === 'boolean') out.settings.goOn = s.goOn;
      if (c && ['day', 'weekdays'].includes(own(c, 'every')) && typeof own(c, 'at') === 'string' && AT.test(c.at) && Array.isArray(own(c, 'topics'))) out.settings.checkin = { every: c.every, at: c.at, topics: TOPICS.filter(t => c.topics.includes(t)), reminders: own(c, 'reminders') !== false };
      try { if (b && typeof own(b, 'task') === 'number' && typeof own(b, 'day') === 'number') out.settings.budget = { task: amount(b.task), day: amount(b.day) }; } catch { skipped.settings = 1; }
      const page = this.page(own(s, 'page')); if (Object.keys(page).length) out.settings.page = page;
    }
    out.notes = (text(own(p, 'notes') ?? '', NOTES) || '').trim();
    const v = own(f, 'version'), at = own(f, 'at'); return { version: typeof v === 'string' && /^[\w.+-]{1,30}$/.test(v) ? v : '', at: Number.isFinite(at) && at > 0 && at < 8e15 ? at : 0, parts: out, skipped };
  }
  /* What is inside, for the owner to read before anything happens */
  look(raw) {
    const { version, at, parts: p, skipped } = this.parse(raw), known = new Set(this.store.data.projects.map(x => x.path)), n = { projects: p.projects.length, looks: Object.keys(p.looks).length, workflows: p.workflows.length, schedules: p.schedules.length, cards: p.cards.length, settings: Object.keys(p.settings).length, notes: p.notes ? p.notes.split('\n').filter(l => l.trim() && !/^#|^Lasting facts and preferences, one per line\.$/.test(l)).length : 0, lessons: p.lessons.length, apps: p.apps.length };
    const called = id => p.projects.find(x => x.id === id)?.name || (id === 'personal' ? this.personal : this.store.data.projects.find(x => x.id === id))?.name || '';
    return { version, at, counts: n, skipped, missing: p.projects.filter(x => !known.has(x.path) && !this.there(x.path)).map(x => ({ name: x.name, path: x.path })), lessons: p.lessons.map(l => ({ id: l.id, text: l.text, names: l.names, all: !l.projectId, project: called(l.projectId), rights: soundsLikeRights(l.text) })) };
  }
  there(p) { try { return path.isAbsolute(p) && fs.statSync(p).isDirectory(); } catch { return false; } }

  /* ---- putting it back ---- */
  /* had: the lessons the owner had before the eyes, in full, and left switched on. No other one is taken over. */
  restore(raw, kinds, had) {
    const want = new Set((Array.isArray(kinds) ? kinds : []).filter(k => KINDS.includes(k))); if (!want.size) throw new UserError('Choose at least one part.');
    const { parts: p } = this.parse(raw), d = this.store.data, undo = { at: Date.now(), parts: [...want] }, done = {}, left = {}, miss = k => { left[k] = (left[k] || 0) + 1; }, count = k => { done[k] = (done[k] || 0) + 1; };
    /* everything is prepared on copies, so a mistake half way changes nothing */
    const next = structuredClone({ projects: d.projects, gone: d.gone || [], looks: d.looks || {}, workflows: d.workflows || [], schedules: d.schedules || [], lessons: d.lessons || [], lessonNo: d.lessonNo || 0, pins: d.pins || [], usual: d.usual ?? null, goOn: d.goOn ?? null, checkin: d.checkin, budget: d.budget || { task: 0, day: 0 } }), ids = new Map([['', ''], ...(this.personal ? [['personal', this.personal.id]] : [])]);
    /* which project here an entry belongs to, also when only its workflows are wanted */
    for (const x of p.projects) { const here = next.projects.find(o => o.path === x.path) || next.projects.find(o => o.id === x.id && !o.personal && !o.studio); if (here) ids.set(x.id, here.id); }
    for (const o of d.projects) if (!o.personal && !o.studio && !ids.has(o.id)) ids.set(o.id, o.id);
    if (want.has('projects')) for (const x of p.projects) {
      const here = next.projects.find(o => o.id === ids.get(x.id)); if (here) { if (here.id === x.id) { here.name = x.name; if (x.group) here.group = x.group; else delete here.group; } count('projects'); continue; }
      let dir = x.path; if (this.there(dir)) { dir = fs.realpathSync.native(dir); if (dir === path.parse(dir).root || dir === fs.realpathSync.native(os.homedir()) || dir === this.data || dir.startsWith(this.data + path.sep)) { miss('projects'); continue; } const twin = next.projects.find(o => o.path === dir); if (twin) { ids.set(x.id, twin.id); continue; } }
      else if (path.isAbsolute(dir)) dir = path.resolve(dir);
      if (d.projects.some(o => o.id === x.id) || dir.startsWith(this.data + path.sep)) { miss('projects'); continue; }
      next.projects.push({ id: x.id, name: x.name, path: dir, ...(x.group ? { group: x.group } : {}) }); next.gone = next.gone.filter(g => g.id !== x.id && g.path !== dir); ids.set(x.id, x.id); count('projects');
    }
    const merge = (k, to, make) => { for (const x of p[k]) { const projectId = ids.get(x.projectId); if (projectId === undefined || (projectId === '' && k !== 'cards')) { miss(k); continue; } const i = to.findIndex(o => o.id === x.id), old = to[i], y = make({ ...x, projectId }, old); if (y === old && old) { count(k); continue; } if (i >= 0) to[i] = y; else if (k === 'cards' && to.length >= MOST.cards) { miss(k); continue; } else to.push(y); count(k); } };
    if (want.has('workflows')) merge('workflows', next.workflows, (x, old) => old && old.projectId === x.projectId && JSON.stringify(old.steps) === JSON.stringify(x.steps) ? { ...old, ...x, mode: old.mode } : { ...(old?.last ? { last: old.last } : {}), ...x });
    /* one that is exactly the same goes on as it is; anything else waits until the owner switches it on */
    if (want.has('schedules')) merge('schedules', next.schedules, (x, old) => old && ['projectId', 'text', 'every', 'day', 'at'].every(f => old[f] === x[f]) ? old : { ...(old ? { last: old.last ?? null, runs: old.runs } : { last: null }), ...x, on: false, next: null });
    if (want.has('cards')) merge('cards', next.pins, x => x);
    const seen = new Set(Array.isArray(had) ? had : []), taught = [];
    if (want.has('lessons')) for (const { id, ...x } of p.lessons) {
      const projectId = ids.get(x.projectId); if (!seen.has(id)) continue; if (projectId === undefined) { miss('lessons'); continue; }
      const all = next.lessons, old = all.find(l => l.id === id), twin = all.find(l => l.id !== id && l.projectId === projectId && l.text.toLowerCase() === x.text.toLowerCase()); if (twin || old && old.projectId === projectId && old.text === x.text && old.names.join() === x.names.join()) { count('lessons'); continue; }
      /* as many as an agent may have, in every project where it counts */
      const others = all.filter(l => l !== old), places = projectId ? [projectId] : ['', ...new Set(others.map(l => l.projectId))]; if (x.names.some(n => places.some(at => others.filter(l => l.names.includes(n) && (!l.projectId || l.projectId === at)).length >= EACH))) { miss('lessons'); continue; }
      const l = { id, n: old?.n || ++next.lessonNo, ...x, projectId }; taught.push(l, ...(old ? [old] : [])); if (old) all[all.indexOf(old)] = l; else all.push(l); count('lessons');
    }
    if (want.has('looks')) for (const [name, l] of Object.entries(p.looks)) { next.looks[name] = l; count('looks'); }
    if (want.has('settings')) { const s = p.settings; if (s.usual) next.usual = s.usual; if (s.goOn !== undefined) next.goOn = s.goOn; if (s.checkin) next.checkin = { ...(next.checkin || {}), ...s.checkin, on: false, next: null }; if (s.budget) Object.assign(next.budget, s.budget); done.settings = Object.keys(s).length; }
    const file = this.notesFile(), was = file ? read(file, 5e6) ?? '' : '', have = new Set(was.split('\n').map(l => l.trim())), fresh = want.has('notes') && file ? p.notes.split('\n').filter(l => l.trim() && !have.has(l.trim())) : []; if (want.has('notes')) done.notes = fresh.length;

    /* the state as it is now, and every file that changes, before the first change */
    fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(path.join(this.dir, 'apps'), { recursive: true, mode: 0o700 }); put(path.join(this.dir, 'state.json'), JSON.stringify(d));
    Object.assign(undo, { looks: want.has('looks') ? Object.keys(p.looks) : [], notes: fresh, apps: [], ids: { projects: want.has('projects') ? p.projects.map(x => ids.get(x.id)).filter(Boolean) : [], workflows: want.has('workflows') ? p.workflows.map(x => x.id) : [], schedules: want.has('schedules') ? p.schedules.map(x => x.id) : [], lessons: [...new Set(taught.map(l => l.id))], pins: want.has('cards') ? p.cards.map(x => x.id) : [] } });
    const written = () => put(path.join(this.dir, 'undo.json'), JSON.stringify(undo)); written();
    if (want.has('apps')) for (const a of p.apps) {
      const old = d.chats.find(c => c.id === a.id); if (old && (!old.dir || old.projectId !== this.studio.project?.id || this.busy(old))) { miss('apps'); continue; }
      let c = old; if (old) { this.studio.version(old); for (const f of ['app.html', 'saved.json']) if (fs.existsSync(path.join(old.dir, f))) fs.copyFileSync(path.join(old.dir, f), path.join(this.dir, 'apps', `${a.id}-${f}`)); undo.apps.push({ id: a.id, gone: !!old.gone }); written(); fs.mkdirSync(old.dir, { recursive: true }); delete old.gone; }
      else { c = this.studio.make(a.title); const from = `${c.projectId}/`; if (d.current[from] === c.id) d.current[from] = a.id; c.id = a.id; undo.apps.push({ id: a.id, made: true }); written(); }
      put(path.join(c.dir, 'app.html'), a.html); if (a.saved !== undefined) put(path.join(c.dir, 'saved.json'), a.saved); undo.apps.at(-1).wrote = this.marks(c); written(); count('apps');
    }
    if (fresh.length) put(file, `${was.trimEnd()}\n${fresh.join('\n')}\n`);
    this.take(next); undo.wrote = this.made(undo.ids); written(); this.changed(); if (taught.length) this.taught(taught); return { done, left, page: want.has('settings') ? p.settings.page || {} : {} };
  }
  /* how things were right after the restore. What the owner has changed since then is not taken back. */
  marks(c) { return ['app.html', 'saved.json'].map(f => { try { return createHash('sha256').update(fs.readFileSync(path.join(c.dir, f))).digest('hex'); } catch { return ''; } }).join(); }
  made(ids) { const d = this.store.data, out = { usual: d.usual ?? null, goOn: d.goOn ?? null, budget: { ...d.budget } }; for (const [k, ks] of [['workflows', ['name', 'steps', 'mode']], ['schedules', ['text', 'every', 'day', 'at', 'mode']]]) for (const id of ids[k] || []) { const x = (d[k] || []).find(x => x.id === id); if (x) out[id] = ks.map(n => x[n]); } return out; }
  take(next) {
    const d = this.store.data, now = new Map(d.projects.map(p => [p.id, p])); next.projects = next.projects.map(p => { const o = now.get(p.id); if (!o) return p; o.name = p.name; if (p.group) o.group = p.group; else delete o.group; return o; });
    if (this.studio.project && !next.projects.some(p => p.studio)) next.projects.push(this.studio.project);   /* made just now, for an app */
    for (const k of ['projects', 'gone', 'looks', 'workflows', 'schedules', 'lessons', 'lessonNo', 'pins', 'budget']) d[k] = next[k]; for (const k of ['usual', 'goOn', 'checkin']) if (next[k] === null || next[k] === undefined) delete d[k]; else d[k] = next[k]; this.store.save(true);
  }

  /* ---- taking the last restore back ---- */
  last() { try { const u = JSON.parse(fs.readFileSync(path.join(this.dir, 'undo.json'), 'utf8')); return { at: u.at }; } catch { return null; } }
  undo() {
    let u, was; try { u = JSON.parse(fs.readFileSync(path.join(this.dir, 'undo.json'), 'utf8')); was = JSON.parse(fs.readFileSync(path.join(this.dir, 'state.json'), 'utf8')); } catch { throw new UserError('There is no restore to undo.'); }
    const d = this.store.data, kept = [];
    if (d.chats.some(c => (u.ids.projects.includes(c.projectId) || u.apps.some(a => a.id === c.id)) && this.busy(c))) throw new UserError('An agent is working on something that was restored. Stop it first.');
    const taught = [...(d.lessons || []), ...(was.lessons || [])].filter(l => u.ids.lessons?.includes(l.id));
    /* only what the restore touched goes back; what was made since stays */
    const now = this.made(u.ids), same = k => !u.wrote || JSON.stringify(now[k]) === JSON.stringify(u.wrote[k]);
    for (const [k, list] of Object.entries(u.ids)) for (const id of list) {
      if (now[id] && !same(id)) continue;
      const old = (was[k] || []).find(x => x.id === id), i = (d[k] || []).findIndex(x => x.id === id);
      if (old && k === 'projects') { if (i >= 0) { d[k][i].name = old.name; if (old.group) d[k][i].group = old.group; else delete d[k][i].group; } } else if (old) { if (i >= 0) d[k][i] = old; else d[k].push(old); }
      else if (i >= 0) { if (k === 'projects' && d.chats.some(c => c.projectId === id)) kept.push(d[k][i].name); else d[k].splice(i, 1); }
    }
    for (const n of u.looks) if (was.looks && Object.hasOwn(was.looks, n)) d.looks[n] = was.looks[n]; else delete d.looks?.[n];
    if (u.parts.includes('settings')) for (const k of ['usual', 'goOn', 'checkin', 'budget']) if (k !== 'checkin' && !same(k)) continue; else if (was[k] === undefined) { if (k === 'budget') d.budget = { task: 0, day: 0 }; else if (k !== 'checkin') delete d[k]; } else d[k] = was[k];
    for (const a of u.apps) { const c = d.chats.find(c => c.id === a.id); if (!c?.dir || a.wrote && a.wrote !== this.marks(c)) continue; if (a.made || a.gone) c.gone = true; if (a.made) continue; for (const f of ['app.html', 'saved.json']) { const b = path.join(this.dir, 'apps', `${a.id}-${f}`); if (fs.existsSync(b)) put(path.join(c.dir, f), fs.readFileSync(b)); else fs.rmSync(path.join(c.dir, f), { force: true }); } }
    const file = this.notesFile(), notes = file && u.notes.length ? read(file, 5e6) : null; if (notes !== null) { const out = [...u.notes], lines = notes.split('\n').filter(l => { const i = out.indexOf(l); if (i < 0) return true; out.splice(i, 1); return false; }); put(file, lines.join('\n')); }
    this.store.save(true); fs.rmSync(this.dir, { recursive: true, force: true }); this.changed(); if (taught.length) this.taught(taught); return { kept };
  }

  /* The Mac app has no downloads of its own, so the file is written for it. */
  keep(file, dir = path.join(os.homedir(), 'Downloads')) {
    if (!this.there(dir)) dir = os.homedir(); const name = `BotMates backup ${dayOf(Date.now())}`; let f = path.join(dir, `${name}.json`); if (fs.existsSync(f)) f = path.join(dir, `${name} ${randomBytes(3).toString('hex')}.json`);
    fs.writeFileSync(f, JSON.stringify(file), { flag: 'wx', mode: 0o600 }); return f;
  }
}
