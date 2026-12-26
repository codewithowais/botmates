/* Which version this is, and whether a newer one is on GitHub. A copy made with Git is updated in Terminal, where the owner sees every step; the downloaded app is updated by server/updater.js. */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { git as program, MAC, goTo, quote, steps } from './platform.js';

const git = (root, ...a) => new Promise(r => execFile(program(), ['-C', root, ...a], { timeout: 15000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out) => r(e ? null : out.trim())));
export async function versionNow(root) { const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, id = await git(root, 'rev-parse', 'HEAD'); return { version: v, commit: id ? id.slice(0, 7) : '', date: id ? await git(root, 'log', '-1', '--format=%cI') : '' }; }
/* is a newer than b: only plain versions count */
export const VERSION = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
export const later = (a, b) => { if (!VERSION.test(a) || !VERSION.test(b)) return false; const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
export async function newer(root) {
  const here = await git(root, 'rev-parse', 'HEAD'), there = (await git(root, 'ls-remote', 'origin', 'refs/heads/main'))?.split(/\s/)[0];
  if (!here) return { state: 'none' }; if (!there) return { state: 'unknown' }; if (here === there || await git(root, 'merge-base', '--is-ancestor', there, 'HEAD') !== null) return { state: 'same' };
  return { state: 'newer' };
}
export const updateCommand = root => steps([goTo(root), 'git pull --ff-only origin main', 'npm install', ...(MAC ? ['npm run app'] : []), `echo ${quote('Updated. Quit BotMates and start it again.')}`]);
