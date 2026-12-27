/* The list of past chats of Claude Code. Its own list opens every file each time, and somebody who uses it daily has thousands.
   Here each file is only looked at from outside; what did not change since the last time is not read again. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit } from './kit.js';

const MANY = 60;   /* more changed files than this: one whole list is quicker than asking for each */
const root = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), quiet = p => p.catch(() => null);

/* every chat file: its id, and what shows a change */
async function look(dir) {
  const marks = new Map();
  await Promise.all((await fs.promises.readdir(dir)).map(async d => {
    const names = (await quiet(fs.promises.readdir(path.join(dir, d)))) || [];
    await Promise.all(names.filter(n => /^[0-9a-f-]{36}\.jsonl$/i.test(n)).map(async n => { const s = await quiet(fs.promises.stat(path.join(dir, d, n))), id = n.slice(0, -6); if (s) marks.set(id, [...(marks.get(id) || []), `${d} ${s.mtimeMs} ${s.size}`].sort()); }));
  }));
  for (const [id, m] of marks) marks.set(id, m.join()); return marks;
}
export function pastChats({ list = async o => (await kit()).listSessions(o), one = async id => (await kit()).getSessionInfo(id), dir = root } = {}) {
  let known = new Map(), of = '', job = null;   /* id: { mark, chat }; chat is null when there is nothing to show in the file */
  const ask = async limit => {
    const at = dir(), marks = await quiet(look(at)); if (!marks) return list({ limit });
    if (of !== at) { known = new Map(); of = at; }
    const changed = [...marks].filter(([id, m]) => known.get(id)?.mark !== m).map(x => x[0]);
    if (changed.length > MANY) { const all = new Map((await list({ limit })).map(s => [s.sessionId, s])); known = new Map([...marks].map(([id, mark]) => [id, { mark, chat: all.get(id) || null }])); }
    else await Promise.all(changed.map(async id => known.set(id, { mark: marks.get(id), chat: await one(id) || null })));
    for (const id of known.keys()) if (!marks.has(id)) known.delete(id);
    return [...known.values()].flatMap(k => k.chat || []).sort((a, b) => b.lastModified - a.lastModified).slice(0, limit);
  };
  return ({ limit }) => job ||= ask(limit).finally(() => { job = null; });
}
