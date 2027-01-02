/* Opens a changed file in the editor of the owner. Only in an editor that is known here and installed: what the system would do with a file by itself can also be to run it. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MAC, WIN } from './platform.js';
import { UserError } from './store.js';
import { childEnv } from './shell.js';

/* name, the app on a Mac, the program on Windows below its two usual places, the command on Linux. go: how the line is given. */
const ALL = [['Cursor', 'Cursor.app', 'cursor/Cursor.exe', 'cursor', true], ['VS Code', 'Visual Studio Code.app', 'Microsoft VS Code/Code.exe', 'code', true], ['Windsurf', 'Windsurf.app', 'Windsurf/Windsurf.exe', 'windsurf', true], ['VSCodium', 'VSCodium.app', 'VSCodium/VSCodium.exe', 'codium', true], ['Zed', 'Zed.app', '', 'zed'], ['Sublime Text', 'Sublime Text.app', 'Sublime Text/sublime_text.exe', 'subl'], ['WebStorm', 'WebStorm.app', '', 'webstorm'], ['IntelliJ IDEA', 'IntelliJ IDEA.app', '', 'idea'], ['PhpStorm', 'PhpStorm.app', '', 'phpstorm'], ['PyCharm', 'PyCharm.app', '', 'pycharm']];
/* An editor does not show these but loads them as a project, with the tasks and programs that stand in them. An agent may have written them. */
const LOADS = /\.(code-workspace|sublime-(project|workspace|build)|i[pmw][rls]|ipr|iml|iws|idea|app|command|tool|terminal|workflow|exe|bat|cmd|com|ps1|lnk|url|webloc|desktop)$/i;
/* without what belongs to BotMates itself: with ELECTRON_RUN_AS_NODE, for example, VS Code would run the file instead of showing it */
export const editorEnv = (env = process.env) => Object.fromEntries(Object.entries(childEnv(env)).filter(([k]) => !/^(ELECTRON_|BOTMATES_|NODE_OPTIONS$|CLAUDE)/i.test(k)));
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
export function findEditor({ mac = MAC, win = WIN, env = process.env, home = os.homedir(), has = f => fs.existsSync(f) } = {}) {
  for (const [name, app, exe, cmd, go] of ALL) {
    if (mac) { const at = ['/Applications', path.join(home, 'Applications')].map(d => path.join(d, app)).find(has); if (at) return { name, run: f => ['/usr/bin/open', ['-a', at, f]] }; continue; }
    if (win) { const at = exe && [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles].filter(Boolean).map(d => path.join(d, exe)).find(has); if (at) return { name, run: (f, line) => [at, go && line ? ['--goto', `${f}:${line}`] : [f]] }; continue; }
    const at = String(env.PATH || '').split(':').filter(d => path.isAbsolute(d)).map(d => path.join(d, cmd)).find(has); if (at) return { name, run: (f, line) => [at, go && line ? ['--goto', `${f}:${line}`] : [f]] };
  }
  return null;
}
/* dir: the copy of the task. A link that leads out of it is not followed. */
export function openFile(dir, file, { editor = findEditor(), start = (cmd, args) => { const p = spawn(cmd, args, { env: editorEnv(), detached: !WIN, stdio: 'ignore', windowsHide: true }); p.on('error', () => {}); p.unref(); } } = {}) {
  if (!editor) throw new UserError('No editor that BotMates knows was found on this computer, such as VS Code or Cursor.');
  const root = fs.realpathSync.native(dir); let f; try { f = fs.realpathSync.native(path.join(root, String(file || ''))); } catch { f = ''; }
  if (!f.startsWith(root + path.sep) || !isFile(f)) throw new UserError('This file is not there any more.'); if (LOADS.test(f)) throw new UserError('An editor would load this file as a project or run it, not show it. Read its changes here.'); start(...editor.run(f)); return { name: editor.name };
}
