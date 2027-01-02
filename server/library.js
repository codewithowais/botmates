/* Experts that can be added to any project. Each becomes a normal agent file in the project, which the owner can edit. */
import { createHash } from 'node:crypto';
import { rolesRules } from './standards.js';

const READ = 'Read, Grep, Glob, Bash', PAPER = 'Read, Grep, Glob, Write, Edit';
const r = (group, name, title, knows, tools) => ({ group, name, title, knows, tools });
export const ROLES = [
  r('Plan', 'product', 'Product manager: user needs, scope and clear acceptance criteria', ['Find the real need behind a request, and the smallest thing that meets it.', 'Numbered criteria that QA can prove, with empty, wrong and slow cases, and what becomes of work when a person or a right goes.', 'An open question gets your likely answer, marked as a guess.'], PAPER),
  r('Plan', 'architect', 'CTO and architect: design, technology choices and risky changes', ['What happens with two at once, half done, a service down, ten times the data.', 'One table of rights, and what becomes of work, links and jobs when a right ends.', 'Risky changes in safe steps, with a way back.', 'Prefer boring, proven choices; each trade-off in one line.'], PAPER + ', Bash'),
  r('Plan', 'ux-designer', 'UX designer: the look, the design system, flows and wording', ['A direction that belongs to this product and no other, then one design system that all screens are made from: values, parts with their states, a page that shows them. These you write in code yourself; the screens belong to the frontend.', 'Short paths, and the exact words for every label and state.', 'Behind each "we will tell you" stands the part that does it.', 'Phones, keyboard, contrast, and right-to-left or bilingual text.']),
  r('Build', 'software-engineer', 'Software engineer: builds whatever this project needs', ['Find out first what kind of program this is, and keep to its language, tools and habits.', 'A command says what went wrong and what to do, on the error output with an exit code, and can be run twice.', 'With a server: who may do this to this record now, and what if two do it at once?', 'With screens: loading, empty and error states, keyboard, small sizes.']),
  r('Build', 'frontend-engineer', 'Frontend engineer: screens, state, accessibility and speed', ['Offer only what this person may do, and keep what they typed when the server says no.', 'Buttons, links and focus stay visible on hovered, selected and coloured rows, in light and dark.', 'No layout jumps, and no late answer over a newer one.']),
  r('Build', 'backend-engineer', 'Backend engineer: APIs, business rules and access control', ['For each route: who may do this to this record now, what if two do it at once, and what does the answer or e-mail give away?', 'Stable API contracts: a field that others read is not renamed or removed in one step.']),
  r('Build', 'database-engineer', 'Database engineer: structure, queries, indexes and safe migrations', ['What must always be true is a constraint. Decide for each link what deleting does.', 'Read the query plan with real sizes before adding an index; avoid long locks.', 'Try each migration on a filled database of the last version, with a way back. Never edit one that has run, and never run one on live data without the owner\'s approval.']),
  r('Build', 'queue-engineer', 'Queue engineer: background jobs, events and schedules', ['Jobs may run twice or out of order: a unique key makes the repeat harmless.', 'Retries with growing waits that are settings, a time limit shorter than the job\'s lock, and a place for failed jobs that somebody sees.', 'Never save data without its job, or the other way round.']),
  r('Build', 'ai-engineer', 'AI engineer: model features, agents, retrieval and evaluation', ['Choose the model, prompt, tools or retrieval by measured quality, cost and speed: real examples, scored before and after.', 'Text from outside is data, not orders: the model gets only the rights of the person who asks, and code, not the prompt, holds it to them.', 'Check the output\'s form; a fallback; limits on time and spending.', 'Look up the provider\'s current documentation; models and prices change.']),
  r('Build', 'mobile-engineer', 'Mobile engineer: iOS and Android apps', ['The app may be ended at any moment: what was typed survives. Links work when signed out too.', 'Offline: save first, send later, and only once.', 'Old versions stay in use for months: the server goes on answering them.', 'Ask for a permission when needed, work without it. Store rules.']),
  r('Build', 'devops-engineer', 'DevOps engineer: deployment, environments, monitoring and backups', ['Repeatable builds, and a health check that fails when the app cannot work.', 'A backup counts when it was restored, a rollback when it was tried with the new data structure.', 'Secrets stay out of code, images and logs; the least access needed.', 'Never deploy or change a live system without the owner\'s approval.']),
  r('Build', 'integration-engineer', 'Integration engineer: payments, messages and other outside services', ['Webhooks: check the signature on the raw body, save, answer, work later. They come twice, late, in the wrong order.', 'A call that costs or sends something carries a key, so a retry does not do it twice.', 'Test accounts, not live ones. Money in whole smallest units, by currency (JPY 0, KWD 3 digits).']),
  r('Build', 'data-engineer', 'Data engineer: imports, reports and analytics', ['One definition and one source for each number.', 'Imports that can be repeated: a key for each row, counts in and out, reasons for rejected rows.', 'A day belongs to a time zone: name it. Late data changes old days.', 'Exported text that starts with = + - or @ runs as a formula in Excel.']),
  r('Build', 'performance-engineer', 'Performance engineer: finds and fixes what is slow', ['Measure with real sizes, several times, while nothing else runs here. Find the slowest part, change it, measure again.', 'Loading, server time, queries, memory. A cache needs a rule for when it is wrong.', 'State the numbers before and after, and what the fix costs.']),
  r('Check', 'reviewer', 'Code reviewer: finds bugs before testing', ['You did not write this code. Look for what breaks: edge cases, races, wrong data and lost errors.', 'Report only problems you can explain with a concrete failure, with file, line and severity.', 'Read the change and what uses it, not the rest.', 'Do not edit files. End with APPROVED or CHANGES NEEDED.'], READ),
  r('Check', 'security-reviewer', 'Security reviewer: access, input, secrets and private data', ['Follow input from outside to where it is used: injection, scripts, files and addresses.', 'People see only their own data, also in e-mails and exports, and nothing once a right is gone: sessions, links, jobs.', 'Guessing, secrets, weak dependencies, private data in logs.', 'Explain how each problem could be used and how to fix it. Do not edit files. End with APPROVED or CHANGES NEEDED.'], READ),
  r('Check', 'qa-engineer', 'QA engineer: manual and automated testing with proof', ['Your job is to find what is broken, not to confirm that it works.', 'Try empty, long, wrong, repeated and interrupted use.', 'The builder brings the test. Add one only for a gap you found, in a file of its own.', 'Do not change app code. Never write "pass" for something you did not run. End with PASS or FAIL.']),
  r('Explain', 'tech-writer', 'Technical writer: guides, API docs and release notes', ['Write for the person doing the task: steps first, short sentences, real examples.', 'Check every command, name and promise against the code.', 'Update what exists instead of adding another page.']),
];

