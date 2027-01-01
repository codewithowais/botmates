/* The owner's phone. Off until the owner switches it on. Then a second small server answers in the home network (or a Tailscale network), and only on one address: everything else of BotMates stays on 127.0.0.1.
   A phone is added with a square that the computer shows. In it is a secret that never goes over the network; the phone changes it at its first word, so a photo of the square is worth nothing afterwards. Every word in both directions is shut with it (web/locks.js).
   A phone can see tasks, answer questions, write to a task, begin one and stop one. It cannot add work to a project, change settings or rights, or see files. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { UserError } from './store.js';
import { drawn } from './qr.js';
import { bytes64, mark, shut, text64, unlock } from '../web/locks.js';

const PORT = 47480, MOST = 10, WAITS = 10 * 60000, CLOCK = 5 * 60000, LONG = 200000;
/* only addresses that nobody on the internet can have */
export const near = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(String(ip).replace(/^::ffff:/, ''));
export function addresses(all = os.networkInterfaces()) {
  return Object.entries(all).flatMap(([name, list]) => (list || []).filter(a => !a.internal && (a.family === 'IPv4' || a.family === 4) && near(a.address)).map(a => ({ name, ip: a.address, far: a.address.startsWith('100.') })))
    /* the networks of virtual machines and containers, which no phone is in */
    .filter(a => a.far || !/^(docker|br-|veth|virbr|vmnet|vEthernet|bridge|utun|llw|awdl)/i.test(a.name)).sort((a, b) => a.far - b.far || a.name.localeCompare(b.name, 'en', { numeric: true }));
}
const kind = agent => /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : 'Phone', cut = (t, n) => { t = String(t || ''); return t.length > n ? `${t.slice(0, n)}\u2026` : t; };

