/* Once a day, without being asked: a copy of every chat that changed, and of what a backup holds.
   Claude Code deletes its own chats after a while (30 days, when nothing else is set), and with them the words of a task would be gone. What is kept here can still be read then.
   The owner may name a folder, for example on another disk: there the same lies as files that open without BotMates. Keys are taken out before anything is written. */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { UserError } from './store.js';
import { dayOf } from './extras.js';
import { cleaner } from './report.js';

const DAY = 864e5, TEXT = 40000, CHAT = 4e6, ALL = 400e6, FILES = 7, NAME = /^BotMates backup \d{4}-\d\d-\d\d\.json$/, ID = /^[0-9a-f-]{36}$/i;
/* always a new file under a name nobody knows before, so a link that lies there already is never written through */
const put = (f, data) => { const t = `${f}.${randomBytes(6).toString('hex')}.new`; try { fs.writeFileSync(t, data, { mode: 0o600, flag: 'wx' }); fs.renameSync(t, f); } catch (e) { fs.rmSync(t, { force: true }); throw e; } };
/* a real folder of its own, made when it is missing: a link is refused */
const own = d => { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); if (!fs.lstatSync(d).isDirectory() || fs.realpathSync.native(d) !== path.join(fs.realpathSync.native(path.dirname(d)), path.basename(d))) throw new Error('not a folder of its own'); };
const calm = ms => new Promise(r => setTimeout(r, ms));
const clean = cleaner([], path.join(path.sep, 'no-such-home'));
const cut = t => { t = clean(String(t ?? '')); return t.length > TEXT ? `${t.slice(0, TEXT)}\u2026` : t; };

export class Daily {
  constructor({ store, runner, backup, dataDir, label = n => n || 'Manager', pause = 50 }) { Object.assign(this, { store, runner, backup, label, pause }); this.data = dataDir; this.dir = path.join(dataDir, 'kept', 'chats'); this.job = null; this.born = Date.now(); }
  get set() { return this.store.data.daily ||= {}; }
  view() { const s = this.set; return { at: s.at || 0, folder: s.folder || '', problem: s.problem || '', chats: this.kept().length }; }
  kept() { try { return fs.readdirSync(this.dir).filter(f => f.endsWith('.json') && ID.test(f.slice(0, -5))).map(f => f.slice(0, -5)); } catch { return []; } }

