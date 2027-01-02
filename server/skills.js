/* Which skill an agent reads for which work. The skills lie beside BotMates (library/skills), nothing is written into a project, and only agents who make or judge screens hear of them:
   a few lines when they start, and the skill itself only when the work can be seen. They are read as files, not loaded as a plugin: a plugin is listed for every agent of every chat, also for
   the ones who never make a screen, and an agent whose file names its tools (most reviewers) could not open it. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNSEEN } from './bridge.js';
import { foreign, placeOf } from './platform.js';
import { parseHead, value, skillsFor } from './profile.js';
import { kindOf, role } from '../web/role.js';

export const SHELF = path.join(path.dirname(fileURLToPath(import.meta.url)), '../library/skills');
const OURS = ['modern-interface', 'clear-flows', 'motion-with-meaning', 'design-check'];
/* What somebody has to do with screens, by the name. Somebody who builds "everything" (engineer, developer) makes the screens too. */
export function eyeOf(name) {
  name = role(name);
  if (/(^|-)(ux|ui|designer|design)(-|$)/.test(name)) return 'design'; const kind = kindOf(name); if (kind === 'qa') return 'check'; if (kind === 'reviewer') return 'review';
  if (/(^|-)(front-?end|web|mobile|ios|android|full-?stack)(-|$)/.test(name)) return 'build';
  return kind === 'builder' && !/back-?end|data|devops|queue|integration|performance|(^|-)(ai|ml|api|infra|platform|security)(-|$)|writer/.test(name) ? 'build' : null;
}
/* Skills for design that are there already: the project's, or the owner's own for all projects. Only names that are safe to repeat; what they say about themselves is not passed on. */
const LOOKS = /(^|[^a-z])(ui|ux|user interfaces?|design system|visual design|frontend design|style ?guide|brand)([^a-z]|$)/i;
export function designSkills(project, list = skillsFor(project)) { return list.filter(s => /^[A-Za-z0-9][\w-]{0,63}$/.test(s.name) && !OURS.includes(s.name) && !fs.existsSync(path.join(SHELF, `${s.name}.md`)) && LOOKS.test(`${s.name.replace(/[-_]/g, ' ')} ${s.about}`)); }

/* The owner's own: the most general one, because each is up to 20 KB. A very long one costs more than the whole screen, so it is left to the owner to name it. */
const yours = (all, home = os.homedir()) => { const rank = n => /design/.test(n) ? 0 : /(^|-)(ux|ui)(-|$)/.test(n) ? 1 : 2, small = f => { try { return fs.statSync(f).size < 20000; } catch { return false; } };
  return all.filter(s => s.where === 'you').sort((a, b) => rank(a.name) - rank(b.name)).map(s => path.join(home, '.claude', 'skills', s.name, 'SKILL.md')).filter(small).slice(0, 1); };

/* Every product of an owner looks different. Which of our looks a project wears is known from the file its maker opened last; worn() names those of the other projects, the newest first.
   Never more than twelve of the eighteen, so that there is always a choice. */
const LOOK = new Set(); const aLook = n => { if (!LOOK.size) for (const f of fs.readdirSync(path.join(SHELF, 'modern-interface'))) if (/^look-\d\d-[a-z0-9-]+\.md$/.test(f)) LOOK.add(f.slice(0, -3)); return LOOK.has(n); };
/* only names of files that are really there, both when one is kept and when it is passed on to somebody */
export const lookIn = (tool, input = {}) => { const f = input?.file_path; if (tool !== 'Read' || typeof f !== 'string' || path.dirname(path.normalize(f)) !== path.join(SHELF, 'modern-interface')) return ''; const n = path.basename(f, '.md'); return f.endsWith('.md') && aLook(n) ? n : ''; };
export const worn = (projects, project) => [...new Set(projects.filter(p => p.id !== project.id && aLook(p.look?.name)).sort((a, b) => b.look.at - a.look.at).map(p => p.look.name))].slice(0, 12);

