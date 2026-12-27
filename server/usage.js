/* What Claude Code did on this computer in the last days, also outside BotMates, from the records it keeps itself.
   Of each record only the numbers, the time, the model and the id of the message are used. No text, no folder and no name of a chat is kept, shown or logged:
   the file with what was counted (usage-seen.json) holds numbers and the names of models, and ids and places only as short sums that cannot be read back.
   The records can be several GB. So they are read in a thread of their own, piece by piece, and later only what was added since. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { SHARE_ENV, Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { dayOf } from './extras.js';

const PIECE = 4 << 20, LONGEST = 64 << 20, FORMAT = 1, MARK = Buffer.from('"type":"assistant"'), END = 10, quiet = (f, or) => { try { return f(); } catch { return or; } };
const short = t => createHash('sha1').update(t).digest().readUIntBE(0, 6), num = v => Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
export const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
/* midnight, so many days ago, on the clock of this computer */
const firstDay = (days, now) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1)); return d; };

function* records(dir) {
  for (const e of quiet(() => fs.readdirSync(dir, { withFileTypes: true }), [])) { const f = path.join(dir, e.name); if (e.isDirectory()) yield* records(f); else if (e.isFile() && e.name.endsWith('.jsonl')) yield f; }
}

/* One line. "add" gets the sum of the message id, the time in seconds, the model, and the tokens read and written. */
function one(line, add) {
  const m = quiet(() => JSON.parse(line.toString('utf8')), null), a = m?.type === 'assistant' ? m.message : null, u = a?.usage, at = Date.parse(m?.timestamp);
  if (!u || typeof u !== 'object' || typeof a.id !== 'string' || !a.id || !Number.isFinite(at) || a.model === '<synthetic>') return;
  const read = num(u.input_tokens) + num(u.cache_read_input_tokens) + num(u.cache_creation_input_tokens), written = num(u.output_tokens); if (!read && !written) return;
  add(short(a.id), Math.floor(at / 1000), typeof a.model === 'string' && a.model.slice(0, 80) || '?', read, written);
}
/* Reads from a place in the file to its end and gives back where the last whole line ended. */
export function readRecords(fd, from, add, piece = PIECE, longest = LONGEST) {
  let buf = Buffer.allocUnsafe(piece), have = 0, at = from, done = from, skip = false;
  for (;;) {
    if (have === buf.length) { if (buf.length >= longest) { have = 0; skip = true; } else { const more = Buffer.allocUnsafe(Math.min(longest, buf.length * 2)); buf.copy(more, 0, 0, have); buf = more; } }   /* a line longer than that is left out */
    const n = fs.readSync(fd, buf, have, buf.length - have, at); if (!n) break; at += n; have += n;
    let start = 0; if (skip) { const e = buf.subarray(0, have).indexOf(END); if (e < 0) { have = 0; continue; } start = e + 1; skip = false; }
    const all = buf.subarray(0, have), end = all.lastIndexOf(END) + 1; if (end < start || !end) { if (start) { buf.copy(buf, 0, start, have); have -= start; } continue; }
    for (let i = start; (i = all.indexOf(MARK, i)) >= 0 && i < end;) { const a = Math.max(start, all.lastIndexOf(END, i) + 1), b = all.indexOf(END, i); one(all.subarray(a, b), add); i = b + 1; }
    done = at - (have - end); buf.copy(buf, 0, end, have); have -= end;
  }
  /* the last line may be complete without its end; it is read again next time, and counts once */
  if (have && !skip) { const rest = buf.subarray(0, have); if (rest.includes(MARK)) one(rest, add); }
  return done;
}
/* the bytes before a place: when they changed, the file is another one and is read from its beginning */
const before = (fd, at) => { const b = Buffer.alloc(Math.min(64, at)); fs.readSync(fd, b, 0, b.length, at - b.length); return short(b); };

const NAMES = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[1m\])?$/, OLD = /^claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)(?:-\d{8})?$/, big = s => s[0].toUpperCase() + s.slice(1);
export const modelName = id => { let m = NAMES.exec(id); if (m) return `Claude ${big(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ''}`; m = OLD.exec(id); return m ? `Claude ${big(m[3])} ${m[1]}${m[2] ? `.${m[2]}` : ''}` : id; };

