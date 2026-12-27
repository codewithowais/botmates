/* How the page speaks on each kind of computer. The computers are only acted here: another name for the platform, not a real Windows or Linux. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
let n = 0;
async function on(platform, { shell, agent = '' } = {}) {
  const classes = [], sent = [], put = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  put('navigator', { platform, userAgent: agent }); put('window', shell ? { botmatesShell: { send: m => sent.push(m) } } : {}); put('document', { documentElement: { classList: { add: c => classes.push(c) } } });
  return { ...await import(`../web/shell.js?${n++}`), classes, sent };
}

test('keys, folders and scroll bars are the ones of this computer', async () => {
  const mac = await on('MacIntel'), win = await on('Win32'), linux = await on('Linux x86_64');
  assert.deepEqual([mac.CMD, win.CMD, linux.CMD], ['\u2318', 'Ctrl+', 'Ctrl+']); assert.deepEqual([mac.SHOW, win.SHOW, linux.SHOW], ['Show in Finder', 'Show in Explorer', 'Open its folder']);
  assert.deepEqual([mac.FOLDER, win.FOLDER, linux.FOLDER], ['~/Projects/my-app', 'C:\\Projects\\my-app', '~/Projects/my-app']); assert.deepEqual([mac.classes, win.classes, linux.classes], [[], ['slim'], ['slim']]);
  /* the sign for Command stands only in the one place that knows the computer */
  for (const f of fs.readdirSync(new URL('../web/', import.meta.url)).filter(f => /\.(js|html)$/.test(f) && f !== 'shell.js')) assert.ok(!/[\u2318\u2325\u21e7]/.test(fs.readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8')), f);
});
test('a file is named and found with the paths of Windows too', async () => {
  const { nameOf, pathOf } = await on('Win32');
  assert.equal(nameOf('C:\\a b\\shots\\one.png'), 'one.png'); assert.equal(nameOf('shots/one.png'), 'one.png'); assert.equal(nameOf('one.png'), 'one.png');
  assert.equal(pathOf('file:///C:/a%20b/one.png'), 'C:/a b/one.png'); assert.equal(pathOf('file:///home/a/one.png'), '/home/a/one.png'); assert.equal(pathOf('shots/one.png'), 'shots/one.png'); assert.throws(() => pathOf('%E0%A4%A'));
});
test('only the app for Windows and Linux is told the theme for its title bar', async () => {
  const app = await on('Win32', { shell: true }), page = await on('Win32'); app.themed('dark'); page.themed('dark'); assert.deepEqual(app.sent, [{ theme: 'dark' }]); assert.deepEqual(page.sent, []); assert.ok(app.inApp); assert.ok(!page.inApp);
  assert.match(fs.readFileSync(new URL('../desktop/main.js', import.meta.url), 'utf8'), /nativeTheme\.themeSource = \['light', 'dark'\]\.includes\(m\.theme\) \? m\.theme : 'system'/);
});
