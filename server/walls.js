/* What a team may do without a question while it works on a task. A task has its own copy of the project, and nothing of it reaches the project before the owner adds it, so a yes to every step inside it protects nothing.
   Files: Claude Code's own mode for that ("acceptEdits") lets agents change files inside the copy. Its protected places (.git, .claude and the like) and everything outside are asked about as before.
   Commands: they run without a question only inside Claude Code's sandbox, where the system itself stops them from writing outside the copy and from reaching the internet. A command that wants out of it, or an address, is asked about.
   Where there is no sandbox (Windows, or Linux without its programs) every command is asked about as before. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { textOf } from './store.js';
import { MAC } from './platform.js';

/* A task that began with the words of a stranger (an issue) asks at every step, as before. */
export const ownCopy = chat => !!chat.work && !chat.outside && !chat.work.issue;

const files = (dir, home) => [path.join(home, 'settings.json'), path.join(dir, '.claude', 'settings.json'), path.join(dir, '.claude', 'settings.local.json')], HOME = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const boxIn = f => { if (!fs.existsSync(f)) return {}; try { const s = JSON.parse(textOf(f)); return s?.sandbox === undefined ? {} : s.sandbox && typeof s.sandbox === 'object' ? s.sandbox : null; } catch { return null; } };
/* The settings for the sandbox, or null when the owner or the project chose otherwise, or when their settings cannot be read.
   dir: the copy. data: the folder with BotMates' own files. Commands in the sandbox may open ports, so that an app can be tried, and so they could talk to BotMates too: they must not read the key for it, nor the keys of services. */
export function wallsFor(dir, data, home = HOME()) {
  const own = files(dir, home).map(boxIn);
  if (own.some(b => !b || b.enabled === false || b.autoAllowBashIfSandboxed === false || b.filesystem?.disabled)) return null;
  return { enabled: true, autoAllowBashIfSandboxed: true, network: { allowLocalBinding: true }, filesystem: { denyRead: ['key', 'tickets.json', 'connections.json', 'state.json', 'state.json.last'].map(f => path.join(data, f)) } };
}
/* Claude Code asks about a command it cannot take apart (a quote behind a brace is enough), also inside the sandbox. There the walls do the work, so BotMates says yes itself, but only when they stand for certain:
   on a Mac, where the sandbox is a part of the system, and when nobody made a rule that such a command could slip past, or an exception from the sandbox. */
export function wallsHold(dir, { mac = MAC, home = HOME(), office = '/Library/Application Support/ClaudeCode' } = {}) {
  if (!mac || ['managed-settings.json', 'managed-settings.d'].some(f => fs.existsSync(path.join(office, f)))) return false;
  return files(dir, home).every(f => { if (!fs.existsSync(f)) return true; try { const s = JSON.parse(textOf(f)), p = s.permissions || {}; return !p.deny?.length && !p.ask?.length && !s.sandbox?.excludedCommands?.length; } catch { return false; } });
}
export const insideWalls = (name, input) => name === 'Bash' && typeof input?.command === 'string' && Object.keys(input).every(k => ['command', 'description', 'timeout', 'run_in_background'].includes(k));
