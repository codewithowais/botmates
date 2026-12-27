/* BotMates for Windows and Linux: a window for the page, and the server started with it. The Mac has its own app in native/. */
const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, nativeTheme, screen, session, shell } = require('electron');
const { fork } = require('node:child_process'), { createHmac, randomBytes } = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const folder = process.env.BOTMATES_FOLDER || (app.isPackaged ? path.join(process.resourcesPath, 'app') : path.join(__dirname, 'bundle')), data = process.env.BOTMATES_DATA || path.join(os.homedir(), '.botmates', 'data');
const port = process.env.PORT || '4757', home = `http://127.0.0.1:${port}`, WIN = process.platform === 'win32', SMOKE = process.env.BOTMATES_SMOKE, HIDDEN = !!process.env.BOTMATES_HIDDEN;
const pause = ms => new Promise(r => setTimeout(r, ms)), key = () => { try { return fs.readFileSync(path.join(data, 'key'), 'utf8').trim(); } catch { return ''; } };
/* started or built from source: its own name and window settings (desktop/dev.mjs). The data folder and the port are the same as in a downloaded BotMates. */
const DEV = !app.isPackaged || app.getName() === 'BotMates Dev', NAME = DEV ? 'BotMates Dev' : 'BotMates';
app.setName(NAME); if (WIN) app.setAppUserModelId(DEV ? 'local.botmates.dev' : 'io.github.codewithowais.botmates');
/* only X11 lets an app place its own small windows at the edge of the screen; on Wayland that runs through XWayland */
if (process.platform === 'linux' && process.env.DISPLAY) app.commandLine.appendSwitch('ozone-platform', 'x11');
if (SMOKE || HIDDEN) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-shell-')));
if (!app.requestSingleInstanceLock()) app.quit(); else app.whenReady().then(start);
app.on('second-instance', () => show()); app.on('window-all-closed', () => {}); app.on('activate', () => show());

let win, tray, server, last = '', ready = false, leaving = false, told = false; const sides = new Map(); let want = {};
const run = (w, name, value) => { if (w && !w.isDestroyed()) w.webContents.executeJavaScript(`window.${name}&&window.${name}(${JSON.stringify(value)});0`).catch(() => {}); };
const outside = u => { try { if (['https:', 'http:', 'mailto:'].includes(new URL(u).protocol)) shell.openExternal(u); } catch {} };
const ours = u => { try { return new URL(u).origin === home; } catch { return false; } };
/* every window shows only BotMates; links open in the normal browser */
function guard(w) {
  w.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  w.webContents.on('will-attach-webview', e => e.preventDefault()); w.webContents.on('render-process-gone', () => { if (!leaving) w.webContents.reload(); });
}
const inside = extra => ({ contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, preload: path.join(__dirname, 'preload.js'), ...extra });

/* ---------- the server ---------- */
/* Another program could sit on this port. The server first proves that it knows the key; only then it gets it. */
async function running() {
  const k = key(), nonce = randomBytes(32).toString('hex'); if (!k) return false;
  try { return (await (await fetch(`${home}/api/hello?nonce=${nonce}`, { signal: AbortSignal.timeout(4000) })).json()).proof === createHmac('sha256', k).update(`botmates-hello:${port}:${nonce}`).digest('hex'); } catch { return false; }
}
function serve() {
  last = ''; let log = ''; const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', BOTMATES_PACKED: '1', ...(DEV ? { BOTMATES_DEV: '1' } : {}), BOTMATES_DATA: data, PORT: port, ...(app.commandLine.hasSwitch('no-sandbox') ? { BOTMATES_NO_SANDBOX: '1' } : {}) };
  const p = server = fork(path.join(folder, 'server', 'boot.js'), [], { cwd: folder, env, execPath: process.execPath, silent: true, windowsHide: true });
  const hear = d => { log = (log + d).slice(-20000); for (const l of String(d).split('\n')) { const m = /^botmates-(step|problem): (.*)/.exec(l); if (!m) continue; if (m[1] === 'problem') last = m[2]; else if (!ready) run(win, 'step', m[2]); } if (SMOKE) process.stdout.write(d); };
  p.stdout.on('data', hear); p.stderr.on('data', hear); p.on('error', e => { last = e.message; }); p.on('exit', code => { if (server === p) server = null; if (code === 75 && !leaving) { leaving = true; return void leave(true); } if (code && !last) last = log.replace(/\?key=\w+/g, '').trim().split('\n').slice(-4).join('\n'); });
}
async function open() {
  if (!await running()) { serve(); while (server && !await running()) await pause(120); }
  if (!await running()) { if (SMOKE) { console.error(last); return app.exit(1); } dialog.showErrorBox('BotMates cannot open', last || `Another program may be using port ${port}.`); leaving = true; return app.quit(); }
  ready = true; await win.loadURL(`${home}/?key=${key()}`); if (SMOKE) smoke().catch(e => { console.error(e); app.exit(1); });
}
/* the key goes only to a server that has just proved it knows it */
const ask = async () => { if (!await running()) return null; try { return await (await fetch(`${home}/api/state`, { headers: { 'x-botmates-key': key() }, signal: AbortSignal.timeout(4000) })).json(); } catch { return null; } };