/* The words an agent gets when it starts, or '' for everybody who has nothing to do with screens. team: the names of the others. dir: the folder the work happens in. looks: the file for looks to choose from. */
export function screenRules(project, name, { team = [], dir = project.path, looks, list, home, others = [] } = {}) {
  const eye = eyeOf(name); if (!eye || eye === 'review' && team.some(n => eyeOf(n) === 'check')) return '';
  /* a copy the owner added to the project, and maybe changed, counts instead of ours */
  const file = n => { const own = path.join(dir, '.claude', 'skills', n, 'SKILL.md'); return fs.existsSync(own) ? own : path.join(SHELF, `${n}.md`); };
  if (eye === 'check' || eye === 'review') return `When the change can be seen on a screen, read ${file('design-check')} before you judge your pictures, and put its answer into your report. What it sends back is a FAIL like any other. For other work do not read it.`;
  const all = designSkills(project, list ?? skillsFor(project, home)), own = all.filter(s => s.where === 'project').slice(0, 3), mine = own.length ? [] : yours(all, home), copies = OURS.filter(n => !file(n).startsWith(SHELF));
  return `Screens. For work that nobody can see, read none of this. For a screen that is new or will look different, first read the skills for it, before you ${eye === 'design' ? 'plan' : 'write code'}. They lie in ${SHELF}; open them with Read, by the full path, and do not search:
- ${eye === 'design' ? 'clear-flows.md for the way through it, and modern-interface.md for its look; for a product that has no design system yet also modern-interface/system.md: you make it, before the first screen' : 'modern-interface.md for its look; it names the one file beside it that fits; with a form, a list, several steps or a new view also clear-flows.md; before you add movement motion-with-meaning.md'}. When you are asked for looks to choose from: ${path.join(SHELF, 'modern-interface', 'looks.md')}.${looks ? ` The file you make then is ${looks}, outside the project; make no copy of it in the project.` : ''}
${copies.length ? `- This project has its own copy of ${copies.join(', ')} in .claude/skills: read that instead.\n` : ''}${own.length ? `- This project has design skills of its own: ${own.map(s => s.name).join(', ')} (in .claude/skills). Read the one that fits first. Where it says something else, it wins.\n` : mine.length ? `- The owner has a design skill too: ${mine[0]}. If it fits this work, read it as well, without its other files. Where it says something else, it wins.\n` : ''}${others.length ? `- Every product of this owner gets a look of its own. Their other products wear, newest first: ${others.join(', ')}. For a new look take none of these files, and for the first one in the list also none of its family.\n` : ''}- The look a project already has wins over every skill: matching it is the task, not a new style.
${eye === 'build' ? 'Before you report, also after each repair, take pictures of the screen at 1280 and 375 (the picture tool, if you have no browser) with the longest real content, and repair what is cut off, covered or wider than the page, as step 5 of modern-interface says. ' : 'What you build yourself you look at before you report, as step 5 of modern-interface says. '}In your report, one line says which of them you used.`;
}
/* Good practice for code, the same way: one line for who writes or reviews code, and the skill itself only when the change is worth it */
export function codeRules(name, dir) {
  name = role(name);
  const kind = kindOf(name); if (!['builder', 'reviewer'].includes(kind) || eyeOf(name) === 'design' || /writer|docs|copy/.test(name)) return ''; const own = path.join(dir, '.claude', 'skills', 'code-well', 'SKILL.md'), apart = path.join(dir, '.claude', 'skills', 'keep-customers-apart', 'SKILL.md');
  return `Code. ${kind === 'reviewer' ? 'When you review' : 'Before you write'} more than about ten lines of code, read ${fs.existsSync(own) ? own : path.join(SHELF, 'code-well.md')} once: the first part and the part that fits the change. The project's own way wins over it.
Does the app hold data of several companies, teams or customers that must not see each other? Then read ${fs.existsSync(apart) ? apart : path.join(SHELF, 'keep-customers-apart.md')} too, before you touch anything that reads or saves data.`;
}
/* For the manager, only when somebody on the team makes screens */
export function screenPlan(agents) {
  const by = k => agents.find(a => eyeOf(a.was || a.name) === k)?.name, maker = by('design') || by('build'); if (!maker) return '';
  return `Screens: your agents know by themselves which design skills to read, so do not explain design to them. Give what people see to ${by('build') || maker}${by('design') ? `, and the plan for a new screen to ${by('design')}` : ''}. In a new product ${maker} makes the design system once, before the first screen (values, parts with their states, one page that shows them), and every screen is put together from it.
When a new app or a new page is made and neither the owner nor the project says how it should look, ${maker} decides the look alone, from what the product is for and who uses it; the skill says how, and every product gets another one. Do not ask the owner to choose. Say in your plan and in your report in one sentence which look it is and why it fits. Only when the owner asks to see looks first, ${maker} makes one file with three looks to choose from ("looks to choose from" is the name of that job for it); show it as a ui-artifact card and ask with AskUserQuestion, the one that fits best first. Never for a change of a page that is there.`;
}

/* ---- which skill was opened ---- */
const nameIn = f => String(f || '').replace(/\\/g, '/').match(/(?:^|\/)\.claude\/skills\/([A-Za-z0-9][\w-]{0,63})\/[^/]+\.md$/)?.[1];
const titles = new Map();
const titleOf = n => { if (!titles.has(n)) { let t = ''; try { t = value(parseHead(fs.readFileSync(path.join(SHELF, `${n}.md`), 'utf8')), 'title'); } catch { /* not one of ours */ } titles.set(n, t); } return titles.get(n) || n; };
const ours = f => { if (typeof f !== 'string' || !path.isAbsolute(f) || !f.endsWith('.md')) return ''; const r = path.relative(SHELF, path.normalize(f)); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep)[0].replace(/\.md$/, '') : ''; };
/* the name for people, or '' when this step opens no skill */
export function skillIn(tool, input = {}) {
  if (tool === 'Skill') { const n = String(input?.skill || input?.command || '').replace(/^\//, '').split(':').pop(); return /^[A-Za-z0-9][\w-]{0,63}$/.test(n) ? titleOf(n) : ''; }
  if (tool !== 'Read') return ''; const n = ours(input?.file_path) || nameIn(input?.file_path); return n ? titleOf(n) : '';
}
export const ownFolders = (project, home) => yours(designSkills(project, skillsFor(project, home)), home).map(f => path.dirname(f));
/* The skills lie outside the project, and nobody should be asked whether an agent may read the instructions BotMates gave it. Only text files, and only on our shelf or the owner's design skills that were named:
   where the file really lies counts, so a link leads nowhere else. */
/* A model that reads only text gets words instead of a picture, before the file is opened. blind() is asked each time: the model of a chat can change. */
export const unseen = (blind, then) => async i => blind() && /\.(png|jpe?g|webp|gif)$/i.test(String(i.tool_input?.file_path || '')) ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: UNSEEN } } : then(i);
export function mayRead(named = []) {
  const under = (f, d) => { const p = placeOf(d); return f.startsWith(p + path.sep); };
  return async i => { const f = i.tool_input?.file_path; if (i.tool_name !== 'Read' || typeof f !== 'string' || !path.isAbsolute(f) || foreign(f, [SHELF, ...named])) return {}; const at = placeOf(f); if (!at.endsWith('.md') || ![SHELF, ...named].some(d => under(at, d))) return {};
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'A skill for this work' } }; };
}
