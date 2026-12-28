/* What a request for a yes is about, for somebody who has never seen a command. Two answers:
   plain: a sentence with names, only for the few commands that change nothing and cannot start another program (and for making one new folder).
          Every word must be understood, and the real place of every path must be known at this moment: inside the project, not hidden, no secret-looking name, no link on the way.
   kinds: for some other programs one fixed line that says the most such a program can do. It names no target and promises nothing; the command stands open below it.
   Neither: BotMates cannot say it, and the command stands open too.
   Do not add what npm, cp or Git would do: following their rules is a race that is lost. Files can change before the yes, so nothing here says that something is safe, and nothing the agent says about its command is used. */
import fs from 'node:fs';
import path from 'node:path';
import { placeOf, WIN } from './platform.js';

export const PLAIN = ['list', 'listHere', 'read', 'count', 'makeFolder'], KINDS = ['look', 'packages', 'code', 'git', 'delete', 'copy', 'search', 'find', 'net', 'write', 'edit', 'open', 'ask'];
const COMMAND = /^[\x20-\x7e]{1,2000}$/, MAX = 3, AMOUNT = /^\d{1,6}$/;
/* flags that change nothing worth telling, and flags with a number behind them */
const READS = { pwd: [/^$/], ls: [/^-[1aAhlrRtSd]+$/], cat: [/^$/], head: [/^-\d+$/, ['-n', '-c']], tail: [/^-\d+$/, ['-n', '-c']], wc: [/^-[lwc]+$/] };
const PROGRAMS = { npm: 'packages', npx: 'packages', yarn: 'packages', pnpm: 'packages', node: 'code', python: 'code', python3: 'code', deno: 'code', bun: 'code', git: 'git', rm: 'delete', rmdir: 'delete', cp: 'copy', mv: 'copy', grep: 'search', find: 'find', curl: 'net', wget: 'net' };
const TOOLS = { SandboxNetworkAccess: 'net', Write: 'write', Edit: 'edit', WebFetch: 'open', WebSearch: 'ask' };
/* names that often hold passwords or keys. Too many is fine, one too few is not. */
const SECRET = /(^|\/)(id_\w+|environ)(\/|$|\.)|\.(env|pem|key|p12|pfx|kdbx|jks|keychain(-db)?)$|credential|secret|passw|token|keychain|cookie|wallet/i;

/* Words of one command line, or null. A word is bare or stands in quotes as a whole. Nothing a shell would open up, fill in or redirect is accepted. */
function wordsOf(command) {
  if (typeof command !== 'string' || !COMMAND.test(command)) return null; const parts = [[]]; let i = 0;
  while (i < command.length) {
    const rest = command.slice(i), gap = /^ +/.exec(rest); if (gap) { i += gap[0].length; continue; }
    /* throwing error messages away, or showing them with the rest, changes nothing */
    const quiet = parts.at(-1).length && /^2>(\/dev\/null|&1)(?=[ ;|&]|$)/.exec(rest); if (quiet) { parts.quiet = true; i += quiet[0].length; continue; }
    const join = /^(&&|;|\|)(?=[ ]|$|[\w'"])/.exec(rest); if (join) { if (!parts.at(-1).length) return null; parts.push(Object.assign([], { pipe: join[1] === '|', then: join[1] === '&&' })); i += join[0].length; continue; }
    const m = /^'([^']*)'(?=[ ;|&]|$)/.exec(rest) || /^"([\w ./@+,:*-]*)"(?=[ ;|&]|$)/.exec(rest) || /^([\w./@+,:-]+)(?=[ ;|&]|$)/.exec(rest); if (!m || !m[1]) return null;
    /* the name of the program always stands there bare */
    if (!parts.at(-1).length && rest[0] !== m[1][0]) return null; parts.at(-1).push(m[1]); i += m[0].length;
  }
  return parts.at(-1).length ? parts : null;
}
const gone = e => e?.code === 'ENOENT';
/* The real place of a path inside the project, or null. dir: the project's folder. cwd: a known working folder, never a guess. The disk is asked with the letters as they were written; only the comparison lets big and small ones pass.
   name: the way to it from the project's folder. stat: null for what is not there yet, and up says whether its folder is there. */