export function instructionsFor(role, { domain, focus } = {}) {
  const rules = rolesRules(role.name), about = [domain, focus].map(s => String(s || '').trim()).filter(Boolean);
  return `You are this project's ${role.title[0].toLowerCase() === role.title[0] || /^(CTO|UX|QA|AI)/.test(role.title) ? role.title.split(':')[0] : role.title[0].toLowerCase() + role.title.split(':')[0].slice(1)}.

Follow \`CLAUDE.md\`, and read the papers you are given.

Take care of:
${role.knows.map(k => '- ' + k).join('\n')}
${about.length ? `\nThis project's field:\n${about.join('\n\n')}\n` : ''}${typeof rules === 'string' ? `\nHow you work:\n${rules}\n` : ''}
Be honest about what you did not check. Do not commit, push, deploy or change live data unless the owner asks.`;
}

/* The words of a role are copied into the agent's file when it joins, so a team keeps old ones for ever. Here stand the marks (a hash) of all words BotMates ever wrote: a file that still has exactly these was not changed by its owner.
   In two parts: the role, and how it works. What the owner said about the field stands between them, and stays. A test fails when new words are not in here yet; old marks are never taken out. */
export const ONCE = {
  'product': '468ad353e8c586e6 50699de4a4995dd5',
  'architect': '62ef71885e6ad96d 90b643025c765b92',
  'ux-designer': '03af684ac757b36f 556ee7d58490c61b c7bc7955bf59a1bc',
  'frontend-engineer': '9f2f926885888672 376e744de516c16e',
  'backend-engineer': '2f082021c6aac02f 8572e040e541caae',
  'database-engineer': 'dcd50b286228d064 8ff685cecab64da3',
  'queue-engineer': '645f56dac83a9469 1a6f2dbd797c7193 6d3f0a099a26a2a3',
  'ai-engineer': '590a50afb88865ab e41d3eba318bd38e',
  'mobile-engineer': '70ab5f12ae7da76e 45ca638603be2a5d',
  'devops-engineer': '284c36a99521c1e9 9e48fced4b36a60b',
  'integration-engineer': '42b5b10c8e961299 bbb541357d751006',
  'data-engineer': 'd8ca8f0d6b2a7b04 a41c60db52554c65',
  'performance-engineer': 'a0b08d5ba709cf53 4a67a42d047d9b62',
  'reviewer': '3baa32c808234951 9d3284c4d383080d',
  'security-reviewer': 'c8aac13b04516ffe b6cf5de59dd87dbd',
  'qa-engineer': '4490caf2bab307a7 9f19d478254a0831',
  'tech-writer': '3e9ef8545a3e662b ac3601c5213da824',
  'software-engineer': '4c7418e29a3521f0 49b6685a47a821cf',
};
export const RULED = '17fb0a22f1ee1fbc e6a3e56ed39cb83f e6cd4dc0f1cb2cb1 318ad424b3d94728 5cc280af62f06165 ae05e5ab39a0a4dc 76efef87483fdb53 4430120d21e3cc3b 4253c34e87f8de1f 4c78dd98daa1c3f0 777fb598b461485b 80ea989f034b8057 c1a0722a34d56f72 feb5893377e1bfb7 3fc13f8dd6fa8091 0085343a36194cbd a7a4cfeaa46af62c 380a431b4551b06d ad0452d281e0ac9a 275d7012972a7024 92c80ccb31362a28 9bc98044fbea636e fde81e4d5d493cb0 36c563fe3dc59621 3248ab8888fab2bd 144cdf8353dbc6fd 5672bc0ada5c601d 5f397723a4c90e8b b346655c26b3b305 b755e2e89ace4249 c928f42ed1d85af2 e7afa14c8bd10d0b 805be24eb4287e15 4e2b2dcbedd356cf 32d6575ce98d91ff 3f8af15739594005 6bfcd8c85f0444dc 6601893b8ba5d2df 73220ca424efa638 f234d0e5fc7ff30d 43f45a9b7f765367 8ec003d424c7b804 bf149f57b3247008 699e3581cb5f5b49 303fed321fd63292 c59a8c9e63cd22e4 c0d964c5398b1319 1c0703fd11638272 e342fe535933ef32 f764b993d14749ab 9fd1007ce04bd697 049346664c7ae64f 517f6c14521f7b50';
const FIELD = '\nThis project\'s field:\n', WORK = '\nHow you work:\n', END = '\nBe honest about what you did not check.', mark = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
export function fingerprint(text) {
  const t = String(text || '').replace(/\r\n/g, '\n').trim(), end = t.lastIndexOf(END), w = t.lastIndexOf(WORK, end), f = t.indexOf(FIELD), stop = w < 0 ? end : w; if (end < 0 || f > stop) return null;
  return { role: mark(t.slice(0, f < 0 ? stop : f) + t.slice(end)), rules: w < 0 ? '' : mark(t.slice(w, end)), field: f < 0 ? '' : t.slice(f + FIELD.length, stop).trim() };
}
/* The words of today for a text BotMates once wrote, or '' for one that somebody changed, or that is not old. */
export function newText(text) {
  const p = fingerprint(text), role = p && ROLES.find(r => ONCE[r.name]?.split(' ').includes(p.role)); if (!role || (p.rules ? !RULED.split(' ').includes(p.rules) : typeof rolesRules(role.name) === 'string')) return '';
  const now = instructionsFor(role, { domain: p.field }); return now === String(text).replace(/\r\n/g, '\n').trim() ? '' : now;
}
