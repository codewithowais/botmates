/* One request tried in two or three ways at the same time, so the owner can compare them and keep one. Each way is an ordinary task with its own copy.
   What belongs together is written on the chats (way: { id, n, of }), so it is still known after a restart. Keeping one is the ordinary "Add to project", and nothing is removed by itself. */
import { randomUUID } from 'node:crypto';
import { UserError } from './store.js';

const MOST = 3;
/* What only the manager of such a task is told. It stands with its rules, not in the owner's message, so it still counts after a restart. */
export const wayNote = w => !w ? '' : `The owner has this request done in ${w.of} separate ways at the same time, each by its own team in its own copy, to compare them and keep one: you are way ${w.n} of ${w.of}. ${w.n === 1 ? 'Choose the approach you find the most fitting.' : w.n === 2 ? 'Way 1 probably takes the obvious approach, so choose your own, clearly different one that serves the request just as well.' : 'Ways 1 and 2 probably take the two most obvious approaches, so choose your own, clearly different one that serves the request just as well.'} Tell each expert which approach was chosen. The first line of your final answer is "Approach: " and then one short plain sentence about it, in the language of the owner. Later messages of the owner go on with the same approach.`;
/* The line in which a way names its approach: the newest one counts. */
export function approachIn(items) {
  for (const i of items.toReversed()) { const m = i.kind === 'text' && !i.who && /^[\s>*_#`-]*Approach[*_`]*\s*:[\s*_`]*(.+)$/im.exec(i.text || ''); if (m) { const t = m[1].replace(/\*\*|__|`/g, '').replace(/[\s*_]+$/, ''); if (t) return t.length > 300 ? `${t.slice(0, 300).trimEnd()}\u2026` : t; } } return '';
}
/* from each message to the last thing that happened before the next one: the nights between them do not count */
export function workedFor(items) {
  let sum = 0, begin = 0, end = 0; for (const i of items) { if (!i.at) continue; if (i.kind === 'user' && !/^To [\w-]+: /.test(i.text)) { sum += end - begin; begin = end = i.at; } else if (begin) end = Math.max(end, i.at); } return sum + end - begin;
}

export class Tries {
  constructor(desk) { this.desk = desk; }
  of(c) { return this.desk.store.data.chats.filter(o => o.way?.id === c.way?.id && o.work && o.work.state !== 'removed').sort((a, b) => a.way.n - b.way.n); }
  async create(projectId, text, mode, model, many) {
    const of = Number(many), p = this.desk.store.project(projectId); if (!Number.isInteger(of) || of < 2 || of > MOST) throw new UserError('A request can be tried in two or three ways.'); if (p.linked) throw new UserError('Linked projects cannot try a request in several ways yet.');
    const id = randomUUID(), made = [];
    /* all of them or none: one alone has nothing to be compared with */
    try { for (let n = 1; n <= of; n++) made.push(await this.desk.create(projectId, text, mode, model, { way: { id, n, of } })); } catch (e) { for (const c of made) await this.desk.remove(c.id).catch(x => console.error('A way could not be taken back:', x.message)); throw e; }
    return made;
  }
  /* What the page does not know yet: how each way went about it, how much it changed, and how long it took. */
  async compare(id) {
    const c = this.desk.task(id); if (!c.way) throw new UserError('This task was not tried in several ways.');
    return Promise.all(this.of(c).map(async o => {
      const v = this.desk.view(o), rests = !['queued', 'copying', 'working', 'waiting'].includes(v.state), items = rests ? await this.desk.runner.items(o).catch(() => []) : [], files = rests ? await this.desk.count(o) : [];
      return { id: o.id, n: o.way.n, approach: approachIn(items), ms: workedFor(items), files: files.length, add: files.reduce((n, f) => n + f.add, 0), del: files.reduce((n, f) => n + f.del, 0) };
    }));
  }
}