export class Phones {
  /* files: what the page needs, already read. does: what a phone may ask for, by name. */
  constructor({ dataDir, files, headers, types, does, port = PORT, host = '0.0.0.0', here = addresses }) {
    Object.assign(this, { file: path.join(dataDir, 'phones.json'), files, headers, types, does, want: port, host, here }); this.seen = new Map(); this.born = Date.now(); this.server = null; this.trouble = '';
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = null; } if (!Array.isArray(this.data?.phones)) this.data = { on: false, phones: [] };
  }
  save() { fs.writeFileSync(`${this.file}.new`, JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(`${this.file}.new`, this.file); }
  get port() { return this.server?.address()?.port || this.data.port || this.want; }
  tidy(now = Date.now()) { const n = this.data.phones.length; this.data.phones = this.data.phones.filter(p => p.seen || now - p.at < WAITS); return n !== this.data.phones.length; }
  view() { if (this.tidy()) this.save(); return { on: !!this.data.on, open: !!this.server, trouble: this.trouble, addresses: this.here(), phones: this.data.phones.filter(p => p.seen).map(({ id, name, at, seen }) => ({ id, name, at, seen })) }; }
  async start() { if (this.data.on) await this.open().catch(e => { this.trouble = e.message; console.error('The phone page could not be opened:', e.message); }); }
  async open() {
    if (this.server) return; const s = http.createServer((req, res) => this.answer(req, res).catch(e => { console.error('A phone got no answer:', e); if (!res.headersSent) res.writeHead(500, this.headers); res.end(); })); s.headersTimeout = 10000; s.requestTimeout = 20000; s.maxConnections = 60;
    /* the same place each time, or the phone does not find its way back */
    const listen = port => new Promise((ok, no) => { s.once('error', no); s.listen(port, this.host, () => { s.off('error', no); ok(); }); });
    try { await listen(this.data.port || this.want); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; if (this.data.phones.some(p => p.seen)) throw new UserError(`Another program uses port ${this.data.port}, where your phone looks for BotMates. Close that program, or remove the phones here and connect them again.`); await listen(0); }
    s.on('error', e => console.error('The phone page:', e.message)); this.server = s; this.trouble = ''; if (this.data.port !== s.address().port) { this.data.port = s.address().port; this.save(); }
  }
  close() { const s = this.server; this.server = null; s?.close(); s?.closeAllConnections(); }
  async turn(on) {
    if (!on) { this.data.on = false; this.trouble = ''; this.save(); this.close(); return this.view(); }
    await this.open(); this.data.on = true; this.save(); return this.view();
  }
  /* A new square. An older one that nobody used is worth nothing from now on. */
  add({ ip, language = '' } = {}) {
    if (!this.server) throw new UserError('Switch the phone on first.'); const at = this.here(), a = at.find(x => x.ip === ip) || at[0]; if (!a) throw new UserError('This computer is in no home network right now. Connect it to the same Wi-Fi as the phone.');
    this.data.phones = this.data.phones.filter(p => p.seen); if (this.data.phones.length >= MOST) throw new UserError('Ten phones are the most. Remove one first.');
    const p = { id: randomBytes(4).toString('hex'), secret: text64(randomBytes(32)), at: Date.now() }; this.data.phones.push(p); this.save();
    const link = `http://${a.ip}:${this.port}/#${p.id}.${p.secret}.${/^[\w-]{0,10}$/.test(language) ? language : ''}`; return { id: p.id, link, address: `http://${a.ip}:${this.port}`, far: a.far, ends: p.at + WAITS, ...drawn(link) };
  }
  remove(id) { this.data.phones = this.data.phones.filter(p => p.id !== id); this.save(); return this.view(); }
  async answer(req, res) {
    const end = (code, body = '', type = 'text/plain; charset=utf-8', more) => { res.writeHead(code, { ...this.headers, 'Content-Type': type, ...more }); res.end(body); };
    if (this.host !== '127.0.0.1' && !near(req.socket.remoteAddress)) { req.socket.destroy(); return; }
    const url = (req.url || '').split('?')[0];
    if (req.method === 'GET') { const f = Object.hasOwn(this.files, url) && this.files[url]; return f ? end(200, f.body, this.types[path.extname(f.name)] || this.types['.js'], { 'Cache-Control': 'no-cache' }) : end(404, 'Not found.'); }
    if (req.method !== 'POST' || url !== '/phone' || req.headers['content-type'] !== 'application/json') return end(404, 'Not found.');
    const text = await new Promise((ok, no) => { let s = ''; req.setEncoding('utf8'); req.on('data', d => { s += d; if (s.length > LONG) { ok(null); req.destroy(); } }); req.on('end', () => ok(s)); req.on('error', () => ok(null)); }); if (text === null) return;
    let b; try { b = JSON.parse(text); } catch { b = null; } const say = (code, x) => end(code, JSON.stringify(x), 'application/json'); if (typeof b?.id !== 'string' || typeof b.words !== 'string') return say(400, { error: 'Not found.' });
    this.tidy(); const p = this.data.phones.find(p => p.id === b.id); if (!p) return say(401, { gone: true });
    let secret = bytes64(p.secret), w = unlock(secret, 'ask', p.id, b.words);
    /* the answer to its first word was lost on the way: it says it once more, still with the secret of the square */
    if (!w && p.was) { const was = bytes64(p.was), again = unlock(was, 'ask', p.id, b.words); if (again?.what === 'join' && again.next === p.secret) { secret = was; w = again; } } if (!w || typeof w !== 'object') return say(401, { gone: true });
    /* Nobody can send what was heard once more, also not after BotMates began anew and has forgotten what it heard. A phone with another time on its clock is told the right one. */
    const n = mark(b.words), now = Date.now(); if (!(Math.abs(now - w.at) < CLOCK) || w.at < this.born) return say(401, { clock: shut(secret, 'say', n, { at: now }) });
    for (const [k, t] of this.seen) { if (now - t < CLOCK * 2) break; this.seen.delete(k); } if (this.seen.has(n)) return say(401, { again: true }); this.seen.set(n, now);
    const back = x => say(200, { words: shut(secret, 'say', n, x) });
    if (w.what === 'join') {
      let size = 0; try { size = bytes64(w.next).length; } catch { /* no secret */ }
      if (size !== 32 || p.seen && w.next !== p.secret) return back({ error: 'This QR code was used already. Make a new one on the computer.' });
      if (!p.seen) { Object.assign(p, { was: p.secret, secret: w.next, name: kind(req.headers['user-agent'] || ''), seen: now }); this.save(); }
      return back({ ok: true, name: os.hostname().replace(/\.(local|lan|home)$/, '') });
    }
    if (!p.seen) return back({ error: 'This QR code was used already. Make a new one on the computer.' }); const was = p.seen; p.seen = now; if (p.was) { delete p.was; this.save(); } else if (now - was > 60000) this.save();
    const run = Object.hasOwn(this.does, w.what) && this.does[w.what]; if (!run) return back({ error: 'This cannot be done from the phone.' });
    try { back({ ok: true, ...await run(w) }); } catch (e) { if (!(e instanceof UserError)) console.error(e); back({ error: e instanceof UserError ? e.trust ? 'This project must be allowed on the computer first.' : e.message : 'Something went wrong on the computer.' }); }
  }
}

