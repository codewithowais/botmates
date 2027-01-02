/* Runs the app of a finished task from the task's own copy, so the owner can try it before it is added to the project. */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { WIN, guard } from './platform.js';
import { UserError, textOf } from './store.js';
import { makePlace, ownEnv } from './owndata.js';
import { withPort } from './ports.js';
import { pointer } from './pointer.js';

const has = f => fs.existsSync(f), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
/* How this app is probably started. The owner sees it and can change it. */
export function guess(dir) {
  try {
    const s = JSON.parse(textOf(path.join(dir, 'package.json'))).scripts || {}, name = ['dev', 'start', 'serve', 'preview'].find(n => typeof s[n] === 'string');
    if (name) return `${has(path.join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : has(path.join(dir, 'yarn.lock')) ? 'yarn' : has(path.join(dir, 'bun.lock')) || has(path.join(dir, 'bun.lockb')) ? 'bun' : 'npm'} run ${name}`;
  } catch { /* no package.json, or it cannot be read */ }
  if (has(path.join(dir, 'manage.py'))) return WIN ? 'python manage.py runserver' : 'python3 manage.py runserver';
  return '';
}
export const pageIn = dir => ['', 'public', 'dist', 'site', 'docs'].map(d => path.join(dir, d)).find(d => has(path.join(d, 'index.html'))) || '';
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const answers = port => new Promise(ok => { const s = net.connect({ port, host: 'localhost', autoSelectFamily: true }); s.setTimeout(1000, () => { s.destroy(); ok(false); }); s.on('connect', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
/* the address an app prints when it is ready */
export const addressIn = text => { const all = [...text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})/g)]; return all.length ? { port: Number(all[0][1]), secure: all[0][0].startsWith('https') } : null; };

