/* Finds words inside chats, not only in their titles. The index lives in memory only: nothing is written, and the chats of Claude Code are only read.
   It is made when somebody searches for the first time, in small steps with room for other work between them, newest chats first, and it is thrown away when nobody has searched for a while. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toItems, cleanUserText } from './messages.js';

const ALL = 40e6, EACH = 400e3, PART = 24000, LINE = 4e6, STEP = 8, KEEP = 30 * 60000, HITS = 24, PER = 2;
const breathe = () => new Promise(r => setImmediate(r)), ID = /^[0-9a-f-]{36}$/i;
export const claudeRoot = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
export const wordsIn = q => [...new Set(String(q || '').normalize('NFC').slice(0, 200).split(/\s+/).filter(Boolean))].slice(0, 8);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), pattern = (w, flags = 'iu') => new RegExp(escape(w), flags);

/* A short piece of the text around the first word, and where the words stand in it */
export function snippet(text, words, before = 45, after = 130) {
  const at = Math.max(0, text.search(pattern(words[0]))), low = n => n > 0 && n < text.length && /[\udc00-\udfff]/.test(text[n]) ? n - 1 : n; let from = low(Math.max(0, at - before)), to = low(Math.min(text.length, at + after));
  if (from) { const gap = text.slice(from, at).search(/\s/); if (gap >= 0) from += gap + 1; } if (to < text.length) { const cut = text.slice(at, to).search(/\s\S*$/); if (cut > words[0].length) to = at + cut; }
  const piece = `${from ? '\u2026' : ''}${text.slice(from, to).replace(/\*\*|`+|^\s*#+ /gm, '').replace(/\s+/g, ' ').trim()}${to < text.length ? '\u2026' : ''}`, marks = []; for (const w of words) for (const m of piece.matchAll(pattern(w, 'giu'))) marks.push([m.index, m[0].length]);
  marks.sort((a, b) => a[0] - b[0] || b[1] - a[1]); const out = []; for (const [i, n] of marks) if (!out.length || i >= out.at(-1)[0] + out.at(-1)[1]) out.push([i, n]); return { text: piece, marks: out };
}

