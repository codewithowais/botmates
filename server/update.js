/* Which version this is, and whether a newer one is on GitHub. Updating happens in Terminal, where the owner sees every step. */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { quote } from './elsewhere.js';

const git = (root, ...a) => new Promise(r => execFile('git', ['-C', root, ...a], { timeout: 15000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out) => r(e ? null : out.trim())));
export async function versionNow(root) { const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, id = await git(root, 'rev-parse', 'HEAD'); return { version: v, commit: id ? id.slice(0, 7) : '', date: id ? await git(root, 'log', '-1', '--format=%cI') : '' }; }
export async function newer(root) {
  const here = await git(root, 'rev-parse', 'HEAD'), there = (await git(root, 'ls-remote', 'origin', 'refs/heads/main'))?.split(/\s/)[0];
  if (!here) return { state: 'none' }; if (!there) return { state: 'unknown' }; if (here === there || await git(root, 'merge-base', '--is-ancestor', there, 'HEAD') !== null) return { state: 'same' };
  return { state: 'newer' };
}
export const updateCommand = root => `cd ${quote(root)} && git pull --ff-only origin main && npm install && npm run app && echo && echo "Updated. Quit BotMates (Cmd Q) and open it again."`;
