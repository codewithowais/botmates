/* What a request for a yes is about, for somebody who has never seen a command.
   The answer is a list of [what, names]: "what" is one of the fixed kinds that web/asks.js has a sentence for, "names" are shown beside it as names and never as part of the sentence.
   Null means: BotMates does not fully understand it. Then the page says so and shows the command, open.
   Rules for changes here: a kind may never sound calmer than what it stands for. A sentence exists only when every word was understood and the real place of every path is known at this moment:
   inside the project, not hidden, no secret-looking name, no link on the way. Files can still change before the yes, so no sentence says that something is safe. Nothing the agent says about its command is used.
   Left out on purpose, because what they do is written somewhere else: npm run, npm test, node and other programs of the project, npx, and Git (a project's settings can make Git start programs). */
import fs from 'node:fs';
import path from 'node:path';
import { placeOf, WIN } from './platform.js';

export const KINDS = ['list', 'listHere', 'read', 'search', 'searchAll', 'searchHere', 'version', 'makeFolder', 'makeFile', 'write', 'edit', 'copy', 'move', 'delete', 'install', 'installAll', 'open', 'ask'];
const COMMAND = /^[\x20-\x7e]{1,2000}$/, MAX = 3;
const VALUE = /^\d{1,6}$/, NAME = /^[\w.*-]+$/;
/* flags: those that change nothing worth telling. takes: flags with a value of their own. */
const READS = {
  ls: { flags: /^-[1aAhlrRtSd]+$/ }, pwd: { flags: /^$/ }, cat: { flags: /^$/ }, head: { flags: /^-\d+$/, takes: { '-n': VALUE, '-c': VALUE } }, tail: { flags: /^-\d+$/, takes: { '-n': VALUE, '-c': VALUE } }, wc: { flags: /^-[lwc]+$/ },
  grep: { flags: /^-[rniIlchwEFso]+$/, takes: { '-m': VALUE, '-A': VALUE, '-B': VALUE, '-C': VALUE } }, find: { flags: /^$/, takes: { '-name': NAME, '-iname': NAME, '-type': /^[fd]$/, '-maxdepth': VALUE } },
};
const WRITES = { mkdir: ['makeFolder', /^-p$/], touch: ['makeFile', /^$/], rm: ['delete', /^-[rRf]+$/], cp: ['copy', /^-[rR]$/], mv: ['move', /^$/] };
/* a package from npm's own list: no address, no folder, no file, no other name for it */
const PACKAGE = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(@(latest|\d+(\.\d+){0,2}(-[a-z0-9.]+)?))?$/, ARCHIVE = /\.(tgz|tar|gz)$/i, QUIET = /^(--save|--save-dev|--save-exact|-S|-D|-E|--no-audit|--no-fund|--silent)$/;
/* names that often hold passwords or keys. Too many is fine, one too few is not. */
const SECRET = /(^|\/)(\.env|\.ssh|\.aws|\.gnupg|\.netrc|\.npmrc|\.pypirc|\.docker|\.kube|\.config|\.claude|\.botmates|\.git|\.git-credentials|\.\w*history|id_\w+|environ)(\/|$|\.)|\.(pem|key|p12|pfx|kdbx|jks|keychain(-db)?)$|credential|secret|passw|token|keychain|cookie|wallet/i;
/* hidden files are often settings that decide what may run. These few are ordinary. */
const HARMLESS = new Set(['.gitignore', '.editorconfig']);

/* Words of one command line, or null. A word is bare or stands in quotes as a whole. Nothing a shell would open up, fill in or redirect is accepted. */
function wordsOf(command) {
  const parts = [[]]; let i = 0;
  while (i < command.length) {
    const rest = command.slice(i), gap = /^ +/.exec(rest); if (gap) { i += gap[0].length; continue; }
    const join = /^(&&|;|\|)(?=[ ]|$|[\w'"])/.exec(rest); if (join) { if (!parts.at(-1).length) return null; parts.push(Object.assign([], { pipe: join[1] === '|', then: join[1] === '&&' })); i += join[0].length; continue; }
    const m = /^'([^']*)'(?=[ ;|&]|$)/.exec(rest) || /^"([\w ./@+,:*-]*)"(?=[ ;|&]|$)/.exec(rest) || /^([\w./@+,:-]+)(?=[ ;|&]|$)/.exec(rest); if (!m || !m[1]) return null;
    /* the name of the program always stands there bare */
    if (!parts.at(-1).length && rest[0] !== m[1][0]) return null; parts.at(-1).push(m[1]); i += m[0].length;
  }
  return parts.at(-1).length ? parts : null;
}
const gone = e => e?.code === 'ENOENT';
/* The real place of a path inside the project, or null. "at" is where the shell stands: the project's folder and a known working folder, never a guess.
   name: the way to it from the project's folder. stat: null for what is not there yet. */
