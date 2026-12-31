/* npm run app: builds the computer helper and "BotMates Dev.app" on this Mac, with Apple's own tools. Nothing is downloaded.
   It has a name and an identifier of its own, so it stands beside a downloaded BotMates and never takes its place.
   node native/build.js --pack arm64 <a node program> <folder>: the app for the download page, with everything inside. */
import { execFileSync as run, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), pack = process.argv[2] === '--pack' ? { arch: process.argv[3], node: process.argv[4] } : null, to = (pack ? path.resolve(process.argv[5]) : process.argv[2]) || path.join(os.homedir(), 'Applications'), name = pack ? 'BotMates' : 'BotMates Dev', id = pack ? 'io.github.codewithowais.botmates' : 'local.botmates.dev', app = path.join(to, `${name}.app`), work = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-app-')), made = path.join(work, 'BotMates.app'), sh = (c, ...a) => run(c, a, { stdio: ['ignore', 'ignore', 'inherit'] });
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));   /* also when a step fails */
if (process.platform !== 'darwin') throw new Error('The app can only be built on a Mac.');
if (fs.existsSync(app) && !fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8').includes(`<key>CFBundleIdentifier</key><string>${id}</string>`)) throw new Error(`${app} is another app. Nothing was changed.`);
const swift = (...a) => new Promise((ok, no) => spawn('swiftc', ['-module-cache-path', path.join(work, 'cache'), ...a], { stdio: ['ignore', 'ignore', 'inherit'] }).on('error', no).on('close', c => c ? no(new Error(`swiftc stopped with ${c}`)) : ok())), x = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/* macOS ties its permissions to the exact app. When nothing in the app itself changed, the installed one stays, and so do its permissions. */
const from = createHash('sha256').update(['BotMates.swift', 'icon.swift', 'build.js', 'loading.html', '../web/icon.svg'].map(f => fs.readFileSync(path.join(here, f), 'utf8')).join('\0') + root + process.execPath).digest('hex');
if (!pack && fs.existsSync(app) && fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8').includes(from)) { await swift('-O', '-o', path.join(here, 'helper'), path.join(here, 'helper.swift')); console.log(`${name}.app is up to date: ${app}`); process.exit(0); }
fs.mkdirSync(path.join(made, 'Contents/MacOS'), { recursive: true }); fs.mkdirSync(path.join(made, 'Contents/Resources'));
/* A fifth of Node are names that only somebody who searches for faults in Node itself needs. Without them the seal of its makers no longer fits, so it gets a new one, with the same rights. */
async function slim(node) {
  const rights = path.join(work, 'rights.plist'), given = run('codesign', ['-d', '--entitlements', '-', '--xml', node], { stdio: ['ignore', 'pipe', 'ignore'] }); if (!given.includes('allow-jit')) throw new Error('This Node does not name its rights.'); fs.writeFileSync(rights, given);
  const was = fs.statSync(node).size; run('strip', ['-x', node], { stdio: ['ignore', 'ignore', 'ignore'] }); sh('codesign', '--force', '--sign', '-', '--options', 'runtime', '--entitlements', rights, node);
  if (!pack.arch.startsWith(process.arch)) return; const v = run(node, ['-p', "process.version + typeof fetch + [...Array(1e6).keys()].reduce((a, b) => a + b, 0)"]).toString(); if (!v.includes('function499999500000')) throw new Error('Node does not work after it was made smaller.'); console.log(`Node: ${Math.round(was / 1e6)} MB, now ${Math.round(fs.statSync(node).size / 1e6)} MB`);
}
/* the three small programs are compiled side by side */
const icon = path.join(work, 'icon'), res = path.join(made, 'Contents/Resources'), cpu = pack ? ['-target', `${pack.arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macos13.0`] : [], tool = pack ? path.join(res, 'app/native/helper') : path.join(here, 'helper');
if (pack) { (await import('../desktop/pack.mjs')).pack(path.join(res, 'app')); fs.copyFileSync(pack.node, path.join(res, 'node')); fs.chmodSync(path.join(res, 'node'), 0o755); await slim(path.join(res, 'node')); }
await Promise.all([swift('-O', ...cpu, '-o', tool, path.join(here, 'helper.swift')), swift('-O', ...cpu, '-o', path.join(made, 'Contents/MacOS/BotMates'), path.join(here, 'BotMates.swift')), swift('-o', icon, path.join(here, 'icon.swift'))]);
sh(icon, work, path.join(root, 'web/icon.svg'));
/* an .icns file is only a list of pictures with their names and lengths */
const chunk = (name, data) => { const h = Buffer.alloc(8); h.write(name, 'latin1'); h.writeUInt32BE(data.length + 8, 4); return Buffer.concat([h, data]); };
fs.writeFileSync(path.join(made, 'Contents/Resources/BotMates.icns'), chunk('icns', Buffer.concat(Object.entries({ ic11: 32, ic12: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024 }).map(([name, px]) => chunk(name, fs.readFileSync(path.join(work, `${px}.png`)))))));
const keys = { BotMatesMadeFrom: from, CFBundleIdentifier: id, CFBundleName: name, CFBundleDisplayName: name, CFBundleExecutable: 'BotMates', CFBundleIconFile: 'BotMates', CFBundlePackageType: 'APPL', CFBundleShortVersionString: JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, CFBundleVersion: String(Math.floor(Date.now() / 1000)), LSMinimumSystemVersion: '13.0', NSMicrophoneUsageDescription: 'BotMates listens only while you press the microphone, and writes what you say into your message.', NSSpeechRecognitionUsageDescription: 'BotMates turns what you say into text for your message.', ...(pack ? { BotMatesPacked: 'yes' } : { BotMatesFolder: root, BotMatesNode: process.execPath }) };
fs.writeFileSync(path.join(made, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n${Object.entries(keys).map(([k, v]) => `<key>${k}</key><string>${x(v)}</string>`).join('\n')}\n<key>NSHighResolutionCapable</key><true/>\n<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>\n</dict></plist>\n`);
/* The same certificate every time, so that macOS keeps what the owner allowed. Node keeps its plain seal: a certificate puts the time into it, and then no two would be alike for the small update. */
const by = pack ? (await import('../desktop/mac-certificate.mjs')).signer(work) : { args: ['--sign', '-'], mark: '', done() {} };
try { if (pack) sh('codesign', '--force', ...by.args, '--identifier', `${keys.CFBundleIdentifier}.helper`, tool); sh('codesign', '--force', ...by.args, '--identifier', keys.CFBundleIdentifier, made); } finally { by.done(); }
if (pack) console.log(by.mark ? `Signed with the certificate ${by.mark}` : 'Signed without a certificate: macOS will ask for its permissions again after this update.');
/* the finished app takes the place of the old one in one move, so it is never missing or half copied */
fs.mkdirSync(to, { recursive: true }); const fresh = path.join(to, `.${name}-new.app`); fs.rmSync(fresh, { recursive: true, force: true }); run('cp', ['-R', made, fresh]);
const was = path.join(work, 'old.app'); if (fs.existsSync(app)) fs.renameSync(app, was); try { fs.renameSync(fresh, app); } catch (e) { if (fs.existsSync(was)) fs.renameSync(was, app); throw e; }
if (pack) {
  /* a disk image with the app and a way to Applications */
  const disk = path.join(to, 'disk'), image = path.join(to, `BotMates-mac-${pack.arch === 'x64' ? 'intel' : 'apple-silicon'}.dmg`); fs.rmSync(disk, { recursive: true, force: true }); fs.mkdirSync(disk); run('cp', ['-R', app, disk]); fs.symlinkSync('/Applications', path.join(disk, 'Applications'));
  /* the disk tool is busy for a moment now and then */
  for (let n = 1; ; n++) try { sh('hdiutil', 'create', '-volname', 'BotMates', '-srcfolder', disk, '-fs', 'HFS+', '-format', 'ULMO', '-ov', image); break; } catch (e) { if (n > 5) throw e; await new Promise(r => setTimeout(r, n * 2000)); }
  /* the same app without Node, for a BotMates that has this Node already (server/updater.js) */
  const { hashOf, nodeOf, smallName } = await import('../server/updater.js'), at = { kind: 'mac', app, file: path.basename(image) }, small = path.join(to, smallName(at, await hashOf(nodeOf(at))));
  run('tar', ['--exclude', 'BotMates.app/Contents/Resources/node', '--uid', '0', '--gid', '0', '-cJf', small, '-C', to, 'BotMates.app'], { env: { ...process.env, COPYFILE_DISABLE: '1' } }); console.log(`${small}: ${Math.round(fs.statSync(small).size / 1e5) / 10} MB`);
  fs.rmSync(disk, { recursive: true, force: true }); console.log(`${image}: ${Math.round(fs.statSync(image).size / 1e6)} MB`);
}
console.log(`${name}.app is ready: ${app}`);
/* before 0.9 the app from npm run app was called BotMates too; whether it goes is up to its owner */
const old = path.join(to, 'BotMates.app'); if (!pack && fs.existsSync(old) && fs.readFileSync(path.join(old, 'Contents/Info.plist'), 'utf8').includes('<string>local.botmates.app</string>')) console.log(`An older build from source is still there: ${old}. You can put it in the Trash.`);
