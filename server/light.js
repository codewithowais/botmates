/* A light start for teams. Claude Code gives every chat the owner's own plugins, skills, agents and connected servers to read, also when a task needs none of them.
   With many of them that is most of what a chat begins with. Here only the project's own come along.
   The owner's other settings stay, above all what agents may not do. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/* The settings may hold keys, and what stands in a command line can be read by others on this computer: they go through a private file. */
export function lightOptions(dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
  let own; try { own = JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') return {}; own = {}; }   /* rules that cannot be read may not be dropped: then it starts as usual */
  if (!own || typeof own !== 'object' || Array.isArray(own)) return {};
  const { enabledPlugins, extraKnownMarketplaces, ...settings } = own; const file = path.join(dir, 'light.json');
  try { fs.rmSync(file, { force: true }); fs.writeFileSync(file, JSON.stringify(settings), { mode: 0o600, flag: 'wx' }); } catch { return {}; }
  return { settingSources: ['project', 'local'], settings: file };
}