export class Finder {
  /* rows: all chats as the list of past chats has them. read: for chats that are not files of Claude Code */
  constructor({ rows, read = () => null, root = claudeRoot, now = Date.now, most = ALL }) { Object.assign(this, { rows, read, root, now, most }); this.index = new Map(); this.size = 0; this.job = null; this.state = { done: 0, total: 0, full: false }; this.at = 0; }
  async find(q) {
    const words = wordsIn(q); if (words.join('').length < 2) return { hits: [], ready: true, chats: 0, full: false };
    this.used = this.now(); clearTimeout(this.rest); this.rest = setTimeout(() => this.forget(), KEEP); this.rest.unref(); this.update();
    const own = words.map(w => pattern(w)), hits = []; let t = performance.now();
    for (const row of this.list || []) {
      const c = this.index.get(row.sessionId); if (!c) continue; let n = 0;
      for (let i = c.parts.length - 1; i >= 0 && n < PER; i--) {
        const p = c.parts[i]; if (own.every(w => w.test(p.text))) { n++; hits.push({ ...row, place: row.place, at: p.at, spot: { id: p.id, who: p.who, begins: p.text.slice(0, 120) }, ...snippet(p.text, words) }); }
        if (performance.now() - t > STEP) { await breathe(); t = performance.now(); }
      } if (hits.length >= HITS) break;
    }
    return { hits: hits.slice(0, HITS), ready: !this.job, done: this.state.done, total: this.state.total, chats: this.index.size, full: this.state.full };
  }
  forget() { this.index.clear(); this.size = 0; this.at = 0; this.list = null; }
  /* Looks for new and changed chats, at most every few seconds and never twice at a time. */
  update() { if (this.job || this.now() - this.at < 5000 && this.list) return this.job; this.job = this.build().catch(e => console.error('The search could not read the chats:', e.message)).finally(() => { this.job = null; this.at = this.now(); }); return this.job; }
  async files() {
    const root = this.root(), by = new Map(); let dirs = []; try { dirs = await fs.promises.readdir(root, { withFileTypes: true }); } catch { return by; }
    for (const d of dirs) if (d.isDirectory()) try { for (const f of await fs.promises.readdir(path.join(root, d.name))) if (f.endsWith('.jsonl') && ID.test(f.slice(0, -6))) by.set(f.slice(0, -6), path.join(root, d.name, f)); } catch { /* gone meanwhile */ } return by;
  }
  async build() {
    const [rows, files] = await Promise.all([this.rows(), this.files()]); rows.sort((a, b) => b.updatedAt - a.updatedAt); this.list = rows; this.state = { done: 0, total: rows.length, full: false };
    const here = new Set(rows.map(r => r.sessionId)); for (const id of [...this.index.keys()]) if (!here.has(id)) this.take(id);
    let sum = 0; for (const r of rows) {
      /* the newest ones stay, the oldest ones make room */
      if (sum >= this.most) { this.state.full = true; this.take(r.sessionId); this.state.done++; continue; }
      try { await this.one(r, files.get(r.sessionId)); } catch (e) { if (e.code !== 'ENOENT') console.error('A chat could not be read for the search:', e.message); }
      sum += this.index.get(r.sessionId)?.size || 0; this.state.done++; await breathe();
    }
  }
  take(id) { const c = this.index.get(id); if (c) { this.size -= c.size; this.index.delete(id); } }
  async one(r, file) {
    const was = this.index.get(r.sessionId);
    if (!file) { const m = this.read(r); if (!m || was?.key === r.updatedAt) return; const c = { key: r.updatedAt, size: 0, parts: [], helpers: new Map() }; for (const x of await m) this.hear(c, x); this.put(r.sessionId, c); return; }
    const s = await fs.promises.stat(file); if (was?.file === file && was.end === s.size && was.time === s.mtimeMs) return;
    /* these files only grow, so the new end is enough */
    const c = was?.file === file && was.end < s.size ? was : { file, end: 0, size: 0, parts: [], helpers: new Map() }; await this.lines(file, c, s.size); c.time = s.mtimeMs; this.put(r.sessionId, c);
  }
  put(id, c) { const n = c.n || 0; this.size += n - (this.index.has(id) ? this.index.get(id).size : 0); c.size = n; this.index.set(id, c); }
  async lines(file, c, size) {
    const f = await fs.promises.open(file, 'r'); try {
      const chunk = Buffer.alloc(1 << 17); let rest = [], held = 0, at = c.end, skip = false, t = performance.now();
      while (at < size) {
        const { bytesRead: n } = await f.read(chunk, 0, Math.min(chunk.length, size - at), at); if (!n) break; let from = 0;
        for (let nl; (nl = chunk.subarray(0, n).indexOf(10, from)) >= 0; from = nl + 1) {
          if (!skip) { const own = chunk.subarray(from, nl); this.line(c, rest.length ? Buffer.concat([...rest, own]) : own); } rest = []; held = 0; skip = false; c.end = at + nl + 1; if (performance.now() - t > STEP) { await breathe(); t = performance.now(); }
        }
        /* a picture in a chat is one very long line; it holds no words */
        if (from < n) { held += n - from; if (held > LINE) { skip = true; rest = []; } if (!skip) rest.push(Buffer.from(chunk.subarray(from, n))); } at += n;
      }
    } finally { await f.close(); }
  }
  line(c, b) {
    const t = b.toString('utf8'); if (!/"type":\s*"(user|assistant)"/.test(t) || /"(isSidechain|isMeta)":\s*true/.test(t)) return;
    /* what a tool said is long and not a message; only the reports of agents are wanted */
    if (t.includes('"tool_result"') && !t.includes('<task-notification>') && ![...c.helpers.keys()].some(id => t.includes(id))) return; let m; try { m = JSON.parse(t); } catch { return; } this.hear(c, m);
  }
  hear(c, m) {
    const add = (id, text, at, who = '') => { text = String(text || '').normalize('NFC').slice(0, PART); if (!text.trim()) return; c.parts.push({ id, text, at, who }); c.n = (c.n || 0) + text.length; while (c.n > EACH && c.parts.length > 1) c.n -= c.parts.shift().text.length; };
    if (m.parent_tool_use_id) return; const at = Date.parse(m.timestamp) || 0, blocks = typeof m.message?.content === 'string' ? [{ type: 'text', text: m.message.content }] : m.message?.content; if (!Array.isArray(blocks)) return;
    for (const b of blocks) {
      if (b.type === 'tool_result' && c.helpers.has(b.tool_use_id)) { const [x] = toItems([{ type: 'assistant', message: { content: [c.helpers.get(b.tool_use_id)] } }, { type: 'user', message: { content: [b] } }]); add(b.tool_use_id, x?.result, at, x?.who); }
      else if (b.type === 'text' && /<task-notification>/.test(b.text)) { const id = b.text.match(/<tool-use-id>([\s\S]*?)<\/tool-use-id>/)?.[1], h = c.helpers.get(id); if (h) add(id, b.text.match(/<result>([\s\S]*?)<\/result>/)?.[1], at, h.input?.subagent_type); }
    }
    /* the same reading as in the chat itself, so the same words are shown and found */
    if (m.type === 'user') for (const b of blocks) { if (b.type === 'text' && !/<task-notification>/.test(b.text)) add(m.uuid, cleanUserText(b.text), at, 'you'); }
    else if (m.type === 'assistant') for (const b of blocks) if (b.type === 'text') add(m.uuid, b.text, at); else if (b.type === 'tool_use' && (b.name === 'Agent' || b.name === 'Task')) { c.helpers.set(b.id, { type: 'tool_use', id: b.id, name: b.name, input: { subagent_type: b.input?.subagent_type, description: b.input?.description } }); add(b.id, b.input?.description, at, b.input?.subagent_type); } else if (b.type === 'tool_use' && b.name === 'SubagentHandback') add(m.uuid, b.input?.message, at);
  }
}
