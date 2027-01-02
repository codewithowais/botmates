/* Several tasks at once. Each task works in its own full copy of the project, so tasks cannot disturb each other or the project.
   The copy is made by the disk (APFS clone), so it is quick and takes almost no space, and it has everything: installed packages, settings, unsaved work.
   Nothing reaches the project until the owner adds the finished task to it. That step merges, so two tasks may even change the same file. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { known } from './known.js';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { UserError, namesIn, textOf } from './store.js';
import { weigh } from './space.js';
import { MAC, WIN, cloneWhole, copyFolder, git as program, wipe } from './platform.js';
import { planAdd, planUndo, carryOut, backOut, readNote } from './together.js';

/* No Git command may hold a project for ever, for example because a pipe lies where a file should be. First asked to end, so it can tidy up. */
export const patience = { ms: 5 * 60e3 };
/* A new Windows computer has no Git, and a new Mac only a stand-in that asks for it. The system's own words ("spawn git ENOENT") help nobody. A folder that is gone gives the same code, so that is looked at first. */
export function noGit(e, err = '', cwd = '', mac = MAC) {
  if (e.code === 'ENOENT' && (!cwd || fs.existsSync(cwd))) return 'BotMates needs Git for tasks, and it is not on this computer yet. Get it from git-scm.com/downloads, install it, and try again.';
  return mac && /xcode-select|xcrun: error: invalid active developer path/.test(err) ? 'Git on this Mac is not ready yet. Open Terminal, run xcode-select --install, press Install, and try again when it is finished.' : '';
}
/* A full disk stops everything on a computer, so a copy is not begun when it would not fit, with some room left for the work itself. On a Mac a copy shares its files with the project and takes hardly anything. Elsewhere the project is weighed, but only when the disk is not nearly empty anyway. '' when there is room. */
const LEFT = 1e9, PLENTY = 50e9, gb = n => `${(Math.max(0, n) / 1e9).toFixed(1)} GB`;
export async function tooFull(from, to, { shares = MAC, free = d => { const s = fs.statfsSync(d); return s.bavail * s.bsize; }, size = async d => (await weigh(d)).size, what = 'another task' } = {}) {
  let left; try { left = free(to); } catch { return ''; } if (left >= PLENTY || shares && left >= LEFT) return ''; const need = (shares ? 0 : await size(from)) + LEFT;
  return left >= need ? '' : `The disk is too full for ${what}. A copy of this project needs ${gb(need)}, and ${gb(left)} are free. Settings, Storage shows what BotMates can clear.`;
}
const full = e => e?.code === 'ENOSPC' || /No space left on device|not enough space on the disk/i.test(e?.message || '') ? new UserError('The disk is full, so the copy for this task was taken away again. Settings, Storage shows what BotMates can clear.') : e;
const run = (cmd, args, opt = {}) => new Promise((resolve, reject) => {
  let late = null; const p = execFile(cmd, args, { maxBuffer: 256 << 20, windowsHide: true, ...opt }, (e, out, err) => { clearTimeout(t); clearTimeout(late); if (late) reject(new UserError('Git took too long and was stopped. Something in the files of this task may block it, for example a pipe where a file should be.')); else if (e && noGit(e, err, opt.cwd)) reject(new UserError(noGit(e, err, opt.cwd))); else if (e && !opt.ok?.includes(e.code)) reject(Object.assign(new Error((err || e.message).trim().slice(0, 600)), { code: e.code })); else resolve({ out, code: e ? e.code : 0 }); });
  const t = setTimeout(() => { late = setTimeout(() => p.kill('SIGKILL'), 3000); p.kill(); }, patience.ms); if (opt.input !== undefined) { p.stdin.on('error', () => {}); p.stdin.end(opt.input); }
  if (opt.begun) opt.begun(p.pid);
});
const BASE = 'refs/botmates/base';
const MADE = ['dist/', 'build/'], SKIP = ['node_modules/', '.env', '.env.*', '!.env.example', ...MADE, '.next/', '.venv/', 'venv/', '__pycache__/', '.DS_Store'];

/* ---- the Git folder of a task ----
   The copy belongs to the agent, with everything in its .git: settings, links, names. Git runs here outside the agent's sandbox, so it never uses that folder. Each task has a second Git folder beside the copy,
   which only BotMates writes: its settings, the state the task began with, the points to go back to and the last looks are there. The copy is only the files that are looked at.
   "index" in it always holds the files of the base. So the agent can ask this folder itself what the task changed (see taskNote), and nothing has to be written into the copy for that. */
const real = d => !!fs.lstatSync(d, { throwIfNoEntry: false })?.isDirectory(), HASH = /^([0-9a-f]{40}|[0-9a-f]{64})$/;
export const roomOf = copy => path.join(path.dirname(copy), '.botmates-git');
const around = (copy, tree) => { const env = {}; for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/i.test(k) || /^GIT_(CONFIG_(GLOBAL|SYSTEM|NOSYSTEM)|EXEC_PATH)$/i.test(k)) env[k] = v;
  return { ...env, GIT_DIR: roomOf(copy), GIT_WORK_TREE: tree, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', GIT_AUTHOR_NAME: 'BotMates', GIT_AUTHOR_EMAIL: 'botmates@localhost', GIT_COMMITTER_NAME: 'BotMates', GIT_COMMITTER_EMAIL: 'botmates@localhost' }; };
/* A .gitattributes in the files can only name a program; what the name means stands in the settings, and those are BotMates' own and the owner's. */
const CALM = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'core.logAllRefUpdates=false', 'core.quotePath=false', 'core.autocrlf=false', ...(WIN ? ['core.longpaths=true'] : []), 'commit.gpgsign=false', 'advice.addEmbeddedRepo=false', 'submodule.recurse=false', 'diff.ignoreSubmodules=all', 'gc.auto=0'].flatMap(x => ['-c', x]);
/* Every command passes here, right before it starts: the copy must be the folder that was made for the task, not a link that took its place, or Git would write where it leads.
   What is left is the moment between this look and the command. To use it, somebody must be able to rename the copy, so to write in the folder around it. In the sandbox the agent cannot do that; without
   a sandbox it can write everywhere by itself and needs no help from Git. Another name for the copy while Git works would not close it: a program that is already inside keeps its place. */
function there(copy) {
  let at = null; try { at = String(plainFile(path.join(roomOf(copy), PLACE))); if (real(copy) && fs.realpathSync(copy) === at) return; } catch { /* not there */ }
  throw new UserError('The folder of this task was moved or replaced, so BotMates does not touch it. Your project is as it was.');
}
const PLACE = 'place', WRITES = 'writes', IGNORE = '--ignore-submodules=all';
/* These add objects to the room. Two looks at the same task at once find the same new objects, and on Windows the second Git cannot put its file where the first one has just put the same: "unable to write file".
   So they go one after another in each room; whatever only reads waits for nobody. A program of somebody else, such as a virus scanner, can hold a file too, for a moment: then once more, which changes nothing that was done. */
const ADDS = new Set(['add', 'write-tree', 'commit-tree', 'merge-tree', 'apply']), HELD = /unable to write file/, turns = new Map();
const inTurn = (copy, job) => { const mine = (turns.get(copy) || Promise.resolve()).then(job), end = mine.catch(() => {}); turns.set(copy, end); end.then(() => { if (turns.get(copy) === end) turns.delete(copy); }); return mine; };
async function git(copy, tree, args, { index, ok, input, same, raw, begun, env: more } = {}) {
  await settle(copy); const env = { ...around(copy, tree), ...more }; there(copy); if (index) env.GIT_INDEX_FILE = index; if (args[0] === 'diff') args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', IGNORE, ...args.slice(1)];
  const go = () => run(program(), [...CALM, ...(same ? SAME : []), ...args], { cwd: tree, env, ok, input, begun, ...(raw ? { encoding: 'buffer' } : {}) });
  return ADDS.has(args.find(a => !a.startsWith('--'))) ? inTurn(copy, async () => { there(copy); try { return await go(); } catch (e) { if (!HELD.test(e.message)) throw e; console.error('Git tries once more to write:', e.message); await new Promise(r => setTimeout(r, 250)); there(copy); return go(); } }) : go();
}
/* What Git writes for a moment only, such as maintenance.lock after a commit: it may be gone again before it is copied */
const PASSING = /\.lock$|^tmp_|^\.tmp-/;
/* Only folders and normal files, never a link or a pipe. Git never changes an object, so a second name for the same file is enough, except where the agent can write to it. */
async function gather(from, to, link, skip = []) {
  if (!real(from)) return; fs.mkdirSync(to, { recursive: true }); const all = (await fs.promises.readdir(from, { withFileTypes: true })).filter(e => !skip.includes(e.name)), one = async f => { const a = path.join(from, f), b = path.join(to, f); if (link) try { return await fs.promises.link(a, b); } catch { /* another disk, or too many names */ } try { await fs.promises.copyFile(a, b, fs.constants.COPYFILE_FICLONE); } catch (e) { if (e.code !== 'ENOENT' || !PASSING.test(f)) throw e; } };
  const files = all.filter(e => e.isFile()).map(e => e.name); for (let i = 0; i < files.length; i += 64) { const bad = (await Promise.allSettled(files.slice(i, i + 64).map(one))).find(r => r.reason); if (bad) throw bad.reason; }   /* not before all have ended: Windows removes no file that is still written */
  for (const e of all) if (e.isDirectory()) await gather(path.join(from, e.name), path.join(to, e.name), link);
}
/* The same for a whole folder, for a new task. A second name for each of 6,000 loose objects takes a Mac over a second; its disk copies all of them in one step. That step takes everything as it is, links and pipes too.
   So it goes under a name nobody uses yet, beside the place it is for and out of the agent's reach, and what is neither a folder nor a normal file is taken out before Git gets it; a folder that nobody may write in gets that right, as a new one has. Whatever does not work ends in the way above. */