/* ---------- the window ---------- */
const kept = () => path.join(app.getPath('userData'), 'window.json');
function start() {
  let at = {}; try { at = JSON.parse(fs.readFileSync(kept(), 'utf8')); } catch {}
  if (at.x !== undefined && !screen.getAllDisplays().some(({ workArea: a }) => at.x < a.x + a.width - 80 && at.x + at.width > a.x + 80 && at.y >= a.y - 10 && at.y < a.y + a.height - 80)) at = {};
  const icon = path.join(__dirname, 'icon.png'); if (HIDDEN) app.dock?.hide();
  win = new BrowserWindow({ width: 1360, height: 880, ...at, minWidth: 420, minHeight: 520, show: !HIDDEN, title: NAME, icon, backgroundColor: nativeTheme.shouldUseDarkColors ? '#17171a' : '#f6f6f8', autoHideMenuBar: true, webPreferences: inside() }); guard(win);
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} BotMatesFiles BotMatesDock`);
  /* agents work on when the window is closed; the sign beside the clock brings it back */
  win.on('close', e => { if (!win.isMaximized() && !win.isMinimized()) try { fs.writeFileSync(kept(), JSON.stringify(win.getBounds())); } catch {} if (leaving) return; e.preventDefault(); win.hide(); if (!told) { told = true; note('BotMates stays open', 'Your agents work on. Open BotMates again to see it, or quit it from the menu beside the clock.'); } });
  win.on('page-title-updated', e => e.preventDefault()); win.on('move', () => sides.get('edge') && place('edge')); screen.on('display-metrics-changed', () => { for (const k of sides.keys()) place(k); });
  session.defaultSession.setPermissionRequestHandler((w, what, done, d) => done(ours(d.requestingUrl) && what === 'clipboard-sanitized-write'));
  menu(); if (!SMOKE && !HIDDEN) try { tray = new Tray(nativeImage.createFromPath(icon).resize({ width: WIN ? 16 : 22, quality: 'best' })); tray.setToolTip(NAME); tray.on('click', () => show()); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open BotMates', click: () => show() }, { label: 'New task', click: () => { show(); go({ do: 'task' }); } }, { type: 'separator' }, { label: 'Quit BotMates', click: () => leave() }])); } catch {}
  win.loadFile(path.join(folder, 'native', 'loading.html')).then(open);
}
function show() { if (!win || HIDDEN) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
const go = to => { if (to && Object.keys(to).length) run(win, 'botmatesOpen', to); };
function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ label: 'Settings', click: () => { show(); go({ page: 'settings' }); } }, { type: 'separator' }, { label: 'Quit BotMates', accelerator: 'CmdOrCtrl+Q', click: () => leave() }] }, { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] }]));
}
async function leave(update) {
  const s = !update && server && await ask(), busy = s?.projects?.some(p => p.tasks?.some(t => ['working', 'waiting', 'copying'].includes(t.state)) || p.agents?.some(a => (a.chat?.status || 'idle') !== 'idle'));
  if (busy) { const { response } = await dialog.showMessageBox({ type: 'question', message: 'Agents are still working', detail: 'Keep working lets them finish without the window. If you stop them, you can continue each task later.', buttons: ['Keep working', 'Stop and quit', 'Cancel'], cancelId: 2, noLink: true }); if (response === 0) return win.hide(); if (response === 2) return; }
  leaving = true; const p = server; if (p?.connected) { p.send('quit'); await Promise.race([new Promise(r => p.once('exit', r)), pause(3000)]); } p?.kill(); await end();
}
/* Electron's own way out can hang for ever after its windows are gone, and then no timer of ours runs any more. Nobody works and the server has ended, so the page's own storage is written and this process ends at once; its helpers end with it. */
async function end() {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.hide(); tray?.destroy(); try { session.defaultSession.flushStorageData(); await Promise.race([session.defaultSession.cookies.flushStore(), pause(500)]); } catch {}
  await pause(300); process.kill(process.pid, 'SIGKILL');
}
app.on('before-quit', e => { if (!leaving && server) { e.preventDefault(); leave(); } });

/* ---------- messages from the page ---------- */
function note(title, body, to) { if (HIDDEN || !Notification.isSupported()) return; const n = new Notification({ title: String(title).slice(0, 200), body: String(body || '').slice(0, 500), icon: path.join(__dirname, 'icon.png') }); n.on('click', () => { show(); go(to); }); n.show(); }
ipcMain.on('botmates', (e, m) => {
  if (!m || typeof m !== 'object' || e.senderFrame !== e.sender.mainFrame || !ours(e.senderFrame.url)) return;
  const side = [...sides].find(([, s]) => s.win.webContents === e.sender);
  if (side) { const [kind, s] = side, n = (v, a, b) => Math.round(Math.min(Math.max(Number(v) || 60, a), b)); if (m.show) { show(); go(m.show); } if (m.panel) { s.size = [n(m.panel.width, 20, 460), n(m.panel.height, 20, 700)]; s.empty = !!m.panel.empty; place(kind); } return; }
  if (e.sender !== win.webContents) return;
  /* an update: the server has checked that nobody works. It ends with 75 as well, because this page may sleep while the window is closed. */
  if (m.leave && !leaving) { leaving = true; return void leave(true); }
  if (m.dock) return dock(m.dock);
  /* the title bar and the menus in the theme chosen on the page */
  if (typeof m.theme === 'string') { nativeTheme.themeSource = ['light', 'dark'].includes(m.theme) ? m.theme : 'system'; return; }
  if (typeof m.waiting === 'number') { app.setBadgeCount(m.waiting); tray?.setToolTip(m.waiting ? `${NAME}: ${m.waiting} waiting for you` : NAME); }
  /* the server went away */
  if (m.lost) return void running().then(ok => { if (!ok && !server && !leaving) serve(); });
  if (m.notify === 'settings') return void (WIN && shell.openExternal('ms-settings:notifications'));
  if (m.notify) { const ok = Notification.isSupported(); if (m.notify === 'test') note('BotMates', 'Notifications work.'); return run(win, 'botmatesMac', { notify: ok ? 'allowed' : 'denied', sent: ok && m.notify === 'test' }); }
  if (m.title && !win.isFocused()) { win.flashFrame(true); win.once('focus', () => win.flashFrame(false)); note(m.title, m.text, m.open); }
});

/* ---------- the dock at the edge of the screen, and the island at its top ---------- */
function dock(d) {
  want = d;
  for (const [kind, on] of [['edge', d.on], ['island', d.island]]) {
    if (!on) { sides.get(kind)?.win.destroy(); sides.delete(kind); continue; } if (sides.has(kind)) { place(kind); continue; }
    const w = new BrowserWindow({ width: 60, height: 60, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, thickFrame: false, title: 'BotMates', webPreferences: inside({ backgroundThrottling: false }) });
    guard(w); w.webContents.setUserAgent(`${w.webContents.getUserAgent()} BotMatesDock`); sides.set(kind, { win: w, size: [60, 60], empty: true }); w.loadURL(`${home}/dock${kind === 'island' ? '?island' : ''}`).then(() => sides.has(kind) && place(kind)).catch(() => {});
  }
}
function place(kind) {
  const s = sides.get(kind), top = want.top !== false, [w, h0] = s.size; let b;
  /* without a notch the island would lie over the tabs of a browser, so here it only comes when somebody works or needs an answer */
  if (kind === 'island') { const a = screen.getPrimaryDisplay().workArea; run(s.win, 'botmatesPlace', { notch: 0, bar: 30, idle: true }); b = { x: Math.round(a.x + (a.width - w) / 2), y: a.y, width: w, height: h0 }; }
  else { const a = screen.getDisplayMatching(win.getBounds()).workArea, left = want.edge === 'left', h = Math.min(h0, a.height); run(s.win, 'botmatesPlace', { edge: left ? 'left' : 'right', idle: !!want.idle }); b = { x: left ? a.x : a.x + a.width - w, y: Math.round(a.y + (a.height - h) / 2), width: w, height: h }; }
  s.win.setAlwaysOnTop(top, 'floating'); s.win.setBounds(b); if (HIDDEN || s.empty) s.win.hide(); else if (!s.win.isVisible()) s.win.showInactive();
}

/* For the checks on GitHub: opens everything, takes pictures and ends. */
async function smoke() {
  await pause(6000); const save = (n, i) => fs.writeFileSync(path.join(SMOKE, `${n}.jpg`), (i.getSize().width > 820 ? i.resize({ width: 820, quality: 'best' }) : i).toJPEG(38)); save('window', await win.webContents.capturePage());
  const s = await ask(); if (!s?.projects) throw new Error('The page did not open.'); for (const [k, v] of sides) save(k, await v.win.webContents.capturePage());
  const shot = HIDDEN ? null : (await require('electron').desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1000, height: 700 } }).catch(() => []))[0]; if (shot) save('screen', shot.thumbnail);
  console.log(`smoke: open, ${sides.size} side windows, node ${process.versions.node}`); leaving = true; server?.send('quit'); await pause(1200); server?.kill(); app.exit(0);
}
