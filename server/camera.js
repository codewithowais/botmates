/* Pictures of one app, taken with a browser that is already on this computer. The browser runs on the owner's side, outside Claude Code's sandbox, so it is locked in:
   it starts empty (no sign-ins of the owner), without a window, and everything it asks for goes through a gate here that knows one address only, the port of the task's own app.
   A redirect, a picture or a script from anywhere else, BotMates itself and other programs on this computer included, ends at that gate. */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { clearAfter, discard, findProgram, guard, pin } from './platform.js';
import { act, calmed, othersIn, picturesIn, waitsIn } from './hands.js';
import { measure, measured } from './measure.js';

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
  const ours = (host, p) => ['localhost', '127.0.0.1'].includes(String(host).toLowerCase()) && Number(p || 80) === port, socks = new Set(); let shut = false;
  const to = { host, port };   /* where the page's own server is. The name "localhost" means 127.0.0.1 and ::1, and there two programs can have the same number, so only one of them is ever asked */
  const s = http.createServer((req, res) => {
    if (shut) return req.socket.destroy();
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
    const m = /^([^:]+):(\d+)$/.exec(req.url); sock.on('error', () => {}); if (shut) return sock.destroy(); if (!m || !ours(m[1], m[2])) return sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    const on = net.connect(to, () => { sock.write('HTTP/1.1 200 OK\r\n\r\n'); on.pipe(sock); sock.pipe(on); }); on.on('error', () => sock.destroy()); sock.on('close', () => on.destroy());
  });
  s.on('connection', c => { socks.add(c); c.on('close', () => socks.delete(c)); });
  await new Promise((ok, bad) => { s.on('error', bad); s.listen(0, '127.0.0.1', ok); });
  /* cut(true): as if the server were gone, for what is open and for what comes */
  return { port: s.address().port, cut: v => { shut = v; if (v) for (const c of socks) c.destroy(); }, end: () => { s.close(); for (const c of socks) c.destroy(); } };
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
const rest = ms => new Promise(r => setTimeout(r, ms)), GONE = 'The page was cut off from its server and then loaded again, and it cannot show itself without it. Put a step "online" before that.';
/* Where its pages may go, in the browser's own settings. The gate sees only what goes over the network; this also stops a link, a key or a script that would open another program of the owner (mailto: and the like) or a file. */
export function lock(home, port) { const d = path.join(home, 'Default'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Preferences'), JSON.stringify({ policy: { url_blocklist: ['*'], url_allowlist: [`http://localhost:${port}`, `http://127.0.0.1:${port}`, 'about:*', 'data:*', 'blob:*'] } })); }
export const flags = (proxy, home) => ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${home}`, `--proxy-server=http://127.0.0.1:${proxy}`, '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-breakpad', '--use-mock-keychain', '--password-store=basic', '--hide-scrollbars', '--mute-audio', 'about:blank'];

/* A browser that is ended by force leaves what it put among the system's temporary files: on a Mac and on Linux the folder with its socket (com.google.Chrome.xxxxxx), everywhere a download it was in the middle of. So these files get a place inside its home, and go with it.
   A Mac's Chrome asks for that place by a name of its own and does not look at TMPDIR. The path of a socket has an end: 253 letters on a Mac, 107 on Linux, and the browser adds up to 50. Where the home lies too deep, there is a short folder of its own, which clean() deletes. */
export function tempFor(home, { env = process.env, platform = process.platform, room = os.tmpdir() } = {}) {
  const most = { darwin: 253, linux: 107 }[platform] - 50, inside = path.join(home, 't'), deep = Buffer.byteLength(inside) > most, at = deep ? fs.mkdtempSync(path.join(room, 'bm-')) : inside; let clean = () => {};
  if (deep) { const held = pin(at), cleared = clearAfter(at); clean = () => { if (discard(held)) cleared(); }; } else fs.mkdirSync(at, { recursive: true, mode: 0o700 });
  const names = { darwin: ['MAC_CHROMIUM_TMPDIR', 'TMPDIR'], win32: ['TEMP', 'TMP'] }[platform] || ['TMPDIR'];   /* Windows does not care about big and small letters in a name, but a copy of its settings does */
  return { at, clean, env: { ...Object.fromEntries(Object.entries(env).filter(([k]) => !names.includes(platform === 'win32' ? k.toUpperCase() : k))), ...Object.fromEntries(names.map(n => [n, at])) } };
}

/* url: the page, on http://localhost:port. host: the one address where its server listens. first: an address of the same app that has to be opened before. home: an empty folder for the browser, where no agent can write. still(): throws when another program answers on the port now; asked between two pictures too.
   Opening the browser and signing in take the seconds, not the picture. So the steps can take several in this one browser, and nothing has to stay open between two calls. Gives back the pictures, or throws the reason in plain words. */
export async function snap({ browser, home, port, host, url, first = '', width, height, dark = false, from = 0, steps = [], signal, still = () => {}, patience = 30000 + 2000 * picturesIn(steps) + 1000 * waitsIn(steps) + 250 * steps.length + 8000 * othersIn(steps), settle = 700, run = (...a) => guard(spawn(...a), false, 3) }) {   /* it ends by itself when its pipes close; the guard is for one that hangs */
  const ours = u => ['http:', 'ws:'].includes(u.protocol) && ['localhost', '127.0.0.1'].includes(u.hostname) && Number(u.port || 80) === port, mine = u => { try { return new URL(u).protocol === 'http:' && ours(new URL(u)); } catch { return false; } };
  if (!mine(url) || (first && !mine(first))) throw new Error('That is not a page of this app.');
  const door = await gate(port, host), doors = [door]; let over = false, child, b, late, temp, cut = () => {}, doing = ''; const pictures = [];
  try {
    if (signal?.aborted) throw new Error('The work was stopped.');
    lock(home, port); temp = tempFor(home); child = run(browser, flags(door.port, home), { env: temp.env, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true }); child.on('error', () => {});   /* it could not be started */
    b = talk(child); const slow = new Promise((ok, no) => { late = setTimeout(() => no(new Error('The page did not finish loading in time.')), patience); cut = () => no(new Error('The work was stopped.')); signal?.addEventListener('abort', cut); });
    const wanted = others(ours), said = new Set(), hear = t => { if (said.size < 6) said.add(String(t).replace(/\s+/g, ' ').slice(0, 240)); };
    /* The page of one person. The first one has the browser itself. Everybody else gets a room of their own in it, as a private window is one: other cookies, another storage, nothing on the disk, the same lock, and a gate of the same kind, so that one of them can be cut off alone. */
    const person = async as => {
      const way = as ? await gate(port, host) : door; doors.push(way); if (over) way.end(); let off = false;
      const room = as ? await b.ask('Target.createBrowserContext', { disposeOnDetach: true, proxyServer: `http://127.0.0.1:${way.port}`, proxyBypassList: '<-loopback>' }) : {};
      const { targetId } = await b.ask('Target.createTarget', { url: 'about:blank', ...room }), { sessionId } = await b.ask('Target.attachToTarget', { targetId, flatten: true }), ask = (m, p) => b.ask(m, p, sessionId);
      const busy = new Set(); let status = 0, loaded = () => {}, yes = false; const { frameTree } = await ask('Page.getFrameTree'), top = frameTree.frame.id;
      b.on(m => {
        if (m.sessionId !== sessionId) return;
        if (m.method === 'Page.loadEventFired') loaded();
        if (m.method === 'Network.requestWillBeSent') { wanted.add(m.params.request.url); if (m.params.type !== 'EventSource') busy.add(m.params.requestId); }
        if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') busy.delete(m.params.requestId);
        if (m.method === 'Network.webSocketCreated') wanted.add(m.params.url);
        if (m.method === 'Network.responseReceived' && m.params.type === 'Document' && m.params.frameId === top) status = m.params.response.status;
        if (m.method === 'Page.javascriptDialogOpening') { const leave = m.params.type === 'beforeunload'; if (!leave) hear(`It asked "${String(m.params.message).slice(0, 160)}", and the answer was ${m.params.type === 'alert' || yes ? 'OK' : 'Cancel'}.`); ask('Page.handleJavaScriptDialog', { accept: leave || yes }).catch(() => {}); }   /* it would wait for ever */
        if (m.method === 'Runtime.exceptionThrown') hear(`Error in the page: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
      });
      await b.ask('Browser.setDownloadBehavior', { behavior: 'deny', ...room }); if (steps.some(s => s.as)) await ask('Emulation.setFocusEmulationEnabled', { enabled: true });   /* two windows side by side: nobody's page sleeps while another one is used */
      await ask('Page.enable'); await ask('Network.enable'); await ask('Runtime.enable');
      /* until nothing moves or loads any more, at most so long. In a world of its own, so the page has no say in it. */
      const alone = async (f, ...args) => { const { executionContextId } = await ask('Page.createIsolatedWorld', { frameId: (await ask('Page.getFrameTree')).frameTree.frame.id, worldName: 'botmates' }); return (await ask('Runtime.callFunctionOn', { functionDeclaration: String(f), executionContextId, returnByValue: true, awaitPromise: true, arguments: args.map(value => ({ value })) })).result.value; };
      const quiet = async most => { const till = Date.now() + most; for (let left; (left = till - Date.now()) > 0;) { let still = false; try { still = await Promise.race([alone(calmed, 80, left), rest(left)]); } catch { /* another page is coming */ } if (still === true && !busy.size) return; await rest(Math.min(20, left)); } };
      /* Another size: most pages are ready at once. One that listens for it itself, or that draws, may answer later, and gets the whole time. */
      const slowly = async () => { try { const { result } = await ask('Runtime.evaluate', { expression: 'window' }), { listeners } = await ask('DOMDebugger.getEventListeners', { objectId: result.objectId }); return listeners.some(l => l.type === 'resize') || await alone(function () { return !!document.querySelector('canvas,iframe,video'); }); } catch { return true; } };
      let now = {}, known; const usual = { width, height, dark };
      const fit = async (to, wait) => {
        const size = to.width !== now.width || to.height !== now.height, light = !!to.dark !== !!now.dark; if (!size && !light) return; now = to;
        if (size) await ask('Emulation.setDeviceMetricsOverride', { width: to.width, height: to.height, deviceScaleFactor: 1, mobile: to.width < 600 });
        if (light) await ask('Emulation.setEmulatedMedia', { features: to.dark ? [{ name: 'prefers-color-scheme', value: 'dark' }] : [] }); if (wait) await (await slowly() ? rest : quiet)(Math.min(300, settle));
      };
      await fit(usual);
      const go = async to => { const done = new Promise(r => { loaded = r; }); const r = await ask('Page.navigate', { url: to }); if (r.errorText) throw new Error(off ? GONE : `The page could not be opened (${r.errorText}).`); await done; };
      if (first) { await go(first); await quiet(300); }
      await go(url); await (['picture', 'read', undefined].includes(steps[0]?.do) ? rest : quiet)(settle);
      /* The browser says itself whose page it shows. That is compared letter by letter, not an address that was read a second time here. */
      /* While one page follows another there is a moment in which the browser names none. Only a yes lets anything through, so it is asked again for a second. */
      const where = async () => {
        for (const till = Date.now() + 1000; ; await rest(50)) {
          const { frame } = (await ask('Page.getFrameTree')).frameTree; if (off && frame.unreachableUrl) throw new Error(GONE);
          if ([`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(frame.securityOrigin) && mine(frame.url)) return frame.url + (frame.urlFragment || '');
          if (Date.now() < till) continue;
          throw new Error(frame.unreachableUrl && mine(frame.unreachableUrl) ? `The browser could not show ${new URL(frame.unreachableUrl).pathname.slice(0, 120)} of this app: it sends the visitor round in a circle, or the connection broke off.` : 'The page went on to an address outside this app. That was refused.');
        }
      };
      await where(); const again = async () => { const done = new Promise(r => { loaded = r; }); await ask('Page.reload'); await done; };
      const shoot = async ({ width, height, dark, from }) => {
        /* the part of a long page that begins so far down, or its end */
        const at = new URL(await where()), tall = from && (await ask('Page.getLayoutMetrics')).cssContentSize.height, y = Math.max(0, Math.min(from, tall - height));
        /* What is wrong with its layout. Errors and the focus are only looked at in the size in which something was pressed; the page had no chance to show them in another one. Whatever goes wrong here, there is a picture. */
        let faults = []; try { faults = measured(await Promise.race([alone(measure, { width, height, ...(known && width === usual.width && height === usual.height ? { known } : {}) }), rest(2000)])); } catch { /* nothing is said then */ }
        const { data } = await ask('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!y, ...(y ? { clip: { x: 0, y, width, height, scale: 1 } } : {}) });
        await where(); pictures.push({ png: Buffer.from(data, 'base64'), status, at: at.pathname + at.search + at.hash, width, height, dark, from, faults, ...(as ? { as } : {}) });
      };
      const look = async (s, width) => { const to = { ...s, width }; await Promise.all([fit(to, true), still()]); await shoot(to); return pictures.at(-1).at; };
      return { ask, check: where, again, open: to => go(`http://localhost:${port}${to}`), answer: v => { yes = v; }, look, usual: wait => fit(usual, wait), quiet, before: async () => { try { known = await alone(measure, { width, height, errors: true }); } catch { known = undefined; } }, cut: async v => { off = v; if (!v) way.cut(false); await ask('Network.emulateNetworkConditions', { offline: v, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); if (v) way.cut(true); }, last: async () => { await fit(usual, true); await shoot({ ...usual, from }); } };
    };
    const job = async () => {
      const all = new Map(), turn = async as => { if (!all.has(as)) all.set(as, await person(as)); return who = all.get(as); }; let who; const { ask, ...page } = await turn('');
      const did = steps.length ? await act(ask, steps, { ...page, turn, begin: name => { doing = name; }, settle: Math.min(300, settle) }) : null;
      if (!pictures.length || did.failed) await who.last();   /* the one at the end, or where the steps stopped */
      return { ...pictures.at(-1), refused: wanted.list(), did, said: [...said], pictures };   /* what the page asked for; the gate also turns away what the browser wants for itself */
    };
    const work = job(); work.catch(() => {}); return await Promise.race([work, slow, b.lost]);
  } catch (e) {
    if (doing && !signal?.aborted) e.message += ` It was at step ${doing}${pictures.length ? ', and the pictures before it were not kept' : ''}.`; throw e;   /* so that the next call can leave that step out */
  } finally {
    clearTimeout(late); signal?.removeEventListener('abort', cut); over = true; for (const d of doors) d.end();
    /* It is asked to end first. One that does not listen is ended. */
    if (child?.pid && child.exitCode === null && child.signalCode == null) { const over = new Promise(r => child.once('close', r)), out = new Promise(r => child.once('exit', r)); await Promise.race([out, b.ask('Browser.close').then(() => rest(1000), () => {}), rest(1500)]); child.kill('SIGKILL'); await Promise.race([over, rest(3000)]); }
    for (const x of child?.stdio || []) x?.destroy();   /* a helper of the browser that ends later must not keep our side open */
    temp?.clean();
  }
}
