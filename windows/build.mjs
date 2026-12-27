/* Puts the Windows app together in desktop/win-app: the small program, Node and BotMates itself. Runs on Windows with the .NET SDK. Afterwards electron-builder makes the same installer as before from it.
   node windows/build.mjs <a node.exe> */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { pack } from '../desktop/pack.mjs';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), to = path.join(root, 'desktop', 'win-app'), node = path.resolve(process.argv[2]), { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true }); const made = path.join(root, 'windows', 'bin', 'made'); fs.rmSync(made, { recursive: true, force: true });
execFileSync('dotnet', ['publish', path.join(root, 'windows', 'BotMates.csproj'), '-c', 'Release', '-o', made, `-p:Version=${version}`, '--nologo'], { stdio: 'inherit' });
/* the rest of the package is for other kinds of programs */
for (const f of ['BotMates.exe', 'BotMates.exe.config', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll']) { const at = [f, `runtimes/win-x64/native/${f}`].map(p => path.join(made, p)).find(p => fs.existsSync(p)); if (!at) throw new Error(`${f} was not made`); fs.copyFileSync(at, path.join(to, f)); }
fs.mkdirSync(path.join(to, 'resources')); fs.copyFileSync(node, path.join(to, 'resources', 'node.exe')); pack(path.join(to, 'resources', 'app'));
const weigh = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? weigh(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0); console.log(`${to}: ${Math.round(weigh(to) / 1e6)} MB`);
