/* One picture of one page, taken with a browser that is already on this computer. The browser runs on the owner's side, outside Claude Code's sandbox, so it is locked in:
   it starts empty (no sign-ins of the owner), without a window, and everything it asks for goes through a gate here that knows one address only, the port of the task's own app.
   A redirect, a picture or a script from anywhere else, BotMates itself and other programs on this computer included, ends at that gate. */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findProgram, MAC, WIN } from './platform.js';

const there = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
/* Only the usual places. No setting names another program. */
export function findBrowser({ env = process.env, home = os.homedir(), has = there, find = findProgram, platform = process.platform } = {}) {
  if (platform === 'darwin') return ['/Applications', path.join(home, 'Applications')].flatMap(d => ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map(n => path.join(d, `${n}.app`, 'Contents', 'MacOS', n))).find(has) || '';
  if (platform === 'win32') return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).flatMap(d => [['Google', 'Chrome', 'chrome'], ['Microsoft', 'Edge', 'msedge'], ['BraveSoftware', 'Brave-Browser', 'brave']].map(([a, b, exe]) => path.win32.join(d, a, b, 'Application', `${exe}.exe`))).find(has) || '';
  for (const n of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge-stable', 'brave-browser']) { const f = find(n); if (f) return f; }
  return '';
}

/* The gate: a proxy for exactly one port of this computer */
export async function gate(port) {
  const ours = (host, p) => ['localhost', '127.0.0.1'].includes(String(host).toLowerCase()) && Number(p || 80) === port, socks = new Set();
  const to = { host: 'localhost', port, autoSelectFamily: true };
  const s = http.createServer((req, res) => {
    let u; try { u = new URL(req.url); } catch { /* not an address for a proxy */ }
    if (!u || u.protocol !== 'http:' || !ours(u.hostname, u.port)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Not this app'); }
    const headers = { ...req.headers, host: u.host }; delete headers['proxy-connection']; delete headers['proxy-authorization'];
    const r = http.request({ ...to, method: req.method, path: u.pathname + u.search, headers, agent: false }, got => { res.writeHead(got.statusCode, got.headers); got.pipe(res); });
    r.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); }); res.on('close', () => r.destroy()); req.pipe(r);
  });
  /* A page's live connection to its own server (WebSocket) comes this way. An encrypted one to elsewhere too, and is refused. */
  s.on('connect', (req, sock) => {
    const m = /^([^:]+):(\d+)$/.exec(req.url); sock.on('error', () => {}); if (!m || !ours(m[1], m[2])) return sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    const on = net.connect(to, () => { sock.write('HTTP/1.1 200 OK\r\n\r\n'); on.pipe(sock); sock.pipe(on); }); on.on('error', () => sock.destroy()); sock.on('close', () => on.destroy());
  });
  s.on('connection', c => { socks.add(c); c.on('close', () => socks.delete(c)); });
  await new Promise((ok, bad) => { s.on('error', bad); s.listen(0, '127.0.0.1', ok); });
  return { port: s.address().port, end: () => { s.close(); for (const c of socks) c.destroy(); } };
}

