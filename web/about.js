/* What an agent is there for, in one short line. Its own description is used, unless it only says its name again. */
import { tr } from '/lang.js';
import { role } from '/role.js';
const JOBS = [[/^product/, 'Says what is needed and checks the result'], [/architect|(^|-)cto(-|$)/, 'Decides how it is built before anybody starts'], [/^ux|^ui|design/, 'Draws the screens and how they feel'], [/front/, 'Builds what you see and press'], [/back|api/, 'Builds what works behind the pages'], [/data/, 'Keeps the data in order'], [/review|audit/, 'Reads every change and finds mistakes'], [/secur/, 'Looks for ways in, and closes them'], [/(^|-)(qa|test|tester|testing)(-|$)/, 'Tries the app and shows you proof'], [/writer|docs/, 'Writes it down for others'], [/engineer|developer|build/, 'Builds what was planned'], [/assistant/, 'Helps you with everything else']];
export function about(name, title = '') {
  const own = new Set(role(name).split('-')), rest = String(title).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !own.has(w) && !/^(the|a|an|for|of|in|this|project|agent|expert|specialist|and)$/.test(w));
  /* "qa for the shop" says nothing: one word is left, and that is the project */
  if (rest.length > 1) return title; const job = JOBS.find(([r]) => r.test(role(name))); return job ? tr(job[1]) : title;
}