function find(p, { dir, cwd }) {
  if (typeof p !== 'string' || !dir || !cwd || !/^[\w ./@+,:\\-]+$/.test(p) || p !== p.trim() || p.startsWith('-') || p.split(/[\\/]/).includes('..') || !WIN && p.includes('\\')) return null;
  const abs = path.resolve(cwd, p); let real; try { real = fs.realpathSync.native(dir); } catch { return null; }
  const root = [dir, real].find(d => abs === d || abs.startsWith(d + path.sep)); if (!root) return null;
  const parts = path.relative(root, abs).split(path.sep).filter(Boolean), name = parts.join('/'); let at = real, stat = null, up = false;
  if (!/^[\w ./@+,-]*$/.test(name) || SECRET.test(name) || parts.some(x => x.startsWith('.') || /[. ]$/.test(x))) return null;
  for (const [i, x] of [null, ...parts].entries()) {
    if (x !== null) at = path.join(at, x); try { stat = fs.lstatSync(at); } catch (e) { if (!gone(e)) return null; stat = null; up = i === parts.length; break; }
    if (stat.isSymbolicLink() || !stat.isDirectory() && (!stat.isFile() || stat.nlink > 1 || i < parts.length)) return null;   /* a second name of the same file may stand anywhere */
  }
  /* asked a second way, with all links followed: both must mean the same place */
  return placeOf(abs) === placeOf(path.join(real, ...parts)) ? { name, stat, up, here: !parts.length, file: !!stat?.isFile() } : null;
}
function lookOf([name, ...words], at, piped) {
  const [flags, takes = []] = READS[name], rest = [];
  for (let i = 0; i < words.length; i++) if (takes.includes(words[i])) { if (!AMOUNT.test(words[++i] ?? '')) return null; } else if (words[i].startsWith('-')) { if (!flags.test(words[i])) return null; } else rest.push(words[i]);
  /* behind a pipe it only cuts down what the part before it showed */
  if (piped) return ['head', 'tail', 'wc'].includes(name) && !rest.length ? [] : null;
  if (name === 'pwd' && rest.length || !['ls', 'pwd'].includes(name) && !rest.length) return null; if (!rest.length) rest.push('.');
  const places = rest.map(p => find(p, at)); if (places.some(p => !p?.stat) || places.length > 1 && places.some(p => p.here)) return null; const names = places.map(p => p.name);
  if (['ls', 'pwd'].includes(name)) return [places[0].here ? ['listHere', []] : ['list', names]];
  return places.every(p => p.file) ? [[name === 'wc' ? 'count' : 'read', names]] : null;
}
function folderOf([, ...words], at) { const p = words[0] === '-p' ? words.slice(1) : words, to = p.length === 1 && find(p[0], at); return to && !to.stat && to.up ? [['makeFolder', [to.name]]] : null; }
/* Windows writes C:\shop, and its Bash writes /c/shop. The disk itself says C:, so a big letter it is. */
export const bashDir = dir => WIN ? `/${dir[0].toLowerCase()}${dir.slice(2).replace(/\\/g, '/')}` : dir;
const native = w => WIN && /^\/[a-z]\//i.test(w) ? `${w[1].toUpperCase()}:${w.slice(2)}` : w;
function plainShell(all, { dir, cwd }) {
  let parts = all; if (!parts || parts.quiet || !dir) return null;
  /* Agents often go to the project's own folder first. Then it is known where the rest happens, but only if that step has to work before the next one starts. */
  if (parts[0][0] === 'cd') { const [, to, more] = parts[0]; parts = parts.slice(1); if (more || !parts[0]?.then || to !== bashDir(dir)) return null; cwd = dir; }
  const says = []; for (const [i, p] of parts.entries()) {
    const words = p.map((w, k) => k ? native(w) : w), a = Object.hasOwn(READS, p[0]) ? lookOf(words, { dir, cwd }, p.pipe) : p[0] === 'mkdir' && !p.pipe && i === parts.length - 1 ? folderOf(words, { dir, cwd }) : null; if (!a) return null;
    for (const x of a) if (!says.some(y => JSON.stringify(y) === JSON.stringify(x))) says.push(x);
  }
  return says.length && says.length <= MAX ? says : null;
}
const only = (input, keys) => Object.keys(input).every(k => keys.includes(k)), SHELL = ['command', 'description', 'timeout', 'run_in_background', 'dangerouslyDisableSandbox'], thing = v => !!v && typeof v === 'object';
/* dir: the folder of the project or of the task's copy. cwd: where the agent's shell stands right now, when that is really known. */
export function plainAsk(name, input, { dir = '', cwd = '' } = {}) {
  if (!thing(input) || !dir) return null; if (cwd && !find('.', { dir, cwd })?.stat) cwd = '';   /* outside the project, behind a link, or gone: then no name says where it is */
  if (name === 'Bash') return only(input, SHELL) ? plainShell(wordsOf(input.command), { dir, cwd }) : null;
  if (name !== 'Read' || !only(input, ['file_path', 'offset', 'limit'])) return null;
  const p = find(input.file_path, { dir, cwd: cwd || (path.isAbsolute(String(input.file_path)) ? dir : '') }); return p?.file ? [['read', [p.name]]] : null;
}
/* One line for each kind of program in it, or null when one part is not known: a line about the others would hide it. For the same reason a part that reads is always named beside other programs,
   and going to another folder is only understood when that folder is a real one inside the project and nothing was changed before. */
export function kindsOf(name, input, { dir = '', cwd = '' } = {}) {
  if (!thing(input)) return null; if (Object.hasOwn(TOOLS, name)) return [TOOLS[name]]; const parts = name === 'Bash' && only(input, SHELL) && wordsOf(input.command); if (!parts) return null;
  const kinds = new Set(); for (const p of parts) {
    if (p[0] === 'cd') { const to = p.length === 2 && !p.pipe && [...kinds].every(k => k === 'look') && find(native(p[1]), { dir, cwd: cwd || (native(p[1]) !== p[1] || path.isAbsolute(p[1]) ? dir : '') }); if (!to?.stat?.isDirectory()) return null; cwd = path.join(dir, to.name); }
    else if (p[0] === 'echo') continue;   /* prints a line between the others */
    else if (Object.hasOwn(PROGRAMS, p[0])) kinds.add(PROGRAMS[p[0]]);
    else if (!Object.hasOwn(READS, p[0])) return null; else if (!(p.pipe && lookOf(p, { dir, cwd }, true))) kinds.add('look');
  }
  return kinds.size && kinds.size <= MAX ? [...kinds] : null;
}
/* the agent asks for a command without the walls around it: that is said in every case */
export const unboxed = (name, input = {}) => ['Bash', 'PowerShell', 'Monitor'].includes(name) && !!input?.dangerouslyDisableSandbox;
