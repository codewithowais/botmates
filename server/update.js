/* Which version this is, and whether a newer one is on GitHub. Updating happens in Terminal, where the owner sees every step. */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { git as program, MAC, goTo, quote, steps } from './platform.js';

const git = (root, ...a) => new Promise(r => execFile(program(), ['-C', root, ...a], { timeout: 15000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out) => r(e ? null : out.trim())));
export async function versionNow(root) { const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, id = await git(root, 'rev-parse', 'HEAD'); return { version: v, commit: id ? id.slice(0, 7) : '', date: id ? await git(root, 'log', '-1', '--format=%cI') : '' }; }
/* The app from the download page has no Git. It asks for the newest release and leaves the download to the owner's browser. */
const PAGE = 'https://github.com/codewithowais/botmates/releases/latest', later = (a, b) => { const n = v => v.replace(/^v/, '').split('.').map(Number), [x, y] = [n(a), n(b)]; for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
export async function newer(root, { packed = !!process.env.BOTMATES_PACKED, look = fetch } = {}) {
  if (packed) {
    try { const r = await look('https://api.github.com/repos/codewithowais/botmates/releases/latest', { headers: { 'User-Agent': 'BotMates', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) }), tag = r.ok ? (await r.json()).tag_name : ''; if (!/^v\d+\.\d+\.\d+$/.test(tag)) return { state: 'unknown' }; return later(tag, (await versionNow(root)).version) ? { state: 'newer', page: PAGE } : { state: 'same' }; } catch { return { state: 'unknown' }; }
  }
  const here = await git(root, 'rev-parse', 'HEAD'), there = (await git(root, 'ls-remote', 'origin', 'refs/heads/main'))?.split(/\s/)[0];
  if (!here) return { state: 'none' }; if (!there) return { state: 'unknown' }; if (here === there || await git(root, 'merge-base', '--is-ancestor', there, 'HEAD') !== null) return { state: 'same' };
  return { state: 'newer' };
}
export const updateCommand = root => steps([goTo(root), 'git pull --ff-only origin main', 'npm install', ...(MAC ? ['npm run app'] : []), `echo ${quote('Updated. Quit BotMates and start it again.')}`]);
