/* Drives the Chrome or Edge that is already on this computer, over its own debugging protocol and Node's WebSocket. Nothing has to be installed.
   Nothing here waits for a fixed time: every step waits until the page is in the state it needs, and says what was missing when that takes too long. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { clearAfter, discard, guard, ownerless, pin } from '../../server/platform.js';
import { spawn } from 'node:child_process';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin', LONG = 20000, pause = ms => new Promise(r => setTimeout(r, ms));
export function findBrowser() {
  const at = WIN ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap(d => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')])
    : MAC ? ['Google Chrome', 'Microsoft Edge', 'Chromium'].map(n => `/Applications/${n}.app/Contents/MacOS/${n}`)
      : ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'chromium', 'chromium-browser'].flatMap(n => (process.env.PATH || '').split(':').map(d => path.join(d, n)));
  const f = [process.env.BROWSER_PROGRAM, ...at].find(f => f && fs.existsSync(f)); if (!f) throw new Error('No Chrome or Edge was found. Set BROWSER_PROGRAM to the program of one.'); return f;
}
/* asks again and again until there is an answer */
export async function until(what, look, ms = LONG) { const end = Date.now() + ms; let last; for (;;) { try { const r = await look(); if (r) return r; } catch (e) { last = e; } if (Date.now() > end) throw new Error(`Waited ${ms / 1000} s for: ${what}${last ? ` (${last.message})` : ''}`); await pause(40); } }

