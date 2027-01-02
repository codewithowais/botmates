/* Only one BotMates at a time works with one data folder. Two would take each other's running tasks for broken off ones, and the last to save would erase what the other noted.
   So this is asked before anything in the folder is read for work or changed (createApp does both). */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { accessKey, proves, sameKey } from './access.js';

const FILE = 'running.json';
const pause = ms => new Promise(r => setTimeout(r, ms));
const free = port => new Promise((ok, no) => { const s = net.createServer(); s.once('error', e => e.code === 'EADDRINUSE' ? ok(false) : no(e)); s.listen(port, '127.0.0.1', () => s.close(() => ok(true))); });
/* a program of another user is alive too, although it may not be asked */
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/* 'ours': a BotMates with this data folder answers there, for only it knows the key. 'mute': somebody is there and says nothing. 'other': nobody, or another program. */
export async function whoIsAt(port, key, ms = 3000) {
  const nonce = randomBytes(16).toString('hex');
  try { const r = await fetch(`http://127.0.0.1:${port}/api/hello?nonce=${nonce}`, { signal: AbortSignal.timeout(ms), redirect: 'error' }); const { proof } = await r.json(); return typeof proof === 'string' && sameKey(proof, proves(key, nonce, port)) ? 'ours' : 'other'; }
  catch (e) { return e.name === 'TimeoutError' ? 'mute' : 'other'; }
}
/* '' when this start may go on, otherwise why not, in words for the owner. */
export async function hindered(dataDir, port, { tries = 3, ms = 3000, isAlive = alive } = {}) {
  const key = accessKey(dataDir), open = p => `BotMates is already open with these chats and tasks. Look for its window, or open http://localhost:${p}. A second one would damage the work of the first.`;
  if (port && !await free(port)) return await whoIsAt(port, key, ms) === 'ours' ? open(port) : `Port ${port} is used by another program, or by a BotMates with other data. Close it, or start with another port, for example PORT=${port + 1}.`;
  /* The same folder with another port. What is left of a BotMates that was killed does not count: its number may belong to another program by now, and that one does not answer with the key. */
  let was; try { was = JSON.parse(fs.readFileSync(path.join(dataDir, FILE), 'utf8')); } catch { return ''; }
  if (!Number.isInteger(was?.pid) || !Number.isInteger(was?.port) || was.pid === process.pid || was.port === port || was.port < 1 || was.port > 65535) return '';
  for (let i = 0; i < tries && isAlive(was.pid); i++) { const who = await whoIsAt(was.port, key, ms); if (who === 'ours') return open(was.port); if (who === 'other') return ''; if (i < tries - 1) await pause(300); else return open(was.port); }
  return '';
}
/* Noted when the server is open, and taken away when it ends by itself. */
export function openAt(dataDir, port) {
  const f = path.join(dataDir, FILE), mine = { pid: process.pid, port };
  try { fs.writeFileSync(f, JSON.stringify(mine), { mode: 0o600 }); } catch (e) { console.error('It could not be noted that BotMates is open:', e.message); return; }
  process.on('exit', () => { try { const is = JSON.parse(fs.readFileSync(f, 'utf8')); if (is.pid === mine.pid && is.port === mine.port) fs.rmSync(f); } catch { /* somebody else's, or gone */ } });
}