/* The browser is told what to do through two pipes that only this server holds; it opens no port for that. */
function talk(child) {
  const out = child.stdio[3], inn = child.stdio[4], waiting = new Map(), heard = []; let n = 0, rest = '', gone = false;
  const end = () => { gone = true; for (const w of waiting.values()) w.no(new Error('The browser ended.')); waiting.clear(); };
  inn.setEncoding('utf8'); inn.on('data', d => { rest += d; const all = rest.split('\0'); rest = all.pop(); for (const t of all) { let m; try { m = JSON.parse(t); } catch { continue; } const w = waiting.get(m.id); if (w) { waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); } else for (const f of heard) f(m); } });
  child.on('close', end); child.on('error', end); out.on('error', () => {}); inn.on('error', () => {});
  return { on: f => heard.push(f), ask: (method, params = {}, sessionId) => new Promise((ok, no) => { if (gone) return no(new Error('The browser ended.')); waiting.set(++n, { ok, no }); out.write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0'); }) };
}
const rest = ms => new Promise(r => setTimeout(r, ms));
export const flags = (proxy, home) => ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${home}`, `--proxy-server=http://127.0.0.1:${proxy}`, '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-breakpad', '--use-mock-keychain', '--password-store=basic', '--hide-scrollbars', '--mute-audio', 'about:blank'];

/* url: the page, on http://localhost:port. first: an address of the same app that has to be opened before. home: an empty folder for the browser, where no agent can write. Gives back the picture, or throws the reason in plain words. */
export async function snap({ browser, home, port, url, first = '', width, height, signal, patience = 30000, settle = 700 }) {
  const mine = u => { try { const x = new URL(u); return x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname) && Number(x.port || 80) === port; } catch { return false; } };
  if (!mine(url) || (first && !mine(first))) throw new Error('That is not a page of this app.');
  const door = await gate(port); let child, late, cut = () => {};
  try {
    if (signal?.aborted) throw new Error('The work was stopped.');
    child = spawn(browser, flags(door.port, home), { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
    const b = talk(child), slow = new Promise((ok, no) => { late = setTimeout(() => no(new Error('The page did not finish loading in time.')), patience); cut = () => { child.kill('SIGKILL'); no(new Error('The work was stopped.')); }; signal?.addEventListener('abort', cut); });
    const job = async () => {
      const { targetId } = await b.ask('Target.createTarget', { url: 'about:blank' }), { sessionId } = await b.ask('Target.attachToTarget', { targetId, flatten: true }), ask = (m, p) => b.ask(m, p, sessionId);
      const wanted = new Set(); let status = 0, loaded = () => {}; const { frameTree } = await ask('Page.getFrameTree'), top = frameTree.frame.id;
      b.on(m => {
        if (m.sessionId !== sessionId) return;
        if (m.method === 'Page.loadEventFired') loaded();
        if (m.method === 'Network.requestWillBeSent' && /^(https?|wss?):/.test(m.params.request.url) && !mine(m.params.request.url.replace(/^ws/, 'http'))) wanted.add(new URL(m.params.request.url).origin);
        if (m.method === 'Network.responseReceived' && m.params.type === 'Document' && m.params.frameId === top) status = m.params.response.status;
        if (m.method === 'Page.javascriptDialogOpening') ask('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});   /* it would wait for ever */
      });
      await b.ask('Browser.setDownloadBehavior', { behavior: 'deny' }); await ask('Page.enable'); await ask('Network.enable');
      await ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      const go = async to => { const done = new Promise(r => { loaded = r; }); const r = await ask('Page.navigate', { url: to }); if (r.errorText) throw new Error(`The page could not be opened (${r.errorText}).`); await done; };
      if (first) { await go(first); await rest(300); }
      await go(url); await rest(settle);
      const where = async () => { const h = await ask('Page.getNavigationHistory'); return h.entries[h.currentIndex].url; };
      const at = await where(); if (!mine(at)) throw new Error('The page went on to an address outside this app. That was refused.');
      const { data } = await ask('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      if (!mine(await where())) throw new Error('The page went on to an address outside this app. That was refused.');
      const now = new URL(at); return { png: Buffer.from(data, 'base64'), status, at: now.pathname + now.search + now.hash, refused: [...wanted].map(w => w.slice(0, 200)) };   /* what the page asked for; the gate also turns away what the browser wants for itself */
    };
    const work = job(); work.catch(() => {}); return await Promise.race([work, slow]);
  } finally {
    clearTimeout(late); signal?.removeEventListener('abort', cut); door.end();
    if (child?.pid && child.exitCode === null) { const over = new Promise(r => child.once('close', r)); child.kill('SIGKILL'); await Promise.race([over, rest(3000)]); }
  }
}
