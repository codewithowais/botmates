/* What differs between macOS, Windows and Linux: finding programs, opening a terminal, showing a file, staying awake, comparing paths. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';

export const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const works = f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
const places = (PATH, home) => [...PATH.split(path.delimiter).filter(d => path.isAbsolute(d)), path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), ...(WIN ? [path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin'])];
/* A program by its name. On Windows npm leaves only a script there; the real program lies beside it in node_modules. */
export function findProgram(name, inside = [], PATH = process.env.PATH || '', home = os.homedir()) {
  for (const d of places(PATH, home)) for (const f of WIN ? [`${name}.exe`, ...inside.map(p => path.join('node_modules', p))] : [name]) if (works(path.join(d, f))) return path.join(d, f);
}

/* Windows would also look for a program in the folder a command runs in, and that may be a project with its own git.exe. */
if (WIN) process.env.NoDefaultCurrentDirectoryInExePath = '1';
/* Is this program made only for Intel? Read from its first bytes; a program for both kinds of Mac is not. */
export function intelOnly(f) { let fd; try { fd = fs.openSync(f, 'r'); const b = Buffer.alloc(8); fs.readSync(fd, b, 0, 8, 0); return b.readUInt32LE(0) === 0xfeedfacf && b.readUInt32LE(4) === 0x01000007; } catch { return false; } finally { if (fd !== undefined) fs.closeSync(fd); } }
const answers = f => { try { return /^git version \d/.test(execFileSync(f, ['--version'], { timeout: 4000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return false; } };
/* Many Macs with an Apple chip still have a git for Intel first in line, from the computer before. Each call of it takes about twice as long, and a task makes many. If Homebrew has one made for this chip and it answers, that one is used. */
export function quickGit({ arch = process.arch, usual = findProgram('git'), other = '/opt/homebrew/bin/git', check = answers } = {}) { return arch === 'arm64' && usual && intelOnly(usual) && works(other) && !intelOnly(other) && check(other) ? other : 'git'; }
/* Who installs Git while BotMates is open does not have to open it again: a new program is not in the PATH of this one yet, so its usual places are looked at too, until there is one. */
const GITS = WIN ? [process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map(d => path.join(d, 'Git', 'cmd', 'git.exe')) : [];
let found; export const git = () => (found ||= WIN ? findProgram('git') || GITS.find(works) : MAC ? quickGit() : 'git') || 'git';

/* ---- the text of a command, for the shell the terminal here uses: sh, or PowerShell on Windows ---- */
export const quote = (s, win = WIN) => win ? `'${String(s).replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&').replace(/"/g, '\u201d')}'` : `'${String(s).replace(/'/g, `'\\''`)}'`;
/* each step only when the one before went well */
export const steps = (list, win = WIN) => win ? list.reduceRight((rest, s) => rest ? `${s}; if ($?) { ${rest} }` : s, '') : list.join(' && ');
export const goTo = (dir, win = WIN) => win ? `Set-Location -LiteralPath ${quote(dir, win)}` : `cd ${quote(dir, win)}`;

const TERMINALS = [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['ptyxis', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['kitty'], ['alacritty', '-e'], ['foot'], ['wezterm', 'start', '--'], ['xterm', '-e']];
/* Which window shows a script, as a program and its arguments. */
export function terminalFor(file, { platform = process.platform, find = findProgram } = {}) {
  if (platform === 'darwin') return ['open', [file]];
  if (platform === 'win32') return ['cmd.exe', ['/d', '/c', 'start', 'BotMates', 'powershell.exe', '-NoLogo', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', file]];
  for (const [name, ...args] of TERMINALS) { const f = find(name); if (f) return [f, [...args, file]]; }
  return null;
}
/* The text of the script. It gets the full PATH, because a new window may not know it. */
export function script(command, dirs, platform = process.platform) {
  if (platform === 'win32') return `\ufeff$env:Path = ${quote(dirs.join(';'), true)}\r\n${command}\r\n`;
  const shell = platform === 'darwin' ? '/bin/zsh -l' : '/bin/bash -l', stay = platform === 'darwin' ? '' : '\necho; read -r -p "Press Enter to close this window. "\n';
  return `#!${shell}\nexport PATH=${quote(dirs.join(':'), false)}\n${command}\n${stay}`;
}
export const scriptName = (name, platform = process.platform) => `${name}.${platform === 'win32' ? 'ps1' : platform === 'darwin' ? 'command' : 'sh'}`;

const quiet = (cmd, args, opt = {}) => { const p = spawn(cmd, args, { stdio: 'ignore', detached: !WIN, windowsHide: true, ...opt }); p.on('error', () => {}); p.unref(); return p; };
export function openTerminal(file) {
  const t = terminalFor(file); if (!t) return false;
  if (MAC) execFile(t[0], t[1], () => {}); else quiet(t[0], t[1]); return true;
}
/* The file, chosen in its folder. Linux has no common way to choose it, so the folder opens. */
export function reveal(file) {
  if (MAC) execFile('/usr/bin/open', ['-R', file], () => {}); else if (WIN) quiet('explorer.exe', [`/select,"${file}"`], { windowsVerbatimArguments: true }); else quiet('xdg-open', [path.dirname(file)]);
}
/* The one real place a path means, also for a file that is not there yet: links are followed, and big and small letters do not matter where the disk does not care. */
export function placeOf(file, fold = WIN || MAC) {
  let at = path.resolve(file), hops = 0; const rest = []; for (;;) { try { at = fs.realpathSync.native(at); break; } catch {
    /* a link to something that is not there yet still says where a new file would land */
    let to; try { if (hops++ < 40) to = fs.readlinkSync(at); } catch { /* no link */ } if (to !== undefined) { at = path.resolve(path.dirname(at), to); continue; }
    const up = path.dirname(at); if (up === at) break; rest.unshift(path.basename(at)); at = up; } }
  const f = path.join(at, ...rest); return fold ? f.normalize('NFC').toLowerCase() : f;
}
/* An address of another computer, \\server\share. Windows signs in there as the owner as soon as anybody looks whether the file exists, so a path that an agent wrote is judged by its text first. */
export const elsewhere = (p, win = WIN) => win && /^[\\/]{2}/.test(own(p));
/* \\?\C:\x and \\.\C:\x are only other words for C:\x on this computer */
const own = p => p.replace(/^[\\/]{2}[?.][\\/](?=[a-z]:)/i, '');
/* Such an address, unless it lies in one of these folders, which are ours although they are on another computer */
export function foreign(file, homes = [], win = WIN) { if (!elsewhere(file, win)) return false; const p = win ? path.win32 : path, low = f => p.resolve(f).toLowerCase(), f = low(file); return !homes.some(h => h && (f === low(h) || f.startsWith(low(h).replace(/[\\/]$/, '') + p.sep))); }
/* placeOf for a path that an agent named: another computer is not asked. That answer is only text, so it may refuse something but never allow it. */
export const placeNamed = (file, homes = [], win = WIN) => foreign(file, homes, win) ? path.win32.resolve(file).toLowerCase() : placeOf(win ? own(file) : file);
/* A small helper that keeps the computer awake until it is stopped, or until this server is gone. */
export function keepAwake(pid = process.pid) {
  const [cmd, args] = MAC ? ['/usr/bin/caffeinate', ['-i', '-w', String(pid)]]
    : WIN ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$t = Add-Type -PassThru -Name Awake -Namespace BotMates -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; while (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { [void]$t::SetThreadExecutionState(1); Start-Sleep -Seconds 30 }`]]
    : ['systemd-inhibit', ['--what=idle:sleep', '--who=BotMates', '--why=Agents are working', 'tail', `--pid=${pid}`, '-f', '/dev/null']];
  const p = spawn(cmd, args, { stdio: 'ignore', windowsHide: true }); p.on('error', () => {}); p.unref(); return p;
}
/* On a Mac the disk can copy the whole folder in one step, about ten times quicker than file by file. cp cannot ask for that, but Perl is part of every Mac
   (462 is clonefileat, -2 this folder). It does everything or nothing; for another disk, or anything it cannot copy, the answer is no. */
export const cloneWhole = (from, to, still) => new Promise(r => execFile('/usr/bin/perl', ['-e', 'exit(syscall(462, -2, $ARGV[0], -2, $ARGV[1], $ARGV[2] + 0) == 0 ? 0 : 1)', from, to, still ? '1' : '0'], { env: {} }, e => r(!e)));
/* A whole copy of a folder, made by the disk itself where it can. still: when the folder itself has become a link, the link is copied and not what it leads to
   (1 is CLONE_NOFOLLOW; cp and Node do that anyway). */
export function copyFolder(from, to, file = false, still = false) {
  if (WIN) return fs.promises.cp(from, to, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
  if (MAC && !file) return cloneWhole(from, to, still).then(async whole => { if (whole) return; await wipe(to); return copyFolder(from, to, true, still); });
  /* cp reports sockets and files that vanish meanwhile; the caller checks whether the copy is complete */
  return new Promise((ok, no) => execFile('cp', MAC ? ['-cRp', from, to] : ['-a', '--reflink=auto', from, to], { maxBuffer: 64 << 20 }, (e, out, err) => e && e.code !== 1 ? no(new Error((err || e.message).trim().slice(0, 600))) : ok()));
}
/* Gives the owner the right to write in every folder below this one. A program of its own that stands in the folder above: it goes down one name at a time and never follows a path again. A folder is opened without following a link, and gets
   the right through that handle; then it goes in and looks whether it really stands in the folder it has opened. A program of an agent that still lives can swap a folder for a link at any moment: then this ends, and nothing outside is touched. */
function unlock() {
  const fs = require('node:fs'), { O_RDONLY, O_DIRECTORY, O_NOFOLLOW } = fs.constants, which = s => `${s.dev} ${s.ino}`, here = () => which(fs.lstatSync('.', { bigint: true }));
  const into = (name, want) => {
    let fd; try { fd = fs.openSync(name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW); } catch (e) { if (e.code !== 'EACCES' || !fs.lchmodSync) return; /* nobody may even read it. A Mac can change the right of exactly this name, also when it is a link by now */ fs.lchmodSync(name, 0o700); try { fd = fs.openSync(name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW); } catch { return; } }
    let id; try { id = which(fs.fstatSync(fd, { bigint: true })); if (want && id !== want) process.exit(1); fs.fchmodSync(fd, 0o700); } finally { fs.closeSync(fd); }
    const up = here(); process.chdir(name); if (here() !== id) process.exit(1);
    for (const e of fs.readdirSync('.', { withFileTypes: true })) if (e.isDirectory()) into(e.name); process.chdir('..'); if (here() !== up) process.exit(1);
  }; into(process.argv[1], process.argv[2]);
}
/* Takes a folder away beside the other work: a copy can have hundreds of thousands of files, and one step for all of them would hold everything up for that long. rm keeps hold of each folder it goes into, so nothing inside can be swapped for a link.
   Some programs leave folders that nobody may write in (the module cache of Go, for example). Those get that right first (unlock), or nothing in them could be deleted. */
export async function wipe(dir, run = execFile) {
  if (WIN) return fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 25, retryDelay: 200 }); const look = () => fs.lstatSync(dir, { bigint: true, throwIfNoEntry: false }), go = (cmd, args, o = {}) => new Promise(r => run(cmd, args, { maxBuffer: 64 << 20, ...o }, (e, out, err) => r(String(err || e?.message || '').trim().split('\n')[0])));
  const was = look(); if (!was) return; let why = await go('/bin/rm', ['-rf', '--', dir]); if (!look()) return;
  if (was.isDirectory()) { await go(process.execPath, ['-e', `(${unlock})()`, '--', path.basename(dir), `${was.dev} ${was.ino}`], { cwd: path.dirname(dir), env: { ELECTRON_RUN_AS_NODE: '1' } }); why = await go('/bin/rm', ['-rf', '--', dir]); } if (look()) throw new Error(why || 'It is still there.');
}
export const CLAUDE = [path.join('@anthropic-ai', 'claude-code', 'bin', 'claude.exe')];

/* A program that BotMates started must not live on when BotMates is gone all of a sudden, after a crash or a forced end. A tiny shell waits on a pipe that only BotMates holds: when that closes, it ends the program.
   It looks again until nobody is left: a program that is starting another one in that very moment would leave it behind.
   group: with everything the program has started. grace: seconds in which it may end by itself first. When the program ends by itself, the shell goes too. */
export function guard(child, group = false, grace = 0) {
  if (WIN || !child.pid) return child; const w = spawn('/bin/sh', ['-c', `read -r _; i=0; while [ $i -lt ${grace * 5} ]; do kill -0 "$1" || exit; sleep 0.2; i=$((i+1)); done; for i in 1 2 3 4 5 6; do kill -KILL "$1" || exit; sleep 0.2; done`, 'botmates-guard', group ? `-${child.pid}` : String(child.pid)], { stdio: ['pipe', 'ignore', 'ignore'], detached: true });
  w.on('error', () => {}); w.stdin.on('error', () => {}); w.unref(); w.stdin.unref?.(); child.once('close', () => w.kill('SIGKILL')); return child;
}
/* Which folder it is, whatever its name says a moment later. Empty: a link, no folder, or one of another user. */
export const identity = d => { try { const s = fs.lstatSync(d, { bigint: true }); return s.isDirectory() && (WIN || s.uid === BigInt(process.getuid())) ? `${s.dev} ${s.ino}` : ''; } catch { return ''; } };
/* A folder and the one it lies in, held fast by their numbers, for discard(). Looked up once: afterwards nobody follows the path again. */
export function pin(folder) { const id = identity(folder); if (!id) return null; try { const up = fs.realpathSync.native(path.dirname(folder)), s = fs.statSync(up, { bigint: true }); return { name: path.basename(folder), id, up, upId: `${s.dev} ${s.ino}` }; } catch { return null; } }
/* This runs in a program of its own that stands in the folder above, so it uses nothing from here. A name without a path always means the same place there, whatever is swapped further up. */
function carry() {
  const fs = require('node:fs'), path = require('node:path'), WIN = process.platform === 'win32', [name, id, up, upId, room] = process.argv.slice(1), end = said => process.stdout.write(said), look = d => fs.lstatSync(d, { bigint: true, throwIfNoEntry: false }), which = d => { const s = look(d); return s?.isDirectory() ? `${s.dev} ${s.ino}` : ''; };
  if (process.cwd() !== up || which('.') !== upId) return end('other'); if (!look(name)) return end('gone'); if (which(name) !== id) return end('other');
  const own = fs.mkdtempSync(path.join(room, 'bm-gone-')), at = path.join(own, 'unsure'), mine = path.join(own, 'mine');
  try {
    for (let i = 0; ; i++) try { fs.renameSync(name, at); break; } catch (e) { if (!WIN || i > 9) return end('left'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); }   /* Windows holds a file a moment longer; another disk never works */
    /* Something else came. It goes back to the same name in the same place, and never over anything that lies there now. */
    if (which(at) !== id) try { const s = look(at); if (look(name)) throw new Error('taken'); if (s.isDirectory()) fs.renameSync(at, name); else if (s.isSymbolicLink()) { fs.symlinkSync(fs.readlinkSync(at), name); fs.unlinkSync(at); } else { fs.linkSync(at, name); fs.unlinkSync(at); } return end('other'); } catch { return end(`kept ${path.resolve(at)}`); }
    fs.renameSync(at, mine); if (WIN) fs.rmSync(mine, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); else require('node:child_process').spawnSync('/bin/rm', ['-rf', '--', mine], { stdio: 'ignore' });   /* rm keeps hold of each folder it goes into, so nothing inside can be swapped for a link either */
    end(look(mine) ? 'left' : 'gone');
  } finally { try { fs.rmdirSync(own); } catch { /* what could not go back or not be deleted stays here */ } }
}
/* Deletes exactly the pinned folder. Between a look and the deleting, somebody could put another folder or a link in its place or further up. So it is first moved to where only BotMates goes, looked at again there, and deleted there.
   room: a private folder of BotMates; without one, a new one beside the folder, for folders that BotMates made itself. On another disk it cannot be moved, and stays. Says whether it is gone.
   The program is the one that runs BotMates: Node, or in the packed app the app itself, which works as Node with that setting. */
export function discard(p, room = '', run = spawnSync) {
  if (!p) return false; const { SystemRoot, TEMP, TMP } = process.env, r = run(process.execPath, ['-e', `(${carry})()`, '--', p.name, p.id, p.up, p.upId, room && path.resolve(room)], { cwd: p.up, encoding: 'utf8', timeout: 60000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ELECTRON_RUN_AS_NODE: '1', ...(WIN ? { SystemRoot, TEMP, TMP } : {}) } }), said = String(r.stdout || '');
  if (said.startsWith('kept ')) console.error(`Another folder was in the place of one that BotMates wanted to delete, and its place is taken now. It is unharmed here: ${said.slice(5)}`); return said === 'gone';
}
const erase = d => { if (WIN) return fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); try { execFileSync('/bin/rm', ['-rf', '--', d], { stdio: 'ignore', timeout: 20000 }); } catch { /* it is tried again at the next start */ } };
/* what was on its way out when BotMates was killed */
export function eraseRest(room) { let all; try { all = fs.readdirSync(room); } catch { return; } for (const n of all) if (/^bm-gone-\w{6}$/.test(n)) { const own = path.join(room, n), mine = path.join(own, 'mine'); if (identity(own) && identity(mine)) erase(mine); try { fs.rmdirSync(own); } catch { /* not empty */ } } }
/* A folder that must be gone when BotMates is, such as the profile of a browser with its history and cookies. Another tiny shell deletes it when BotMates ends before it could. A browser that is just ending writes once more, on a busy computer after many seconds, and would make the folder again. So the shell waits until no program names the folder as its profile, and goes on until it has stayed empty for a while, two minutes at most.
   The shell stands in the folder from the beginning and empties the place where it stands, not a name: whoever swaps the name for a link or another folder gains nothing.
   It looks whether the folder is empty, because find on a Mac says "done" also when something could not be deleted. Give the path of a folder that BotMates has just made. Call what comes back once the folder is deleted. Windows has no such shell; there ownerless() finds the folder at the next start. */
export function clearAfter(folder) {
  const id = identity(folder); if (WIN || !id) return () => {}; const w = spawn('/bin/sh', ['-c', `set -- "$1" "$2" $(ls -di .); [ "$2" = "$3" ] || exit; read -r _; i=0; e=0; while [ $i -lt 240 ] && [ $e -lt 4 ]; do i=$((i+1)); case "$(ps -axww -o args=)" in *"--user-data-dir=$1"*) e=0; sleep 0.5; continue;; esac; if [ -z "$(ls -A .)" ]; then e=$((e+1)); else e=0; find . -mindepth 1 -delete; [ -z "$(ls -A .)" ] || find . -type d -execdir chmod u+rwx {} \\;; fi; sleep 0.5; done; find . -mindepth 1 -delete; [ "$1" -ef . ] && rmdir "$1"`, 'botmates-clear', folder, id.split(' ')[1]], { cwd: folder, stdio: ['pipe', 'ignore', 'ignore'], detached: true });
  w.on('error', () => {}); w.stdin.on('error', () => {}); w.unref(); w.stdin.unref?.(); return () => w.kill('SIGKILL');
}
/* Folders of ours carry the number of the program that made them: name-<number>-xxxxxx. Only those whose maker does not live any more are given; when the number is in use again, the folder waits for a later start. */
export function ownerless(dir, name) {
  const lives = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } }; let all; try { all = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return all.filter(e => { const m = e.isDirectory() && e.name.startsWith(`${name}-`) && /^(\d+)-\w{6}$/.exec(e.name.slice(name.length + 1)); return m && !lives(Number(m[1])); }).map(e => path.join(dir, e.name));
}
/* The same without a gap. A guard that is started second comes too late when BotMates ends in that very moment (on Linux that is easy to hit). So one shell starts the guard and then becomes the program itself, under the same number.
   The program is asked first and has three seconds to end what it started itself. A line on the fourth pipe says that it ended and nothing is left to do. */
const WITH_GUARD = `(trap '' HUP INT TERM; read -r _ <&3 && exit 0; kill -TERM $$; for i in 1 2 3; do sleep 1; kill -0 $$ || exit 0; done; kill -KILL $$) </dev/null >/dev/null 2>&1 & exec "$@" 3<&-`;
export function spawnGuarded(command, args, options) {
  if (WIN) return spawn(command, args, options); const c = spawn('/bin/sh', ['-c', WITH_GUARD, 'botmates-guard', command, ...args], { ...options, stdio: [...options.stdio, 'pipe'] }), line = c.stdio[3];
  line?.on('error', () => {}); line?.unref?.(); c.once('exit', () => line?.end('done\n')); return c;
}
