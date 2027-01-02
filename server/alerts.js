/* "Tell me elsewhere": a short message outside this computer when a team needs the owner or is done. Off until the owner adds a place.
   The server sends it, so it comes also when no page is open. Other services carry these messages and can read them: a message names only what happened and the project, never a question, code, a path or a file.
   Addresses and secrets lie in a file of their own that only the owner can read. They never go back to the page in full, and no error or log names them. */
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { UserError } from './store.js';
import { own } from '../web/lang.js';

const MOST = 5, HOUR = 3600000, EACH_HOUR = 30, LINES = 6, TRIES = 3, NTFY = 'https://ntfy.sh';
export const WHAT = ['ask', 'done', 'stop', 'product'];
const LIVE = new Set(['queued', 'copying', 'working', 'waiting']);

/* ---- where a message may go ---- */
/* this computer, a home network, and Tailscale: nobody on the internet has such an address */
const HOME = new net.BlockList(); for (const [ip, n] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['192.168.0.0', 16], ['172.16.0.0', 12], ['100.64.0.0', 10]]) HOME.addSubnet(ip, n); for (const [ip, n] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]]) HOME.addSubnet(ip, n, 'ipv6');
export const near = ip => { ip = String(ip).replace(/^\[|\]$/g, ''); return net.isIPv4(ip) ? HOME.check(ip) : net.isIPv6(ip) ? HOME.check(ip, 'ipv6') : false; };
/* a name is only believed when it is written down. Where it really leads is looked at with each message, see post() */
const nearName = h => near(h) || !/^\[|^[\d.]+$/.test(h) && (!h.includes('.') || /\.(local|localhost|lan|home|internal|home\.arpa|ts\.net)$/.test(h));
function address(text) {
  let u; try { u = new URL(String(text || '').trim()); } catch { throw new UserError('Write the full address. It begins with https://'); }
  if (!['https:', 'http:'].includes(u.protocol)) throw new UserError('Write the full address. It begins with https://'); if (u.username || u.password) throw new UserError('Write the address without a name or password in it.'); if (u.href.length > 2000) throw new UserError('That address is too long.');
  if (u.protocol === 'http:' && !nearName(u.hostname.replace(/\.$/, ''))) throw new UserError('The address must begin with https. Without it others could read the messages on their way. Only an address in your own network may begin with http.');
  u.hash = ''; return u;
}
const KINDS = {
  ntfy(b) { const u = address(b.address || NTFY); if (u.pathname !== '/' || u.search) throw new UserError('Write only the address of the server, without a topic. BotMates makes the topic.');
    /* 120 bits that nobody can guess, in letters and groups that are easy to type on a phone */
    const abc = 'abcdefghijkmnpqrstuvwxyz23456789', topic = [...randomBytes(24)].map((n, i) => (i && i % 4 === 0 ? '-' : '') + abc[n % 32]).join(''); return { url: u.origin, topic }; },
  slack(b) { const u = address(b.address); if (u.origin !== 'https://hooks.slack.com' || !/^\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(u.pathname) || u.search) throw new UserError('This is not the address of a Slack webhook. It begins with https://hooks.slack.com/services/'); return { url: u.href }; },
  discord(b) { const u = address(b.address); if (u.origin !== 'https://discord.com' || !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(u.pathname) || u.search) throw new UserError('This is not the address of a Discord webhook. It begins with https://discord.com/api/webhooks/'); return { url: u.href }; },
  other(b) { return { url: address(b.address).href, secret: randomBytes(32).toString('base64url') }; },
};
/* One message on its way. No redirect is followed, and of the answer only the number is read: what stands in it may be anything.
   Without https the name must lead to the own network at this very moment, not only when it was written down. */
export function post(url, { headers, body, signal, ms = 10000 }) {
  return new Promise((ok, no) => {
    const u = new URL(url), plain = u.protocol === 'http:', far = () => Object.assign(new Error('not in the own network'), { code: 'FAR' }), host = u.hostname.replace(/^\[|\]$/g, ''); if (plain && net.isIP(host) && !near(host)) return no(far());
    const lookup = (name, o, back) => dns.lookup(name, { ...o, all: true }, (e, all) => e ? back(e) : plain && !all.every(a => near(a.address)) ? back(far()) : o.all ? back(null, all) : back(null, all[0].address, all[0].family));
    const r = (plain ? http : https).request(u, { method: 'POST', agent: false, signal, lookup, headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } }, res => { clearTimeout(t); res.on('error', () => {}); const after = Number(res.headers['retry-after']); ok({ status: res.statusCode, after: after > 0 ? Math.min(after, 600) * 1000 : 0 }); res.destroy(); });
    const t = setTimeout(() => r.destroy(Object.assign(new Error('too slow'), { code: 'SLOW' })), ms); r.on('error', e => { clearTimeout(t); no(e); }); r.end(body);
  });
}
/* why it did not arrive, in plain words; '' when it did */
const whyNot = s => s >= 200 && s < 300 ? '' : s >= 300 && s < 400 ? 'The address leads to another one. BotMates does not follow it, so nothing was sent there.' : s === 401 || s === 403 ? 'The service did not allow this message.' : s === 404 || s === 410 ? 'This address does not exist any more. Add the place again with a new one.' : s === 429 ? 'The service got too many messages and wants a pause.' : s >= 500 ? 'The service has a problem right now.' : 'The service did not accept the message.';
const whyError = e => e.code === 'SLOW' ? 'The service did not answer in time.' : e.code === 'FAR' ? 'This address is not in your own network, so nothing was sent without https.' : /CERT|TLS|SSL|EPROTO|SELF_SIGNED|UNABLE_TO|ALTNAME/.test(e.code || '') ? 'The safe connection could not be made. Check the certificate of this address.' : 'The service cannot be reached. Check the address and the internet.';

