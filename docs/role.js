/* What an agent is for, by its name alone: one place for the server and the page. A name may be written as the owner likes, "Backend_Engineer" is a backend-engineer; what is shown is always the name itself. */
export const role = name => String(name || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
/* For the ready roles and for names that owners give. In linked projects the name of the project may stand in front ("web-product"). A word counts as a word: a refactor-engineer is no CTO, and who builds the preview does not review. */
const REVIEWS = /(?<!p)review|audit/, PLANS = /^product(?!ion)(?!.*(engineer|developer|designer|builder))|(^|-)product(-(manager|owner))?$/, DESIGNS = /architect|(^|-)cto(-|$)/;
export function kindOf(name) {
  name = role(name);
  if (REVIEWS.test(name)) return 'reviewer';
  if (/(^|-)(qa|test|tester|testing)(-|$)/.test(name)) return 'qa';
  if (PLANS.test(name)) return 'product';
  if (DESIGNS.test(name)) return 'architect';
  if (/engineer|developer|designer|frontend|backend|database|devops|mobile|writer|programmer|coder|full-?stack|(^|-)(dev|sre)(-|$)/.test(name)) return 'builder';
  return null;
}
/* Its place in the team's process: plan, design, build, review, test. Without a known role it may change anything, so it builds. */
export const stageOf = name => ({ reviewer: 3, qa: 4, product: 0, architect: 1 })[kindOf(name)] ?? (/^ux|-ux(-|$)/.test(role(name)) ? 1 : 2);
/* Who is meant when an agent is called in another spelling: Claude Code starts it all the same. When two of the team differ only in that, nobody knows, and the name stays as it was called. */
export function sameAgent(name, team = []) { if (team.includes(name)) return name; const all = team.filter(n => role(n) === role(name)); return all.length === 1 ? all[0] : name; }
/* A name as BotMates makes them is shown in words. One with capitals or underscores was chosen by the owner and stays as it is. */
export const titled = name => /[A-Z_\s]/.test(name) ? name : name.split('-').filter(Boolean).map(w => /^(qa|ai|ui|ux|cto|seo|api)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' ') || name;