function find(p, { dir, cwd }) {
  if (typeof p !== 'string' || !cwd || !/^[\w ./@+,:\\-]+$/.test(p) || p !== p.trim() || p.startsWith('-') || p.split(/[\\/]/).includes('..') || !WIN && p.includes('\\')) return null;
  const abs = path.resolve(cwd, p); let real; try { real = fs.realpathSync.native(dir); } catch { return null; }
  const root = [dir, real].find(d => abs === d || abs.startsWith(d + path.sep)); if (!root) return null;
  const parts = path.relative(root, abs).split(path.sep).filter(Boolean), name = parts.join('/'); let at = real, stat = null;
  for (const [i, x] of [null, ...parts].entries()) {
    if (x !== null) at = path.join(at, x); try { stat = fs.lstatSync(at); } catch (e) { if (gone(e)) { stat = null; break; } return null; }
    if (stat.isSymbolicLink() || !stat.isDirectory() && (!stat.isFile() || stat.nlink > 1 || i < parts.length)) return null;   /* a second name of the same file may stand anywhere */
  }
  /* asked a second way, with all links followed: both must mean the same place */
  if (placeOf(abs) !== placeOf(path.join(real, ...parts))) return null;
  if (!/^[\w ./@+,-]*$/.test(name) || parts.some(x => x.startsWith('.') && !HARMLESS.has(x)) || SECRET.test(name)) return null;
  return { name, stat, here: !parts.length, file: !!stat?.isFile() };
}
/* flags and other words apart; null when one flag is not known */
function sort(words, { flags, takes = {} }) {
  const rest = [], set = []; for (let i = 0; i < words.length; i++) {
    const w = words[i]; if (Object.hasOwn(takes, w)) { const v = words[++i]; if (v === undefined || !takes[w].test(v)) return null; set.push([w, v]); }
    else if (w.startsWith('-')) { if (!flags.test(w)) return null; set.push([w]); } else rest.push(w);
  }
  return { rest, set };
}
function readOf(name, words, at, piped) {
  const s = sort(words, READS[name]); if (!s) return null; const { rest } = s, deep = name === 'grep' && s.set.some(([f]) => /^-[^-]*r/.test(f)); let text = null;
  if (name === 'grep') { text = rest.shift(); if (!text || !/^[\x20-\x7e]{1,200}$/.test(text)) return null; }
  /* behind a pipe it only cuts down what the part before it showed */
  if (piped) return ['head', 'tail', 'wc', 'grep'].includes(name) && !rest.length && !deep ? [] : null;
  if (name === 'pwd') return rest.length ? null : [['listHere', []]];
  if (name === 'find') { const from = words.findIndex(w => w.startsWith('-')); if (from >= 0 && words.slice(from).some((w, i, l) => !w.startsWith('-') && !Object.hasOwn(READS.find.takes, l[i - 1] || ''))) return null; }
  const lists = ['ls', 'find'].includes(name); if (!rest.length) { if (!lists && !deep) return null; rest.push('.'); }
  const places = rest.map(p => find(p, at)); if (places.some(p => !p?.stat) || !lists && !deep && places.some(p => !p.file)) return null; const names = places.map(p => p.name), here = places.some(p => p.here);
  if (here && places.length > 1) return null;
  if (lists) return [here ? ['listHere', []] : ['list', names]];
  return [text === null ? ['read', names] : here ? ['searchHere', [text]] : [deep ? 'searchAll' : 'search', [text, ...names]]];
}
function writeOf(name, words, at) {
  const [kind, flags] = WRITES[name], s = sort(words, { flags }); if (!s) return null; const places = s.rest.map(p => find(p, at)), two = kind === 'copy' || kind === 'move';
  if (!places.length || places.some(p => !p || p.here) || two && places.length !== 2) return null;
  if (kind === 'delete' && places.some(p => !p.stat) || two && !places[0].stat) return null;
  return [[kind, places.map(p => p.name)]];
}
/* npm works in the nearest folder above that has a package.json, and does what its settings file says: both must be known */
function npmHome({ dir, cwd }) {
  const here = find('.', { dir, cwd }); if (!here?.stat) return false; let root; try { root = placeOf(dir); } catch { return false; }
  const there = f => { try { fs.lstatSync(f); return true; } catch (e) { return gone(e) ? false : null; } };
  for (let d = placeOf(cwd), inside = true; ; d = path.dirname(d)) {
    const has = ['package.json', 'node_modules', '.npmrc'].map(f => there(path.join(d, f))); if (has.includes(null)) return false; if (inside && has[2]) return false; if (has[0] || has[1]) return inside;
    if (d === root) inside = false; if (path.dirname(d) === d) return true;
  }
}
function npmOf(words, at) {
  if (words.length === 1 && /^(-v|--version)$/.test(words[0])) return [['version', ['npm']]];
  const [verb, ...more] = words; if (!['install', 'i', 'ci', 'add'].includes(verb)) return null;
  const names = more.filter(w => !w.startsWith('-')); if (more.some(w => w.startsWith('-') && !QUIET.test(w)) || names.some(n => !PACKAGE.test(n) || ARCHIVE.test(n))) return null;
  if (verb === 'ci' && names.length || verb === 'add' && !names.length || !npmHome(at)) return null; return names.length ? [['install', names]] : [['installAll', []]];
}
function partOf(words, at) {
  const [name, ...more] = words;
  if (name === 'node') return more.length === 1 && !words.pipe && /^(-v|--version)$/.test(more[0]) ? [['version', ['Node']]] : null;
  if (name === 'npm') return words.pipe ? null : npmOf(more, at);
  if (Object.hasOwn(READS, name)) return readOf(name, more, at, words.pipe);
  return Object.hasOwn(WRITES, name) && !words.pipe ? writeOf(name, more, at) : null;
}
/* Windows writes C:\shop, and its Bash writes /c/shop */
export const bashDir = dir => WIN ? `/${dir[0].toLowerCase()}${dir.slice(2).replace(/\\/g, '/')}` : dir;
const native = w => WIN && /^\/[a-z]\//i.test(w) ? `${w[1]}:${w.slice(2)}` : w, ONLY_LOOKS = new Set(['list', 'listHere', 'read', 'search', 'searchAll', 'searchHere', 'version']);
function plainShell(command, { dir, cwd }) {
  if (typeof command !== 'string' || !COMMAND.test(command) || !dir) return null;
  const parts = wordsOf(command); if (!parts) return null;
  /* Agents often go to the project's own folder first. Then it is known where the rest happens, but only if that step has to work before the next one starts. */
  if (parts[0][0] === 'cd') { const [, to, more] = parts.shift(); if (more || !parts[0]?.then || to !== bashDir(dir)) return null; cwd = dir; }
  const all = []; let changed = false;
  for (const p of parts) {
    /* what a step before it changed was not there to be looked at */
    if (changed) return null; const a = partOf(Object.assign(p.map((w, i) => i ? native(w) : w), { pipe: p.pipe }), { dir, cwd }); if (!a) return null; changed = a.some(([k]) => !ONLY_LOOKS.has(k));
    for (const x of a) if (!all.some(y => JSON.stringify(y) === JSON.stringify(x))) all.push(x);
  }
  return all.length && all.length <= MAX ? all : null;
}
const only = (input, keys) => Object.keys(input).every(k => keys.includes(k));
/* dir: the folder of the project or of the task's copy. cwd: where the agent's shell stands right now, when that is really known. */
export function plainAsk(name, input = {}, { dir = '', cwd = '' } = {}) {
  if (!input || typeof input !== 'object') return null;
  if (cwd && !(dir && find('.', { dir, cwd })?.stat)) cwd = '';   /* outside the project, behind a link, or gone: then no name says where it is */
  if (name === 'Bash') return only(input, ['command', 'description', 'timeout', 'run_in_background', 'dangerouslyDisableSandbox']) ? plainShell(input.command, { dir, cwd }) : null;
  const keys = { Write: ['file_path', 'content'], Edit: ['file_path', 'old_string', 'new_string', 'replace_all'], Read: ['file_path', 'offset', 'limit'] };
  if (Object.hasOwn(keys, name)) {
    if (!only(input, keys[name]) || typeof input.file_path !== 'string' || !dir) return null; const p = find(input.file_path, { dir, cwd: cwd || (path.isAbsolute(input.file_path) ? dir : '') });
    return p && !p.here && (p.file || name === 'Write' && !p.stat) ? [[name.toLowerCase(), [p.name]]] : null;
  }
  if (name === 'WebFetch') return only(input, ['url', 'prompt']) && typeof input.url === 'string' && /^https?:\/\/[\x21-\x7e]{1,500}$/.test(input.url) ? [['open', [input.url]]] : null;
  if (name === 'WebSearch') return only(input, ['query']) && typeof input.query === 'string' && input.query.trim() && input.query.length <= 300 ? [['ask', [input.query]]] : null;
  return null;
}
/* the agent asks for a command without the walls around it: that is said in every case */
export const unboxed = (name, input = {}) => ['Bash', 'PowerShell', 'Monitor'].includes(name) && !!input?.dangerouslyDisableSandbox;