/* ---- what a message says ---- */
/* Names come from people: no line breaks, and no invisible signs that turn or hide the words around them */
const clean = (t, n) => { t = String(t || '').replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/(?![\u200c\u200d])\p{Cf}/gu, '').replace(/\s+/g, ' ').trim(); const l = [...t]; return own(l.length > n ? `${l.slice(0, n).join('').trimEnd()}\u2026` : t); };
const SAY = {
  question: (n, at) => n > 1 ? `${n} teams in ${at} have a question` : `A team in ${at} has a question`, yes: (n, at) => n > 1 ? `${n} teams in ${at} ask for your yes` : `A team in ${at} asks for your yes`,
  done: (n, at) => n > 1 ? `${n} tasks in ${at} are finished` : `A task in ${at} is finished`, stop: (n, at) => n > 1 ? `${n} tasks in ${at} have stopped` : `A task in ${at} has stopped`,
  built: (n, at) => `The whole product in ${at} is finished`, waits: (n, at) => `The whole product in ${at} waits for you`,
  question1: () => 'Your assistant has a question', yes1: () => 'Your assistant asks for your yes',
};
export function wordsOf(things, { title = false, tr = s => s } = {}) {
  const all = new Map(); for (const t of things) { const say = t.mine ? `${t.say}1` : t.say, named = title && clean(t.title, 80), k = JSON.stringify([say, t.project, named || '']), l = all.get(k); if (l) l.n++; else all.set(k, { say, at: clean(t.project, 60), n: 1, named }); }
  const lines = [...all.values()], text = l => `${tr(SAY[l.say](l.n, l.at))}${l.named ? `: ${l.named}` : ''}`, more = lines.slice(LINES).reduce((n, l) => n + l.n, 0);
  return [...lines.slice(0, LINES).map(text), ...(more ? [tr(`And ${more} more`)] : [])].join('\n');
}
/* Each service reads some signs as orders, such as calling everybody in a channel. A project may be called like that, so here they are only signs. */
const PARCEL = {
  ntfy: (p, text) => ({ url: p.url, body: { topic: p.topic, title: 'BotMates', message: text } }),
  slack: (p, text) => ({ url: p.url, body: { text: text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), mrkdwn: false, link_names: false, parse: 'none', unfurl_links: false, unfurl_media: false } }),
  discord: (p, text) => ({ url: p.url, body: { content: text.replace(/[\\*_~`|<>#[\]()@:]/g, '\\$&'), allowed_mentions: { parse: [] }, flags: 4 } }),   /* 4: no pictures of linked pages */
  other: (p, text, more) => ({ url: p.url, body: { app: 'BotMates', text, ...more } }),
};
function parcel(p, text, more) {
  const { url, body } = PARCEL[p.kind](p, text, more), words = JSON.stringify(body), headers = { 'Content-Type': 'application/json', 'User-Agent': 'BotMates' };
  /* the time is signed too, so the other side can refuse an old message that is sent once more */
  if (p.secret) { const at = String(Math.floor(Date.now() / 1000)); Object.assign(headers, { 'X-BotMates-Time': at, 'X-BotMates-Signature': `sha256=${createHmac('sha256', p.secret).update(`${at}.${words}`).digest('hex')}` }); } return { url, headers, body: words };
}

export class Alerts {
  /* wait: how long something must wait before it is told. gather: a little more, so that several become one message. gap: the least time between two messages. send: another way out, for the tests */
  constructor({ dataDir, store, runner, desk, journeys, translate = () => s => s, send = post, wait = 20000, gather = 3000, gap = 30000, pauses = [5000, 30000], soon = 300 }) {
    Object.assign(this, { file: path.join(dataDir, 'alerts.json'), store, runner, desk, journeys, translate, send, wait, gather, gap, pauses, soon }); this.open = new Map(); this.worked = new Set(); this.ended = new Map(); this.runs = new Map(); this.begun = false;
    let d; try { d = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { d = null; } this.data = { what: { ask: true, done: true, stop: true, product: true, ...d?.what }, title: d?.title === true, language: typeof d?.language === 'string' ? d.language : '', places: Array.isArray(d?.places) ? d.places.filter(p => Object.hasOwn(KINDS, p?.kind) && URL.canParse(p.url)) : [] };
  }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const t = `${this.file}.new`; fs.rmSync(t, { force: true }); fs.writeFileSync(t, JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(t, this.file); }
  one(id) { const p = this.data.places.find(p => p.id === id); if (!p) throw new UserError('This place is not there any more.'); return p; }
  /* The page gets the name of the server and the last four letters, to tell two places apart. */
  view() { return { what: this.data.what, title: this.data.title, language: this.data.language, most: MOST, places: this.data.places.map(p => ({ id: p.id, kind: p.kind, host: new URL(p.url).host, end: (p.topic || p.url).slice(-4), at: p.at, last: p.last || 0, failing: p.failing || null })) }; }
  add(b) {
    if (!Object.hasOwn(KINDS, b.kind)) throw new UserError('Choose where BotMates should tell you.'); if (this.data.places.length >= MOST) throw new UserError('Five places are the most. Remove one first.');
    const p = { id: randomUUID(), kind: b.kind, ...KINDS[b.kind](b), at: Date.now() }; if (p.kind !== 'ntfy' && this.data.places.some(x => x.url === p.url)) throw new UserError('This place is there already.');
    this.look(); this.data.places.push(p); if (b.language !== undefined) this.data.language = this.code(b.language); this.save();
    return { ...this.view(), once: { id: p.id, kind: p.kind, ...(p.topic ? { topic: p.topic, server: p.url } : {}), ...(p.secret ? { secret: p.secret } : {}) } };   /* only now: nobody gets these two again */
  }
  set(b) { if (WHAT.includes(b.what)) this.data.what[b.what] = b.on === true; if (b.title !== undefined) this.data.title = b.title === true; if (b.language !== undefined) this.data.language = this.code(b.language); this.save(); return this.view(); }
  code(c) { return /^[\w-]{1,20}$/.test(c) ? c : ''; }
  remove(id) { this.one(id); this.halt(id); this.data.places = this.data.places.filter(p => p.id !== id); this.save(); return this.view(); }
  run(id) { if (!this.runs.has(id)) this.runs.set(id, { due: new Map(), tries: 0, busy: false, last: 0, pause: 0, timer: null, stop: new AbortController() }); return this.runs.get(id); }
  halt(id) { const r = this.runs.get(id); if (!r) return; clearTimeout(r.timer); r.due.clear(); r.stop.abort(); this.runs.delete(id); }
  close() { this.closed = true; clearTimeout(this.timer); clearTimeout(this.next); for (const id of [...this.runs.keys()]) this.halt(id); }
  tr() { return this.translate(this.data.language); }

  /* ---- what waits for the owner now ---- */
  state(c) { const s = this.runner.status(c.id), w = c.work; return s !== 'idle' ? s : !w ? 'done' : w.state === 'removed' ? 'removed' : w.wanted?.length && !c.interrupted ? 'copying' : ['ready', 'added'].includes(w.state) ? c.interrupted ? 'interrupted' : 'done' : w.state; }
  /* changes when the owner has added the work, taken it out again or sent a pull request: then it is dealt with */
  mark(c) { return c.work ? `${c.work.state} ${this.desk.times(c.work)} ${c.work.pr?.number || ''}` : ''; }
  things() {
    const out = new Map(), projects = new Map(this.store.data.projects.map(p => [p.id, p])), steps = new Map(), mine = new Set(), put = (k, what, say, c, p) => out.set(k, { what, say, project: p.name, title: c?.work ? c.title : '', ...(p.personal ? { mine: true } : {}) });
    for (const j of this.journeys.all) {
      const p = projects.get(j.projectId); if (!p || j.state === 'off') continue; for (const id of [j.plan, ...(j.plans || []), ...j.phases.flatMap(x => [x.chatId, ...(x.old || [])])]) if (id) steps.set(id, j.state === 'done' ? j.end || 0 : Infinity); if (j.state === 'done') { put(`built ${j.id}`, 'product', 'built', null, p); continue; }
      for (const x of j.phases) if (x.aside && !x.done) put(`waits ${j.id} ${x.aside.why} ${x.chatId}`, 'product', 'waits', this.journeys.chat(x.chatId), p);
      const c = this.journeys.chat(this.journeys.now(j)?.chatId || j.plan); if (c && (this.runner.status(c.id) !== 'idle' || c.goOnAt)) continue;
      /* what the owner has stopped or paused needs no message */
      if (j.why ? !['paused', 'stopped'].includes(j.why) : j.state === 'agree' && !j.alone) put(`waits ${j.id} ${j.why || j.state} ${c?.id || ''}`, 'product', 'waits', c, p);
    }
    for (const c of this.store.data.chats) {
      const p = projects.get(c.projectId); if (!p) continue; const s = this.state(c);
      if (s === 'waiting') { const all = this.runner.requests(c.id), q = all.find(r => r.question) || all[0]; if (q) put(`ask ${q.id}`, 'ask', q.question ? 'question' : 'yes', c, p); }
      if (c.agent || p.studio || p.personal) continue; mine.add(c.id);
      if (LIVE.has(s)) { this.worked.add(c.id); this.ended.delete(c.id); continue; } if (this.worked.delete(c.id) && s !== 'removed') this.ended.set(c.id, { at: Date.now(), mark: this.mark(c) });
      const e = this.ended.get(c.id), part = steps.get(c.id); if (part !== undefined && !(e?.at > part)) continue;   /* a step of a whole product: the product itself says what it needs */
      if (s === 'failed') put(`stop ${c.id} ${e?.at || ''}`, 'stop', 'stop', c, p); if (!e || e.mark !== this.mark(c)) continue;
      /* what goes on by itself, or has the next message in line, waits for nobody */
      if (s === 'interrupted' || s === 'done' && !c.work && c.interrupted) { if (c.interrupted !== 'stopped' && !c.goOnAt) put(`stop ${c.id} ${e.at}`, 'stop', 'stop', c, p); }
      else if (s === 'done' && !(c.line?.length && !c.lineHeld) && (c.work || this.teamed(c))) put(`done ${c.id} ${e.at}`, 'done', 'done', c, p);
    }
    for (const id of this.ended.keys()) if (!mine.has(id)) this.ended.delete(id); return out;
  }
  /* the manager's own chat: only when its last request was work for the team, not for each answer */
  teamed(c) { const l = this.runner.live.get(c.id)?.items || [], n = l.findLastIndex(i => i.kind === 'user'); return l.slice(n + 1).some(i => i.who); }

  /* ---- from there to a message ---- */
  /* something has happened. A chat that begins and ends between two looks is not missed. */
  heard(chatId, status) { if (chatId && status && status !== 'idle') this.worked.add(chatId); if (!this.timer && !this.closed) this.timer = setTimeout(() => { this.timer = null; try { this.look(); } catch (e) { console.error('What to tell elsewhere could not be found out:', e); } }, this.soon).unref(); }
  look(now = Date.now()) {
    if (this.closed || this.desk.closing) return; const seen = this.things(), none = !this.data.places.length || !this.begun; this.begun = true; for (const k of this.open.keys()) if (!seen.has(k)) this.open.delete(k);
    /* what was there before BotMates began, or before there was a place, is not news */
    for (const [k, t] of seen) { const o = this.open.get(k); this.open.set(k, { ...t, since: Math.min(o?.since ?? now, now), told: o?.told || none }); }
    const rest = () => [...this.open.values()].filter(t => !t.told), oldest = l => Math.min(...l.map(t => t.since)); let left = rest(); if (!left.length) return clearTimeout(this.next);
    if (now - oldest(left) >= this.wait + this.gather) { const due = [...this.open].filter(([, t]) => !t.told && now - t.since >= this.wait); for (const [, t] of due) t.told = true; for (const p of this.data.places) { const r = this.run(p.id); for (const [k, t] of due) if (this.data.what[t.what]) r.due.set(k, t); this.pump(p); } left = rest(); }
    clearTimeout(this.next); if (left.length) this.next = setTimeout(() => this.heard(), Math.max(10, oldest(left) + this.wait + this.gather - now)).unref();
  }
  /* when the next message may go to this place */
  free(p, now = Date.now()) { const sent = p.sent = (p.sent || []).filter(t => t > now - HOUR && t <= now); return sent.length < EACH_HOUR ? 0 : sent[sent.length - EACH_HOUR] + HOUR; }
  async pump(p) {
    const r = this.run(p.id), now = Date.now(); if (r.busy || this.closed) return; clearTimeout(r.timer);
    /* answered or added meanwhile, also between two tries */
    for (const k of r.due.keys()) if (!this.open.has(k)) r.due.delete(k); if (!r.due.size) { r.tries = 0; return; }
    const at = Math.max(r.tries ? r.pause : Math.min(r.last, now) + this.gap, this.free(p, now)); if (at > now) { r.timer = setTimeout(() => this.pump(p), Math.min(at - now, HOUR)).unref(); return; }
    r.busy = true; const keys = [...r.due.keys()], things = [...r.due.values()], title = this.data.title; if (!r.tries) r.id = randomUUID();
    try {
      const { why, after } = await this.try(p, wordsOf(things, { title, tr: this.tr() }), { id: r.id, at: new Date(now).toISOString(), events: things.map(t => ({ what: t.say, project: t.project, ...(title && t.title ? { title: t.title } : {}) })) }); if (!this.data.places.includes(p)) return;
      if (why && ++r.tries < TRIES) r.pause = Date.now() + Math.max(this.pauses[r.tries - 1], after || 0);
      else { for (const k of keys) r.due.delete(k); r.tries = 0; r.last = Date.now(); this.note(p, why); }
    } catch (e) { r.due.clear(); console.error('A message to another place could not be made:', e.name); } finally { r.busy = false; }
    if (this.data.places.includes(p)) this.pump(p);
  }
  note(p, why) { if (why) p.failing = { at: Date.now(), why }; else { delete p.failing; p.last = Date.now(); } this.save(); }
  async try(p, text, more) { const r = this.run(p.id), { url, ...rest } = parcel(p, text, more); p.sent = [...(p.sent || []), Date.now()].slice(-EACH_HOUR); this.save(); try { const { status, after } = await this.send(url, { ...rest, signal: r.stop.signal }); return { why: whyNot(status), after }; } catch (e) { return { why: whyError(e) }; } }
  async test(id) {
    const p = this.one(id), now = Date.now(); if (this.free(p, now)) throw new UserError('30 messages went to this place in the last hour. That is the most. Try again later.');
    const { why } = await this.try(p, this.tr()('This is a test from BotMates.'), { id: randomUUID(), at: new Date(now).toISOString(), events: [] }); if (this.data.places.includes(p)) this.note(p, why); return { why, ...this.view() };
  }
}
