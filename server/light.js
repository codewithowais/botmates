/* A light start for teams. Claude Code gives every chat the owner's own plugins and skills to read, also when a task needs none of them.
   With many of them that is a large part of what a chat begins with. Here only the project's own come along.
   All settings of the owner stay as they are and where they are, above all what agents may not do: only plugins are switched off, and skills are left out of the list. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { textOf } from './store.js';
import { simple, teamIn } from './borrow.js';

/* Tools of Claude Code that nobody uses here: BotMates has its own schedules, copies, messages and reviews. Their explanations alone are about 5,000 tokens that every agent would read with every step. */
export const UNUSED = ['Workflow', 'ScheduleWakeup', 'CronCreate', 'CronDelete', 'CronList', 'NotebookEdit', 'ReportFindings', 'ShareOnboardingGuide', 'SendUserFile', 'RemoteTrigger', 'PushNotification', 'EnterWorktree', 'ExitWorktree', 'PublishPlugin', 'SavePlugin', 'ListAgents'];
const read = f => { try { const o = JSON.parse(textOf(f)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }, on = o => Object.entries(o.enabledPlugins && typeof o.enabledPlugins === 'object' ? o.enabledPlugins : {}).filter(([, v]) => v).map(([k]) => k);
/* All skills stay in the list, with shorter words about each when there are very many; one that is opened is still read in full. A command that prints very much leaves the rest in a file, where the agent can look something up; with less than this, agents that read several files at once got the half and read all again (measured: 254 of 299 times).
   What the owner chose in the settings of Claude Code stays. */
const SHORT = { skillListingBudgetFraction: .003, bashOutputMaxChars: 40000 };
export function brief(home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) { const own = read(path.join(home, 'settings.json')); return Object.fromEntries(Object.entries(SHORT).filter(([k]) => !(k in own))); }
/* What the owner names in a chat comes along all the same: a skill, a plugin, or a service such as Slack that is connected on claude.ai. */
const SERVICES = /\b(slack|jira|confluence|atlassian|notion|linear|asana|figma|gmail|google (drive|calendar|docs)|calendar|outlook|sharepoint|canva|hubspot|intercom|salesforce|zapier|airtable|clickup|connectors?)\b/i;
const has = (text, name) => new RegExp(`(^|[^\\w-])${name.replace(/[^\w-]/g, '\\$&')}($|[^\\w-])`, 'i').test(text);
export function named(text, { home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), skills = [], agents = [], known = read(path.join(home, '..', '.claude.json')).claudeAiMcpEverConnected } = {}) {
  text = String(text || ''); const own = (Array.isArray(known) ? known : []).map(n => String(n).replace(/^claude\.ai /, '').trim()).filter(n => n.length > 2);
  return { services: SERVICES.test(text) || /mcp__claude_ai/.test(text) || own.some(n => has(text, n)), skills: skills.filter(n => has(text, n.includes('-') ? n : `/${n}`) || text.includes(`/${n}`)), agents: agents.filter(n => !has(text, n)), plugins: on(read(path.join(home, 'settings.json'))).filter(p => has(text, p.split('@')[0])) };
}
/* The owner's own commands (a folder is part of the name: "gsd:plan") and agents, for all projects */
const filesIn = (dir, deep = 3) => { let all = []; try { all = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } return all.flatMap(e => e.isDirectory() ? deep ? filesIn(path.join(dir, e.name), deep - 1).map(n => `${e.name}:${n}`) : [] : e.name.endsWith('.md') ? [e.name.slice(0, -3)] : []); };
export const ownThings = (home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) => ({ commands: filesIn(path.join(home, 'commands')), agents: filesIn(path.join(home, 'agents')).map(n => n.split(':').pop()).filter(n => /^[\w-]{1,64}$/.test(n)) });
/* Helpers of Claude Code itself that a manager with a team has no work for */
export const SPARE = ['Plan', 'statusline-setup', 'claude-code-guide', 'claude'];
const given = (a, not) => ({ description: a.description || a.name, prompt: a.instructions, ...(a.tools ? { tools: a.tools } : {}), ...(not.length ? { disallowedTools: [...new Set(not)] } : {}), ...(a.skills.length ? { skills: a.skills } : {}), ...(a.model ? { model: a.model } : {}), ...(a.turns ? { maxTurns: a.turns } : {}), ...(a.effort ? { effort: a.effort } : {}) });
/* Agents without a list of tools get every tool, also the one that starts other agents. Its explanation and the list of all agents on this computer are a fifth of what they begin with, and only the manager gives out work.
   skills: whether there are any worth a list. BotMates' own ones are read as files. */
export const workers = (dir, skills = true) => Object.fromEntries(teamIn(dir).filter(a => simple(a) && !a.tools).map(a => [a.name, given(a, [...a.not, 'Agent', 'Task', ...(skills || a.skills.length ? [] : ['Skill'])])]));
/* only those whose words are newer than their file (server/borrow.js), with nothing else changed */
export const renewed = dir => Object.fromEntries(teamIn(dir).filter(a => a.newer).map(a => [a.name, given(a, a.not)]));
/* dir: the folder the chat works in. skills: the project's own ones. file: where to write; a command line can be read by others on this computer */
export function lightOptions(dir, skills, file, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), more = {}, { keep = [], hide = [], services = true } = {}) {
  /* each name becomes part of a permission rule, and a folder in a project may be called anything */
  skills = skills.filter(s => /^[A-Za-z0-9][\w-]{0,63}$/.test(s));
  const wanted = new Set([...on(read(path.join(dir, '.claude', 'settings.json'))), ...on(read(path.join(dir, '.claude', 'settings.local.json')))]), off = on(read(path.join(home, 'settings.json'))).filter(p => !wanted.has(p) && !keep.includes(p)); hide = hide.filter(s => !skills.includes(s));
  if (!off.length && !hide.length && services) return { skills }; try { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.rmSync(file, { force: true }); fs.writeFileSync(file, JSON.stringify({ ...brief(home), ...more, ...(off.length ? { enabledPlugins: Object.fromEntries(off.map(p => [p, false])) } : {}), ...(hide.length ? { skillOverrides: Object.fromEntries(hide.map(s => [s, 'off'])) } : {}), ...(services ? {} : { disableClaudeAiConnectors: true }) }), { mode: 0o600, flag: 'wx' }); } catch { return { skills }; } return { skills, settings: file };
}