/* An app that has a port of its own does not start while the owner's own copy of it is open. The technical text stays below. */
export const portWords = text => { if (!/EADDRINUSE|address already in use|port \d+ is (already )?(in use|being used|allocated)|only one usage of each socket address/i.test(text)) return ''; const n = text.match(/(?:EADDRINUSE|already in use|bind)[^\n]*:(\d{2,5})\b(?![.:])/i)?.[1] || text.match(/\bport:? (\d{2,5})/i)?.[1]; return `${n ? `Port ${n}` : 'The port of this app'} is used by another program, perhaps your own copy of this app. Close that one, or write another port into the command.\n\n`; };
const inside = (root, f) => f === root || f.startsWith(root + path.sep), hidden = (root, f) => path.relative(root, f).split(path.sep).some(x => x.startsWith('.') || x === 'node_modules'), same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
/* Plain pages need no command: a small server that only knows this folder, and only answers the browser that came with its link. */
export async function pages(copy) {
  const home = fs.realpathSync.native(copy), root = fs.realpathSync.native(pageIn(copy)); if (!inside(home, root)) throw new Error('The page of this task lies outside its copy.');
  const word = randomBytes(24).toString('hex'), port = await freePort(), s = http.createServer((req, res) => {
    const no = c => { res.writeHead(c, { 'Content-Type': 'text/plain' }); res.end(c === 404 ? 'Not found' : 'Not allowed'); }; if (!['GET', 'HEAD'].includes(req.method) || ![`localhost:${port}`, `127.0.0.1:${port}`].includes(req.headers.host) || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) && req.headers['sec-fetch-mode'] !== 'navigate') return no(403);
    try {
      const url = new URL(req.url, 'http://x'), cookie = `botmates-try-${port}`; if (same(url.searchParams.get('try'), word)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': `${cookie}=${word}; Path=/; HttpOnly; SameSite=Strict`, 'Cache-Control': 'no-store' }); return res.end('<!doctype html><title>Opening</title><link rel="icon" href="data:,"><meta http-equiv="refresh" content="0;url=/">'); }   /* a redirect would lose the cookie when another program opened the link */
      if (!same(String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${cookie}=`))?.slice(cookie.length + 1), word)) return no(403);
      let name = decodeURIComponent(url.pathname); if (/[\\\0]/.test(name)) return no(404); if (name.endsWith('/')) name += 'index.html';
      const f = fs.realpathSync.native(path.join(root, name)); if (!inside(root, f) || hidden(root, f) || !fs.statSync(f).isFile()) return no(404);
      const r = fs.createReadStream(f); r.on('error', () => res.headersSent ? res.destroy() : no(404));   /* a file nobody may read must not end the server */
      r.on('open', () => { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }); r.pipe(res); }); res.on('close', () => r.destroy());
    } catch { no(404); }
  });
  await new Promise((ok, no) => { s.on('error', no); s.listen(port, '127.0.0.1', ok); }); return { port, url: `http://localhost:${port}/?try=${word}`, end: () => { s.close(); s.closeAllConnections(); } };
}

/* One command of a project, with everything it starts: all of it ends together, also when BotMates is gone all of a sudden. Used by "Try it" and by the check of a fresh start (fresh.js). */
export function launch(command, dir, env) {
  const child = spawn(command, { cwd: dir, shell: true, detached: !WIN, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env }); guard(child, true);
  const r = { child, said: '', gone: false }, hear = d => { r.said = (r.said + d).slice(-8000); }; child.stdout.on('data', hear); child.stderr.on('data', hear);
  r.over = new Promise(ok => { child.on('error', e => { r.said += e.message; r.gone = true; ok(); }); child.on('close', () => { r.gone = true; ok(); }); });
  const tree = (o = {}) => spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, ...o }).on('error', () => {});
  r.end = async () => { if (!child.pid || r.gone) return; const hit = s => { try { if (WIN) tree(); else process.kill(-child.pid, s); } catch { /* it has ended */ } }; hit('SIGTERM'); let t; await Promise.race([r.over, new Promise(ok => { t = setTimeout(ok, 2500); })]); clearTimeout(t); if (!r.gone) hit('SIGKILL'); };
  r.kill = () => { try { if (!child.pid || r.gone) return; if (WIN) tree({ detached: true }).unref(); else process.kill(-child.pid, 'SIGKILL'); } catch { /* it has ended */ } };
  return r;
}
export const unpaint = text => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
/* the last words of a command, without the places inside of programs that help nobody */
export const lastWords = (text, lines = 10, max = 900) => unpaint(text).split('\n').filter(l => l.trim() && !/^\s+at |^\s*\^+\s*$|^Node\.js v/.test(l)).slice(-lines).join('\n').slice(-max);

export class Previews {
  constructor({ env = () => process.env, changed = () => {}, patience = 120000 } = {}) { Object.assign(this, { env, changed, patience }); this.all = new Map(); }
  view(id) { const p = this.all.get(id); return p ? { state: p.state, url: p.url, error: p.error, own: p.own, ...(p.taken ? { taken: true, other: p.other } : {}), ...(p.state === 'open' && p.place ? { pointUrl: p.place.url, ...(p.point ? { point: p.point } : {}) } : {}) } : null; }
  /* a second address of the same app, where the owner can point at something (pointer.js). Without it the app can be tried all the same. */
  async pointAt(id, p, to) {
    try { const place = await pointer(to, x => { if (this.all.get(id) !== p) return; p.point = { n: (p.point?.n || 0) + 1, at: Date.now(), ...x }; this.changed(id); }); if (this.all.get(id) !== p || p.stopped || p.state !== 'open') return place.end(); p.place = place; this.changed(id); } catch (e) { console.error('Nothing can be pointed at in this app:', e.message); }
  }
  /* own: a folder of the task where the app gets an empty home of its own. Without it the app uses what it always uses. */
  async start(id, dir, command, own = '') {
    command = String(command || '').trim(); if (command.length > 500 || /[\r\n\0]/.test(command)) throw new UserError('Write the command in one line.');
    if (!command && !pageIn(dir)) throw new UserError('Write the command that starts this app.');
    await this.stop(id); if ([...this.all.values()].filter(p => ['starting', 'open'].includes(p.state)).length >= 3) throw new UserError('Three apps are open already. Stop one first.');
    const p = { state: 'starting', url: '', error: '', own: command ? false : null, end: () => {} }; this.all.set(id, p);
    if (!command) { try { const s = await pages(dir); if (this.all.get(id) !== p) return s.end(); Object.assign(p, { state: 'open', url: s.url, end: s.end }); this.pointAt(id, p, { port: s.port, url: s.url }); } catch (e) { Object.assign(p, { state: 'failed', error: e.message }); } this.changed(id); return; }
    const port = await freePort(); if (this.all.get(id) !== p) return;
    let env = this.env(), place = null; if (own) try { place = makePlace(own); env = ownEnv(env, place.root, place.tmp); p.own = true; } catch (e) { Object.assign(p, { state: 'failed', error: `Its own empty data could not be prepared, so it was not started. ${e.message}` }); return this.changed(id); }
    const run = p.run = launch(command, dir, { ...env, PORT: String(port), BROWSER: 'none', FORCE_COLOR: '0' }); p.over = run.over; p.over.then(() => place?.clean()); p.end = run.end; p.kill = run.kill;
    this.changed(id); p.over.then(async () => { const taken = portWords(run.said), next = taken ? await freePort().catch(() => 0) : 0; if (this.all.get(id) !== p || p.stopped) return; const was = p.state; p.place?.end(); delete p.place; if (taken) Object.assign(p, { taken: true, other: next ? withPort(dir, command, next) : '' }); Object.assign(p, { state: was === 'open' ? 'ended' : 'failed', url: '', error: taken + (lastWords(run.said) || 'It ended without a word.') }); this.changed(id); });
    const until = Date.now() + this.patience, look = async () => {
      if (run.gone || p.stopped || this.all.get(id) !== p) return; const said = addressIn(run.said), at = said && await answers(said.port) ? said : await answers(port) ? { port } : null; if (run.gone || p.stopped) return;
      /* Not the port it was given: another program may be answering there, while this app is about to end because of that. */
      if (at && at.port !== port && !p.sure) { p.sure = true; return void setTimeout(look, 1200).unref(); }
      if (at) { Object.assign(p, { state: 'open', url: `http${at.secure ? 's' : ''}://localhost:${at.port}/` }); this.pointAt(id, p, { port: at.port, secure: at.secure, url: p.url }); return this.changed(id); }
      if (Date.now() > until) { p.stopped = true; await p.end(); Object.assign(p, { state: 'failed', error: 'It did not open a page within two minutes.' }); return this.changed(id); }
      setTimeout(look, 400).unref();
    }; look();
  }
  async stop(id) { const p = this.all.get(id); if (!p) return; p.stopped = true; p.place?.end(); this.all.delete(id); await p.end(); this.changed(id); }
  /* BotMates is closing: nothing may stay behind */
  closeAll() { for (const p of this.all.values()) { p.stopped = true; if (p.kill) p.kill(); else p.end(); } this.all.clear(); }
}
