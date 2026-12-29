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
import { act } from './hands.js';

const there = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
/* Only the usual places. No setting names another program. */
export function findBrowser({ env = process.env, home = os.homedir(), has = there, find = findProgram, platform = process.platform } = {}) {
  if (platform === 'darwin') return ['/Applications', path.join(home, 'Applications')].flatMap(d => ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map(n => path.join(d, `${n}.app`, 'Contents', 'MacOS', n))).find(has) || '';
  if (platform === 'win32') return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).flatMap(d => [['Google', 'Chrome', 'chrome'], ['Microsoft', 'Edge', 'msedge'], ['BraveSoftware', 'Brave-Browser', 'brave']].map(([a, b, exe]) => path.win32.join(d, a, b, 'Application', `${exe}.exe`))).find(has) || '';
  for (const n of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge-stable', 'brave-browser']) { const f = find(n); if (f) return f; }
  return '';
}

/* The gate: a proxy for exactly one port of this computer */
export async function gate(port, host = '127.0.0.1') {
  const ours = (host, p) => ['localhost', '127.0.0.1'].includes(String(host).toLowerCase()) && Number(p || 80) === port, socks = new Set();
  const to = { host, port };   /* where the page's own server is. The name "localhost" means 127.0.0.1 and ::1, and there two programs can have the same number, so only one of them is ever asked */
  const s = http.createServer((req, res) => {
    let u; try { u = new URL(req.url); } catch { /* not an address for a proxy */ }
    if (!u || u.protocol !== 'http:' || !ours(u.hostname, u.port)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Not this app'); }
    const headers = { ...req.headers, host: u.host }; delete headers['proxy-connection']; delete headers['proxy-authorization'];
    const bad = () => { if (!res.headersSent) res.writeHead(502); res.end(); }; req.on('error', () => {}); res.on('error', () => {});
    try {
      const r = http.request({ ...to, method: req.method, path: u.pathname + u.search, headers, agent: false }, got => { got.on('error', bad); try { res.writeHead(got.statusCode, got.headers); got.pipe(res); } catch { got.destroy(); bad(); } });
      r.on('error', bad); res.on('close', () => r.destroy()); req.pipe(r);
    } catch { bad(); }   /* an answer or an address that Node does not accept */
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

/* The browser is told what to do through two pipes that only this server holds; it opens no port for that. What comes back holds words from the page. So whatever is wrong with a message,
   it ends this one picture ("lost") and never the server, where other chats are working. */
function talk(child) {
  const out = child.stdio[3], inn = child.stdio[4], waiting = new Map(), heard = []; let n = 0, rest = '', gone = null, tell; const lost = new Promise((ok, no) => { tell = no; }); lost.catch(() => {});
  const end = why => { if (gone) return; gone = new Error(why); tell(gone); for (const w of waiting.values()) w.no(gone); waiting.clear(); };
  const take = t => { const m = JSON.parse(t), w = waiting.get(m.id); if (w) { waiting.delete(m.id); if (m.error) w.no(new Error(String(m.error.message).slice(0, 300))); else w.ok(m.result); } else for (const f of heard) f(m); };
  inn.setEncoding('utf8'); inn.on('data', d => { if (gone) return; try { rest += d; if (rest.length > 2e8) throw new Error('too long'); const all = rest.split('\0'); rest = all.pop(); for (const t of all) take(t); } catch { rest = ''; end('The browser said something that could not be read, so there is no picture.'); } });
  for (const x of [child, inn]) x.on('close', () => end('The browser ended before the picture was taken.')); for (const x of [child, inn, out]) x.on('error', () => end('The browser ended before the picture was taken.'));
  return { lost, on: f => heard.push(f), ask: (method, params = {}, sessionId) => new Promise((ok, no) => { if (gone) return no(gone); waiting.set(++n, { ok, no }); try { out.write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0'); } catch { end('The browser ended before the picture was taken.'); } }) };
}
/* The names of other places a page asked for, for the report. They come from the page: only a few, short, and what Node cannot read counts as another place too. */
export function others(mine) {
  const all = new Set(); return { list: () => [...all], add(url) { if (all.size >= 20 || typeof url !== 'string' || !/^(https?|wss?):/i.test(url)) return; let u; try { u = new URL(url); } catch { return void all.add('an address that cannot be read'); } if (!mine(u)) all.add(u.origin.slice(0, 200)); } };
}
const rest = ms => new Promise(r => setTimeout(r, ms));
/* Where its pages may go, in the browser's own settings. The gate sees only what goes over the network; this also stops a link, a key or a script that would open another program of the owner (mailto: and the like) or a file. */
export function lock(home, port) { const d = path.join(home, 'Default'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Preferences'), JSON.stringify({ policy: { url_blocklist: ['*'], url_allowlist: [`http://localhost:${port}`, `http://127.0.0.1:${port}`, 'about:*', 'data:*', 'blob:*'] } })); }
export const flags = (proxy, home) => ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${home}`, `--proxy-server=http://127.0.0.1:${proxy}`, '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-breakpad', '--use-mock-keychain', '--password-store=basic', '--hide-scrollbars', '--mute-audio', 'about:blank'];

/* url: the page, on http://localhost:port. host: the one address where its server listens. first: an address of the same app that has to be opened before. home: an empty folder for the browser, where no agent can write. Gives back the picture, or throws the reason in plain words. */
export async function snap({ browser, home, port, host, url, first = '', width, height, dark = false, from = 0, steps = [], signal, patience = 30000, settle = 700, run = spawn }) {
  const ours = u => ['http:', 'ws:'].includes(u.protocol) && ['localhost', '127.0.0.1'].includes(u.hostname) && Number(u.port || 80) === port, mine = u => { try { return new URL(u).protocol === 'http:' && ours(new URL(u)); } catch { return false; } };
  if (!mine(url) || (first && !mine(first))) throw new Error('That is not a page of this app.');
  const door = await gate(port, host); let child, late, cut = () => {};
  try {
    if (signal?.aborted) throw new Error('The work was stopped.');
    lock(home, port); child = run(browser, flags(door.port, home), { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true }); child.on('error', () => {});   /* it could not be started */
    const b = talk(child), slow = new Promise((ok, no) => { late = setTimeout(() => no(new Error('The page did not finish loading in time.')), patience); cut = () => { child.kill('SIGKILL'); no(new Error('The work was stopped.')); }; signal?.addEventListener('abort', cut); });
    const job = async () => {
      const { targetId } = await b.ask('Target.createTarget', { url: 'about:blank' }), { sessionId } = await b.ask('Target.attachToTarget', { targetId, flatten: true }), ask = (m, p) => b.ask(m, p, sessionId);
      const wanted = others(ours); let status = 0, loaded = () => {}, yes = false; const said = new Set(), hear = t => { if (said.size < 6) said.add(String(t).replace(/\s+/g, ' ').slice(0, 240)); }; const { frameTree } = await ask('Page.getFrameTree'), top = frameTree.frame.id;
      b.on(m => {
        if (m.sessionId !== sessionId) return;
        if (m.method === 'Page.loadEventFired') loaded();
        if (m.method === 'Network.requestWillBeSent') wanted.add(m.params.request.url);
        if (m.method === 'Network.webSocketCreated') wanted.add(m.params.url);
        if (m.method === 'Network.responseReceived' && m.params.type === 'Document' && m.params.frameId === top) status = m.params.response.status;
        if (m.method === 'Page.javascriptDialogOpening') { const leave = m.params.type === 'beforeunload'; if (!leave) hear(`It asked "${String(m.params.message).slice(0, 160)}", and the answer was ${m.params.type === 'alert' || yes ? 'OK' : 'Cancel'}.`); ask('Page.handleJavaScriptDialog', { accept: leave || yes }).catch(() => {}); }   /* it would wait for ever */
        if (m.method === 'Runtime.exceptionThrown') hear(`Error in the page: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
      });
      await b.ask('Browser.setDownloadBehavior', { behavior: 'deny' }); await ask('Page.enable'); await ask('Network.enable'); await ask('Runtime.enable');
      await ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      if (dark) await ask('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
      const go = async to => { const done = new Promise(r => { loaded = r; }); const r = await ask('Page.navigate', { url: to }); if (r.errorText) throw new Error(`The page could not be opened (${r.errorText}).`); await done; };
      if (first) { await go(first); await rest(300); }
      await go(url); await rest(settle);
      /* The browser says itself whose page it shows. That is compared letter by letter, not an address that was read a second time here. */
      const where = async () => { const { frame } = (await ask('Page.getFrameTree')).frameTree; if (![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(frame.securityOrigin) || !mine(frame.url)) throw new Error('The page went on to an address outside this app. That was refused.'); return frame.url + (frame.urlFragment || ''); };
      await where(); const again = async () => { const done = new Promise(r => { loaded = r; }); await ask('Page.reload'); await done; };
      const did = steps.length ? await act(ask, steps, { check: where, again, open: to => go(`http://localhost:${port}${to}`), answer: v => { yes = v; }, settle: Math.min(300, settle) }) : null, at = await where();
      /* the part of a long page that begins so far down, or its end */
      const tall = from && (await ask('Page.getLayoutMetrics')).cssContentSize.height, y = Math.max(0, Math.min(from, tall - height));
      const { data } = await ask('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!y, ...(y ? { clip: { x: 0, y, width, height, scale: 1 } } : {}) });
      await where();
      const now = new URL(at); return { png: Buffer.from(data, 'base64'), status, at: now.pathname + now.search + now.hash, refused: wanted.list(), did, said: [...said] };   /* what the page asked for; the gate also turns away what the browser wants for itself */
    };
    const work = job(); work.catch(() => {}); return await Promise.race([work, slow, b.lost]);
  } finally {
    clearTimeout(late); signal?.removeEventListener('abort', cut); door.end();
    if (child?.pid && child.exitCode === null) { const over = new Promise(r => child.once('close', r)); child.kill('SIGKILL'); await Promise.race([over, rest(3000)]); }
    for (const x of child?.stdio || []) x?.destroy();   /* a helper of the browser that ends later must not keep our side open */
  }
}