  /* '' takes the folder away again. What lies there stays. */
  folder(dir) {
    dir = String(dir ?? '').trim(); const s = this.set; if (!dir) { delete s.folder; delete s.problem; this.store.save(true); return this.view(); }
    if (/^[\\/]{2}/.test(dir) || !path.isAbsolute(dir)) throw new UserError('Write the whole path of a folder on this computer.');
    let real; try { real = fs.realpathSync.native(dir); if (!fs.statSync(real).isDirectory()) throw new Error('no folder'); fs.accessSync(real, fs.constants.W_OK); } catch { throw new UserError('This folder is not there, or BotMates may not write in it.'); }
    if (real === path.parse(real).root || this.inside(real)) throw new UserError('Choose a folder outside of your projects and of BotMates, so that no agent works with your chats.');
    s.folder = real; delete s.problem; delete s.at; this.store.save(true); return this.view();
  }
  /* whether an agent could come upon it: asked each time, because projects are added and moved later */
  inside(real) {
    const under = (f, top) => { try { top = fs.realpathSync.native(top); } catch { /* not there now */ } return f === top || f.startsWith(top + path.sep); };
    return under(real, this.data) || this.store.data.projects.some(p => !p.personal && !p.studio && p.path && (under(path.join(real, 'BotMates backup', 'Chats'), p.path) || under(p.path, path.join(real, 'BotMates backup'))));
  }
  /* Asked right before each time something is written there, because much can change while long chats are read. '' when it may. */
  barred(folder) {
    const out = path.join(folder, 'BotMates backup');
    try { if (!fs.statSync(folder).isDirectory()) throw new Error('no folder'); if (this.inside(fs.realpathSync.native(folder))) return 'The folder for the daily copy lies in a project now, where agents work. Choose another one. The copy in BotMates was made.'; own(out); own(path.join(out, 'Chats')); return ''; } catch { return 'The folder for the daily copy is not there. The copy in BotMates was made.'; }
  }
  /* Reading long chats takes strength, so it waits until nobody works. After two days it does not wait any longer. */
  works() { return Date.now() - (this.set.at || this.born) < 3 * DAY && this.store.data.chats.some(c => this.runner.status(c.id) !== 'idle'); }
  tick() { if (this.job || Date.now() - this.born < 2 * 60000 /* the start of BotMates stays quick */ || Date.now() - (this.set.at || 0) < DAY || Date.now() - (this.failed || 0) < 36e5 || this.works()) return; this.run().catch(e => console.error('The daily copy could not be made:', e.message)); }
  /* A full disk, for example. The date of the last copy alone would look as if all were well, and long chats are not read again every minute for nothing. */
  run() { return this.job ||= this.make().then(() => { this.failed = 0; }, e => { this.failed = Date.now(); this.set.problem = `The daily copy could not be made: ${e.code || e.message}. It is tried again in an hour.`; this.store.save(true); throw e; }).finally(() => { this.job = null; }); }
  async make() {
    const s = this.set, folder = s.folder, out = folder && path.join(folder, 'BotMates backup'); fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); let problem = '';
    /* a disk that was pulled out is said, and the copy here is made all the same */
    if (out) problem = this.barred(folder);
    const there = new Set(this.store.data.chats.map(c => c.id)); for (const id of this.kept()) if (!there.has(id)) fs.rmSync(path.join(this.dir, `${id}.json`), { force: true });
    for (const c of [...this.store.data.chats]) {
      if (c.dir || !(c.sessionId || c.before?.length) || this.runner.status(c.id) !== 'idle') continue;   /* an app of App Studio is in the backup; what is at work comes tomorrow */
      const f = path.join(this.dir, `${c.id}.json`), at = c.updatedAt || 0, old = this.read(c.id); let k = old; if (!old || old.at !== at) { const items = await this.runner.items(c, true).catch(() => []); if (!items.some(i => i.kind !== 'notice')) { if (!old) continue; } else { k = this.small(c, old && c.before?.length ? this.whole(old, items) : items, at); put(f, JSON.stringify(k)); } await calm(this.pause); }
      if (out && !problem && k && !(problem = this.barred(folder))) try { const text = this.file(c), to = path.join(out, 'Chats', text); if (!fs.existsSync(to) || fs.statSync(to).mtimeMs < fs.statSync(f).mtimeMs) { for (const f of fs.readdirSync(path.join(out, 'Chats'))) if (f !== text && f.endsWith(` ${c.id.slice(0, 8)}.md`)) fs.rmSync(path.join(out, 'Chats', f), { force: true }); /* it has another name now */ put(to, clean(this.words(c, k))); } } catch (e) { problem = `The folder for the daily copy could not be written: ${e.code || e.message}. The copy in BotMates was made.`; }
    }
    if (out && !problem && !(problem = this.barred(folder))) try { put(path.join(out, `BotMates backup ${dayOf(Date.now())}.json`), JSON.stringify(this.backup.make(undefined).file, (k, v) => typeof v === 'string' ? clean(v) : v)); for (const f of fs.readdirSync(out).filter(f => NAME.test(f)).sort().slice(0, -FILES)) fs.rmSync(path.join(out, f), { force: true }); } catch (e) { problem = `The folder for the daily copy could not be written: ${e.code || e.message}. The copy in BotMates was made.`; }
    /* never more than this in all: the oldest go first */
    let sum = 0; for (const { f, size } of this.kept().map(id => path.join(this.dir, `${id}.json`)).flatMap(f => { try { const x = fs.statSync(f); return { f, size: x.size, at: x.mtimeMs }; } catch { return []; } }).sort((a, b) => b.at - a.at)) if ((sum += size) > ALL) fs.rmSync(f, { force: true });
    if (folder !== s.folder) return;   /* another one was chosen meanwhile: its turn comes at once */
    s.at = Date.now(); if (problem) s.problem = problem; else delete s.problem; this.store.save(true);
  }
  /* Only what a person reads: who said what, and which agent did what with which result. The newest part, when a chat is very long. */
  small(c, all, at) {
    const items = []; let size = 0; for (const i of all.toReversed()) {
      const x = { kind: i.kind, id: i.id, ...(i.text ? { text: cut(i.text) } : {}), ...(i.kind === 'tool' ? { name: i.name, summary: cut(i.summary), status: i.status === 'running' ? 'failed' : i.status, ...(i.who ? { who: i.who, job: cut(i.job), result: cut(i.result) } : {}) } : {}) };
      size += JSON.stringify(x).length; if (size > CHAT) break; items.push(x); }
    return { at, title: cut(c.title), items: items.reverse() };
  }
  /* These items, and before them what only the copy still has: another model wrote that part, and Claude Code has deleted it since. */
  whole(k, items) { const first = items.find(i => i.kind === 'user'), at = first ? k.items.findIndex(i => i.kind === 'user' && i.text === cut(first.text)) : 0; if (at < 1) return items; const old = k.items.slice(0, at), ids = new Set(old.map(i => i.id)); return [...old, ...items.filter(i => i.kind !== 'notice' || !ids.has(i.id))]; }
  read(id) { if (!ID.test(id)) return null; try { const k = JSON.parse(fs.readFileSync(path.join(this.dir, `${id}.json`), 'utf8')); return Array.isArray(k.items) ? k : null; } catch { return null; } }
  file(c) { const p = this.store.data.projects.find(p => p.id === c.projectId), safe = t => clean(String(t || '')).normalize('NFC').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).trim(); return `${[safe(p?.name), safe(c.title || this.label(c.agent)) || 'Chat', c.id.slice(0, 8)].filter(Boolean).join(' - ')}.md`; }
  words(c, k) { return `# ${(k.title || this.label(c.agent)).replace(/\s+/g, ' ')}\n\n${new Date(k.at || Date.now()).toLocaleString('sv')}\n\n${k.items.map(i => i.kind === 'user' ? `## You\n\n${i.text}` : i.kind === 'text' ? `## ${this.label(c.agent)}\n\n${i.text}` : i.who ? `### ${this.label(i.who)}: ${i.job || ''}\n\n${i.result || ''}` : i.kind === 'tool' ? `- ${i.summary || i.name}` : i.text ? `> ${i.text}` : '').filter(Boolean).join('\n\n')}\n`; }
}
