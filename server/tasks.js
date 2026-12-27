/* Several tasks at once. Each task works in its own full copy of the project, so tasks cannot disturb each other or the project.
   The copy is made by the disk (APFS clone), so it is quick and takes almost no space, and it has everything: installed packages, settings, unsaved work.
   Nothing reaches the project until the owner adds the finished task to it. That step merges, so two tasks may even change the same file. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { UserError, textOf } from './store.js';
import { WIN, copyFolder, git as program } from './platform.js';

const run = (cmd, args, opt = {}) => new Promise((resolve, reject) => { const p = execFile(cmd, args, { maxBuffer: 256 << 20, ...opt }, (e, out, err) => e && !opt.ok?.includes(e.code) ? reject(Object.assign(new Error((err || e.message).trim().slice(0, 600)), { code: e.code })) : resolve({ out, code: e ? e.code : 0 })); if (opt.input !== undefined) { p.stdin.on('error', () => {}); p.stdin.end(opt.input); } });
const BASE = 'refs/botmates/base';
const SKIP = ['node_modules/', '.env', '.env.*', '!.env.example', 'dist/', 'build/', '.next/', '.venv/', 'venv/', '__pycache__/', '.DS_Store'];

/* A project's own Git settings can name programs that Git then runs. Only the owner's settings (global, system) may do that here. */
const PROGRAM = /^(filter\..+\.(clean|smudge|process|required)|merge\..+\.driver|diff\.(external|.+\.(command|textconv))|core\.(sshcommand|gitproxy|askpass|editor|pager|alternaterefscommand)|gpg\.(.+\.)?program|gpg\.ssh\.defaultkeycommand|credential\.(.+\.)?helper|sequence\.editor|interactive\.difffilter|uploadpack\.packobjectshook)$/i;
async function rules(copy, env) {
  const { out } = await run(program(), ['config', '--list', '--show-scope', '-z'], { cwd: copy, env }), parts = out.split('\0'), mine = new Map(), theirs = new Set();
  for (let i = 0; i + 1 < parts.length; i += 2) { const n = parts[i + 1].indexOf('\n'), k = n < 0 ? parts[i + 1] : parts[i + 1].slice(0, n); if (k === 'extensions.refstorage' && /[:/\\]/.test(parts[i + 1].slice(n + 1))) throw elsewhere(); /* newer Git: the branches can live in another folder */ if (!PROGRAM.test(k)) continue; if (parts[i] === 'local' || parts[i] === 'worktree') theirs.add(k); else mine.set(k, n < 0 ? 'true' : parts[i + 1].slice(n + 1)); }
  return [...theirs].map(k => [k, mine.get(k) ?? (k.endsWith('.required') ? 'false' : k.startsWith('merge.') ? 'git merge-file %A %O %B' : '')]);
}
function calm(env, set) {
  const n = Number(env.GIT_CONFIG_COUNT) || 0; if (set.length) env.GIT_CONFIG_COUNT = String(n + set.length); set.forEach(([k, v], i) => { env[`GIT_CONFIG_KEY_${n + i}`] = k; env[`GIT_CONFIG_VALUE_${n + i}`] = v; });
}
/* git with a private index, so neither the project's nor the copy's own staging area is touched */
const around = (copy, tree) => ({ ...process.env, GIT_DIR: path.join(copy, '.git'), GIT_COMMON_DIR: path.join(copy, '.git'), GIT_WORK_TREE: tree, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', GIT_AUTHOR_NAME: 'BotMates', GIT_AUTHOR_EMAIL: 'botmates@localhost', GIT_COMMITTER_NAME: 'BotMates', GIT_COMMITTER_EMAIL: 'botmates@localhost' });
/* The copy belongs to the agent, and Git here runs outside its sandbox. Whatever in .git could lead Git to another place, to read or to write there, stops the command: a link, a pipe that never ends,
   "commondir", and objects borrowed from a place that the project itself did not name (beside the copy, out of the agent's reach, stands what it named). Looked at before every command, never remembered.
   GIT_COMMON_DIR alone is not enough: Git still follows "commondir" for the names of commits (update-ref).
   Links in hooks and info stay allowed, people have them: no hook runs here, and info is only read. */
const BORROWS = '.borrows', IDLE = ['hooks', 'info', 'rr-cache'], elsewhere = () => new UserError('The Git folder of this task leads to another place, so BotMates does not touch it. Your project is as it was. Start the task again.');
function shut(copy) {
  const g = path.join(copy, '.git'), odd = e => e.isSymbolicLink() || e.isFIFO(), list = (d, deep) => { let all; try { if (!fs.lstatSync(d).isDirectory()) throw elsewhere(); all = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const e of all) { if (odd(e) && !(d === g && IDLE.includes(e.name))) throw elsewhere(); if (deep && e.isDirectory()) list(path.join(d, e.name), true); } };
  for (const f of [copy, g]) if (!fs.lstatSync(f, { throwIfNoEntry: false })?.isDirectory()) throw elsewhere();
  if (fs.lstatSync(path.join(g, 'commondir'), { throwIfNoEntry: false })) throw elsewhere();
  list(g); list(path.join(g, 'refs')); for (const d of ['refs/botmates', 'logs', 'reftable']) list(path.join(g, d), true); for (const d of ['objects', 'objects/pack', 'objects/info']) list(path.join(g, d));
  const lent = plainFile(path.join(g, 'objects', 'info', 'alternates')); if (lent?.length && !plainFile(path.join(path.dirname(copy), BORROWS))?.equals(lent)) throw elsewhere();
}
/* The rules are read again for every command. Files change between two commands, and there are many ways in which the settings of Git can come out of those files. */
async function git(copy, tree, args, { index, ok, input, same } = {}) {
  shut(copy); const env = around(copy, tree); if (index) env.GIT_INDEX_FILE = index;
  calm(env, await rules(copy, env)); if (args[0] === 'diff') args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', ...args.slice(1)];
  return run(program(), ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.logAllRefUpdates=false', '-c', 'core.quotePath=false', '-c', 'core.autocrlf=false', ...(WIN ? ['-c', 'core.longpaths=true'] : []), '-c', 'commit.gpgsign=false', '-c', 'advice.addEmbeddedRepo=false', ...(same ? SAME : []), ...args], { cwd: tree, env, ok, input });
}
/* Git's index knows each file by its size, times and place on the disk, and reads only files where one of them is new. In a copy every place on the disk is new,
   so with the copy's own index all files were read each time. The index of the last look is kept instead. */
const looks = new Map(), stamp = f => { try { const s = fs.statSync(f); return `${s.mtimeMs} ${s.size} ${s.ino}`; } catch { return ''; } };
/* The time of an index says which files may have changed in the same moment it was written, so it goes along. */
const takeIndex = (from, to) => { const { mtimeMs } = fs.statSync(from); fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE); fs.utimesSync(to, mtimeMs / 1000 - .01, mtimeMs / 1000 - .01); };
/* A copy that was just made: same size and time means the same file */
const SAME = ['-c', 'core.checkStat=minimal', '-c', 'core.trustctime=false'];
/* The files in a folder as they are now, as a commit that no branch knows. The index stays, for a safe update of the same folder.
   from: the index of the folder this copy was just made from. */
async function snapshot(copy, folder, from) {
  const index = path.join(copy, '.git', `botmates-${randomUUID()}`), own = path.join(copy, '.git', 'index'), kept = path.join(copy, '.git', `botmates-look-${folder === copy ? 'copy' : 'project'}`), mark = stamp(own);
  const done = () => { for (const f of [index, `${index}.lock`, `${index}.kept`]) fs.rmSync(f, { force: true }); };
  shut(copy);   /* its files are read and written here too */
  try {
    /* Windows gives Git neither the time a file was swapped nor its number, so a file with the size and time of another could go unseen: there all files are read. */
    const again = !WIN && !from && looks.get(kept) === mark && fs.existsSync(kept);
    if (from) takeIndex(from, index); else if (again) takeIndex(kept, index); else if (mark) takeIndex(own, index);
    /* Ignored files belong to it only when somebody added them by hand, and only the copy's own index knows that: the kept one is put right in both directions. */
    if (again) {
      const ignored = async index => (await git(copy, folder, ['ls-files', '-c', '-i', '--exclude-standard', '-z'], { index })).out.split('\0').filter(Boolean), [now, hand] = await Promise.all([ignored(index), mark ? ignored(own) : []]), has = new Set(now), wanted = new Set(hand), out = now.filter(f => !wanted.has(f));
      if (out.length) await git(copy, folder, ['update-index', '--force-remove', '-z', '--stdin'], { index, input: out.join('\0') + '\0' });
      const back = hand.filter(f => { if (has.has(f)) return false; try { return !fs.lstatSync(path.join(folder, f)).isDirectory(); } catch { return false; } });
      if (back.length) await git(copy, folder, ['--literal-pathspecs', 'add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { index, input: back.join('\0') });
    }
    await git(copy, folder, ['add', '-A'], { index, same: !!from });
    if (!from && fs.existsSync(index)) { takeIndex(index, `${index}.kept`); fs.renameSync(`${index}.kept`, kept); looks.set(kept, mark); }
    const tree = (await git(copy, folder, ['write-tree'], { index })).out.trim();
    return { index, tree, commit: await commit(copy, tree), done };
  } catch (e) { done(); throw e; }
}
const commit = async (copy, tree, parent) => (await git(copy, copy, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'BotMates'])).out.trim();
const rev = async (copy, name) => (await git(copy, copy, ['rev-parse', '--verify', name])).out.trim(), point = name => `refs/botmates/${name}`;
/* files that are in one state and not in the other */
const only = async (copy, has, not) => (await git(copy, copy, ['diff', '--name-only', '--no-renames', '--diff-filter=D', '-z', has, not])).out.split('\0').filter(Boolean);
async function merge(copy, base, ours, theirs) {
  const { out, code } = await git(copy, copy, ['merge-tree', '--write-tree', '--name-only', '-z', '--no-messages', `--merge-base=${base}`, ours, theirs], { ok: [1] });
  const [tree, ...files] = out.split('\0').filter(Boolean); return { tree, conflicts: code === 1 ? [...new Set(files)] : [] };
}
/* The agents ask Git what their task changed ("diff" with the base, see taskNote). Git answers only for files it knows, and in a project where nothing was ever committed it knows none:
   every file looked deleted, and no change was seen at all. So the copy's own index learns the files of the base. Nothing is taken out of it, and no file is touched. */
/* The copy belongs to the agent, who may have put links into it, and this runs outside its sandbox. So the new index is made beside the copy, where the agent cannot write, together with its lock,
   and then takes the place of the old one: a rename replaces a link and never follows it. Only a real folder .git is used; a file there (a worktree) never comes out of copy(), so somebody made it later. */
async function known(dir) {
  const g = path.join(dir, '.git'), own = path.join(g, 'index'), index = path.join(path.dirname(dir), `.index-${randomUUID()}`);
  try {
    shut(dir);
    const old = plainFile(own); if (old) fs.writeFileSync(index, old, { flag: 'wx', mode: 0o600 });
    const has = new Set(old ? (await git(dir, dir, ['ls-files', '-c', '-z'], { index })).out.split('\0') : []), miss = (await git(dir, dir, ['ls-tree', '-r', '-z', BASE])).out.split('\0').filter(l => l && !has.has(l.slice(l.indexOf('\t') + 1)));
    if (!miss.length) return; await git(dir, dir, ['update-index', '-z', '--index-info'], { index, input: miss.join('\0') + '\0' }); shut(dir); fs.renameSync(index, own);
  } catch (e) { console.error('The files of a task could not be listed for its team:', e.message); }   /* the work itself does not need it */
  finally { for (const f of [index, `${index}.lock`]) fs.rmSync(f, { force: true }); }
}
/* A normal file, read without following a link and without waiting for a pipe. Nothing there: null */
function plainFile(f) {
  let fd; try { fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try { if (!fs.fstatSync(fd).isFile() || fs.lstatSync(f).isSymbolicLink()) throw elsewhere(); return fs.readFileSync(fd); } finally { fs.closeSync(fd); }
}
const show = (copy, folder, from, to, { index }) => git(copy, folder, ['read-tree', '-m', '-u', from, to], { index });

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

export class Copies {
  constructor(root) { this.root = root; this.locks = new Map(); }
  inside(p) { return p === this.root || p.startsWith(this.root + path.sep); }
  /* one change to a project at a time */
  lock(id, job) { const next = (this.locks.get(id) || Promise.resolve()).then(job, job); this.locks.set(id, next.catch(() => {})); return next; }

  /* A change that is being added meanwhile makes the copy useless. Wait for it, and try once more. */
  async make(project, id) {
    await this.locks.get(project.id);
    try { return await this.copy(project, id); } catch (e) { if (!e.moving) throw e; await this.locks.get(project.id); return this.copy(project, id); }
  }
  async copy(project, id) {
    const home = path.join(this.root, id), dir = path.join(home, path.basename(project.path));
    fs.rmSync(home, { recursive: true, force: true }); fs.mkdirSync(home, { recursive: true });   /* what a crash may have left */
    try {
      await copyFolder(project.path, dir);   /* whether it is complete is checked below */
      const g = path.join(dir, '.git');
      if (fs.lstatSync(g, { throwIfNoEntry: false })?.isSymbolicLink()) throw new UserError('The Git folder of this project is a link to another place, so it cannot be copied safely. Clone the project into its own folder and add that one.');
      if (!fs.existsSync(g) || !fs.statSync(g).isDirectory()) {
        fs.rmSync(g, { force: true }); await run(program(), ['init', '-q', '-b', 'main', dir]);
        fs.mkdirSync(path.join(g, 'info'), { recursive: true }); fs.writeFileSync(path.join(g, 'info', 'exclude'), SKIP.join('\n') + '\n');
      }
      /* the settings of the copy are a file of its own, never a link into the files that the task changes */
      if (fs.existsSync(path.join(g, 'commondir'))) throw new UserError('The Git folder of this project borrows from another one, so it cannot be copied safely. Clone the project into its own folder and add that one.');
      for (const f of ['config', 'config.worktree']) { const at = path.join(g, f); if (!fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) continue; const text = textOf(at, 1e6); fs.rmSync(at); if (text !== null) fs.writeFileSync(at, text); }
      const lent = plainFile(path.join(g, 'objects', 'info', 'alternates')); if (lent) fs.writeFileSync(path.join(home, BORROWS), lent);
      for (const f of ['index.lock', 'HEAD.lock']) fs.rmSync(path.join(g, f), { force: true });
      const there = await snapshot(dir, project.path); let mine; try { mine = await snapshot(dir, dir, there.index); mine.done(); } finally { there.done(); }
      const nested = (await git(dir, dir, ['ls-tree', '-r', mine.tree])).out.split('\n').filter(l => l.startsWith('160000')).map(l => l.split('\t')[1]);
      if (nested.length) throw new UserError(`This folder has other repositories inside it (${nested.slice(0, 3).join(', ')}). Add that folder as its own project, and start the task there.`);
      if (there.tree !== mine.tree) throw Object.assign(new UserError('The project was changing while it was being copied. Try again in a moment.'), { moving: true });
      await git(dir, dir, ['update-ref', BASE, mine.commit]); await known(dir);
      return { dir };
    } catch (e) { fs.rmSync(home, { recursive: true, force: true }); throw e; }
  }

  /* Makes the copy what it was at the start plus this change. */
  async apply(dir, patch) {
    const now = await snapshot(dir, dir), file = path.join(dir, '.git', `botmates-${randomUUID()}.patch`);   /* a new name each time: a link that waits there is never written through */
    try { await show(dir, dir, now.tree, await rev(dir, `${BASE}^{tree}`), now); fs.writeFileSync(file, patch, { flag: 'wx' }); if (patch.length) await git(dir, dir, ['apply', '--whitespace=nowarn', file]); }
    finally { now.done(); fs.rmSync(file, { force: true }); }
  }
  async changes(dir) {
    const now = await snapshot(dir, dir); now.done();
    const rows = (await git(dir, dir, ['diff', '--numstat', '--no-renames', '-z', BASE, now.commit])).out.split('\0').filter(Boolean);
    return rows.map(r => { const [add, del, ...f] = r.split('\t'); return { file: f.join('\t'), add: Number(add) || 0, del: Number(del) || 0, binary: add === '-' }; });
  }
  async diff(dir, file) {
    const now = await snapshot(dir, dir); now.done();
    return explain((await git(dir, dir, ['diff', '--no-renames', BASE, now.commit, '--', `:(top,literal)${file}`])).out);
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
      /* A file of the older state that is ignored today is still a file on the disk: take it along, so it can be replaced and brought back. */
      const plain = f => { try { return !fs.lstatSync(path.join(dir, f)).isDirectory(); } catch { return false; } }, hidden = (await only(dir, to, now.commit)).filter(plain); let was = now.tree;
      if (hidden.length) { await git(dir, dir, ['--literal-pathspecs', 'add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { index, input: hidden.join('\0') }); was = (await git(dir, dir, ['write-tree'], { index })).out.trim(); }
      if (undo) await git(dir, dir, ['update-ref', point(undo), await commit(dir, was, await rev(dir, `${BASE}^{commit}`))]);
      try { await show(dir, dir, was, tree, now); } catch (e) { throw new UserError(`The files could not be set back: ${e.message}`); }
      /* What the older rules ignore was never part of that state, so it stays. */
      const gone = await only(dir, was, tree), stay = gone.length ? (await git(dir, dir, ['check-ignore', '--no-index', '-z', '--stdin'], { ok: [1], input: gone.join('\0') })).out : '';
      if (stay) { await git(dir, dir, ['read-tree', was], { index }); await git(dir, dir, ['checkout-index', '-f', '-z', '--stdin'], { index, input: stay }); }
      await git(dir, dir, ['update-ref', BASE, base]); await known(dir);
      const after = await snapshot(dir, dir); after.done(); return { tree: after.tree };
    } finally { now.done(); }
  }
  /* Has the project moved on since this task last matched it? */
  async moved(project, dir) {
    const p = await snapshot(dir, project.path); p.done();
    return (await git(dir, dir, ['diff', '--name-only', '--no-renames', '-z', BASE, p.commit])).out.split('\0').filter(Boolean);
  }

  /* Puts the task's changes into the project. With a conflict nothing is changed. */
  add(project, dir) {
    return this.lock(project.id, async () => {
      const mine = await snapshot(dir, dir), there = await snapshot(dir, project.path);
      try {
        const m = await merge(dir, BASE, there.commit, mine.commit); if (m.conflicts.length) return { conflicts: m.conflicts };
        await show(dir, project.path, there.tree, m.tree, there);
        await show(dir, dir, mine.tree, m.tree, mine);   /* the copy now equals the project, so the task can go on from here */
        const after = await commit(dir, m.tree); await git(dir, dir, ['update-ref', BASE, after]); await known(dir);
        return { conflicts: [], undo: { before: there.commit, after } };
      } finally { mine.done(); there.done(); }
    });
  }
  /* Takes one task's changes out again and keeps everything that was changed since. */
  undo(project, dir, { before, after }) {
    return this.lock(project.id, async () => {
      const there = await snapshot(dir, project.path);
      try {
        const m = await merge(dir, after, there.commit, before); if (m.conflicts.length) return { conflicts: m.conflicts };
        await show(dir, project.path, there.tree, m.tree, there);
        await git(dir, dir, ['update-ref', BASE, await commit(dir, m.tree)]);   /* the work stays in the copy and can be added again */
        return { conflicts: [] };
      } finally { there.done(); }
    });
  }
  /* Brings the project's newer state into the copy. Files that clash get the usual conflict marks, for the team to solve. */
  refresh(project, dir) {
    return this.lock(project.id, async () => {
      const mine = await snapshot(dir, dir), there = await snapshot(dir, project.path); there.done();
      try {
        const m = await merge(dir, BASE, mine.commit, there.commit);
        await show(dir, dir, mine.tree, m.tree, mine); await git(dir, dir, ['update-ref', BASE, there.commit]); await known(dir);
        return { conflicts: m.conflicts };
      } finally { mine.done(); }
    });
  }
  remove(id) { for (const k of looks.keys()) if (k.startsWith(path.join(this.root, id) + path.sep)) looks.delete(k); if (!/^[0-9a-f-]{36}$/i.test(id)) return; const dir = path.join(this.root, id);
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
    /* Windows holds a folder a little longer than the program that worked in it: the rest goes later, and the task is gone already */
    catch (e) { if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e.code)) throw e; fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 25, retryDelay: 200 }).catch(e => console.error('A copy could not be removed:', e.message)); } }
}
export const copiesRoot = dataDir => process.env.BOTMATES_COPIES || path.join(os.homedir(), '.botmates', 'copies', path.basename(path.dirname(path.resolve(dataDir))) + '-' + path.basename(dataDir));

/* Reviewer and QA look at the same moment, so looking may not write to git's index: two "git add" would stand in each other's way. */
export const taskNote = (project, dir) => `This task has its own copy of the project: ${dir}
Work only inside this copy. Never read or change ${project.path}; other tasks may be running at the same time in their own copies.
- To see only what this task changed: git --no-optional-locks diff ${BASE}
  New files are not in it; this lists them: git --no-optional-locks ls-files --others --exclude-standard
- If you start a server, use a free port instead of the usual one, and stop it when you are done.
- Do not commit, push or switch branches. The owner adds the finished work to the project with a button in BotMates.`;
