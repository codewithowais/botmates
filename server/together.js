/* One step over several projects: all of them are written, or none. For tasks of linked projects (server/linked.js).
   First everything is only looked at: the files as they are, what clashes, links in the way. Then a note of the whole step goes to the disk, and only after that the first file is written.
   When something fails in the middle, what was written goes back. When the computer goes off in the middle, the note is found at the next start and does the same.
   Going back never copies an old state over the folder. It takes out exactly what this step wrote, so what the owner changed meanwhile stays. */
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './store.js';
import { snapshot, reveal, ended, merge, show, clear, setBase, commit, git, rev, BASE } from './tasks.js';

/* Written whole, on the disk before anything goes on, and never half: a new file takes the place of the old one. */
export function keep(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); const tmp = `${file}.new`, fd = fs.openSync(tmp, 'w', 0o600); try { fs.writeFileSync(fd, JSON.stringify(data)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file); try { const d = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch { /* Windows cannot do this for a folder */ }
}
const SHA = /^([0-9a-f]{40}|[0-9a-f]{64})$/;
/* a note that is damaged is an error, never "nothing happened" */
export function readNote(file) {
  let n; try { n = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new UserError('The note about a step that was cut off cannot be read, so BotMates does not go on with this task.'); }
  const ok = m => m && [m.id, m.path, m.dir].every(x => typeof x === 'string' && x) && [m.before, m.after, m.baseBefore, m.baseAfter].every(x => SHA.test(x)) && (!m.mine || SHA.test(m.mine));
  if (!['add', 'undo'].includes(n?.kind) || !['going', 'done'].includes(n.phase) || !Array.isArray(n.moves) || !n.moves.every(ok)) throw new UserError('The note about a step that was cut off cannot be read, so BotMates does not go on with this task.'); return n;
}
const changed = async (dir, a, b) => (await git(dir, dir, ['diff', '--name-only', '--no-renames', '-z', a, b])).out.split('\0').filter(Boolean);
const entries = async (dir, state, files) => { const at = new Map(); if (files.length) for (const l of (await git(dir, dir, ['ls-tree', '-r', '-z', '--full-tree', state])).out.split('\0')) { const m = /^(\d+) \w+ ([0-9a-f]+)\t([\s\S]+)$/.exec(l); if (m) at.set(m[3], `${m[1]} ${m[2]}`); } return at; };
const text = async (dir, entry) => /^100/.test(entry || '') ? (await git(dir, dir, ['cat-file', 'blob', entry.split(' ')[1]], { raw: true })).out : null;

/* What is in the folder of one project now, and what adding would make of it. Nothing is written. */
export async function planAdd({ id, path: folder, dir }, empty = false, want = '') {
  const mine = await snapshot(dir, dir); let there; if (want && mine.tree !== want) return { id, moved: true, conflicts: [], done: mine.done };
  try {
    const base = await rev(dir, `${BASE}^{commit}`); if (!empty && !(await changed(dir, base, mine.commit)).length) { mine.done(); return null; }
    there = await snapshot(dir, folder); const own = await reveal(dir, folder, there, [mine.commit]); if (own.length) return { id, conflicts: own, done() { mine.done(); there.done(); } }; const m = await merge(dir, BASE, there.commit, mine.commit); if (m.conflicts.length) return { id, conflicts: m.conflicts, done() { mine.done(); there.done(); } };
    await clear(dir, folder, there.tree, m.tree); await clear(dir, dir, mine.tree, m.tree); const after = await commit(dir, m.tree);
    return { id, conflicts: [], move: { id, path: folder, dir, before: there.commit, after, mine: mine.commit, baseBefore: base, baseAfter: after }, files: there, copy: mine, done() { mine.done(); there.done(); } };
  } catch (e) { mine.done(); there?.done(); throw e; }
}
export async function planUndo({ id, path: folder, dir, before, after }) {
  const there = await snapshot(dir, folder);
  try {
    const own = await reveal(dir, folder, there, [before], { known: [before, after] }); if (own.length) return { id, conflicts: own, done: there.done }; const m = await merge(dir, after, there.commit, before); if (m.conflicts.length) return { id, conflicts: m.conflicts, done: there.done };
    await clear(dir, folder, there.tree, m.tree); const to = await commit(dir, m.tree);
    /* From now on the task is compared with what it was compared with before, without its own work. Never with the project as it is now: the copy did not get what the owner wrote since,
       and that would look as if the task had taken it out. */
    const base = await rev(dir, `${BASE}^{commit}`), less = await merge(dir, after, base, before), next = less.conflicts.length ? before : await commit(dir, less.tree);
    return { id, conflicts: [], move: { id, path: folder, dir, before: there.commit, after: to, mine: '', baseBefore: base, baseAfter: next }, files: there, done: there.done };
  } catch (e) { there.done(); throw e; }
}

/* Takes out of a folder what the step from "before" to "after" wrote there, also when it was cut off half way. Gives back the files that somebody else changed since in the same place: those stay as they are. */
export async function takeBack(dir, folder, before, after) {
  await ended(dir); const now = await snapshot(dir, folder), index = now.index;
  try {
    const all = await changed(dir, before, after); if (!all.length) return [];
    /* ignored by the project and changed by the owner since: it stays as it is, and its text stays out of the folder of the task */
    const own = await reveal(dir, folder, now, [before, after], { part: true }), theirs = all.filter(f => own.some(o => f === o || f.startsWith(`${o}/`))), files = all.filter(f => !theirs.includes(f)); const [was, will, is] = await Promise.all([before, after, now.commit].map(s => entries(dir, s, files)));
    /* Git takes the old file away and writes the new one in its place. So a file that was being written is missing, or is only the beginning of one of the two.
       What this step wrote or deleted goes back by its name, never by a merge: a file that got a new name and was cut off between the two would look as if the owner had deleted it. */
    const half = []; for (const f of files) {
      const a = was.get(f), b = will.get(f), n = is.get(f); if (n === a) continue; if (n === b) { half.push(f); continue; } if (!n) { if (a && b) half.push(f); continue; }
      const t = await text(dir, n); if (t && (await Promise.all([text(dir, b), text(dir, a)])).some(x => x && t.length < x.length && x.subarray(0, t.length).equals(t))) half.push(f);
    }
    let from = now.commit, tree = now.tree;
    if (half.length) { const lines = half.map(f => `${was.has(f) ? `${was.get(f)}\t` : `0 ${'0'.repeat(before.length)}\t`}${f}`).join('\0') + '\0', side = `${index}-side`; try { await git(dir, dir, ['read-tree', now.tree], { index: side }); await git(dir, dir, ['update-index', '--replace', '-z', '--index-info'], { index: side, input: lines }); tree = (await git(dir, dir, ['write-tree'], { index: side })).out.trim(); from = await commit(dir, tree); } finally { for (const f of [side, `${side}.lock`]) fs.rmSync(f, { force: true }); } }
    const m = await merge(dir, after, from, before); let to = m.tree, left = [];
    if (m.conflicts.length) {   /* changed by somebody else in the same lines: all the other files go back, these stay */
      left = m.conflicts; const at = await entries(dir, from, left), side = `${index}-side`;
      try { await git(dir, dir, ['read-tree', m.tree], { index: side }); await git(dir, dir, ['update-index', '--replace', '-z', '--index-info'], { index: side, input: left.map(f => `${at.has(f) ? `${at.get(f)}\t` : `0 ${'0'.repeat(before.length)}\t`}${f}`).join('\0') + '\0' }); to = (await git(dir, dir, ['write-tree'], { index: side })).out.trim(); } finally { for (const f of [side, `${side}.lock`]) fs.rmSync(f, { force: true }); }
    }
    if (theirs.length) { const side = `${index}-side`, zero = '0'.repeat(before.length);   /* nothing is written where such a file lies, also when the step had deleted it */
      try { await git(dir, dir, ['read-tree', to], { index: side }); await git(dir, dir, ['update-index', '-z', '--index-info'], { index: side, input: theirs.map(f => `0 ${zero}\t${f}`).join('\0') + '\0' }); to = (await git(dir, dir, ['write-tree'], { index: side })).out.trim(); } finally { for (const f of [side, `${side}.lock`]) fs.rmSync(f, { force: true }); } }
    await show(dir, folder, now.tree, to, now); return [...new Set([...left, ...theirs])];
  } finally { now.done(); }
}
/* The whole step goes back: every project, every copy, and what each task is compared with. One that cannot be put back does not keep the others from it. */
export async function backOut(note, where = m => m.path) {
  const left = [], stuck = [];
  for (const m of [...note.moves].reverse()) try {
    left.push(...(await takeBack(m.dir, where(m), m.before, m.after)).map(f => ({ id: m.id, file: f })));
    if (m.mine) await takeBack(m.dir, m.dir, m.mine, m.after); await setBase(m.dir, m.baseBefore);
  } catch (e) { stuck.push({ id: m.id, why: e.message }); }
  return { left, stuck };
}
/* plans: from above, all without a clash. note: { file, ...what the finished step has to say }. */
export async function carryOut(kind, plans, file, more = {}, write = show) {
  const note = { kind, phase: 'going', at: Date.now(), ...more, moves: plans.map(p => p.move) }; keep(file, note); let at = null;
  try {
    for (const p of plans) { at = p.id; await write(p.move.dir, p.move.path, p.files.tree, p.move.after, p.files); }
    at = null; for (const p of plans) { if (p.copy) await write(p.move.dir, p.move.dir, p.copy.tree, p.move.after, p.copy); await setBase(p.move.dir, p.move.baseAfter); }
    note.phase = 'done'; keep(file, note); return note;
  } catch (e) {
    /* what is read again here must not be what the failed step left behind */
    for (const p of plans) p.done(); const r = await backOut(note); if (!r.stuck.length) fs.rmSync(file, { force: true });
    throw Object.assign(new UserError(e.message), { at, ...r });
  }
}
