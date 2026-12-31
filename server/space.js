/* What BotMates itself keeps on the disk, and a way to make it less. Nothing goes by itself, and nothing outside BotMates' own folders is ever touched.
   Only two things can go: the copy of the project behind a task that was added long since (its chat stays), and old pictures of tests. */
import fs from 'node:fs';
import path from 'node:path';

export const OLD = 30 * 86400000;
/* The room a folder takes. Links are counted, not followed. A file with several names in here counts once. */
export async function weigh(dir, keep = () => true, seen = new Set()) {
  let size = 0, files = 0; const wait = [dir];
  while (wait.length) {
    const d = wait.pop(); let list; try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (let i = 0; i < list.length; i += 64) await Promise.all(list.slice(i, i + 64).map(async e => {
      const f = path.join(d, e.name); if (e.isDirectory()) return void wait.push(f);
      try { const s = await fs.promises.lstat(f); if (s.nlink > 1) { const k = `${s.dev}:${s.ino}`; if (seen.has(k)) return; seen.add(k); } if (!keep(f, s)) return; files++; size += s.blocks ? s.blocks * 512 : s.size; } catch { /* gone meanwhile */ }
    }));
  }
  return { size, files };
}
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;

export class Space {
  constructor({ store, desk, dataDir, kit = '', now = Date.now }) { Object.assign(this, { store, desk, dataDir, kit, now, proof: path.join(dataDir, 'proof') }); }
  /* tasks whose work is in the project, and that nobody needs any more */
  spare() { return this.store.data.chats.filter(c => c.work?.state === 'added' && c.work.dir && this.desk.canSpare(c)); }
  aged(f, s) { return PICTURE.test(f) && this.now() - s.mtimeMs > OLD; }
  async view() {
    const seen = new Set(), names = new Map(this.store.data.projects.map(p => [p.id, p.name])), spare = [], done = []; for (const c of this.spare()) if (await this.desk.inProject(c)) spare.push(c);
    for (const c of spare) { const { size } = await weigh(path.join(this.desk.copies.root, c.id), undefined, seen); done.push({ id: c.id, title: c.title || 'Untitled', project: names.get(c.projectId) || '', at: c.updatedAt || 0, size }); }
    const open = await weigh(this.desk.copies.root), old = await weigh(this.proof, (f, s) => this.aged(f, s)), all = await weigh(this.dataDir), kit = this.kit ? await weigh(this.kit) : { size: 0 };
    /* what was weighed as spare is in the same folder, so take it off */
    const spared = done.reduce((a, d) => a + d.size, 0), inside = this.desk.copies.root.startsWith(this.dataDir + path.sep) ? open.size : 0;
    return { done: done.sort((a, b) => b.size - a.size), spared, open: Math.max(0, open.size - spared), pictures: old, data: Math.max(0, all.size - inside - old.size), kit: kit.size };
  }
  async free({ tasks = [], pictures = false } = {}) {
    let size = 0, n = 0; const may = new Set(this.spare().map(c => c.id));
    for (const id of new Set(Array.isArray(tasks) ? tasks.slice(0, 500) : [])) { if (!may.has(id)) continue; const w = await weigh(path.join(this.desk.copies.root, id)); if (await this.desk.spareCopy(id)) { size += w.size; n++; } }
    if (pictures === true) await weigh(this.proof, (f, s) => { if (!this.aged(f, s)) return false; try { fs.rmSync(f); size += s.blocks ? s.blocks * 512 : s.size; n++; } catch { /* in use: next time */ } return true; });
    return { size, n };
  }
}