/* What a phone may ask for. Each is a narrow way to what the page on the computer does too. */
const STATES = new Set(['queued', 'copying', 'working', 'waiting', 'ready', 'interrupted', 'failed', 'done']), WORDS = 6000, ITEMS = 60;
export function phoneDoes({ store, runner, desk, chat, send, create, stop }) {
  const mine = id => { const c = store.data.chats.find(c => c.id === id); if (!c?.work || c.agent || c.work.state === 'removed' || store.data.projects.find(p => p.id === c.projectId)?.studio) throw new UserError('This task is not there any more.'); return c; };
  const text = t => { t = String(t || '').trim(); if (!t) throw new UserError('Write a message first.'); if (t.length > 20000) throw new UserError('That message is too long.'); return t; };
  const short = t => ({ id: t.id, projectId: t.projectId, title: t.title, ...(t.way ? { way: [t.way.n, t.way.of] } : {}), state: t.state, asks: t.asks || 0, now: cut(t.now?.text, 160), who: t.now?.who || '', stage: t.steps.findIndex(s => s?.state === 'running'), files: t.files || 0, at: t.updatedAt || 0, error: cut(t.error, 300) });
  const long = r => String(r.detail || '').length > WORDS || String(r.words || '').length > 1500;
  const open = r => ({ id: r.id, question: !!r.question, title: r.title, words: cut(r.words, 1500), reason: cut(r.reason, 600), helper: r.helper || '', tool: r.tool, plain: r.plain, kinds: r.kinds, unboxed: !!r.unboxed, detail: cut(r.detail, WORDS), cut: long(r), questions: r.questions || null, said: cut(r.said, 20000), report: r.report && { who: r.report.who, text: cut(r.report.text, 20000) } });
  return {
    look() {
      const projects = store.data.projects.filter(p => !p.studio && !p.personal && fs.existsSync(p.path)), rank = { waiting: 0, working: 1, interrupted: 2, failed: 2, ready: 3, queued: 4, copying: 4 };
      const tasks = projects.flatMap(p => desk.list(p.id)).filter(t => !t.direct && STATES.has(t.state)).sort((a, b) => (rank[a.state] ?? 5) - (rank[b.state] ?? 5) || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 60).map(short);
      return { projects: projects.map(p => ({ id: p.id, name: p.name })), tasks };
    },
    async task({ id }) {
      const c = mine(id), r = await chat(c.id), t = desk.list(c.projectId).find(t => t.id === c.id);
      const items = r.items.flatMap(i => i.kind === 'user' && !/^To [\w-]+: /.test(i.text) ? [{ me: true, text: cut(i.text, WORDS), at: i.at || 0 }] : i.kind === 'text' ? [{ text: cut(i.text, 20000), at: i.at || 0 }] : i.kind === 'notice' ? [{ note: true, text: cut(i.text, 1000), at: i.at || 0 }] : i.who ? [{ who: i.who, job: cut(i.job, 140), status: i.status, at: i.at || 0 }] : []).slice(-ITEMS);
      return { task: t ? short(t) : null, items, requests: r.requests.map(open) };
    },
    async say({ id, text: t }) { const r = await send(mine(id).id, text(t)); if (r?.elsewhere) throw new UserError('This chat is open in another program on the computer. Close it there first.'); return {}; },
    /* From here a yes is for this one step only. What allows more than that is done at the computer, where all of it can be read. */
    answer({ id, request, decision, message, answers }) {
      const c = mine(id), r = runner.requests(c.id).find(r => r.id === request); if (!r) throw new UserError('That request was already answered or has ended.'); if (!['allow', 'deny'].includes(decision)) throw new UserError('Choose Allow or Deny.');
      if (decision === 'allow' && !r.question && long(r)) throw new UserError('This is too long to read on the phone. Answer it on the computer.');
      const given = {}; if (r.question && decision === 'allow') for (const q of r.questions || []) { const a = answers?.[q.question]; if (typeof a !== 'string' || !a.trim()) throw new UserError('Answer each question first.'); given[q.question] = cut(a, 4000); }
      runner.answer(c.id, r.id, { decision, message: cut(message, 4000), answers: given }); return {};
    },
    async begin({ projectId, text: t }) { const p = store.data.projects.find(p => p.id === projectId && !p.studio && !p.personal); if (!p) throw new UserError('Choose a project.'); return { id: await create(p.id, text(t)) }; },
    async stop({ id }) { await stop(mine(id).id); return {}; },
  };
}