export async function gatherAll(from, to, skip = [], clone = MAC && cloneWhole) {
  if (!real(from)) return; const all = `${to}-${randomUUID()}`, sift = d => { fs.chmodSync(d, 0o755); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) sift(path.join(d, e.name)); else if (!e.isFile()) fs.unlinkSync(path.join(d, e.name)); };
  if (clone) try { if (await clone(from, all, true) && real(all)) { sift(all); for (const n of skip) fs.rmSync(path.join(all, n), { recursive: true, force: true }); fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(all, to); return; } } catch { /* one by one */ } finally { fs.rmSync(all, { recursive: true, force: true }); }
  await gather(from, to, !WIN, skip);
}
/* Made under another name and then renamed, so a half one is never used. */
async function build(copy, format, fill) {
  const g = roomOf(copy), half = `${g}-${randomUUID()}`;
  try { await run(program(), [...CALM, 'init', '-q', '-b', 'main', '--template=', `--object-format=${format}`], { cwd: copy, env: { ...around(copy, copy), GIT_DIR: half } }); fs.mkdirSync(path.join(half, 'info'), { recursive: true }); fs.mkdirSync(path.join(half, 'objects', 'info'), { recursive: true }); await fill(half); if (!real(copy)) throw new UserError('The copy of this task is gone.'); fs.writeFileSync(path.join(half, PLACE), fs.realpathSync(copy)); fs.renameSync(half, g); }
  catch (e) { fs.rmSync(half, { recursive: true, force: true }); throw e; }
}
/* A task from before 0.10 has all this in its copy. It is taken over once: objects as plain files, and names only where a commit stands behind them. Git does not run in the old folder, and its settings stay there. */
const moving = new Map();
function settle(copy) {
  if (real(roomOf(copy))) return; if (!real(copy)) throw new UserError('The copy of this task is gone.');
  if (!moving.has(copy)) moving.set(copy, (async () => {
    const g = path.join(copy, '.git'), names = new Map(), root = path.join(g, 'refs', 'botmates'), look = at => { if (real(path.join(root, at))) for (const e of fs.readdirSync(path.join(root, at), { withFileTypes: true })) { const f = at ? `${at}/${e.name}` : e.name; if (e.isDirectory() && !at) look(f); else if (e.isFile()) names.set(f, String(plainFile(path.join(root, f))).trim()); } };
    if (!real(g)) throw new UserError('The Git folder of this task is gone, so its changes cannot be found.');
    for (const l of String(plainFile(path.join(g, 'packed-refs')) ?? '').split('\n')) { const m = /^(\S+) refs\/botmates\/(\S+)$/.exec(l); if (m) names.set(m[2], m[1]); } look('');
    const base = names.get('base'); if (!HASH.test(base)) throw new UserError('This task has no start to compare with any more. Start it again.');
    await build(copy, base.length === 64 ? 'sha256' : 'sha1', async half => {
      await gather(path.join(g, 'objects'), path.join(half, 'objects'), false, ['info']); await gather(path.join(g, 'lfs', 'objects'), path.join(half, 'lfs', 'objects'), false);
      fs.writeFileSync(path.join(half, 'info', 'exclude'), plainFile(path.join(g, 'info', 'exclude')) ?? '');
      /* Repositories inside the task were kept as links to a commit. They are taken out of every state before anything looks at the files: Git would start a second Git in them, with their settings. */
      const index = path.join(half, 'index'), env = { ...around(copy, copy), GIT_DIR: half, GIT_INDEX_FILE: index }, go = async (a, o) => (await run(program(), [...CALM, ...a], { cwd: copy, env, ...o })).out.trim(), done = new Map();
      const clean = async (id, deep) => { if (done.has(id)) return done.get(id); await go(['read-tree', `${id}^{tree}`]); const parent = deep && await go(['rev-parse', '--verify', '-q', `${id}^1`], { ok: [1] }), inside = links(await go(['ls-files', '-s', '-z'])); let to = id;
        if (inside.length) { await go(['update-index', '--force-remove', '-z', '--stdin'], { input: inside.join('\0') + '\0' }); to = null; } const tree = !to && await go(['write-tree']), up = parent ? await clean(parent) : ''; if (!to || up !== (parent || '')) to = await go(['commit-tree', tree || `${id}^{tree}`, ...(up ? ['-p', up] : []), '-m', 'BotMates']); done.set(id, to); return to; };
      for (const [n, id] of names) if (n !== 'base' && /^(undo|point\/\d+)$/.test(n) && HASH.test(id)) try { await go(['update-ref', `refs/botmates/${n}`, await clean(id, true)]); } catch { /* a point that is damaged is only not there */ }
      const from = await clean(base); await go(['update-ref', BASE, from]); await go(['read-tree', from]);
    });
  })().finally(() => moving.delete(copy)));
  return moving.get(copy);
}
/* Git's index knows each file by its size, times and place on the disk, and reads only files where one of them is new. In a copy every place on the disk is new,
   so with the copy's own index all files were read each time. The index of the last look is kept instead. */
const looks = new Set();
/* The time of an index says which files may have changed in the same moment it was written, so it goes along. */
const takeIndex = (from, to) => { const { mtimeMs } = fs.statSync(from); fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE); fs.utimesSync(to, mtimeMs / 1000 - .01, mtimeMs / 1000 - .01); };
/* A copy that was just made: same size and time means the same file */
const SAME = ['-c', 'core.checkStat=minimal', '-c', 'core.trustctime=false'];
/* The first link on the way to this file, or nothing */
const linkTo = (folder, f) => { const p = f.split('/').slice(0, -1); for (let i = 1; i <= p.length; i++) { const d = p.slice(0, i).join('/'); if (fs.lstatSync(path.join(folder, d), { throwIfNoEntry: false })?.isSymbolicLink()) return d; } return ''; };
/* Windows has a second kind of link for folders (a junction). Git takes it for a normal folder and would read and write where it leads. So what lies behind one belongs to no state.
   Git is told that before it reads a file: first only names are listed. Gives back the links. */
const linked = async (copy, folder, index) => {
  if (!WIN) return []; const list = async (...o) => (await git(copy, folder, ['ls-files', '-z', ...o], { index })).out.split('\0').filter(Boolean), ways = new Map(), behind = f => { const d = path.posix.dirname(f); if (!ways.has(d)) ways.set(d, linkTo(folder, f)); return ways.get(d); };
  const out = (await list('-c')).filter(behind); if (out.length) await git(copy, folder, ['update-index', '--force-remove', '-z', '--stdin'], { index, input: out.join('\0') + '\0' });
  (await list('-o', '--exclude-standard')).forEach(behind); return [...new Set(ways.values())].filter(Boolean);
};
/* A folder that has to make room for a file is emptied by Git, and that may not go on behind a link in it. */
const holdsLink = d => { const s = fs.lstatSync(d, { throwIfNoEntry: false }); return !!s && (s.isSymbolicLink() || s.isDirectory() && fs.readdirSync(d).some(f => holdsLink(path.join(d, f)))); };
/* Another repository in here, whose files Git does not show: they are in no state. */
const isRepo = d => !!fs.lstatSync(path.join(d, '.git'), { throwIfNoEntry: false }), holdsRepo = d => real(d) && (isRepo(d) || fs.readdirSync(d).some(f => holdsRepo(path.join(d, f))));
const repoAt = (folder, f) => { const p = f.split('/'); for (let i = 1; i < p.length; i++) { const d = p.slice(0, i).join('/'); if (!real(path.join(folder, d))) return ''; if (isRepo(path.join(folder, d))) return d; } return holdsRepo(path.join(folder, f)) ? f : ''; };
/* Before anything is written: nothing goes through such a link, and none is replaced. A link that Git knows as a link stands in the state it had before; one that only seems to be a new name is a junction. */
async function open(copy, folder, from, to) {
  if (!WIN && folder === copy) return; const p = (await git(copy, copy, ['diff', '--name-status', '--no-renames', '-z', from, to])).out.split('\0');
  if (folder !== copy) for (let i = 0; i + 1 < p.length; i += 2) { const at = p[i] === 'D' ? '' : repoAt(folder, p[i + 1]); if (at) throw new UserError(`"${at}" in the project is another repository or holds one, so BotMates writes nothing there. Move it away first, then try again.`); }
  if (!WIN) return;
  for (let i = 0; i + 1 < p.length; i += 2) { const f = p[i + 1], at = linkTo(folder, f) || ((p[i] === 'A' || p[i] !== 'D' && real(path.join(folder, f))) && holdsLink(path.join(folder, f)) ? f : ''); if (at) throw new UserError(`"${at}" is a link to another place or holds one, so BotMates writes nothing there. Remove the link first, then try again.`); }
}
/* Repositories inside the folder. They are never kept in an index: Git would start a second Git inside them, with their settings, at the next look. */
const links = out => out.split('\0').filter(l => l.startsWith('160000')).map(l => l.slice(l.indexOf('\t') + 1)), inner = async (copy, folder, index) => links((await git(copy, folder, ['ls-files', '-s', '-z'], { index })).out);
const strip = async (copy, folder, index, out) => { const nested = out === undefined ? await inner(copy, folder, index) : links(out); if (nested.length) await git(copy, folder, ['update-index', '--force-remove', '-z', '--stdin'], { index, input: nested.join('\0') + '\0' }); return nested; };
/* On a Mac and on Windows "button.js" and "Button.js" are one file, and Git keeps the name it knew first. So a new name that differs only there would be lost, and the app would break where they are two.
   The names of the folder on the disk are the right ones. */
