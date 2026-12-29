/* Updates a real app on this system, from beginning to end. A throwaway copy of the finished app gets an older version number and, in its own code, a stand-in for GitHub on this computer; everything after that is what the owner's app does.
   node .github/try-update.mjs [folder with the finished files] [work folder]. On a Mac it also tries a new version that does not start. */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';

const MAC = process.platform === 'darwin', WIN = process.platform === 'win32', CI = !!process.env.CI, dist = path.resolve(process.argv[2] || (MAC ? 'dist' : 'desktop/dist')), base = path.resolve(process.argv[3] || path.join(os.tmpdir(), 'botmates-try')), real = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
const PORT = process.env.TRY_PORT || '4921', GITHUB = Number(PORT) - 1, wait = ms => new Promise(r => setTimeout(r, ms)), run = (f, ...a) => execFileSync(f, a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString(), ok = (t, v) => { console.log(v ? 'PASS' : 'FAIL', t); if (!v) { loud(t); process.exitCode = 1; } };
/* the log of a run needs a sign-in, a note on its page does not */
function loud(t) { if (CI) console.log(`::warning title=update ${process.platform} ${process.arch}::${String(t).replace(/\?key=\w+/g, '').replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A').slice(0, 3500)}`); }
const file = fs.readdirSync(dist).map(f => path.join(dist, f)).find(f => MAC ? f.endsWith('.dmg') : WIN ? /BotMates-windows-.*\.exe$/.test(f) : f.endsWith('.AppImage')); if (!file) throw new Error(`nothing to try in ${dist}`);
const older = dir => { const p = path.join(dir, 'package.json'), j = JSON.parse(fs.readFileSync(p)); fs.writeFileSync(p, JSON.stringify({ ...j, version: '0.0.1' })); const u = path.join(dir, 'server/updater.js'), t = fs.readFileSync(u, 'utf8'), n = t.replace('swap = startSwap,', `swap = startSwap, __: _ = look = (u, o) => fetch('http://127.0.0.1:${GITHUB}/?u=' + encodeURIComponent(u), o),`); if (n === t) throw new Error('updater.js looks different now'); fs.writeFileSync(u, n); };
const versionIn = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'))).version; } catch { return ''; } };

/* the small file without Node, see server/updater.js */
const little = fs.readdirSync(dist).map(f => path.join(dist, f)).find(f => /BotMates-update-/.test(path.basename(f))); if ((MAC || WIN) && !little) throw new Error('the small file for updates is missing');
let serving, small = null, given = [], seen = ''; const github = http.createServer((q, r) => {
  const u = new URL(new URL(q.url, 'http://x').searchParams.get('u')), name = u.pathname.split('/').pop(), send = (s, h, b) => { r.writeHead(s, h); r.end(b); };
  if (u.hostname === 'api.github.com') return send(200, {}, JSON.stringify({ tag_name: `v${real}`, body: '- **Better:** something new', assets: [{ name: path.basename(file), size: serving.length }, ...(small ? [{ name: path.basename(little), size: small.length }] : [])] }));
  if (u.hostname === 'github.com') return send(302, { location: `https://release-assets.githubusercontent.com/x/${name}` });
  given.push(name); const line = (d, f) => `${createHash('sha256').update(d).digest('hex')}  ${path.basename(f)}\n`; send(200, {}, name === 'SHA256SUMS.txt' ? line(serving, file) + (small ? line(small, little) : '') : small && name === path.basename(little) ? small : serving);
}); await new Promise(r => github.listen(GITHUB, '127.0.0.1', r));

/* a new version whose server ends at once */
function broken(work) {
  const d = path.join(work, 'disk'), a = path.join(d, 'BotMates.app'), out = path.join(work, 'broken.dmg'); fs.mkdirSync(d); run('/usr/bin/ditto', path.join(dist, 'BotMates.app'), a); fs.writeFileSync(path.join(a, 'Contents/Resources/app/server/index.js'), 'throw new Error("does not start");');
  run('/usr/bin/codesign', '--force', '--sign', '-', '--identifier', 'io.github.codewithowais.botmates', a); for (let n = 1; ; n++) try { run('/usr/bin/hdiutil', 'create', '-volname', 'BotMates', '-srcfolder', d, '-fs', 'HFS+', '-format', 'ULFO', '-ov', out); break; } catch (e) { if (n > 5) throw e; execFileSync('/bin/sleep', [String(n * 2)]); } fs.rmSync(d, { recursive: true }); return out;
}
async function round(name, bad, from = file, few = null) {
  const work = path.join(base, name), data = path.join(work, 'data'); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true }); let app, inside, start;
  if (MAC) { app = path.join(work, 'my apps', 'BotMates.app'); fs.mkdirSync(path.dirname(app)); run('/usr/bin/ditto', path.join(dist, 'BotMates.app'), app); inside = path.join(app, 'Contents/Resources/app'); start = [path.join(app, 'Contents/MacOS/BotMates')]; }
  else if (WIN) { run(from, '/S'); app = path.join(process.env.LOCALAPPDATA, 'Programs', 'botmates-desktop', 'BotMates.exe'); if (!fs.existsSync(app)) app = path.join(process.env.LOCALAPPDATA, 'Programs', 'BotMates', 'BotMates.exe'); inside = path.join(path.dirname(app), 'resources', 'app'); start = [app]; }
  else {
    /* an AppImage cannot be changed, so the old one is unpacked and a small script stands in for it */
    fs.chmodSync(file, 0o755); execFileSync(file, ['--appimage-extract'], { cwd: work, stdio: 'ignore' }); app = path.join(work, 'BotMates.AppImage'); const dir = path.join(work, 'squashfs-root'); inside = path.join(dir, 'resources/app');
    fs.writeFileSync(app, `#!/bin/sh\nAPPIMAGE='${app}' APPDIR='${dir}' exec '${dir}/AppRun' "$@"\n`, { mode: 0o755 }); start = [app, '--no-sandbox'];
  }
  older(inside); serving = fs.readFileSync(bad ? broken(work) : file); small = few; given = [];
  const env = { ...process.env, PORT, BOTMATES_DATA: data, BOTMATES_HIDDEN: '1', APPIMAGE_EXTRACT_AND_RUN: '1', ...(MAC && !CI ? { BOTMATES_TEST: '1002' } : {}) }; delete env.ELECTRON_RUN_AS_NODE; const old = spawn(start[0], start.slice(1), { env, stdio: ['ignore', 'pipe', 'pipe'] }); for (const o of [old.stdout, old.stderr]) o.on('data', d => { seen += d; }); old.on('error', e => { seen += e.message; }); const was = MAC && fs.statSync(app).ino;
  let ended = false; old.on('exit', () => { ended = true; }); const gone = () => ended;
  const key = () => { try { return fs.readFileSync(path.join(data, 'key'), 'utf8').trim(); } catch { return ''; } }, ask = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method: m, headers: { 'x-botmates-key': key(), 'x-botmates': '1', origin: `http://127.0.0.1:${PORT}`, 'content-type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
  const until = async (what, f, s = 180) => { for (let i = 0; i < s * 4; i++) { try { const v = await f(); if (v) return v; } catch { /* not yet */ } await wait(250); } let log = ''; try { log = fs.readFileSync(path.join(data, 'updates/log.txt'), 'utf8'); } catch {} throw new Error(`${name}: ${what} did not happen. The first BotMates ${gone() ? 'has' : 'has NOT'} ended. ${log.replace(/\?key=\w+/g, '')}`); };
  await until('the old app opens', async () => (await ask('GET', '/api/update')).version === '0.0.1'); await wait(4000);   /* the page connects */
  await ask('POST', '/api/update/check', {}); ok(`${name}: found the newer version`, (await ask('GET', '/api/update')).newest?.version === real);
  await ask('POST', '/api/update/get', {}); const r = await until('the download is ready', async () => { const u = await ask('GET', '/api/update'); return (u.state === 'ready' || u.problem) && u; }); ok(`${name}: downloaded and checked ${r.problem}`, r.state === 'ready');
  if (few) ok(`${name}: it took ${given.filter(n => n !== 'SHA256SUMS.txt').map(n => /update/.test(n) ? 'the small file' : 'the whole file').join(', then ')}, ${Math.round(few.length / 1e5) / 10} MB instead of ${Math.round(serving.length / 1e5) / 10}`, given.some(n => /update/.test(n)) && given.some(n => !/update|SUMS/.test(n)) === (name === 'wrong small file'));
  const t = Date.now(); let news = ''; await ask('POST', '/api/update/restart', {});
  const u = await until('BotMates opens again', async () => { const u = await ask('GET', '/api/update'); news ||= u.news?.notes || ''; /* the page shows it at once, and then it is over */ return ended && (bad ? u.failed : u.version === real) && u; }, 240); console.log(`     back after ${((Date.now() - t) / 1000).toFixed(1)} s`);
  if (bad) ok(`${name}: the old version came back and says so`, u.version === '0.0.1' && u.failed.version === real && versionIn(inside) === '0.0.1' && fs.statSync(app).ino === was);
  else {
    /* on a quick day the page has shown what is new, and said so, before this look came round */
    let shown = ''; try { shown = JSON.parse(fs.readFileSync(path.join(data, 'updates/state.json'), 'utf8')).shown; } catch { /* not written yet */ }
    ok(`${name}: the new version is open, with what is new`, news.includes('something new') || shown === real); if (MAC || WIN) ok(`${name}: it lies in the old place`, versionIn(inside) === real); if (MAC) run('/usr/bin/codesign', '--verify', '--deep', '--strict', app); if (!MAC && !WIN) ok(`${name}: the file is the new one`, fs.readFileSync(app).equals(serving)); }
  /* the old version goes only once the new one is open, and a slow computer needs a moment for that; in the end nothing may be there */
  const left = () => [...fs.readdirSync(path.dirname(app)).filter(f => f.startsWith('.BotMates-')), ...fs.readdirSync(path.join(data, 'updates')).filter(f => f.startsWith('get-'))]; await wait(2500); if (!WIN) { for (let i = 0; i < 60 && left().length; i++) await wait(500); ok(`${name}: nothing is left over ${left().join(' ')}`, !left().length); }
  console.log(fs.readFileSync(path.join(data, 'updates/log.txt'), 'utf8').replace(/\?key=\w+/g, '').trim().split('\n').slice(-12).map(l => `     ${l}`).join('\n'));
  /* only what runs from this folder is ended */
  if (WIN) try { run('taskkill', '/F', '/T', '/IM', 'BotMates.exe'); await wait(3000); } catch { /* ended */ }
  else for (let i = 0; i < 2; i++) { for (const l of run('/bin/ps', '-axo', 'pid=,args=').split('\n')) if (l.includes(MAC ? app : data) || (!MAC && CI && /BotMates|appimage_extracted|squashfs-root/.test(l) && !l.includes('try-update'))) try { process.kill(Number(l.trim().split(/\s+/)[0]), i ? 'SIGKILL' : 'SIGTERM'); } catch { /* ended */ } await wait(1500); }
}
try { if (process.env.TRY_FROM) { await round('from the version before', false, path.resolve(process.env.TRY_FROM)); const at = ['botmates-desktop', 'BotMates'].map(n => path.join(process.env.LOCALAPPDATA, 'Programs', n)).find(d => fs.existsSync(path.join(d, 'BotMates.exe'))); ok('the browser of the version before is gone', !fs.existsSync(path.join(at, 'resources.pak')) && fs.existsSync(path.join(at, 'resources', 'node.exe'))); }
  await round('update', false); if (little) await round('small', false, file, fs.readFileSync(little)); if (MAC) { await round('wrong small file', false, file, Buffer.from('not an archive')); await round('broken', true); } } catch (e) { console.log('FAIL', e.message); loud(`${e.message}\n${seen.slice(-2000)}`); process.exitCode = 1; } process.exit();
