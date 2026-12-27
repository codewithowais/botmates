/* What a request for a yes is about, for somebody who has never seen a command.
   The answer is a list of [what, names]: "what" is one of the fixed kinds that web/asks.js has a sentence for, "names" are shown beside it as names and never as part of the sentence.
   Null means: BotMates does not fully understand it. Then the page says so and shows the command, open.
   Rules for changes here: a kind may never sound calmer than what it stands for. One word that is not understood makes the whole request not understood. No guessing, and nothing the agent says about its command is used.
   Left out on purpose, because what they do is written somewhere else: npm run, npm test, node and other programs of the project, npx, and Git (a project's settings can make Git start programs). */
export const KINDS = ['list', 'listOutside', 'read', 'readOutside', 'readSecret', 'search', 'version', 'makeFolder', 'makeFile', 'write', 'edit', 'copy', 'move', 'delete', 'install', 'installAll', 'open', 'ask'];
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
const HARMLESS = new Set(['.gitignore', '.editorconfig', '.env.example']);

/* Words of one command line, or null. A word is bare or stands in quotes as a whole. Nothing a shell would open up, fill in or redirect is accepted. */
function wordsOf(command) {
  const parts = [[]]; let i = 0;
  while (i < command.length) {
    const rest = command.slice(i), gap = /^ +/.exec(rest); if (gap) { i += gap[0].length; continue; }
    const join = /^(&&|;|\|)(?=[ ]|$|[\w'"])/.exec(rest); if (join) { if (!parts.at(-1).length) return null; parts.push(Object.assign([], { pipe: join[1] === '|' })); i += join[0].length; continue; }
    const m = /^'([^']*)'(?=[ ;|&]|$)/.exec(rest) || /^"([\w ./@+,:*-]*)"(?=[ ;|&]|$)/.exec(rest) || /^([\w./@+,:-]+)(?=[ ;|&]|$)/.exec(rest); if (!m || !m[1]) return null;
    /* the name of the program always stands there bare */
    if (!parts.at(-1).length && rest[0] !== m[1][0]) return null; parts.at(-1).push(m[1]); i += m[0].length;
  }
  return parts.at(-1).length ? parts : null;
}
/* a path as it will be shown: inside the project's folder without the folder's own name. "out" is outside, or not certain to be inside. */
function placeOf(p, dir) {
  const from = dir.endsWith('/') ? dir : `${dir}/`, own = `${p}/` === from ? '.' : p.startsWith(from) ? p.slice(from.length) || '.' : p, parts = own.split('/');
  if (!/^[\w ./@+,-]+$/.test(own) || own !== own.trim() || own.startsWith('-')) return null;
  return { name: own, out: own.startsWith('/') || parts.includes('..'), here: parts.every(x => x === '.' || !x), hidden: parts.some(x => x.startsWith('.') && x !== '.' && !HARMLESS.has(x)), secret: SECRET.test(own) };
}
/* flags and other words apart; null when one flag is not known */
function sort(words, { flags, takes = {} }) {
  const rest = [], set = []; for (let i = 0; i < words.length; i++) {
    const w = words[i]; if (Object.hasOwn(takes, w)) { const v = words[++i]; if (v === undefined || !takes[w].test(v)) return null; set.push([w, v]); }
    else if (w.startsWith('-')) { if (!flags.test(w)) return null; set.push([w]); } else rest.push(w);
  }
  return { rest, set };
}
function readOf(name, words, dir, piped) {
  const s = sort(words, READS[name]); if (!s) return null; let { rest } = s, text = null;
  if (name === 'pwd') return rest.length || piped ? null : [['list', []]];
  if (name === 'grep') { text = rest.shift(); if (!text || !/^[\x20-\x7e]{1,200}$/.test(text)) return null; if (!rest.length && !piped && !s.set.some(([f]) => /^-[^-]*r/.test(f))) return null; }
  if (name === 'find') { const at = words.findIndex(w => w.startsWith('-')); if (at >= 0 && words.slice(at).some((w, i, l) => !w.startsWith('-') && !Object.hasOwn(READS.find.takes, l[i - 1] || ''))) return null; }
  /* behind a pipe it only cuts down what the part before it showed */
  if (piped) return ['head', 'tail', 'wc', 'grep'].includes(name) && !rest.length ? [] : null;
  if (['cat', 'head', 'tail', 'wc'].includes(name) && !rest.length) return null;
  const places = rest.map(p => placeOf(p, dir)); if (places.includes(null)) return null; const names = places.map(p => p.name), lists = ['ls', 'find'].includes(name);
  if (places.some(p => p.secret)) return lists ? null : [['readSecret', names]];
  if (places.some(p => p.out)) return [[lists ? 'listOutside' : 'readOutside', names]];
  if (lists) return [['list', places.filter(p => !p.here).map(p => p.name)]];
  return text === null ? [['read', names]] : [['search', [text, ...places.filter(p => !p.here).map(p => p.name)]]];
}
function writeOf(name, words, dir) {
  const [kind, flags] = WRITES[name], s = sort(words, { flags }); if (!s) return null; const places = s.rest.map(p => placeOf(p, dir));
  /* the whole folder, something outside it or a hidden file: that is never one of the simple cases */
  if (!places.length || places.some(p => !p || p.out || p.here || p.hidden || p.secret && (kind === 'copy' || kind === 'move') || p.name.split('/').includes('.') && !p.name.startsWith('./'))) return null;
  if ((kind === 'copy' || kind === 'move') && places.length !== 2) return null;
  return [[kind, places.map(p => p.name)]];
}
function npmOf(words) {
  if (words.length === 1 && /^(-v|--version)$/.test(words[0])) return [['version', ['npm']]];
  const [verb, ...more] = words; if (!['install', 'i', 'ci', 'add'].includes(verb)) return null;
  const names = more.filter(w => !w.startsWith('-')); if (more.some(w => w.startsWith('-') && !QUIET.test(w)) || names.some(n => !PACKAGE.test(n) || ARCHIVE.test(n))) return null;
  if (verb === 'ci' && names.length || verb === 'add' && !names.length) return null; return names.length ? [['install', names]] : [['installAll', []]];
}
function partOf(words, dir) {
  const [name, ...more] = words;
  if (name === 'node') return more.length === 1 && /^(-v|--version)$/.test(more[0]) ? [['version', ['Node']]] : null;
  if (name === 'npm') return words.pipe ? null : npmOf(more);
  if (Object.hasOwn(READS, name)) return readOf(name, more, dir, words.pipe);
  return Object.hasOwn(WRITES, name) && !words.pipe ? writeOf(name, more, dir) : null;
}
export function plainShell(command, dir) {
  if (typeof command !== 'string' || !COMMAND.test(command) || !dir) return null;
  const parts = wordsOf(command); if (!parts) return null;
  /* agents often go to the project's own folder first. Any other folder would change what every name behind it means. */
  if (parts[0][0] === 'cd') { const [, to, more] = parts.shift(); if (more || !parts.length || parts[0].pipe || to !== dir) return null; }
  const all = []; for (const p of parts) { const a = partOf(p, dir); if (!a) return null; for (const x of a) if (!all.some(y => JSON.stringify(y) === JSON.stringify(x))) all.push(x); }
  return all.length && all.length <= MAX ? all : null;
}
const only = (input, keys) => Object.keys(input).every(k => keys.includes(k));
/* Windows writes C:\shop\a.js, and its Bash writes /c/shop/a.js */
const slashes = p => p.replace(/\\/g, '/'), DRIVE = /^[A-Za-z]:\\/, bashDir = dir => DRIVE.test(dir) ? `/${dir[0].toLowerCase()}${slashes(dir.slice(2))}` : dir;
/* the same for the tools that change a file or open an address */
export function plainAsk(name, input = {}, dir = '') {
  if (!input || typeof input !== 'object') return null;
  if (name === 'Bash') return only(input, ['command', 'description', 'timeout', 'run_in_background', 'dangerouslyDisableSandbox']) ? plainShell(input.command, bashDir(dir)) : null;
  if (name === 'Write' || name === 'Edit') {
    if (!only(input, name === 'Write' ? ['file_path', 'content'] : ['file_path', 'old_string', 'new_string', 'replace_all']) || typeof input.file_path !== 'string' || !dir) return null;
    const win = DRIVE.test(dir), p = placeOf(win ? slashes(input.file_path) : input.file_path, win ? slashes(dir) : dir); return p && !p.out && !p.here && !p.hidden ? [[name === 'Write' ? 'write' : 'edit', [p.name]]] : null;
  }
  if (name === 'Read' && only(input, ['file_path', 'offset', 'limit']) && typeof input.file_path === 'string' && dir) {
    const win = DRIVE.test(dir), p = placeOf(win ? slashes(input.file_path) : input.file_path, win ? slashes(dir) : dir); return p && !p.here ? [[p.secret ? 'readSecret' : p.out ? 'readOutside' : 'read', [p.name]]] : null;
  }
  if (name === 'WebFetch') return only(input, ['url', 'prompt']) && typeof input.url === 'string' && /^https?:\/\/[\x21-\x7e]{1,500}$/.test(input.url) ? [['open', [input.url]]] : null;
  if (name === 'WebSearch') return only(input, ['query']) && typeof input.query === 'string' && input.query.trim() && input.query.length <= 300 ? [['ask', [input.query]]] : null;
  return null;
}
/* the agent asks for a command without the walls around it: that is said in every case */
export const unboxed = (name, input = {}) => ['Bash', 'PowerShell', 'Monitor'].includes(name) && !!input?.dangerouslyDisableSandbox;