const loose = copy => /^\s*ignorecase\s*=\s*true\s*$/im.test(String(plainFile(path.join(roomOf(copy), 'config')) || ''));
const fold = f => f.normalize('NFC').toLowerCase();
async function rename(copy, folder, index, out) {
  if (!loose(copy)) return; const rows = out.split('\0'), dirs = new Map([['', '']]), held = new Map(), lines = []; let names = null;
  /* nearly every name is there letter by letter, and only what is not is looked at closer */
  const list = d => { if (!held.has(d)) { let all = []; try { all = fs.readdirSync(path.join(folder, d)); } catch { /* a link or a file by now */ } held.set(d, new Set(all)); } return held.get(d); };
  const one = (d, n) => { const all = list(d); if (all.has(n)) return n; const like = [...all].filter(x => fold(x) === fold(n)); return like.length === 1 && like[0].normalize('NFC') !== n.normalize('NFC') ? like[0] : n; };
  const split = f => { const i = f.lastIndexOf('/'); return [i < 0 ? '' : f.slice(0, i), f.slice(i + 1)]; }, dirOf = d => { if (!dirs.has(d)) { const [up, n] = split(d), at = dirOf(up); dirs.set(d, at ? `${at}/${one(at, n)}` : one(at, n)); } return dirs.get(d); };
  for (const l of rows) {
    if (!l || l.startsWith('160000')) continue; const at = l.indexOf('\t'), f = l.slice(at + 1), [d, n] = split(f), dir = dirOf(d), is = one(dir, n); if (dir === d && is === n) continue;
    const to = dir ? `${dir}/${is}` : is; names ||= new Set(rows.map(x => x.slice(x.indexOf('\t') + 1))); if (names.has(to)) continue; const [mode, id] = l.slice(0, at).split(' '); lines.push(`0 ${'0'.repeat(id.length)}\t${f}`, `${mode} ${id}\t${to}`);
  }
  if (!lines.length) return; await git(copy, folder, ['update-index', '-z', '--index-info'], { index, input: lines.join('\0') + '\0' }); await git(copy, folder, ['update-index', '-q', '--refresh'], { index, ok: [1] });   /* so that Git knows them as unchanged when it writes there */
}
/* Is this file of the folder on the disk? Not one that is only reached through a link in the way: that lies somewhere else. */
const onDisk = (folder, f) => { try { const at = path.join(folder, f), s = fs.lstatSync(at); return !linkTo(folder, f) && !s.isDirectory() && !(WIN && s.isSymbolicLink() && fs.statSync(at, { throwIfNoEntry: false })?.isDirectory()); } catch { return false; } };
/* The files in a folder as they are now, as a commit that no branch knows. The index stays, for a safe update of the same folder.
   from: the index of the folder this copy was just made from. */
