/* A light start for teams. Claude Code gives every chat the owner's own plugins and skills to read, also when a task needs none of them.
   With many of them that is a large part of what a chat begins with. Here only the project's own come along.
   All settings of the owner stay as they are and where they are, above all what agents may not do: only plugins are switched off, and skills are left out of the list. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { textOf } from './store.js';

const read = f => { try { const o = JSON.parse(textOf(f)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }, on = o => Object.entries(o.enabledPlugins && typeof o.enabledPlugins === 'object' ? o.enabledPlugins : {}).filter(([, v]) => v).map(([k]) => k);
/* dir: the folder the chat works in. skills: the project's own ones. file: where to write; a command line can be read by others on this computer */
export function lightOptions(dir, skills, file, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
  /* each name becomes part of a permission rule, and a folder in a project may be called anything */
  skills = skills.filter(s => /^[A-Za-z0-9][\w-]{0,63}$/.test(s));
  const wanted = new Set([...on(read(path.join(dir, '.claude', 'settings.json'))), ...on(read(path.join(dir, '.claude', 'settings.local.json')))]), off = on(read(path.join(home, 'settings.json'))).filter(p => !wanted.has(p));
  if (!off.length) return { skills }; try { fs.rmSync(file, { force: true }); fs.writeFileSync(file, JSON.stringify({ enabledPlugins: Object.fromEntries(off.map(p => [p, false])) }), { mode: 0o600, flag: 'wx' }); } catch { return { skills }; } return { skills, settings: file };
}