/* cache: { format, models: [names], files: { sum of the place: [size, changed, read up to, mark, ...five numbers for each answer: id, time, model, read, written] } } */
export function countRecords({ root, file, days = 14, now = Date.now() }) {
  const first = firstDay(days, now), cut = first.getTime(), old = quiet(() => JSON.parse(fs.readFileSync(file, 'utf8')), null), known = old?.format === FORMAT && Array.isArray(old.models) && old.files && typeof old.files === 'object' ? old : { models: [], files: {} };
  const models = known.models.map(String), place = new Map(models.map((m, i) => [m, i])), files = {}, all = new Map(); let left = 0, changed = false, seen = 0;
  const modelAt = m => { let i = place.get(m); if (i === undefined) { place.set(m, i = models.push(m) - 1); } return i; };
  for (const f of records(root)) {
    const s = quiet(() => fs.statSync(f), null); if (!s || s.mtimeMs < cut) continue; seen++;
    const key = short(f), was = Array.isArray(known.files[key]) && known.files[key].every(Number.isFinite) ? known.files[key] : null, mtime = Math.floor(s.mtimeMs); let row = was;
    if (!was || was[0] !== s.size || was[1] !== mtime) {
      let fd; try {
        fd = fs.openSync(f, 'r'); const same = was && was[2] <= s.size && before(fd, was[2]) === was[3], mine = new Map();
        const add = (id, at, model, read, written) => { const x = mine.get(id), m = typeof model === 'number' ? model : modelAt(model); if (!x || written >= x[4]) mine.set(id, [id, at, m, read, written]); };
        if (same) for (let i = 4; i + 4 < was.length; i += 5) add(...was.slice(i, i + 5));
        const to = readRecords(fd, same ? was[2] : 0, add), keep = [...mine.values()].filter(x => x[1] * 1000 >= cut); row = [s.size, mtime, to, before(fd, to), ...keep.flat()]; changed = true;
      } catch { left++; if (!row) continue; } finally { if (fd !== undefined) quiet(() => fs.closeSync(fd)); }
    }
    files[key] = row;
    /* a chat that goes on in a new file takes its messages along: over all files, too, each answer counts once */
    for (let i = 4; i + 4 < row.length; i += 5) { const x = all.get(row[i]); if (!x || row[i + 4] > x[4]) all.set(row[i], row.slice(i, i + 5)); }
  }
  if (changed || Object.keys(files).length !== Object.keys(known.files).length) quiet(() => { fs.writeFileSync(`${file}.new`, JSON.stringify({ format: FORMAT, models, files }), { mode: 0o600 }); fs.renameSync(`${file}.new`, file); });
  const zero = () => ({ input: 0, output: 0, turns: 0 }), list = Array.from({ length: days }, (_, i) => { const d = new Date(first); d.setDate(d.getDate() + i); return { day: dayOf(d.getTime()), ...zero() }; }), byDay = new Map(list.map(d => [d.day, d])), by = new Map(), total = zero();
  for (const [, at, m, read, written] of all.values()) {
    const d = byDay.get(dayOf(at * 1000)); if (!d) continue; const name = modelName(models[m] ?? '?'); if (!by.has(name)) by.set(name, zero());
    for (const x of [d, by.get(name), total]) { x.input += read; x.output += written; x.turns++; }
  }
  return { there: fs.existsSync(root), days: list, total, models: [...by].map(([name, u]) => ({ name, ...u })).sort((a, b) => b.output - a.output), files: seen, left };
}

/* Asked for by the page after it is drawn. One look at a time, and what it found is good for a minute. */
export class OnThisComputer {
  constructor(dataDir, { root = () => path.join(claudeHome(), 'projects'), codex = codexHome, fresh = 60000 } = {}) { Object.assign(this, { file: path.join(dataDir, 'usage-seen.json'), root, codex, fresh, got: null, job: null }); }
  get() {
    if (this.got && Date.now() - this.got.at < this.fresh && dayOf(this.got.at) === dayOf(Date.now())) return Promise.resolve(this.got);
    return this.job ||= this.look().then(r => this.got = { ...r, codex: fs.existsSync(this.codex()), at: Date.now() }).finally(() => { this.job = null; });
  }
  look() {
    return new Promise((ok, no) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { countRecords: { root: this.root(), file: this.file } }, env: SHARE_ENV, resourceLimits: { maxOldGenerationSizeMb: 1024 } });
      /* what went wrong may name a folder, so the words stay general */
      const bad = () => no(new Error('The records of Claude Code could not be counted.')); w.on('message', m => m ? ok(m) : bad()); w.on('error', bad); w.on('exit', bad);
    });
  }
}
if (!isMainThread && workerData?.countRecords) parentPort.postMessage(quiet(() => countRecords(workerData.countRecords), null));