/* Ignored files of the owner that were taken into a state once, by name. As long as the project ignores them they are not followed: not after an undo either, when what was compared with still holds them. */
const SEEN = 'revealed', seen = copy => new Set((plainFile(path.join(roomOf(copy), SEEN)) || '').toString().split('\0').filter(Boolean));
async function snapshot(copy, folder, from) {
  await settle(copy); const g = roomOf(copy), index = path.join(g, `now-${randomUUID()}`), own = path.join(g, 'index'), kept = path.join(g, `look-${folder === copy ? 'copy' : 'project'}`);
  const done = () => { for (const f of [index, `${index}.lock`, `${index}.kept`]) fs.rmSync(f, { force: true }); };
  try {
    /* Windows gives Git neither the time a file was swapped nor its number, so a file with the size and time of another could go unseen: there all files are read. */
    const again = !WIN && !from && looks.has(kept) && fs.existsSync(kept);
    if (from) takeIndex(from, index); else if (again) takeIndex(kept, index); else if (fs.existsSync(own)) takeIndex(own, index);
    if (fs.existsSync(index)) await strip(copy, folder, index);   /* before Git looks at the files, not only after it */
    const ours = folder === copy ? new Set() : seen(copy), ignored = async index => (await git(copy, folder, ['ls-files', '-c', '-i', '--exclude-standard', '-z'], { index })).out.split('\0').filter(Boolean);
    if (ours.size && fs.existsSync(index)) { const out = (await ignored(index)).filter(f => ours.has(f)); if (out.length) await git(copy, folder, ['update-index', '--force-remove', '-z', '--stdin'], { index, input: out.join('\0') + '\0' }); }
    /* An ignored file belongs to it only when it was part of the project at the start. The index of the base knows that: the kept one is put right in both directions. */
    if (again) {
      const [now, all] = await Promise.all([ignored(index), ignored(own)]), hand = all.filter(f => !ours.has(f)), has = new Set(now), wanted = new Set(hand), out = now.filter(f => !wanted.has(f));
      if (out.length) await git(copy, folder, ['update-index', '--force-remove', '-z', '--stdin'], { index, input: out.join('\0') + '\0' });
      const back = hand.filter(f => !has.has(f) && onDisk(folder, f));
      if (back.length) await git(copy, folder, ['--literal-pathspecs', 'add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { index, input: back.join('\0') });
    }
    const far = await linked(copy, folder, index); await git(copy, folder, ['add', '-A', ...(far.length ? ['--pathspec-from-file=-', '--pathspec-file-nul'] : [])], { index, same: !!from, input: far.length ? [':(top)', ...far.map(d => `:(top,exclude,literal)${d}`)].join('\0') : undefined });
    const { out } = await git(copy, folder, ['ls-files', '-s', '-z'], { index }), nested = await strip(copy, folder, index, out); await rename(copy, folder, index, out);
    if (!from && fs.existsSync(index)) { takeIndex(index, `${index}.kept`); fs.renameSync(`${index}.kept`, kept); looks.add(kept); }
    const tree = (await git(copy, folder, ['write-tree'], { index })).out.trim();
    return { index, tree, commit: await commit(copy, tree), done, nested };
  } catch (e) { done(); throw e; }
}
/* Files that Git ignores belong to no state. But where a step is about to write or delete one (a task may have changed the rules), what lies there is the owner's: an .env with passwords, for example.
   lying: which of them are in the way of these states. reveal: where one differs, it is a clash, and its text stays out of the folder of the task, which agents can read. One that is the same in a known state gives
   nothing away: it is taken into the state that was just looked at, and taking the step out brings it back. part: after a step that was cut off the others are taken in all the same, and so is one that is only the beginning of a known text. */
async function lying(copy, folder, now, to) {
  /* what the state holds is no ignored file: a file that becomes a folder, a folder that becomes a file, or a name that only gets other capitals */
  let has = null; const key = loose(copy) ? fold : f => f, held = async () => has ||= new Set((await git(copy, copy, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', now.commit])).out.split('\0').filter(Boolean).map(key));
  const whole = (n, all) => fs.readdirSync(path.join(folder, n), { withFileTypes: true }).every(e => e.isDirectory() ? whole(`${n}/${e.name}`, all) : all.has(key(`${n}/${e.name}`)));
  const at = new Set(); for (const t of to) for (const f of await only(copy, t, now.commit)) { const p = f.split('/'); for (let i = 1; i <= p.length; i++) { const n = p.slice(0, i).join('/'), s = fs.lstatSync(path.join(folder, n), { throwIfNoEntry: false }); if (!s) break; if (i < p.length && s.isDirectory()) { if (isRepo(path.join(folder, n))) break; continue; } if (s.isDirectory() && holdsRepo(path.join(folder, n))) break;   /* open() refuses both before a file is written */
    if ((s.isDirectory() || s.isFile() || s.isSymbolicLink()) && !(WIN && holdsLink(path.join(folder, n)))) { const all = await held(); if (!(s.isDirectory() ? whole(n, all) : all.has(key(n)))) at.add(n); } break; } }
  return [...at];
}
async function differing(copy, folder, at, known) {
  if (!at.length) return []; const has = new Map(at.map(f => [f, new Set()])), files = [], is = new Map();
  for (const t of known) for (const l of (await git(copy, copy, ['ls-tree', '-r', '-z', '--full-tree', t])).out.split('\0')) { const m = /^(\d+) blob ([0-9a-f]+)\t([\s\S]+)$/.exec(l); if (m) has.get(m[3])?.add(`${m[1] === '120000' ? 'link' : 'file'} ${m[2]}`); }
  for (const f of at) { const p = path.join(folder, f), s = fs.lstatSync(p, { throwIfNoEntry: false }); if (!has.get(f).size || !s) continue; if (s.isSymbolicLink()) is.set(f, `link ${(await git(copy, folder, ['hash-object', '--no-filters', '--stdin'], { input: fs.readlinkSync(p) })).out.trim()}`); else if (s.isFile() && !/[\r\n"]/.test(f)) files.push(f); }
  if (files.length) { const ids = (await git(copy, folder, ['hash-object', '--no-filters', '--stdin-paths'], { input: files.join('\n') + '\n' })).out.trim().split('\n'); files.forEach((f, i) => is.set(f, `file ${ids[i]}`)); }
  return at.filter(f => !has.get(f).has(is.get(f)));
}
async function begun(copy, folder, f, known) {
  const is = plainFile(path.join(folder, f)); if (!is) return false;
  for (const t of known) { const { out, code } = await git(copy, copy, ['cat-file', 'blob', `${t}:${f}`], { raw: true, ok: [128] }); if (!code && is.length < out.length && out.subarray(0, is.length).equals(is)) return true; } return false;
}
async function reveal(copy, folder, now, to, { known = to, part = false } = {}) {
  let at = await lying(copy, folder, now, to), other = await differing(copy, folder, at, known);
  if (part) { const own = []; for (const f of other) if (!await begun(copy, folder, f, known)) own.push(f); other = own; at = at.filter(f => !own.includes(f)); }
  if (!at.length || (other.length && !part)) return other; const list = path.join(roomOf(copy), SEEN); fs.writeFileSync(`${list}.new`, [...new Set([...seen(copy), ...at])].join('\0')); fs.renameSync(`${list}.new`, list);
  await git(copy, folder, ['--literal-pathspecs', 'add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { index: now.index, input: at.join('\0') });
  await strip(copy, folder, now.index); now.tree = (await git(copy, folder, ['write-tree'], { index: now.index })).out.trim(); now.commit = await commit(copy, now.tree); return other;
}
const commit = async (copy, tree, parent) => (await git(copy, copy, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'BotMates'])).out.trim();
const rev = async (copy, name) => (await git(copy, copy, ['rev-parse', '--verify', name])).out.trim(), point = name => `refs/botmates/${name}`;
/* files that are in one state and not in the other */
const only = async (copy, has, not) => (await git(copy, copy, ['diff', '--name-only', '--no-renames', '--diff-filter=D', '-z', has, not])).out.split('\0').filter(Boolean);
async function merge(copy, base, ours, theirs) {
  const { out, code } = await git(copy, copy, ['merge-tree', '--write-tree', '--name-only', '-z', '--no-messages', `--merge-base=${base}`, ours, theirs], { ok: [1] });
  const [tree, ...files] = out.split('\0').filter(Boolean); return { tree, conflicts: code === 1 ? [...new Set(files)] : [] };
}
/* What the task is compared with from now on, by its name and in the index of the room. What is known of the files there stays. */
async function setBase(copy, to) {
  const own = path.join(roomOf(copy), 'index'), index = `${own}-${randomUUID()}`;
  try { if (fs.existsSync(own)) takeIndex(own, index); await git(copy, copy, ['read-tree', '--reset', '-i', to], { index }); if ((await strip(copy, copy, index)).length) to = await commit(copy, (await git(copy, copy, ['write-tree'], { index })).out.trim()); await git(copy, copy, ['update-ref', BASE, to]); fs.renameSync(index, own); } finally { for (const f of [index, `${index}.lock`]) fs.rmSync(f, { force: true }); }
}
/* A normal file, read without following a link and without waiting for a pipe. Anything else, or nothing: null */
function plainFile(f) {
  let fd; try { fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0)); } catch (e) { if (['ENOENT', 'ENOTDIR', 'ELOOP', 'EMLINK', 'ENXIO'].includes(e.code)) return null; throw e; }
  try { if (!fs.fstatSync(fd).isFile() || fs.lstatSync(f).isSymbolicLink()) return null; return fs.readFileSync(fd); } finally { fs.closeSync(fd); }
}
const show = async (copy, folder, from, to, { index }) => { await open(copy, folder, from, to); const f = path.join(roomOf(copy), WRITES); try { return await git(copy, folder, ['read-tree', '-m', '-u', from, to], { index, begun: pid => { try { fs.writeFileSync(f, String(pid || 0)); } catch { /* it only helps after a crash */ } } }); } finally { fs.rmSync(f, { force: true }); } };
/* When BotMates is killed while Git writes, Git goes on alone. Nothing is put back before it has ended, or it would write over that. */
async function ended(copy) {
  const f = path.join(roomOf(copy), WRITES), pid = Number(plainFile(f) || 0); if (!(pid > 0)) return; const { mtimeMs } = fs.statSync(f), alive = () => { try { return process.kill(pid, 0); } catch { return false; } };
  /* a number from before the computer started, or one that is much too old, belongs to another program */
  let start = 0; try { start = Date.now() - os.uptime() * 1000; } catch { /* not told here */ }
  while (mtimeMs > start && Date.now() - mtimeMs < patience.ms + 5000 && alive()) await new Promise(r => setTimeout(r, 50));
}

/* What Git says about one file: the lines without the technical head, and in words what the lines alone do not show. A file that becomes another kind has two parts.
   Only \n ends a line, and each block has as many lines as its head says. So nothing written in a file can pass for a head and make lines disappear. */
const HEAD = /^(index |(old|new) mode |(new|deleted) file mode |--- |\+\+\+ |Binary files )/, BLOCK = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/;
export function explain(out, max = 200000) {
  const all = out.split('\n'), shown = [], notes = [], add = n => { if (!notes.includes(n)) notes.push(n); }; if (all.at(-1) === '') all.pop(); let head = null, target = '', i = 0;
  const strange = () => { add('A part of this change could not be read as usual. It is shown as Git gave it. Open the file itself to be sure.'); shown.push(all[i++]); };
  const over = () => {
    if (!head) return; const mode = w => head.find(l => l.startsWith(w))?.slice(w.length), was = mode('old mode ') ?? mode('deleted file mode '), is = mode('new mode ') ?? mode('new file mode '), same = mode('index ')?.split(' ')[1];
    if ([is, same].includes('120000')) add(`This is a link to another place: ${target.slice(0, 300) || 'it points nowhere'}`); else if (was === '120000') add('This was a link to another place.');
    if (is === '100755') add('This file can be run as a program.'); if (was === '100755' && is === '100644') add('This file can no longer be run as a program.'); if ([was, is].includes('160000')) add('This is another repository inside the project.');
    if (mode('Binary files ') !== undefined) add('This is not a text file, so its content cannot be shown here.');
  };
  while (i < all.length) {
    const l = all[i], block = head && BLOCK.exec(l); if (l.startsWith('diff --git ')) { over(); head = []; target = ''; i++; continue; }
    if (!block) { if (head && !head.done && HEAD.test(l)) { head.push(l); i++; } else strange(); continue; }
    head.done = true; shown.push(l); i++; let old = Number(block[1] ?? 1), now = Number(block[2] ?? 1);
    for (; i < all.length && (old > 0 || now > 0 || all[i][0] === '\\'); i++) {
      const s = all[i][0]; if (s === '-' && old > 0) old--; else if (s === '+' && now > 0) { now--; target ||= all[i].slice(1); } else if ((s === ' ' || s === undefined) && old > 0 && now > 0) { old--; now--; } else if (s !== '\\') break; shown.push(all[i]);
    }
    if (old || now) add('A part of this change could not be read as usual. It is shown as Git gave it. Open the file itself to be sure.');
  }
  over(); const text = shown.length ? shown.join('\n') + '\n' : ''; return { diff: text.slice(0, max), cut: text.length > max, notes };
}

/* In a folder without Git: what a program makes again is left out. Where nothing makes it, "build" is a folder like any other. */
const MAKERS = ['package.json', 'Makefile', 'CMakeLists.txt', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'pyproject.toml', 'setup.py', 'pubspec.yaml', 'composer.json'];
export const skipOf = folder => MAKERS.some(f => fs.existsSync(path.join(folder, f))) ? SKIP : SKIP.filter(l => !MADE.includes(l) || !real(path.join(folder, l)));
/* A project can be a part of a repository above it, or a second working folder of one. Then its own rules say what is ignored, and what it follows is followed here too, also in a folder with a name such as "build".
   Only looked at, with the settings of the owner. */
export const ruleBelow = (line, way) => {
  let l = line.replace(/\r$/, ''); if (!l.trim() || l.startsWith('#')) return null; const no = l.startsWith('!') ? '!' : ''; if (no) l = l.slice(1); const body = l.replace(/\/\s*$/, '');
  if (!body.includes('/')) return no + l; if (body.startsWith('**/') || body.startsWith('/**/')) return no + l.replace(/^\//, '');
  const parts = l.replace(/^\//, '').split('/'), like = (p, n) => { try { return new RegExp(`^${p.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.')}$`).test(n); } catch { return p === n; } };
  for (const n of way) { if (parts[0] === '**') return `${no}/${parts.join('/')}`; if (!parts.length || !like(parts.shift(), n)) return null; } const rest = parts.join('/'); return rest ? `${no}/${rest}` : null;
};
async function outer(folder) {
  for (let d = folder; !fs.lstatSync(path.join(d, '.git'), { throwIfNoEntry: false }); d = path.dirname(d)) if (path.dirname(d) === d) return null;   /* nothing above it, so Git is not asked */
  const env = {}; for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/i.test(k) || /^GIT_(CONFIG_(GLOBAL|SYSTEM|NOSYSTEM)|EXEC_PATH)$/i.test(k)) env[k] = v; const ask = async (...a) => (await run(program(), [...CALM, ...a], { cwd: folder, env })).out;
  try {
    const rows = (await ask('ls-files', '-s', '-z')).split('\0').filter(l => l && !l.startsWith('160000')); if (!rows.length) return null;
    const top = (await ask('rev-parse', '--show-toplevel')).replace(/\r?\n$/, ''), way = (await ask('rev-parse', '--show-prefix')).trim().split('/').filter(Boolean), info = path.resolve(folder, (await ask('rev-parse', '--git-path', 'info/exclude')).trim()), rules = [], take = (file, w) => { for (const l of (textOf(file, 1e6) || '').split('\n')) { const r = ruleBelow(l, w); if (r) rules.push(r); } };
    take(info, way); for (let i = 0; i < way.length; i++) take(path.join(top, ...way.slice(0, i), '.gitignore'), way.slice(i)); return { rows, rules };
  } catch { return null; }
}
/* Git can keep a file in another form than it lies in the folder: other line ends, or what a program of the project makes of it (git-crypt, Git LFS). BotMates reads and writes the files as they are.
   So what the index of the owner says about those is not used: they are read once from the folder. Else each of them would look changed as a whole, and taking a task out would write the other form. */
const CODED = 'coded';
/* Which of these files a program changes on the way that is not set up here */
async function codedOf(ask, names) {
  if (!names.length) return []; const by = new Map(), coded = [], out = (await ask(['check-attr', '--stdin', '-z', 'filter'], { input: names.join('\0') + '\0' })).split('\0');
  for (let i = 0; i + 2 < out.length; i += 3) if (!['unspecified', 'unset', 'set', ''].includes(out[i + 2])) by.set(out[i + 2], [...(by.get(out[i + 2]) || []), out[i]]);
  for (const [n, files] of by) if (!(await ask(['config', '--get-regexp', `^filter\\.${n.replace(/[^\w-]/g, '\\$&')}\\.(clean|process)$`], { ok: [1] })).trim()) coded.push(...files); return coded;
}
async function plain(dir, half, from) {
  const env = { ...around(dir, dir), GIT_DIR: half }, ask = async (a, o) => (await run(program(), [...CALM, ...a], { cwd: dir, env, ...o })).out, own = {}; for (const [k, v] of Object.entries(env)) if (!/^GIT_(DIR|WORK_TREE)$/.test(k)) own[k] = v;
  let ends = ''; try { ends = (await run(program(), ['config', '--get', 'core.autocrlf'], { cwd: from, env: own, ok: [1] })).out.trim(); } catch { /* no settings that can be read */ }
  const names = (await ask(['ls-files', '-z'])).split('\0').filter(Boolean); if (!names.length) return; const coded = await codedOf(ask, names);
  if (coded.length) fs.writeFileSync(path.join(half, CODED), coded.join('\0')); const all = /^(true|input|yes|on|1)$/i.test(ends), some = new Set(coded); if (!all && !some.size) return;
  const rows = (await ask(['ls-files', '-s', '-z'])).split('\0').filter(l => l && (all || some.has(l.slice(l.indexOf('\t') + 1)))); if (rows.length) await ask(['update-index', '-z', '--index-info'], { input: rows.join('\0') + '\0' });
}
/* the files of this task that lie in the folder in another form than in the repository, by a program that BotMates does not start */
export const codedIn = dir => new Set(String(plainFile(path.join(roomOf(dir), CODED)) || '').split('\0').filter(Boolean));
/* A commit of a stranger can hold names that Git itself would never write into a folder: ".." leads out of the copy, ".git" into its settings, also in the forms that a Mac or Windows takes for the same. Git looks at them only when it writes the files, and here files are taken away before that. */
export const badName = f => path.posix.isAbsolute(f) || f.split(WIN ? /[\\/]/ : '/').some(p => { const n = p.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[. ]+$/, '').toLowerCase(); return !n || n === '.git' || /^git~\d+$/.test(n) || /^\.git(:|$)/.test(n) || WIN && p.includes(':'); });
export const SHORT = 'Your project has only a part of its history here, and the commit of this branch is not whole. Get the rest in a terminal first, for example with git fetch --unshallow, then try again.';
const kept = left => left.length ? ` These files were changed by somebody else in the same moment and were left as they are: ${left.map(l => l.file).join(', ')}. Look at them.` : '';
/* The marks Git leaves where two changes clash */
const marked = text => { const t = text.toString('latin1'); return /^<{7}( |\r?$)/m.test(t) && /^>{7}( |\r?$)/m.test(t); };
/* Does this file of a clash still wait for somebody to choose? */
export const unsolved = (dir, { file, beside }) => { if (beside) return !!fs.lstatSync(path.join(dir, beside), { throwIfNoEntry: false }); const t = linkTo(dir, file) ? null : plainFile(path.join(dir, file)); return !!t && marked(t); };
/* The name of a copy stands in commands, so it has only letters, digits and a few signs, whatever the project is called. */
export const plainName = n => n.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'project';
/* On a disk that was pulled out, or moved away: Git would only say "spawn git ENOENT" */
const present = p => { if (!fs.statSync(p.path, { throwIfNoEntry: false })?.isDirectory()) throw new UserError(`The folder of ${p.name} is gone. Move it back, or choose where it is now under its project options.`); };
export class Copies {
  constructor(root) { this.root = root; this.locks = new Map(); this.away = `${root}.gone`; for (const n of namesIn(this.away)) if (/^[0-9a-f-]{36}$/.test(n)) this.sweep(path.join(this.away, n)); /* BotMates ended before all of it was deleted */ }
  inside(p) { return p === this.root || p.startsWith(this.root + path.sep); }
  /* one change to a project at a time */
  lock(id, job) { const next = (this.locks.get(id) || Promise.resolve()).then(job, job); this.locks.set(id, next.catch(() => {})); return next; }

  /* A change that is being added meanwhile makes the copy useless. Wait for it, and try once more. */
  async make(project, id) {
    await this.locks.get(project.id);
    try { return await this.copy(project, id); } catch (e) { if (!e.moving) throw e; await this.locks.get(project.id); return this.copy(project, id); }
  }
  async copy(project, id) {
    present(project);
    const home = path.join(this.root, id), dir = path.join(home, plainName(path.basename(project.path)));
    this.clear(home, true); fs.mkdirSync(home, { recursive: true });   /* what a crash may have left */
    try {
      await run(program(), ['--version']);   /* without Git the long copy would be for nothing */
      const why = await tooFull(project.path, path.dirname(dir)); if (why) throw new UserError(why);
      const from = project.path; await copyFolder(from, dir);   /* whether it is complete is checked below */
      const g = path.join(dir, '.git');
      if (fs.lstatSync(g, { throwIfNoEntry: false })?.isSymbolicLink()) throw new UserError('The Git folder of this project is a link to another place, so it cannot be copied safely. Clone the project into its own folder and add that one.');
      let above = null; if (!fs.existsSync(g) || !fs.statSync(g).isDirectory()) {
        above = await outer(from);
        fs.rmSync(g, { force: true }); await run(program(), ['init', '-q', '-b', 'main', dir]);
        fs.mkdirSync(path.join(g, 'info'), { recursive: true }); fs.writeFileSync(path.join(g, 'info', 'exclude'), (above ? above.rules : skipOf(from)).join('\n') + '\n');
      }
      /* the settings of the copy are a file of its own, never a link into the files that the task changes */
      if (fs.existsSync(path.join(g, 'commondir'))) throw new UserError('The Git folder of this project borrows from another one, so it cannot be copied safely. Clone the project into its own folder and add that one.');
      for (const f of ['config', 'config.worktree']) { const at = path.join(g, f); if (!fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) continue; const text = textOf(at, 1e6); fs.rmSync(at); if (text !== null) fs.writeFileSync(at, text); }
      for (const f of ['index.lock', 'HEAD.lock']) fs.rmSync(path.join(g, f), { force: true });
      await this.room(dir, path.join(from, '.git'), from, above?.rows);
      const inside = l => { if (l.length) throw new UserError(`This folder has other repositories inside it (${l.slice(0, 3).join(', ')}). Add that folder as its own project, and start the task there.`); };
      if (fs.existsSync(path.join(roomOf(dir), 'index'))) inside(await inner(dir, dir)); const there = await snapshot(dir, project.path);
      try {
        inside(there.nested); const mine = await snapshot(dir, dir, there.index); mine.done();
        if (there.tree !== mine.tree) throw Object.assign(new UserError('The project was changing while it was being copied. Try again in a moment.'), { moving: true });
        const own = path.join(roomOf(dir), 'index'); takeIndex(there.index, own); if (!WIN) try { await known(own, dir, mine.commit.length === 64); } catch (e) { takeIndex(there.index, own); console.error('The files of a new copy are read once more:', e.message); }
        await setBase(dir, mine.commit);
      } finally { there.done(); }
      return { dir };
    } catch (e) { this.clear(home); throw full(e); }
  }

  /* A new copy, in which nobody has worked yet, gets the files of another commit, and from now on the task is compared with that one (server/branches.js). What the owner has not committed goes out of the copy with the other files of the project.
     What Git ignores stays, such as packages and an .env. Where the rules of the other commit do not know it, it is ignored in this task alone, or it would look like work of the task and go out with it. The agents and skills of the project come along in the same way, where the commit has no file of that name: else there would be no team.
     objects: a Git folder with what the project does not have itself, from GitHub. */
  async at(dir, commit, objects = '') {
    const g = path.join(dir, '.git'), room = roomOf(dir), own = path.join(room, 'index'), out = async (a, o) => (await git(dir, dir, a, o)).out, list = t => t.split('\0').filter(Boolean);
    if (objects) for (const [to, link] of [[room, !WIN], [g, false]]) await gather(path.join(objects, 'objects'), path.join(to, 'objects'), link, ['info']);
    const lacks = async ids => ids.length > 0 && / missing$/m.test(await out(['cat-file', '--batch-check'], { input: ids.join('\n') + '\n' }));
    let names, ids; try { const rows = list(await out(['ls-tree', '-r', '-z', '--full-tree', commit])).map(l => /^\d+ (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(l)); names = rows.map(r => r[3]); ids = [...new Set(rows.filter(r => r[1] === 'blob').map(r => r[2]))]; } catch { throw new UserError(SHORT); }
    if (names.some(badName)) throw new UserError('This branch holds a file with a name that Git does not allow, and that could reach files outside of the copy. Nothing was taken from it.');
    if (await lacks(ids)) throw new UserError(SHORT); const now = await snapshot(dir, dir); let team;
    try {
      const mode = f => fs.lstatSync(path.join(dir, f), { throwIfNoEntry: false })?.mode; team = (await only(dir, now.commit, commit)).filter(f => /^\.claude\/(agents|skills)\//.test(f) && !linkTo(dir, f)).map(f => ({ f, mode: mode(f), data: plainFile(path.join(dir, f)) })).filter(t => t.data);
      /* ignored by the project, but a file of the commit: what lies there makes room. Git takes out by itself only what it knows. */
      for (const f of await only(dir, commit, now.commit)) { const p = f.split('/'); for (let i = 1; i <= p.length; i++) { const d = path.join(dir, ...p.slice(0, i)), s = fs.lstatSync(d, { throwIfNoEntry: false }); if (!s) break; if (i < p.length && s.isDirectory()) continue; fs.rmSync(d, { recursive: true, force: true }); break; } }
      await show(dir, dir, now.tree, `${commit}^{tree}`, now); await setBase(dir, commit);
    } finally { now.done(); const k = path.join(room, 'look-copy'); looks.delete(k); fs.rmSync(k, { force: true }); }
    const loose = async (...o) => list(await out(['ls-files', '-o', '--exclude-standard', '-z', ...o])), rest = await loose('--directory', '--no-empty-directory'), came = [];
    for (const { f, mode, data } of team) if (!linkTo(dir, f)) try { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), data, { flag: 'wx', mode }); came.push(f); } catch { /* the commit has something else in this place */ }
    const rules = [...rest, ...came].filter(f => !/[\r\n]/.test(f)).map(f => `/${f.replace(/[\\*?[\]]/g, '\\$&').replace(/ +$/, s => '\\ '.repeat(s.length))}\n`).join('');
    for (const at of [room, g]) { const d = path.join(at, 'info'), f = path.join(d, 'exclude'); if (!fs.lstatSync(d, { throwIfNoEntry: false })) fs.mkdirSync(d); if (!rules || !real(d)) continue; const was = (textOf(f, 1e6) || '').replace(/\n?$/, '\n'); fs.rmSync(f, { force: true }); fs.writeFileSync(f, was + rules); }
    for (const f of await loose('--directory', '--no-empty-directory')) fs.rmSync(path.join(dir, f), { recursive: true, force: true });   /* a rule of the commit wants it all the same, or its name cannot stand in a rule: better not here than in the result */
    const coded = await codedOf(out, names); if (coded.length) fs.writeFileSync(path.join(room, CODED), coded.join('\0')); else fs.rmSync(path.join(room, CODED), { force: true });
    const is = await snapshot(dir, dir); try { takeIndex(is.index, own); await setBase(dir, is.commit); } finally { is.done(); }
    /* The agents may ask the Git of their copy too: it stands at the same commit, on no branch, and knows where its history ends. */
    const parents = [...(await out(['cat-file', 'commit', commit])).split('\n\n')[0].matchAll(/^parent ([0-9a-f]+)$/gm)].map(m => m[1]), edge = path.join(g, 'shallow'), ends = new Set(String(plainFile(edge) ?? '').split('\n').filter(Boolean)); if (await lacks(parents)) ends.add(commit);
    if (ends.size) for (const f of [edge, path.join(room, 'shallow')]) { fs.rmSync(f, { force: true }); fs.writeFileSync(f, [...ends].join('\n') + '\n'); }
    if (fs.existsSync(path.join(g, 'reftable'))) return;
    for (const f of ['HEAD', 'index', 'MERGE_HEAD', 'MERGE_MSG', 'MERGE_MODE', 'AUTO_MERGE', 'SQUASH_MSG', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_START', 'BISECT_LOG', 'rebase-merge', 'rebase-apply', 'sequencer']) fs.rmSync(path.join(g, f), { recursive: true, force: true });
    fs.writeFileSync(path.join(g, 'HEAD'), `${commit}\n`); const index = path.join(room, `new-${randomUUID()}`); await git(dir, dir, ['-c', 'core.splitIndex=false', 'read-tree', commit], { index }); fs.copyFileSync(index, path.join(g, 'index')); fs.rmSync(index, { force: true });
  }
  /* what a commit has and another one has not, for the repository of the owner */
  async pack(dir, commit, not) { return (await git(dir, dir, ['pack-objects', '--revs', '--stdout', '-q'], { input: `${commit}\n^${not}\n`, raw: true })).out; }
  coded(dir, files) { return codedOf(async (a, o) => (await git(dir, dir, a, o)).out, files); }

  /* A second task that begins with the files of this one: as they are now, or as they were at one of its points. This one is only looked at. What Git ignores (packages, .env) comes along as it is now. */
  async twin(from, id, name = '') {
    const home = path.join(this.root, id), dir = path.join(home, path.basename(from)), was = await snapshot(from, from); was.done();
    this.clear(home, true); fs.mkdirSync(home, { recursive: true });
    try {
      await copyFolder(from, dir, false, true); if (fs.lstatSync(path.join(dir, '.git'), { throwIfNoEntry: false })?.isSymbolicLink()) throw new UserError('The Git folder of this task is a link to another place, so it cannot be copied safely.');
      const old = roomOf(from), base = await rev(from, `${BASE}^{commit}`), to = name && await rev(from, `${point(name)}^{commit}`);
      await build(dir, base.length === 64 ? 'sha256' : 'sha1', async half => {
        for (const f of ['config', CODED, SEEN, 'info/exclude', 'info/attributes']) { const t = plainFile(path.join(old, f)); if (t) fs.writeFileSync(path.join(half, f), t); } takeIndex(path.join(old, 'index'), path.join(half, 'index'));
        for (const f of ['objects', 'lfs/objects']) { fs.mkdirSync(path.dirname(path.join(half, f)), { recursive: true }); await inTurn(from, () => gatherAll(path.join(old, f), path.join(half, f), ['info'])); }
        fs.mkdirSync(path.join(half, 'objects', 'info'), { recursive: true }); const lent = plainFile(path.join(old, 'objects', 'info', 'alternates')); if (lent) fs.writeFileSync(path.join(half, 'objects', 'info', 'alternates'), lent);
        for (const [n, c] of [[BASE, base], ...(to ? [[point('begin'), to]] : [])]) await run(program(), [...CALM, 'update-ref', n, c], { cwd: dir, env: { ...around(dir, dir), GIT_DIR: half } });
      });
      const now = await snapshot(dir, dir); now.done(); if (now.tree !== was.tree) throw new UserError('The files of this task were changing while they were copied. Try again in a moment.');
      if (to) { await this.back(dir, 'begin', now.tree, ''); await this.forget(dir, 'begin'); } return { dir, files: (await this.changes(dir)).length };
    } catch (e) { this.remove(id); throw e; }
  }

  /* The Git folder of a new task. No agent has seen the copy yet, so a few plain values may come from the project's settings; programs, included files and hooks do not. */
  async room(dir, theirs, from = dir, rows = null) {
    const g = path.join(dir, '.git'), set = new Map((await run(program(), ['config', '--file', path.join(g, 'config'), '--no-includes', '-z', '--get-regexp', '^(core\\.(filemode|ignorecase|precomposeunicode|symlinks|excludesfile)|extensions\\.objectformat)$'], { ok: [1] })).out.split('\0').filter(Boolean).map(l => l.split('\n')));
    await build(dir, set.get('extensions.objectformat') === 'sha256' ? 'sha256' : 'sha1', async half => {
      for (const [k, v] of set) if (k.startsWith('core.') && v) await run(program(), ['config', '--file', path.join(half, 'config'), k, v]);
      for (const f of ['exclude', 'attributes']) { const t = textOf(path.join(g, 'info', f), 1e6); if (t) fs.writeFileSync(path.join(half, 'info', f), t); }
      for (const f of fs.readdirSync(g).filter(f => f === 'index' || /^sharedindex\.[0-9a-f]+$/.test(f))) { const at = path.join(g, f); if (fs.lstatSync(at).isFile()) takeIndex(at, path.join(half, f)); }
      if (rows?.length) await run(program(), [...CALM, 'update-index', '--add', '-z', '--index-info'], { cwd: dir, env: { ...around(dir, dir), GIT_DIR: half }, input: rows.join('\0') + '\0' });
      /* the objects come last, so none that the index names is missing */
      if (!real(theirs)) return; const own = path.join(theirs, 'objects'); await gatherAll(own, path.join(half, 'objects'), ['info']); fs.mkdirSync(path.join(half, 'objects', 'info'), { recursive: true }); fs.mkdirSync(path.join(half, 'lfs'), { recursive: true }); await gatherAll(path.join(theirs, 'lfs', 'objects'), path.join(half, 'lfs', 'objects'));
      const lent = String(plainFile(path.join(own, 'info', 'alternates')) ?? '').split('\n').filter(l => l && !l.startsWith('#')); if (lent.length) fs.writeFileSync(path.join(half, 'objects', 'info', 'alternates'), lent.map(l => path.resolve(own, l).replaceAll('\\', '/')).join('\n') + '\n');
      /* The owner may have told Git not to look at some files (assume-unchanged, skip-worktree). Here every change to a file that is there counts, or the work of a task would be missing without a word. */
      if (fs.existsSync(path.join(half, 'index'))) { const o = { cwd: dir, env: { ...around(dir, dir), GIT_DIR: half } }, l = (await run(program(), [...CALM, 'ls-files', '-v', '-z'], o)).out.split('\0').filter(f => /^[a-zS]/.test(f) && fs.lstatSync(path.join(dir, f.slice(2)), { throwIfNoEntry: false })), clear = (what, list) => list.length && run(program(), [...CALM, 'update-index', what, '-z', '--stdin'], { ...o, input: list.map(f => f.slice(2)).join('\0') + '\0' }); await clear('--no-assume-unchanged', l.filter(f => /^[a-z]/.test(f))); await clear('--no-skip-worktree', l.filter(f => /^[Ss]/.test(f))); await plain(dir, half, from); }
    });
  }

  /* Makes the copy what it was at the start plus this change. */
  async apply(dir, patch) {
    const now = await snapshot(dir, dir), file = path.join(roomOf(dir), `${randomUUID()}.patch`), index = `${file}-index`;
    try {
      let to = await rev(dir, `${BASE}^{tree}`); if (patch.length) { fs.writeFileSync(file, patch, { flag: 'wx' }); await git(dir, dir, ['read-tree', to], { index }); await git(dir, dir, ['apply', '--cached', '--whitespace=nowarn', file], { index }); to = (await git(dir, dir, ['write-tree'], { index })).out.trim(); }
      await show(dir, dir, now.tree, to, now);   /* all of it or nothing */
    } finally { now.done(); for (const f of [file, index, `${index}.lock`]) fs.rmSync(f, { force: true }); }
  }
  async changes(dir) {
    const now = await snapshot(dir, dir); now.done(); return this.since(dir, now.commit);
  }
  /* the same, and the name of the state that was looked at: only that is added later */
  async seen(dir) { const now = await snapshot(dir, dir); now.done(); return { tree: now.tree, files: await this.since(dir, now.commit) }; }
  /* the names of the files in which two looks (tree) are different */
  async between(dir, a, b) { return a === b ? [] : (await git(dir, dir, ['diff', '--name-only', '--no-renames', '-z', a, b])).out.split('\0').filter(Boolean); }
  /* which of these files the task had at its start */
  async before(dir, files) { return (await git(dir, dir, ['--literal-pathspecs', 'ls-tree', '-r', '--name-only', '-z', BASE, '--', ...files])).out.split('\0').filter(Boolean); }
  async since(dir, to, from = BASE) {
    const rows = (await git(dir, dir, ['diff', '--numstat', '--no-renames', '-z', from, to])).out.split('\0').filter(Boolean);
    return rows.map(r => { const [add, del, ...f] = r.split('\t'); return { file: f.join('\t'), add: Number(add) || 0, del: Number(del) || 0, binary: add === '-' }; });
  }
  /* What changed since a point (before a message). null when the newer state of the project came into the copy meanwhile: its changes would be shown as the team's. */
  async sincePoint(dir, name, tree) { const at = await rev(dir, `${point(name)}^{commit}`); return await rev(dir, `${at}^1`) === await rev(dir, `${BASE}^{commit}`) ? this.since(dir, tree, at) : null; }
  async diff(dir, file, name) {
    const now = await snapshot(dir, dir); now.done();
    return explain((await git(dir, dir, ['diff', '--no-renames', name ? point(name) : BASE, now.commit, '--', `:(top,literal)${file}`])).out);
  }
  /* What the task changed, as two states: before and now */
  span(project, dir) { return this.lock(project.id, async () => { const now = await snapshot(dir, dir); now.done(); return { from: (await git(dir, dir, ['rev-parse', `${BASE}^{commit}`])).out.trim(), to: now.commit, tree: now.tree }; }); }
  /* ---- points to go back to ----
     Each is a commit no branch knows, kept by a name of its own so Git does not collect it. Its parent is what the task was compared with at that time:
     going back restores that too, so an older copy can never look like a wish to undo what the project got meanwhile. */
  async point(dir, name, fresh = false) {
    const base = await rev(dir, `${BASE}^{commit}`); let tree;
    if (fresh) tree = await rev(dir, `${BASE}^{tree}`); else { const now = await snapshot(dir, dir); now.done(); tree = now.tree; }
    await git(dir, dir, ['update-ref', point(name), await commit(dir, tree, base)]);
  }
  async forget(dir, name) { await git(dir, dir, ['update-ref', '-d', point(name)]); }
  /* What going back would change. "tree" names the files as they are now, so nothing else is replaced later. */
  async behind(dir, name) {
    const now = await snapshot(dir, dir); now.done();
    const p = (await git(dir, dir, ['diff', '--name-status', '--no-renames', '-z', now.commit, point(name)])).out.split('\0'), files = [];
    for (let i = 0; i + 1 < p.length; i += 2) files.push({ file: p[i + 1], what: p[i] === 'A' ? 'back' : p[i] === 'D' ? 'gone' : 'changed' });
    return { tree: now.tree, files };
  }
  async back(dir, name, expect, undo = 'undo') {
    const now = await snapshot(dir, dir), { index } = now;
    try {
      const to = await rev(dir, `${point(name)}^{commit}`), tree = await rev(dir, `${to}^{tree}`), base = await rev(dir, `${to}^1`);
      if (now.tree !== expect) throw new UserError('The files changed since you opened this. Look at the list again.');
      await open(dir, dir, now.tree, tree);   /* before anything is kept or written */
      /* A file of the older state that is ignored today is still a file on the disk: take it along, so it can be replaced and brought back. */
      const hidden = (await only(dir, to, now.commit)).filter(f => onDisk(dir, f)); let was = now.tree;
      if (hidden.length) { await git(dir, dir, ['--literal-pathspecs', 'add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { index, input: hidden.join('\0') }); was = (await git(dir, dir, ['write-tree'], { index })).out.trim(); }
      if (undo) await git(dir, dir, ['update-ref', point(undo), await commit(dir, was, await rev(dir, `${BASE}^{commit}`))]);
      try { await show(dir, dir, was, tree, now); } catch (e) { throw new UserError(`The files could not be set back: ${e.message}`); }
      /* What the older rules ignore was never part of that state, so it stays. */
      const gone = (await only(dir, was, tree)).filter(f => !linkTo(dir, f)), stay = gone.length ? (await git(dir, dir, ['check-ignore', '--no-index', '-z', '--stdin'], { ok: [1], input: gone.join('\0') })).out : '';
      if (stay) { await git(dir, dir, ['read-tree', was], { index }); await git(dir, dir, ['checkout-index', '-f', '-z', '--stdin'], { index, input: stay }); }
      await setBase(dir, base);
      const after = await snapshot(dir, dir); after.done(); return { tree: after.tree };
    } finally { now.done(); }
  }
  /* Has the project moved on since this task last matched it? */
  async moved(project, dir) {
    present(project); const p = await snapshot(dir, project.path); p.done();
    return (await git(dir, dir, ['diff', '--name-only', '--no-renames', '-z', BASE, p.commit])).out.split('\0').filter(Boolean);
  }

  /* Is what went into the project still there? parts: what was added, the oldest first. A file that somebody wrote on since counts as there. One that is again as it was before the task does not:
     the owner may have set the project back, and then the copy has the only one. */
  holds(project, dir, parts) {
    return this.lock(project.id, async () => {
      const p = await snapshot(dir, project.path); p.done(); const seen = new Set();
      for (const { before, after } of [...parts].reverse()) { const now = new Set(await this.between(dir, before, p.commit)); for (const f of await this.between(dir, before, after)) if (!seen.has(f)) { if (!now.has(f)) return false; seen.add(f); } } return true;
    });
  }

  /* What stands in a copy right now, looked at once: its name (tree), what is different from the start, and how to read a file of exactly this state (null: not there). For anything but an ordinary file, a link for example, it is '': the name of a goal is not what stands in the file. */
  async checked(dir) {
    const now = await snapshot(dir, dir); now.done();
    const packages = (await git(dir, dir, ['ls-tree', '-r', '--name-only', '-z', now.tree])).out.split('\0').filter(f => /(^|\/)package\.json$/i.test(f));
    return { tree: now.tree, files: await this.since(dir, now.commit), packages, read: async f => { const e = (await git(dir, dir, ['--literal-pathspecs', 'ls-tree', '-z', now.tree, '--', f])).out; return !e ? null : /^100(644|755) blob /.test(e) ? (await git(dir, dir, ['cat-file', 'blob', `${now.tree}:${f}`])).out : ''; } };
  }
  /* Puts the task's changes into the project. With a conflict nothing is changed.
     Like a step over several projects (together.js): a note of it goes to the disk first. When BotMates ends in the middle, the project gets back what it had. record: writes the step down before the note goes. */
  /* want: only when the copy is still what was checked (checked) */
  add(project, dir, record, want) { return this.step(project, dir, 'add', () => planAdd({ id: project.id, path: project.path, dir }, true, want), record); }
  /* Takes one task's changes out again and keeps everything that was changed since. The work stays in the copy and can be added again. */
  undo(project, dir, { before, after }, record) { return this.step(project, dir, 'undo', () => planUndo({ id: project.id, path: project.path, dir, before, after }), record, { of: after }); }
  noteOf(dir) { return path.join(path.dirname(dir), 'step.json'); }
  step(project, dir, kind, plan, record, more) {
    return this.lock(project.id, async () => {
      present(project); await this.repair(project, dir, record); const p = await plan(), file = this.noteOf(dir);
      try {
        if (p.moved) return { conflicts: [], moved: true }; if (p.conflicts.length) return { conflicts: p.conflicts }; let note;
        try { note = await carryOut(kind, [p], file, more, this.write); }
        catch (e) { if (!e.stuck) throw e; throw new UserError(e.stuck.length ? `${e.message} The project could not be put back yet: ${e.stuck[0].why} BotMates tries again before anything else happens with this task.` : `Nothing was ${kind === 'add' ? 'added' : 'taken out'}: ${e.message}${kept(e.left)}`); }
        this.finish(file, note, record); return { conflicts: [], ...(kind === 'add' ? { undo: { before: p.move.before, after: p.move.after } } : {}) };
      } finally { p.done(); }
    });
  }
  /* The note goes when the step is written down, which "record" says. Without that it stays, and says the same at the next start. */
  finish(file, note, record) { if (record?.(note.kind, note.kind === 'add' ? { before: note.moves[0].before, after: note.moves[0].after } : { after: note.of }) !== false) fs.rmSync(file, { force: true }); }
  /* A step that was cut off. Gives back what is to be said about it. */
  async repair(project, dir, record) {
    const file = this.noteOf(dir), note = readNote(file); if (!note) return ''; if (note.phase !== 'done') present(project); if (note.phase === 'done') { this.finish(file, note, record); return ''; }
    const { left, stuck } = await backOut(note, () => project.path); if (stuck.length) throw new UserError(`BotMates was closed while it ${note.kind === 'add' ? 'added this task' : 'took this task out'}, and the project could not be put back yet: ${stuck[0].why} Nothing else happens with this task until that works.`);
    fs.rmSync(file, { force: true }); return `BotMates was closed while it ${note.kind === 'add' ? 'added this task to the project' : 'took this task out of the project'}. The project is as it was before that, and the task still has its work.${kept(left)}`;
  }
  mend(project, dir, record) { return fs.existsSync(this.noteOf(dir)) ? this.lock(project.id, () => this.repair(project, dir, record)) : ''; }
  /* Brings the project's newer state into the copy. Files that clash get the usual conflict marks, for the team to solve.
     A picture has no lines to mark. The project's version is put beside it under a name of its own, or it would be gone without a word at the next adding. */
  refresh(project, dir) {
    return this.lock(project.id, async () => {
      present(project); await this.repair(project, dir); const mine = await snapshot(dir, dir), there = await snapshot(dir, project.path), side = `${mine.index}-side`;
      try {
        /* What the project ignores may be a secret, so its text never goes into a copy that agents read. The owner hears which file it is; one that is the same in the copy already gives nothing away. */
        const other = await differing(dir, project.path, await lying(dir, project.path, there, [mine.commit]), [mine.commit]);
        if (other.length) throw new UserError(`Your project ignores ${other.slice(0, 3).map(f => `"${f}"`).join(', ')}${other.length > 3 ? ` and ${other.length - 3} more` : ''}, but this task has its own version. BotMates does not show yours to the team, because such files can hold passwords. Ask the team to take it out of the task and to ignore it again.`);
        const m = await merge(dir, BASE, mine.commit, there.commit), clash = [], add = []; let to = m.tree;
        const at = async (state, f) => /^(\d+) blob ([0-9a-f]+)\t/.exec((await git(dir, dir, ['ls-tree', '-z', '--full-tree', state, '--', `:(top,literal)${f}`])).out);
        for (const f of m.conflicts) {
          const [a, b, c] = [await at(mine.commit, f), await at(there.commit, f), await at(to, f)]; if (!a || !b) { clash.push({ file: f, gone: a ? 'project' : b ? 'task' : 'both' }); continue; }
          if (c && marked((await git(dir, dir, ['cat-file', 'blob', c[2]], { raw: true })).out)) { clash.push({ file: f }); continue; }
          const p = path.posix.parse(f); let n = 1, beside; do beside = path.posix.join(p.dir, `${p.name}.from-project${n > 1 ? `-${n}` : ''}${p.ext}`); while (n++ < 50 && (await at(to, beside) || fs.lstatSync(path.join(dir, beside), { throwIfNoEntry: false })));
          add.push(`${b[1]} ${b[2]}\t${beside}`); clash.push({ file: f, beside });
        }
        if (add.length) { await git(dir, dir, ['read-tree', to], { index: side }); await git(dir, dir, ['update-index', '--add', '-z', '--index-info'], { index: side, input: add.join('\0') + '\0' }); to = (await git(dir, dir, ['write-tree'], { index: side })).out.trim(); }
        await show(dir, dir, mine.tree, to, mine); await setBase(dir, there.commit);
        return { conflicts: m.conflicts, clash };
      } finally { mine.done(); there.done(); for (const f of [side, `${side}.lock`]) fs.rmSync(f, { force: true }); }
    });
  }
  remove(id) { for (const k of looks) if (k.startsWith(path.join(this.root, id) + path.sep)) looks.delete(k); if (/^[0-9a-f-]{36}$/i.test(id)) this.clear(path.join(this.root, id)); }
  /* Gone at once from where it was, and deleted beside the other work (wipe). Windows holds a folder a little longer than the program that worked in it, so there it may have to be deleted in its place, and the rest goes later.
     must: something new comes to this place, so nothing may be left. */
  clear(dir, must = false) {
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) return; const to = path.join(this.away, randomUUID());
    try { fs.mkdirSync(this.away, { recursive: true }); fs.renameSync(dir, to); } catch { try { return fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { if (must || !['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e.code)) throw e; return this.sweep(dir); } }
    this.sweep(to);
  }
  sweep(dir) { this.sweeping = wipe(dir).catch(e => console.error('A copy could not be removed:', e.message)); }
}
export const copiesRoot = dataDir => process.env.BOTMATES_COPIES || path.join(os.homedir(), '.botmates', 'copies', path.basename(path.dirname(path.resolve(dataDir))) + '-' + path.basename(dataDir));

/* What the agents ask the Git folder of their task, quoted for the shell. No rule allows it without a question: a rule matches by the beginning, and "git diff" can write files (--output). They run it themselves, inside their sandbox. Reviewer and QA look at the same moment, so looking writes nothing: --no-optional-locks. */
export const looking = dir => { const word = p => `'${p.replaceAll('\\', '/').replaceAll("'", `'\\''`)}'`, g = `git --git-dir=${word(roomOf(dir))} --work-tree=${word(dir)} --no-optional-locks`; return [`${g} diff ${IGNORE} ${BASE}`, `${g} ls-files --others --exclude-standard`]; };
/* Is this one of the two commands above, letter by letter? They only show what the task changed, and BotMates itself told the agent to use them, so nobody has to say yes to them.
   Around them only: going to the task's own folder first, both in a row, a shorter list, and fewer lines of it. Anything else is asked as always, and so is a command that wants out of the sandbox. */
export function isLooking(dir, input) {
  let c = input?.command; if (typeof c !== 'string' || input.dangerouslyDisableSandbox || Object.keys(input).some(k => !['command', 'description', 'timeout'].includes(k))) return false;
  const at = dir.replaceAll('\\', '/'); c = c.trim(); for (const d of [`'${at}'`, `"${at}"`, at]) if (/^[\w./:-]+$/.test(at) && c.startsWith(`cd ${d} && `)) { c = c.slice(d.length + 7); break; }
  const one = looking(dir); for (;;) {
    const own = one.find(x => c.startsWith(x)); if (!own) return false; c = c.slice(own.length);
    if (own === one[0]) c = c.replace(/^ --(stat|name-only|name-status)(?=$|[ ;\n])/, ''); c = c.replace(/^ \| (head|tail) (-n ?)?-?\d{1,5}(?=$|[ ;\n])/, ''); if (!c) return true;
    const next = /^( && |; ?|\n)/.exec(c); if (!next) return false; c = c.slice(next[0].length);
  }
}
export const taskNote = (project, dir, from) => `This task has its own copy of the project: ${dir}
Work only inside this copy. Never read or change ${project.path}; other tasks may be running at the same time in their own copies.
- To see only what this task changed: ${looking(dir)[0]}
  New files are not in it; this lists them: ${looking(dir)[1]}
  That Git folder belongs to BotMates. Only look at it with these two commands, from the top folder of the copy.
- If you start a server, use a free port instead of the usual one, and stop it when you are done.${MAC ? `
- The shell is zsh: quote patterns (--include='*.ts'), and write a command out instead of keeping it in a variable.` : ''}
- Do not commit, push or switch branches. The owner adds the finished work to the project with a button in BotMates.${from ? `
- The owner chose another commit than the project's own files as the start of this task, and the files here are of that commit. So they can be different from what you know of the project: read them here.` : ''}`;
/* the parts that server/together.js puts together for several projects at once */
export { snapshot, reveal, ended, merge, show, open as clear, setBase, commit, git, rev, BASE };
