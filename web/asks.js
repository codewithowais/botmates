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
  search: w => `${w} wants to look for the first of these in the files named after it`,
  searchAll: w => `${w} wants to look for the first of these in all files of the folders named after it, also in hidden files and files that may hold passwords`,
  searchHere: w => `${w} wants to look for this in all files of the folder it works in, also in hidden files and files that may hold passwords`,
  version: w => `${w} wants to know which version of a program is installed`,
  makeFolder: w => `${w} wants to make a new folder`,
  makeFile: w => `${w} wants to make an empty file`,
  write: w => `${w} wants to write a whole file. If it is there already, its content is replaced`,
  edit: w => `${w} wants to change a file`,
  copy: w => `${w} wants to copy the first one to the second, with everything in it. A file that is there already is replaced`,
  move: w => `${w} wants to move or rename the first one to the second. A file that is there already is replaced`,
  delete: w => `${w} wants to delete this for good, with everything in it`,
  install: w => `${w} wants to install packages from the internet. They can bring programs that start at once`,
  installAll: w => `${w} wants to install all packages this project names, from the internet. They, and the project itself, can start programs at once`,
  open: w => `${w} wants to open this address on the internet`,
  ask: w => `${w} wants to search the internet for this`,
};
const known = r => r.plain?.length && r.plain.every(([what]) => Object.hasOwn(SAYS, what));
/* the same words for somebody who hears the page */
export const heardAs = (r, who) => known(r) ? r.plain.map(([what, names]) => [tr(SAYS[what](who)), ...names].join(': ')).join('. ') : tr(r.title);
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
  out.push(el('h3', { ariaLevel: 2, tabIndex: -1 }, r.title)); if (/^(Bash|PowerShell|Monitor)$/.test(r.tool)) out.push(el('p', { className: 'unsure' }, 'BotMates cannot say in plain words what this does. If you are not sure, press Deny and ask for an explanation.'));
  if (/^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(r.tool)) out.push(el('p', { className: 'unsure' }, 'This file may be outside the project, or hold passwords, or settings that decide what may run. Look at its name before you allow it.'));
  if (loose) out.push(loose); if (r.reason) out.push(el('p', {}, r.reason)); if (r.helper) out.push(el('p', {}, r.helper === 'helper' ? 'Asked by a helper working for this agent.' : `Asked by ${who}.`));
  if (whole) out.push(whole); if (words) out.push(words); return out;
}
/* the line below a menu of permissions, as long as this one is chosen */
export function meansLine(el, menu) { const p = el('p', { className: 'fine means' }, FREELY_MEANS), tell = () => { p.hidden = menu.value !== 'auto'; }; menu.addEventListener('change', tell); tell(); return p; }
