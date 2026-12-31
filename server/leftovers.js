/* What an agent started and left running: a browser without a window, a server for a test. A command that ends with "&" goes on when its task is long over, and nobody sees it.
   When the program of a chat (Claude Code or Codex) has ended, BotMates ends what provably came from it, and deletes the temporary profile of such a browser and the folder with its socket. Proof is one of these, and nothing else counts, no name and no port:
   - a word that BotMates made up for this one start is in the environment of the program (every program hands its environment on), or the program was started by one that has it, or it started one that has it (npm and the programs of the Mac itself do not let theirs be read) and is, up to the one that nobody holds any more, younger than this start of the chat;
   - only on a Mac, where Chrome does not let its environment be read: a browser without a window that nobody holds any more, working in the task's own copy or with its profile there. Only agents and "Try it" work in that folder, and what "Try it" started is still held by BotMates.
   A program with the word is still left alone when it works in no folder of the task, such as a build helper that serves the whole computer. In a chat without a copy only browsers are ended: there the owner may have asked for a server that stays.
   On Windows none of this can be read, so nothing is ended there. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { MAC, WIN, discard, eraseRest, identity, pin } from './platform.js';

export const NAME = 'BOTMATES_MARK';
const rest = ms => new Promise(r => setTimeout(r, ms)), lives = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const say = (cmd, args) => new Promise(r => execFile(cmd, args, { timeout: 10000, maxBuffer: 64 << 20, env: { LC_ALL: 'C', ...(process.env.TZ ? { TZ: process.env.TZ } : {}) } }, (e, out) => r(String(out || ''))));
const real = d => { try { return fs.realpathSync.native(d); } catch { return ''; } }, inside = (f, dirs) => !!f && dirs.some(d => d && (f === d || f.startsWith(d + path.sep)));
const TEMPS = () => [os.tmpdir(), '/tmp', '/var/tmp'], temps = () => [...new Set(TEMPS().map(real).filter(Boolean))];

/* A browser that a program steers, by its words: never the owner's own, which has a window and no such line. Which program it really is, the system says (exesOf). The helpers of a browser go with it. */
const BROWSER = /(^|\/)(google chrome( (for testing|beta|dev|canary))?|google-chrome(-\w+)?|chrome|chromium(-browser)?|chrome-headless-shell|headless_shell|microsoft edge|microsoft-edge(-\w+)?|msedge|brave browser|brave(-browser)?)$/i;
export const steered = args => BROWSER.test(args.split(/\s--/)[0].trim()) && /\s--(headless|remote-debugging-(pipe|port))(?=[=\s]|$)/.test(args) && !/\s--type=/.test(args);
export const profileOf = args => /\s--user-data-dir=(.*?)(?=\s--|\s(?:about|https?|data|file):|\s*$)/.exec(args)?.[1] || '';