/* A browser that is steered over a port lives on for days when a run is cut off, because nobody tells it that the run is over. With the two pipes as well it ends by itself as soon as they close, on Windows too; the guard is for one that hangs. */
export function startBrowser(program, home, args) { const c = guard(spawn(program, ['--remote-debugging-pipe', '--remote-debugging-port=0', `--user-data-dir=${home}`, ...args], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true }), false, 3); for (const s of c.stdio.slice(3)) s?.on('error', () => {}); c.stdio[4]?.resume(); return c; }
export async function openBrowser(program = findBrowser()) {
  /* its history, cookies and cache go with it, always. What a killed run could not delete goes at the next one. */
  const temp = fs.realpathSync(os.tmpdir()); for (const d of ownerless(temp, 'botmates-browser')) discard(pin(d)); const home = fs.mkdtempSync(path.join(temp, `botmates-browser-${process.pid}-`)), held = pin(home), cleared = clearAfter(home); let b;
  const end = async () => { if (b?.child?.exitCode === null && b.child.signalCode === null) { const gone = new Promise(r => b.child.once('exit', r)); b.child.kill('SIGKILL'); await Promise.race([gone, pause(3000)]); }
    /* the browser is gone, but a small program it started can hold its pipes a while longer, and with them the whole test file */
    for (const s of b?.child?.stdio || []) s?.destroy();
    /* for a moment such a program can also still write, and then the folder is there again or cannot be moved. The name is ours alone: it holds our number */
    let gone = discard(held); for (let i = 0; i < 20 && fs.existsSync(home); i++) { await pause(250); gone = discard(pin(home)); } if (gone) cleared(); };
  try {
  const begin = async more => {
    const child = startBrowser(program, home, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--use-mock-keychain', '--password-store=basic', '--mute-audio', '--force-device-scale-factor=1', ...more, 'about:blank']); b = { child };
    let said = ''; child.stderr.on('data', d => { said = (said + d).slice(-1500); }); child.on('error', e => { said += e.message; child.failed = true; });
    const note = path.join(home, 'DevToolsActivePort'), at = await until('the browser to start', () => { if (child.failed || child.exitCode !== null) return 'gone'; const [port, way] = fs.readFileSync(note, 'utf8').split('\n'); return way && `ws://127.0.0.1:${port}${way.trim()}`; }, 60000);
    return at === 'gone' ? { said } : { child, at };
  };
  /* some Linux computers do not let a browser build its own sandbox; it only ever opens the page of this office */
  b = await begin([]); if (!b.child && process.platform === 'linux') b = await begin(['--no-sandbox']); if (!b.child) throw new Error(`${program} did not start. ${b.said}`);
  const socket = new WebSocket(b.at), waiting = new Map(), ears = new Set(); let n = 0; await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('The browser did not let us in.')); });
  socket.onmessage = e => { const m = JSON.parse(e.data), w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w.no(new Error(`${w.method}: ${m.error.message}`)) : w.ok(m.result); } else for (const f of ears) f(m); };
  socket.onclose = () => { for (const w of waiting.values()) w.no(new Error('The browser is gone.')); waiting.clear(); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++n, { ok, no, method }); socket.send(JSON.stringify({ id: n, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = new Page((m, p) => send(m, p, sessionId)); ears.add(m => { if (m.sessionId === sessionId) page.heard(m); }); await page.begin();
  const version = (await send('Browser.getVersion')).product;
  return { page, version, pid: b.child.pid, home, async close() { const gone = new Promise(r => b.child.once('exit', r)); if (b.child.exitCode === null && b.child.signalCode === null) { send('Browser.close').catch(() => {}); await Promise.race([gone, pause(5000)]); } socket.close(); await end(); } };
  } catch (e) { await end(); throw e; }
}

/* Runs in the page: the first thing you can see that fits, by selector and by the words in it */
const FIND = `(sel, words) => [...document.querySelectorAll(sel)].find(n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && n.checkVisibility({ visibilityProperty: true }) && (words == null || (n.innerText || n.getAttribute('aria-label') || '').includes(words)); })`;
/* the page rests: it is drawn, the letters are there, and nothing moves that will come to an end. Loops, such as a bot that breathes, go on.
   Two things would only cost time. The line that shows how long a message stays is not waited for, so a message is looked at while it is there. A friend that waves or points, and confetti, are set to the end of it: the picture is the same. */
const STILL = `(() => { if (document.readyState !== 'complete' || document.fonts.status !== 'loaded' || document.querySelector('.bones')) return false; let moves = false; for (const a of document.getAnimations()) { if (a.playState !== 'running' || a.timeline !== document.timeline || a.effect?.getComputedTiming().endTime === Infinity || a.animationName === 'runsout') continue; const n = a.effect?.target; if (n?.closest('.burst') || a.animationName && n?.closest('.seal')) a.finish(); else moves = true; } return !moves; })()`;

class Page {
  constructor(send) { this.send = send; this.wrong = []; this.asked = new Map(); this.wide = 1280; this.presses = []; }
  async begin() { for (const d of ['Page', 'Runtime', 'Log', 'Network']) await this.send(`${d}.enable`); await this.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.botmatesMet = []; addEventListener('click', e => window.botmatesMet.push((window.botmatesHit = e.target) && e.target.tagName + ' ' + String(e.target.innerText || e.target.value || e.target.className).slice(0, 40)), true);` }); await this.size(1280, 800); await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: process.env.BROWSER_CALM ? 'reduce' : 'no-preference' }] }); if (process.env.BROWSER_SLOW) await this.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.BROWSER_SLOW) }); }
  /* everything a user would never see but we must know: errors of the page, and requests that went wrong */
  heard({ method, params: p }) {
    if (method === 'Runtime.exceptionThrown') this.wrong.push(`Page error: ${p.exceptionDetails.exception?.description || p.exceptionDetails.text}`);
    else if (method === 'Runtime.consoleAPICalled' && p.type === 'error') this.wrong.push(`Console: ${p.args.map(a => a.value ?? a.description).join(' ')}`);
    else if (method === 'Log.entryAdded' && p.entry.level === 'error') this.wrong.push(`Browser: ${p.entry.text} ${p.entry.url || ''}`);
    else if (method === 'Network.requestWillBeSent') this.asked.set(p.requestId, `${p.request.method} ${p.request.url.replace(/([?&](v|key)=|#)[0-9a-f.]+/g, '$1…')}`);
    else if (method === 'Network.responseReceived' && p.response.status >= 400) this.wrong.push(`Answer ${p.response.status}: ${this.asked.get(p.requestId)}`);
    else if (method === 'Network.loadingFailed' && !p.canceled) this.wrong.push(`Request failed: ${this.asked.get(p.requestId)}, ${p.errorText}`);
  }
  async run(code) { const r = await this.send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
  until(what, code, ms) { return until(what, () => this.run(code), ms); }
  still() { return this.until('the page to rest', STILL); }
  /* what was just changed is on the screen, and what moves because of it has begun */
  drawn() { return this.run('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))'); }
  async open(url) { await this.send('Page.navigate', { url }); await this.until('the page to open', `document.readyState === 'complete' && !!document.querySelector('#rail') && !document.querySelector('#boot')`); await this.still(); }
  async reload() { await this.run('window.before = true'); await this.send('Page.reload'); await this.until('the page to load again', `!window.before && document.readyState === 'complete' && !!document.querySelector('#rail') && !document.querySelector('#boot')`); await this.still(); }
  async size(width, height, phone = false) { this.wide = width; await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: Number(process.env.BROWSER_SCALE) || 1, mobile: phone }); }
  sees(sel, words) { return this.run(`!!(${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(words)})`); }
  wait(sel, words, ms) { return this.until(`"${words ?? ''}" in ${sel}`, `!!(${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(words)})`, ms); }
  gone(sel, words) { return this.until(`${sel} "${words ?? ''}" to go`, `!(${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(words)})`); }
  text(sel) { return this.run(`(${FIND})(${JSON.stringify(sel)})?.innerText || ''`); }
  /* A question that has just appeared cannot be answered in its first half second (web/keys.js), so it is read first, as a person does.
     Without movements on the page nothing else would take that long. */
  /* a real press with the mouse, in the middle of the thing, once it stands still and nothing lies over it */
  async click(sel, words, again = 2) {
    const at = await this.until(`"${words ?? ''}" in ${sel} to press`, `(async () => { const n = (${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(words)}); if (!n || n.disabled) return null; const ask = n.closest('.slip')?.dataset.row; if (ask) { const seen = window.botmatesSeen ||= {}; seen[ask] ||= performance.now(); if (performance.now() - seen[ask] < 600) return null; } for (let b = n; b; b = b.parentElement) if (b.getAnimations().some(a => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity)) return null;   /* a slow computer may show the same place twice while a window still opens */ n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const was = n.getBoundingClientRect(); await new Promise(r => setTimeout(r, 50)); const r = n.getBoundingClientRect(); if (was.x !== r.x || was.y !== r.y || !r.width) return null; const x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y); return top && (n.contains(top) || top.contains(n) && getComputedStyle(n).display === 'contents' || top.closest('label')?.contains(n)) ? (window.botmatesAim = n, window.botmatesHit = null, { x, y }) : null; })()`);
    const mouse = (type, more) => this.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1, ...more }); await mouse('mouseMoved', { button: 'none' }); await mouse('mousePressed'); await mouse('mouseReleased');
    /* what the press really met, for the words after a failure */
    this.presses.push(`${words ?? sel} at ${Math.round(at.x)},${Math.round(at.y)} met ${await this.run('window.botmatesMet?.splice(0).join(" then ") || "nothing"').catch(() => '?')}`); if (this.presses.length > 4) this.presses.shift();
    /* On a busy computer the page can move between the look and the press. When the press met nothing that can be pressed, and the thing is still there, it is pressed again, as a person would. */
    if (again && await this.run(`(() => { const n = window.botmatesAim, hit = window.botmatesHit; return !!n && !!hit && n.isConnected && hit.isConnected && !n.contains(hit) && !hit.closest('button,a,input,select,textarea,label,summary,[role=button]') && !(hit.contains(n) && getComputedStyle(n).display === 'contents'); })()`).catch(() => false)) { console.log(`   pressed again: ${words ?? sel}`); await this.click(sel, words, again - 1); }
  }
  /* takes one thing by the hand and lets it go over another, in one quick move as an impatient person does */
  async drag(from, to) { const at = async sel => this.run(`(n => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })(document.querySelector(${JSON.stringify(sel)}))`), a = await at(from), b = await at(to), mouse = (type, p, more) => this.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: 1, clickCount: 1, ...more }); await mouse('mouseMoved', a, { button: 'none', buttons: 0 }); await mouse('mousePressed', a); await mouse('mouseMoved', b); await mouse('mouseReleased', b, { buttons: 0 }); }
  /* writes into a field as a person does, in place of what stands there */
  async write(sel, words) { await this.click(sel); await this.run(`(${FIND})(${JSON.stringify(sel)}).select()`); await this.send('Input.insertText', { text: words }); }
  async choose(sel, value) { await this.wait(sel); await this.run(`{ const n = (${FIND})(${JSON.stringify(sel)}); n.value = ${JSON.stringify(value)}; n.dispatchEvent(new Event('change', { bubbles: true })); }`); }
  async key(key, code = key, number = 0) { for (const type of ['rawKeyDown', 'keyUp']) await this.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: number }); }
  async picture(file) { await this.still(); const { data } = await this.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(data, 'base64')); }

  /* What does not fit: the page moves sideways, or words of a button, a list or a field are cut off. Names and titles that people wrote may end in dots. */
  fits() { return this.run(`(() => {
    const out = [], wide = document.documentElement.scrollWidth - innerWidth; if (wide > 0) out.push('the page is ' + wide + ' px too wide');
    const open = document.querySelector('dialog[open]'); if (open && Math.abs(open.getBoundingClientRect().width - open.offsetWidth * (document.body.currentCSSZoom || 1)) > 2) out.push('the window has the wrong size: ' + Math.round(open.getBoundingClientRect().width) + ' px, not ' + open.offsetWidth);
    for (const b of (open || document).querySelectorAll('button, a.main, a.quiet, summary, .seg button')) {
      const r = b.getBoundingClientRect(); if (!r.width || !r.height || !b.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || b.closest('[inert]')) continue;
      const name = (b.innerText || b.ariaLabel || b.title || b.className).trim().replace(/\\s+/g, ' ').slice(0, 60); if (!b.innerText?.trim() && !b.ariaLabel && !b.title && !b.closest('[aria-hidden]') && b.tabIndex >= 0) out.push('a button without a name: ' + b.outerHTML.slice(0, 80));
      let slides = false; for (let p = b.parentElement; p; p = p.parentElement) if (p.scrollWidth > p.clientWidth && ['auto', 'scroll'].includes(getComputedStyle(p).overflowX)) slides = true;
      if (!slides && (r.right > innerWidth + 1 || r.left < -1)) out.push('outside the window: ' + name);
      const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); for (let t; t = walk.nextNode();) {
        if (!t.data.trim() || t.parentElement.closest('.sr')) continue; const range = document.createRange(); range.selectNodeContents(t); const w = range.getBoundingClientRect(); if (!w.width || !t.parentElement.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
        for (let p = t.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p), q = p.getBoundingClientRect(), clips = s.overflowX !== 'visible' || p === b;
          if (clips && q.width > 2 && w.right > q.right + 1.5 && !p.dir && !t.parentElement.closest('[dir=auto], bdi, code')) out.push('cut off in "' + name + '": ' + t.data.trim().slice(0, 50));
          if (p === b) break; } } }
    /* the chosen line of a list, and the hint in an empty field */
    const pen = document.createElement('canvas').getContext('2d'); for (const n of (open || document).querySelectorAll('select, input[placeholder]')) {
      const words = n.tagName === 'SELECT' ? n.selectedOptions[0]?.text : !n.value && n.placeholder; if (!words || !n.checkVisibility({ visibilityProperty: true }) || n.closest('[inert]')) continue;
      const s = getComputedStyle(n), room = n.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (n.tagName === 'SELECT' && s.appearance !== 'none' ? 18 : 0); pen.font = s.font; const over = Math.round(pen.measureText(words).width - room); if (over > 2) out.push('cut off by ' + over + ' px in a ' + (n.tagName === 'SELECT' ? 'list' : 'field') + ': ' + words); }
    return [...new Set(out)]; })()`); }
}
