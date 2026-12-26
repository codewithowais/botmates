/* npm run app: builds the computer helper and BotMates.app on this Mac, with Apple's own tools. Nothing is downloaded. */
import { execFileSync as run, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), to = process.argv[2] || path.join(os.homedir(), 'Applications'), app = path.join(to, 'BotMates.app'), work = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-app-')), made = path.join(work, 'BotMates.app'), sh = (c, ...a) => run(c, a, { stdio: ['ignore', 'ignore', 'inherit'] });
if (process.platform !== 'darwin') throw new Error('The app can only be built on a Mac.');
if (fs.existsSync(app) && !/<string>local\.botmates\.app<\/string>/.test(fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8'))) throw new Error(`${app} is another app. Nothing was changed.`);
const swift = (...a) => new Promise((ok, no) => spawn('swiftc', ['-module-cache-path', path.join(work, 'cache'), ...a], { stdio: ['ignore', 'ignore', 'inherit'] }).on('error', no).on('close', c => c ? no(new Error(`swiftc stopped with ${c}`)) : ok())), x = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/* macOS ties its permissions to the exact app. When nothing in the app itself changed, the installed one stays, and so do its permissions. */
const from = createHash('sha256').update(['BotMates.swift', 'icon.swift', 'build.js', '../web/icon.svg'].map(f => fs.readFileSync(path.join(here, f), 'utf8')).join('\0') + root + process.execPath).digest('hex');
if (fs.existsSync(app) && fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8').includes(from)) { await swift('-O', '-o', path.join(here, 'helper'), path.join(here, 'helper.swift')); fs.rmSync(work, { recursive: true, force: true }); console.log(`BotMates.app is up to date: ${app}`); process.exit(0); }
fs.mkdirSync(path.join(made, 'Contents/MacOS'), { recursive: true }); fs.mkdirSync(path.join(made, 'Contents/Resources'));
/* the three small programs are compiled side by side */
const icon = path.join(work, 'icon');
await Promise.all([swift('-O', '-o', path.join(here, 'helper'), path.join(here, 'helper.swift')), swift('-O', '-o', path.join(made, 'Contents/MacOS/BotMates'), path.join(here, 'BotMates.swift')), swift('-o', icon, path.join(here, 'icon.swift'))]);
sh(icon, work, path.join(root, 'web/icon.svg'));
/* an .icns file is only a list of pictures with their names and lengths */
const chunk = (name, data) => { const h = Buffer.alloc(8); h.write(name, 'latin1'); h.writeUInt32BE(data.length + 8, 4); return Buffer.concat([h, data]); };
fs.writeFileSync(path.join(made, 'Contents/Resources/BotMates.icns'), chunk('icns', Buffer.concat(Object.entries({ ic11: 32, ic12: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024 }).map(([name, px]) => chunk(name, fs.readFileSync(path.join(work, `${px}.png`)))))));
const keys = { BotMatesMadeFrom: from, CFBundleIdentifier: 'local.botmates.app', CFBundleName: 'BotMates', CFBundleDisplayName: 'BotMates', CFBundleExecutable: 'BotMates', CFBundleIconFile: 'BotMates', CFBundlePackageType: 'APPL', CFBundleShortVersionString: JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, CFBundleVersion: String(Math.floor(Date.now() / 1000)), LSMinimumSystemVersion: '13.0', NSMicrophoneUsageDescription: 'BotMates listens only while you press the microphone, and writes what you say into your message.', NSSpeechRecognitionUsageDescription: 'BotMates turns what you say into text for your message.', BotMatesFolder: root, BotMatesNode: process.execPath };
fs.writeFileSync(path.join(made, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n${Object.entries(keys).map(([k, v]) => `<key>${k}</key><string>${x(v)}</string>`).join('\n')}\n<key>NSHighResolutionCapable</key><true/>\n<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>\n</dict></plist>\n`);
sh('codesign', '--force', '--sign', '-', '--identifier', 'local.botmates.app', made);
/* the finished app takes the place of the old one in one move, so it is never missing or half copied */
fs.mkdirSync(to, { recursive: true }); const fresh = path.join(to, '.BotMates-new.app'); fs.rmSync(fresh, { recursive: true, force: true }); run('cp', ['-R', made, fresh]);
if (fs.existsSync(app)) fs.renameSync(app, path.join(work, 'old.app')); fs.renameSync(fresh, app); fs.rmSync(work, { recursive: true, force: true });
console.log(`BotMates.app is ready: ${app}`);