/* every program: { pid, ppid, began, args, marked } */
async function programs(mark) {
  const word = `${NAME}=${mark}`;
  if (MAC) {
    const [plain, full] = await Promise.all([say('/bin/ps', ['-axww', '-o', 'pid=,ppid=,lstart=,command=']), say('/bin/ps', ['-axEww', '-o', 'pid=,command='])]), has = new Set(full.split('\n').filter(l => l.includes(word)).map(l => parseInt(l, 10)));
    return plain.split('\n').map(l => /^\s*(\d+)\s+(\d+)\s+(\w+ +\w+ +\d+ +[\d:]+ +\d+)\s+(.*)$/.exec(l)).filter(Boolean).map(m => ({ pid: Number(m[1]), ppid: Number(m[2]), began: Date.parse(m[3]), args: m[4], marked: has.has(Number(m[1])) && !m[4].includes(word) }));   /* the word among the arguments is no proof: somebody may only be looking for it */
  }
  const boot = Number(/^btime (\d+)/m.exec(fs.readFileSync('/proc/stat', 'utf8'))?.[1]) * 1000, out = [];
  for (const n of fs.readdirSync('/proc')) if (/^\d+$/.test(n)) try {
    const read = f => fs.readFileSync(`/proc/${n}/${f}`, 'utf8'), stat = read('stat').replace(/^.*\) /s, '').split(' '); let env = ''; try { env = read('environ'); } catch { /* not ours to read */ }
    out.push({ pid: Number(n), ppid: Number(stat[1]), began: boot + Number(stat[19]) * 10, args: read('cmdline').replace(/\0/g, ' ').trim(), marked: env.split('\0').includes(word) });
  } catch { /* it has just ended */ }
  return out;
}
async function placesOf(list) {
  const at = new Map(); if (!list.length) return at; if (!MAC) { for (const p of list) try { at.set(p.pid, fs.readlinkSync(`/proc/${p.pid}/cwd`).replace(/ \(deleted\)$/, '')); } catch { /* it has just ended */ } return at; }
  let pid = 0; for (const l of (await say('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', list.map(p => p.pid).join(',')])).split('\n')) if (l[0] === 'p') pid = Number(l.slice(1)); else if (l[0] === 'n') at.set(pid, l.slice(1)); return at;
}
/* the file that really runs, whatever the program calls itself */
async function exesOf(list) {
  const at = new Map(); if (!list.length) return at; if (!MAC) { for (const p of list) try { at.set(p.pid, fs.readlinkSync(`/proc/${p.pid}/exe`).replace(/ \(deleted\)$/, '')); } catch { /* it has just ended */ } return at; }
  let pid = 0; for (const l of (await say('/usr/sbin/lsof', ['-a', '-d', 'txt', '-Fpn', '-p', list.map(p => p.pid).join(',')])).split('\n')) if (l[0] === 'p') pid = Number(l.slice(1)); else if (l[0] === 'n' && !at.has(pid)) at.set(pid, l.slice(1)); return at;   /* the first one is the program itself, the rest are its libraries */
}
/* Which of all programs are to be ended. dirs: the folders of the task, none for a chat without a copy. before: nothing that began later counts; it may belong to the next start of the same chat. */
export async function chosen(all, { dirs, skip = [], before = Infinity, since = Infinity, temp = temps(), mac = MAC, places = placesOf, exes = exesOf }) {
  const by = new Map(all.map(p => [p.pid, p])), off = new Set([process.pid, ...skip]), from = p => { for (let i = 0; p && i < 100; i++) { if (off.has(p.pid)) return false; if (p.marked) return true; p = by.get(p.ppid); } return false; };
  const could = all.filter(p => p.pid > 1 && !off.has(p.pid) && p.began <= before && !/\bbotmates-(guard|clear)\b/.test(p.args)), sure = new Set(could.filter(from));
  for (const p of could.filter(p => p.marked)) { const up = []; let q = by.get(p.ppid); while (q && q.pid > 1 && !off.has(q.pid) && q.began >= since - 1000 && up.length < 100) { up.push(q); q = by.get(q.ppid); } if (up.at(-1)?.ppid === 1) for (const q of up) if (could.includes(q)) sure.add(q); }   /* ps knows only whole seconds */
  const loose = could.filter(p => mac && dirs.length && !sure.has(p) && p.ppid === 1 && steered(p.args)), at = await places([...sure, ...loose]), exe = await exes([...sure, ...loose].filter(p => steered(p.args)));
  for (const p of [...sure, ...loose]) { p.exe = exe.get(p.pid) || ''; p.browser = BROWSER.test(p.exe); }
  return [...[...sure].filter(p => p.browser || (dirs.length && inside(at.get(p.pid), [...dirs, ...temp]))), ...loose.filter(p => p.browser && (inside(at.get(p.pid), dirs) || inside(profileOf(p.args), dirs)))];
}
/* Linux gives a new file the time of its last tick, up to 10 ms ago, so a folder made right after the start can look older than it. No agent can have run in that moment. */
const TICK = 20;
/* A profile may be deleted only when it is a real folder of this user in the system's place for temporary files or in the task's copy, reached through no link, born after this start of the chat (since), and has the inside of a profile (filled).
   An agent can name any folder to a browser, so the browser's word alone is not enough. Gives where it is, and the folder held fast. */
export function mayGo(profile, dirs, since, temp = TEMPS(), filled = true) {
  if (!path.isAbsolute(profile) || path.normalize(profile) !== profile.replace(/\/$/, '')) return null; const roots = [...new Set([...dirs, ...temp])].map(d => [path.resolve(d), real(d)]).filter(([, r]) => r);
  for (const [d, r] of roots) for (const root of [d, r]) { const rel = path.relative(root, profile); if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue; const at = path.join(r, rel); if (real(at) !== at) continue;
    const held = pin(at); if (held?.up !== path.dirname(at) || !(fs.lstatSync(at).birthtimeMs >= since - TICK)) return null; return !filled || identity(path.join(at, 'Default')) && ['Local State', 'DevToolsActivePort'].some(n => fs.lstatSync(path.join(at, n), { throwIfNoEntry: false })?.isFile()) ? { at, held } : null; }
  return null;
}
/* Beside its profile a browser has a small folder among the temporary files, for the socket on which a second start finds the first one: com.google.Chrome.xxxxxx, .org.chromium.Chromium.xxxxxx. Ended by a signal, it leaves that behind. The profile has a link to it, but an agent can write there too, so the link is not enough.
   The folder goes only when it lies directly among the temporary files, was made by this user after this start of the chat, reached through no link, holds the socket and its number and nothing else, and that number is the one in the profile. Whether a browser still listens there, asleep() asks. */
