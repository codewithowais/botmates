/* A request for a yes in plain words. The sentences stand here and nowhere else: what an agent wrote is only ever shown beside them, as a name in code.
   server/plain.js decides which one fits. Without one, the page says that BotMates does not know, and the command stands there open. */
import { tr } from '/lang.js';
/* one name for one thing: this is also what the menu in the chat says */
export const FREELY = 'Work without asking';
export const FREELY_MEANS = 'Claude checks each step itself. You are only asked when something looks risky.';
export const SAYS = {
  list: w => `${w} wants to see which files are there`,
  listHere: w => `${w} wants to see which files are in the folder it works in`,
  read: w => `${w} wants to read files`,
  count: w => `${w} wants to count the lines or words in files`,
  makeFolder: w => `${w} wants to make a new folder`,
};
/* The most that a program of this kind can do. No names here, and nothing that calms. */
export const MOST = {
  look: 'This reads files. It can read hidden files and files with passwords too.',
  packages: 'This starts npm or a program like it, which can download and run programs. BotMates cannot say what exactly it will do.',
  code: 'This starts code. It can do anything a program can do on this computer. BotMates cannot say what exactly it will do.',
  git: 'This starts Git. It can change or delete files, send them to the internet and start other programs. BotMates cannot say what exactly it will do.',
  delete: 'This deletes files. Look at the names below.',
  copy: 'This copies or moves files, and can replace files that are there already. Look at the names below.',
  search: 'This searches in files. It can read hidden files and files with passwords too.',
  find: 'This looks for files. It can also change or delete them and start programs.',
  net: 'This talks to an address, often on the internet. It can send files away and bring files in.',
  write: 'This writes a whole file. If it is there already, its content is replaced. Look at the name below: it may be outside the project, or decide what may run.',
  edit: 'This changes a file. Look at the name below: it may be outside the project, or decide what may run.',
  open: 'This opens an address on the internet. What stands in the address goes to that website.',
  ask: 'This searches the internet. The words below go to a search service.',
};
const UNSURE = 'This is a command for the computer. BotMates cannot check what it does. If the words of the agent do not make it clear, press Deny and ask.';
const most = r => r.kinds?.length && r.kinds.every(k => Object.hasOwn(MOST, k)) ? r.kinds.map(k => MOST[k]) : /^(Bash|PowerShell|Monitor|Read|MultiEdit|NotebookEdit)$/.test(r.tool) ? [UNSURE] : [];
const known = r => r.plain?.length && r.plain.every(([what]) => Object.hasOwn(SAYS, what));
/* the same words for somebody who hears the page */
export const heardAs = (r, who) => known(r) ? r.plain.map(([what, names]) => [tr(SAYS[what](who)), ...names].join(': ')).join('. ') : [r.title, ...most(r)].map(tr).join(' ');
/* the same in one line, for a list: what the slip has as its heading */
export const inShort = (r, who) => known(r) ? r.plain.map(([what, names]) => [tr(SAYS[what](who)), ...names].join(': ')).join('. ') : tr(r.title);
/* the top of a slip */
export function askedFor(el, r, who) {
  const more = r.detail && r.detail !== '{}', words = r.words && el('p', { className: 'words', dir: 'auto' }, `${tr('The agent says:')} ${r.words}`);
  const out = [], loose = r.unboxed && el('p', { className: 'loose' }, 'It asks to do this without the protection that keeps commands inside the project.'), whole = more && el('pre', { textContent: r.detail });
  if (known(r)) {
    out.push(el('h3', { ariaLevel: 2, tabIndex: -1 }, ...r.plain.map(([what, names]) => el('span', { className: 'ask' }, SAYS[what](who), names.length ? ': ' : '', ...names.flatMap((n, i) => [i ? ' ' : '', el('code', {}, n)])))));
    if (loose) out.push(loose); if (r.reason) out.push(el('p', {}, r.reason));
    if (more || words) out.push(el('details', { className: 'exact' }, el('summary', {}, r.tool === 'Bash' ? 'Show the exact command' : 'Show everything'), whole || '', words || ''));
    return out;
  }
  out.push(el('h3', { ariaLevel: 2, tabIndex: -1 }, r.title), ...most(r).map(t => el('p', { className: 'unsure' }, t)));
  if (loose) out.push(loose); if (r.reason) out.push(el('p', {}, r.reason)); if (r.helper) out.push(el('p', {}, r.helper === 'helper' ? 'Asked by a helper working for this agent.' : `Asked by ${who}.`));
  if (words) out.push(words); if (whole) out.push(whole); return out;
}
/* the line below a menu of permissions, as long as this one is chosen */
/* what "Ask me first" means for a task: server/walls.js */
export const TASK_MEANS = 'You approve the plan. In its own copy of the project the team then works without asking. It asks before anything outside, like the internet.';
export function meansLine(el, menu) { const p = el('p', { className: 'fine means' }), tell = () => { const t = { auto: FREELY_MEANS, default: TASK_MEANS }[menu.value]; p.hidden = !t; p.textContent = t ? tr(t) : ''; }; menu.addEventListener('change', tell); tell(); return p; }
