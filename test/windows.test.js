/* The Windows app is a small program around the browser engine of Windows. It is built and opened on Windows by .github/workflows/release.yml; here is what can be checked everywhere. */
import './tidy.mjs';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { once } from 'node:events';
import { placeOf, hindrance } from '../server/updater.js'; import { HELPER_WIN } from '../server/swap.js';
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), app = read('windows/BotMates.cs');

test('an update replaces the whole app, also when its server runs in a Node of its own', () => {
  const at = { root: 'C:\\Apps\\BotMates\\resources\\app', platform: 'win32', arch: 'x64', env: { BOTMATES_PACKED: '1' } }, exe = 'C:\\Apps\\BotMates\\BotMates.exe';
  const place = placeOf({ ...at, exec: 'C:\\Apps\\BotMates\\resources\\node.exe' }); assert.deepEqual(place, { kind: 'windows', app: exe, file: 'BotMates-windows-x64.exe' }); assert.equal(placeOf({ ...at, exec: exe }).app, exe);
  assert.equal(hindrance(place, 0, { there: f => f === 'C:\\Apps\\BotMates\\Uninstall BotMates.exe' }), '');
  assert.ok(HELPER_WIN.includes("$node = Join-Path (Split-Path $exe) 'resources\\node.exe'") && HELPER_WIN.includes('$_.Path -eq $exe -or $_.Path -eq $node'));
});
test('the server ends when the app around it is gone, also while it still gets ready', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-win-')), kit = path.join(dir, 'kit');
  const p = spawn(process.execPath, [new URL('../server/boot.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, BOTMATES_DATA: path.join(dir, 'data'), BOTMATES_KIT: kit, BOTMATES_ENDS_WITH_INPUT: '1', PORT: '0' }, stdio: ['pipe', 'ignore', 'ignore'] }), ended = once(p, 'exit');
  p.stdin.end(); const late = setTimeout(() => p.kill('SIGKILL'), 20000), [, signal] = await ended; clearTimeout(late); assert.notEqual(signal, 'SIGKILL'); fs.rmSync(dir, { recursive: true, force: true });
});
test('only a page of BotMates is heard, and it can do nothing but send messages', () => {
  assert.match(app, /WebMessageReceived \+= \(o, e\) => \{ if \(!Ours\(e\.Source\)\) return;/); assert.match(app, /AreHostObjectsAllowed = false/); assert.match(app, /AreDevToolsEnabled = false/); assert.match(app, /PermissionRequested \+= .*State = CoreWebView2PermissionState\.Deny/); assert.match(app, /new\[\] \{ "https", "http", "mailto" \}/); assert.ok(!/AddHostObjectToScript/.test(app));
  assert.match(app, /SetCurrentProcessExplicitAppUserModelID\("io\.github\.codewithowais\.botmates"\)/); assert.ok(app.includes('botmates-hello:{Port}:{nonce}'));
  /* every address with the key in it follows a proof of the server */
  const at = [...app.matchAll(/\?key=\{Key\(\)\}/g)].map(m => m.index); assert.equal(at.length, 3); for (const i of at) assert.match(app.slice(Math.max(0, i - 420), i), /await Running\(\)/);
});