export function socketOf(profile, since, temp = TEMPS()) {
  const to = (d, n) => { try { return fs.readlinkSync(path.join(d, n)); } catch { return ''; } }, at = to(profile, 'SingletonSocket'), dir = path.dirname(at), number = to(profile, 'SingletonCookie');
  if (!path.isAbsolute(profile) || !number || !path.isAbsolute(at) || path.normalize(at) !== at || path.basename(at) !== 'SingletonSocket' || !/^\.?(com|org)(\.\w+){2,4}\.\w{6}$/.test(path.basename(dir)) || !temp.map(real).includes(real(path.dirname(dir)))) return null;
  const held = pin(dir), here = held && path.join(held.up, held.name); try { return held && fs.lstatSync(here).birthtimeMs >= since - TICK && fs.lstatSync(path.join(here, 'SingletonSocket')).isSocket() && to(here, 'SingletonCookie') === number && fs.readdirSync(here).every(n => ['SingletonSocket', 'SingletonCookie'].includes(n)) && identity(here) === held.id ? { at, held } : null; } catch { return null; }
}
/* Nobody listens on this socket any more. Only a clear no counts. A path of more than about 100 letters cannot be called, so a program that stands in its folder does it by the name alone. */
export const asleep = file => new Promise(r => execFile(process.execPath, ['-e', "const c = require('node:net').connect({ path: process.argv[1] }); c.on('connect', () => process.exit(1)); c.on('error', e => process.exit(e.code === 'ECONNREFUSED' ? 7 : 1))", '--', path.basename(file)], { cwd: path.dirname(file), env: { ELECTRON_RUN_AS_NODE: '1' }, timeout: 5000 }, e => r(e?.code === 7)));
/* A helper of a browser sometimes stays when its browser was ended, and holds the profile. It may be ended when nobody holds it, it names this very profile, it began after this start of the chat, and it runs from the same program as the browser that was ended.
   While a browser itself is on that folder, nothing on it is touched. */
export async function helpersOf(all, { at, exe, since }, exes = exesOf) {
  const plain = d => d.replace(/^\/private(?=\/)/, ''), on = all.filter(p => plain(profileOf(p.args)) === plain(at)), home = MAC ? /^.*?\.app\//.exec(exe)?.[0] : path.dirname(exe) + path.sep;
  if (!home || home === path.sep || on.some(p => !/\s--type=/.test(p.args))) return []; const loose = on.filter(p => p.pid > 1 && p.ppid === 1 && p.began >= since - 1000), is = await exes(loose); return loose.filter(p => is.get(p.pid)?.startsWith(home));   /* ps knows only whole seconds */
}
/* On a Mac each start gets a folder of its own for what browsers put among the temporary files. MAC_CHROMIUM_TMPDIR is a name that only programs made with Chromium know. So these files go also when the agent ended its browser itself, or it was in the middle of a download: then nothing else says whose they were.
   A program that stays after the chat, such as an app the owner asked for, may still use the folder. Then it waits for the next start of BotMates. */
