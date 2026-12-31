/* Several agents work in one folder at the same time. What the file tools write is held for its writer (Runner.holds). A command can do more, and three things in it cost somebody else's work without a word:
   Git takes the changes of everybody back, two installers at once lose a package that one of them wrote down, and a formatter or generator writes over the files of the others.
   The first two are refused while somebody else is at work, the third is noticed and told to both.
   This is a guard against accidents, in the forms that agents really write. It is no border for security: who wants around it gets around it. What cannot be placed for certain is let through, because a false no costs a team more than a rare miss. */
import fs from 'node:fs';
import path from 'node:path';
import { placeOf, WIN } from './platform.js';

/* A line as the shell takes it apart: lists of words, and '(' and ')' where a shell of its own begins and ends. Quoted text is one word, so what only talks about a command is none; redirections, comments and the text of a heredoc are left out. */
function split(text) {
  const out = []; let words = [], word = null, drop = false; const docs = [];
  const put = () => { if (word !== null && !drop) words.push(word); if (word !== null) drop = false; word = null; }, over = () => { put(); drop = false; if (words.length) out.push(words); words = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (c === '\\') { if (next !== '\n') word = (word ?? '') + (next ?? ''); i++; }
    else if (c === "'") { const end = text.indexOf("'", i + 1); word = (word ?? '') + text.slice(i + 1, end < 0 ? undefined : end); if (end < 0) break; i = end; }
    else if (c === '"') { word ??= ''; for (i++; i < text.length && text[i] !== '"'; i++) { if (text[i] === '\\' && /["\\$`\n]/.test(text[i + 1] || '')) i++; word += text[i] ?? ''; } }
    else if (c === '`') { const end = text.indexOf('`', i + 1); word = `${word ?? ''}\`\``; if (end < 0) break; i = end; }
    else if (c === '$' && next === '(') { let deep = 1; for (i += 2; i < text.length && deep; i++) deep += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0; i--; word = `${word ?? ''}$()`; }
    else if (c === '#' && word === null) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; }
    else if (c === '<' || c === '>' || c === '&' && next === '>') {
      if (/^\d+$/.test(word ?? '')) word = null; put(); const doc = /^<<(-?)[ \t]*(["']?)([\w.-]+)\2/.exec(text.slice(i)); if (doc) { docs.push(doc[3]); i += doc[0].length - 1; continue; }
      while (/[<>&|]/.test(text[i + 1] || '')) i++; drop = true; }
    else if (c === '(' || c === ')') { over(); out.push(c); }
    else if (c === '\n') { over(); for (let d; (d = docs.shift());) { const end = new RegExp(`^[\\t ]*${d.replace(/[.-]/g, '\\$&')}[ \\t]*$`, 'm').exec(text.slice(i + 1)); i = end ? i + end.index + end[0].length : text.length; } }
    else if (/[;&|]/.test(c)) over(); else if (/\s/.test(c)) put(); else word = (word ?? '') + c;
  }
  over(); return out;
}
/* The command itself: without settings, words of the shell, and programs that only start another one */
function bare(w) {
  w = [...w]; for (;;) {
    if (/^(\w+=.*|then|do|else|elif|if|while|until|!|\{|nohup|exec|time|sudo|env|command|nice|timeout)$/s.test(path.basename(w[0] || ''))) { const by = path.basename(w.shift()); if (by === 'command' && /^-[vV]/.test(w[0] || '')) return []; const own = { nice: /^-n$/, timeout: /^-[sk]$/, env: /^-u$/, sudo: /^-u$/ }[by]; while (own && w[0]?.startsWith('-') || by === 'time' && w[0] === '-p') { const f = w.shift(); if (own?.test(f)) w.shift(); } if (by === 'timeout') w.shift(); }
    else return w.length ? [path.basename(w[0]).replace(/\.(exe|cmd)$/i, ''), ...w.slice(1)] : w;
  }
}
const dark = w => /[$`]/.test(w);
/* Git Bash on Windows writes C:\ as /c/ */
export const drive = (p, win = WIN) => win ? p.replace(/^\/([a-z])(?:\/|$)/i, '$1:/') : p;
/* The simple commands in a line, each with the folder it runs in. After a "cd" to a place that only the shell knows nothing is said until the brackets around it end. */
export function parts(command, cwd, deep = 0) {
  const out = [], around = []; let at = cwd;
  for (const s of split(String(command || ''))) {
    if (s === '(') { around.push(at); continue; } if (s === ')') { if (around.length) at = around.pop(); continue; }
    const w = bare(s); if (!w.length) continue;
    if (w[0] === 'cd' || w[0] === 'pushd') { const to = drive(w.slice(1).find(x => !/^-[LPe@]+$/.test(x)) || ''); at = !to || dark(to) || /^[~-]/.test(to) || !at && !path.isAbsolute(to) ? null : path.resolve(at || cwd, to); continue; }
    if (!at) continue; const said = /^(ba|z|da)?sh$/.test(w[0]) && !deep ? w.findIndex((x, i) => i && /^-\w*c$/.test(x)) : -1; if (said > 0) out.push(...parts(w[said + 1], at, 1)); else out.push({ at, w });
  }
  return out;
}
/* What a pathspec of Git covers: { all } for everything in this folder, { path } for a file or folder, { fits } for a pattern. A "*" goes over folders too, except after ":(glob)". */
function covers(spec, at) {
  const [, magic = '', short = ''] = /^:(?:\(([\w,:]*)\)|([/!^]+))/.exec(spec) || []; if (/exclude/.test(magic) || /[!^]/.test(short)) return null; const top = /\btop\b/.test(magic) || short.includes('/'), glob = /\bglob\b/.test(magic), literal = /\bliteral\b/.test(magic);
  let from = at; if (top) for (let d = at; ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, '.git'))) { from = d; break; } if (path.dirname(d) === d) break; }
  const s = spec.replace(/^:(\([\w,:]*\)|\/)/, ''); if (/^(\.?\/?|\*+|\*\*\/\*)$/.test(s)) return { path: from, all: true }; const first = literal ? -1 : s.search(/[*?[]/); if (first < 0) return { path: path.resolve(from, drive(s)) };
  const cut = s.lastIndexOf('/', first) + 1, folder = placeOf(path.resolve(from, s.slice(0, cut))), rest = s.slice(cut).normalize('NFC').replace(/\*\*\/|\*+|\?|\[[^\]/]+\]|[^*?[]+|\[/g, x => x === '**/' && glob ? '(?:.*/)?' : x[0] === '*' ? glob && x === '*' ? '[^/]*' : '.*' : x === '?' ? '[^/]' : x[0] === '[' && x.length > 1 ? x.replace(/^\[!/, '[^').replace(/\\/g, '\\\\') : x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (rest.split('*').length > 6) return null;   /* nobody means that, and to compare it could take for ever */
  let r; try { r = new RegExp(`^${rest}(/.*)?$`, 'i'); } catch { return null; } return { path: folder, fits: f => f.startsWith(folder + path.sep) && r.test(f.slice(folder.length + 1).split(path.sep).join('/')) };
}
/* The places whose changes Git would take back. A copy of the project elsewhere may be treated in any way. */
export function takesBack(command, cwd) {
  const out = [];
  for (let { at, w } of parts(command, cwd)) {
    if (w[0] !== 'git') continue; let i = 1; for (; w[i]?.startsWith('-'); i++) { if (w[i] === '-C') { if (!w[i + 1] || dark(w[i + 1])) break; at = path.resolve(at, drive(w[++i])); } else if (w[i] === '-c') i++; else if (/^--(git-dir|work-tree)/.test(w[i])) break; } if (w[i]?.startsWith('-')) continue;
    const [verb, ...a] = w.slice(i), cut = a.indexOf('--'), before = cut < 0 ? a : a.slice(0, cut), has = r => before.some(x => r.test(x)), names = before.filter(x => !x.startsWith('-')), said = (cut < 0 ? names : a.slice(cut + 1)).filter(x => !dark(x)), all = { path: at, all: true }, force = /^(-[a-zA-Z]*f[a-zA-Z]*|--force)$/, each = l => l.map(x => covers(x, at)).filter(Boolean);
    /* "pop" and "apply" bring something back, and Git itself refuses them where a file has changed */
    if (verb === 'stash') { if (a[0] && !/^(-.*|push|save)$/.test(a[0])) continue; const m = before.findIndex(x => /^(-\w*m|--message)$/.test(x)), own = cut >= 0 ? a.slice(cut + 1) : a[0] === 'push' ? before.slice(1).filter((x, k) => !x.startsWith('-') && k + 1 !== m + 1) : []; if (!own.length) out.push(all); else out.push(...each(own.filter(x => !dark(x)))); }
    else if (verb === 'reset' && has(/^--(hard|merge|keep)$/) || verb === 'switch' && has(/^(-f|--force|--discard-changes)$/) || verb === 'checkout' && has(force)) out.push(all);
    else if (verb === 'clean' && has(force) && !has(/^(-[a-zA-Z]*n[a-zA-Z]*|--dry-run)$/)) { if (said.length) out.push(...each(said)); else if (cut < 0 && !names.length) out.push(all); }
    /* "git checkout main" is a branch: only a pattern or what is a file or a folder there counts, unless "--" says it */
    else if (verb === 'checkout' && !has(/^-[bB]$/)) out.push(...each(said.filter(x => cut >= 0 || x === '.' || /^:|[*?[]/.test(x) || fs.existsSync(path.resolve(at, x)))));
    else if (verb === 'restore' && !(has(/^(-S|--staged)$/) && !has(/^(-W|--worktree)$/))) out.push(...each(said));
  }
  return out;
}
/* The folder in which a command puts packages in or takes them out, or '' */
const INSTALLS = { npm: /^(i|install|add|ci|un|uninstall|remove|rm|update|up|upgrade|dedupe)$/, pnpm: /^(i|install|add|remove|rm|update|up)$/, yarn: /^(install|add|remove|up|upgrade)$/, bun: /^(i|install|add|remove|rm|update)$/, pip: /^(install|uninstall)$/, pip3: /^(install|uninstall)$/, uv: /^(add|remove|sync|lock)$/, poetry: /^(add|remove|install|update|lock)$/, bundle: /^(install|add|update)$/, composer: /^(install|require|remove|update)$/, cargo: /^(add|remove|update)$/, pod: /^(install|update)$/ };
export function installs(command, cwd) {
  for (const { at, w } of parts(command, cwd)) { const does = Object.hasOwn(INSTALLS, w[0]) && INSTALLS[w[0]], rest = w.slice(1).filter(x => !x.startsWith('-')); if (does && (rest[0] ? does.test(rest[0]) : w[0] === 'yarn' && w.length === 1) && !w.some(x => /^(-g|--global|--dry-run|--package-lock-only)$/.test(x))) return placeOf(at); }
  return '';
}
/* What a file looks like from outside: cheap, also for fifty of them */
export const seen = f => { try { const s = fs.statSync(f); return `${s.mtimeMs} ${s.size} ${s.ino}`; } catch { return 'gone'; } };
/* "0007_orders.sql" and "0007_stock.sql": two took the same next number. The two halves of one step (.up, .down) belong together, and a date is no number that two share by chance. */
export function sameNumber(a, b) { const of = f => /^(\d{2,6})[_-]+(.+)$/.exec(path.basename(f)), x = of(a), y = of(b), stem = s => s.replace(/([._-](up|down))?(\.\w+)?$/i, ''); return !!x && !!y && path.dirname(a) === path.dirname(b) && Number(x[1]) === Number(y[1]) && stem(x[2]) !== stem(y[2]); }