const useless = async d => {
  try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name, 'SingletonSocket'); if (e.isDirectory() && fs.lstatSync(f, { throwIfNoEntry: false }) && !await asleep(f)) return false; } } catch { return false; }
  return new Promise(r => execFile('/usr/sbin/lsof', ['-Fp', '+D', d], { timeout: 10000, env: {} }, (e, out) => r(!e?.killed && !String(out).trim())));   /* it ends with 1 when it finds nothing */
};
/* Says whether nothing is left to do. */
async function emptied({ at, id } = {}) {
  if (!at) return true; const held = pin(at); if (held?.id !== id) return true; try { fs.rmdirSync(at); return true; } catch { /* not empty */ } return await useless(at) && discard(held);
}
async function sweep({ mark, dirs, skip, before, since, room }) {
  if (WIN) return []; const list = await chosen(await programs(mark), { dirs, skip, before, since }); if (!list.length) return list;
  const mine = list.filter(p => p.browser && !inside(p.exe, [...dirs, ...temps()]));
  /* Held fast while the browser still has it; what is deleted later must be this very folder. Its inside is looked at when the browser has ended: one that has just begun has not made all of it yet. */
  const had = mine.map(p => ({ ...mayGo(profileOf(p.args), dirs, since, TEMPS(), false), exe: p.exe, since })).filter(h => h.held);
  /* also where the profile itself stays, because it is older than the chat or lies elsewhere; and once more when it has ended, for one that had just begun */
  const sockets = mine.map(p => socketOf(profileOf(p.args), since));
  const hit = (p, s) => { try { process.kill(p.pid, s); } catch { /* it has ended */ } }; for (const p of list) hit(p, 'SIGTERM'); for (let i = 0; i < 20 && list.some(p => lives(p.pid)); i++) await rest(100);
  /* the same number may meanwhile be another program, so it is looked up again */
  let now = await programs(mark); const same = p => now.some(q => q.pid === p.pid && q.began === p.began && q.args === p.args), stuck = list.filter(same); for (const p of stuck) hit(p, 'SIGKILL'); if (stuck.length) { await rest(300); now = await programs(mark); }
  mine.forEach((p, i) => { sockets[i] ||= socketOf(profileOf(p.args), since); });
  const used = d => now.some(p => p.args.includes(d) || p.args.includes(d.replace(/^\/private/, '')));
  for (const h of had) { const { at, held } = h; for (let i = 0; i < 30 && used(at); i++) { if (i > 4) for (const p of await helpersOf(now, h)) hit(p, 'SIGKILL'); await rest(300); now = await programs(mark); }   /* most helpers end by themselves a moment later */ if (!used(at) && mayGo(at, dirs, since)?.held.id === held.id) discard(held, room); }
  for (const { at, held } of sockets.filter(Boolean)) if (await asleep(at)) discard(held, room);
  return list;
}

const newTemp = () => { try { const at = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-')); return { at, id: identity(at) }; } catch { /* a full disk stops no work */ } };

export class Leftovers {
  /* room: a note for each start lies here until it is tidied, so that the next BotMates can do it when this one is killed */
  constructor(room) { this.room = room; }
  /* own: the task's copy, or nothing. Gives the variable for the program, and end(pid), to be called when nobody listens to it any more; without a number nothing was started, and nobody looks. */
  begin(own = '') {
    const since = Date.now(), temp = MAC ? newTemp() : undefined, mark = randomBytes(16).toString('hex'), dirs = [real(own)].filter(Boolean), note = path.join(this.room, `${mark}.json`), gone = () => { try { fs.rmSync(note, { force: true }); } catch { /* it is only looked at once more */ } }; let once;
    try { fs.mkdirSync(this.room, { recursive: true, mode: 0o700 }); fs.writeFileSync(note, JSON.stringify({ by: process.pid, dirs, since, temp }), { mode: 0o600 }); } catch { /* a full disk stops no work */ }
    return { env: { [NAME]: mark, ...(temp ? { MAC_CHROMIUM_TMPDIR: temp.at } : {}) }, end: pid => once ||= (async () => {
      const before = Date.now(); if (pid) { for (let i = 0; i < 250 && lives(pid); i++) await rest(20); await sweep({ mark, dirs, skip: [pid], before, since, room: this.room }).catch(e => console.error('What an agent left running could not be ended:', e.message)); }   /* it is still writing its chat until it has ended */
      if (await emptied(temp)) gone();
    })() };
  }
  /* after a BotMates that was killed */
  async tidy(before = Date.now()) {
    let all = []; try { all = fs.readdirSync(this.room); } catch { return; }
    if (identity(this.room)) eraseRest(this.room); for (const n of all) if (/^[0-9a-f]{32}\.json$/.test(n)) { const f = path.join(this.room, n); try { const { by, dirs, since, temp } = JSON.parse(fs.readFileSync(f, 'utf8')); if (by === process.pid || lives(by)) continue; await sweep({ mark: n.slice(0, 32), dirs: dirs.filter(d => typeof d === 'string' && path.isAbsolute(d)), before, since: Number.isFinite(since) ? since : Infinity, room: this.room }); if (MAC && /^bm-\w{6}$/.test(path.basename(String(temp?.at))) && !await emptied(temp)) continue; } catch (e) { console.error('A note about started programs could not be used:', e.message); } fs.rmSync(f, { force: true }); }
  }
}
