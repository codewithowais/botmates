/* Several agents work in one folder at the same time. What the file tools write is held for its writer (Runner.holds). A command can do more, and three things in it cost somebody else's work without a word:
   Git takes the changes of everybody back, two installers at once lose a package that one of them wrote down, and a formatter or generator writes over the files of the others.
   The first two are refused while somebody else is at work, the third is noticed and told to both. What cannot be read for certain is let through. */
import fs from 'node:fs';
import path from 'node:path';
import { placeOf } from './platform.js';

const words = s => (s.match(/"[^"]*"|'[^']*'|[^\s"']+/g) || []).map(w => w.replace(/^(["'])(.*)\1$/s, '$2')), dark = w => /[$`]/.test(w);
/* The simple commands in a line, each with the folder it runs in. After a "cd" to a place that only the shell knows nothing more is said. */
export function parts(command, cwd) {
  const out = []; let at = cwd;
  for (const s of String(command || '').replace(/\\\n/g, ' ').split(/&&|\|\||[;|\n]|(?<!>)&(?!>)/)) {
    const w = words(s.trim().replace(/^[({\s]+/, '').replace(/[)}\s]+$/, '')); while (/^\w+=/.test(w[0] || '')) w.shift(); if (!w.length) continue;
    if (w[0] === 'cd' || w[0] === 'pushd') { if (!w[1] || dark(w[1]) || /^[~-]/.test(w[1])) break; at = path.resolve(at, w[1]); continue; }
    out.push({ at, w });
  }
  return out;
}
/* The places whose changes Git would take back. A copy of the project elsewhere may be treated in any way. */
export function takesBack(command, cwd) {
  const out = [];
  for (let { at, w } of parts(command, cwd)) {
    if (w[0] !== 'git') continue; let i = 1; for (; w[i]?.startsWith('-'); i++) { if (w[i] === '-C') { if (!w[i + 1] || dark(w[i + 1])) break; at = path.resolve(at, w[++i]); } else if (w[i] === '-c') i++; else if (/^--(git-dir|work-tree)/.test(w[i])) break; } if (w[i]?.startsWith('-')) continue;
    const [verb, ...a] = w.slice(i), flags = a.filter(x => x.startsWith('-')), names = a.filter(x => !x.startsWith('-') && !dark(x)), cut = a.indexOf('--'), said = cut < 0 ? names : a.slice(cut + 1), all = { path: at, all: true }, each = l => l.map(x => /^(\.\/?|:\/|\*)$/.test(x) ? all : { path: path.resolve(at, x) });
    if (verb === 'stash' && !/^(list|show|drop|clear|create|store)$/.test(names[0] || '')) out.push(all);
    else if (verb === 'reset' && flags.some(f => /^--(hard|merge|keep)$/.test(f)) || verb === 'clean' && flags.some(f => /^(-\w*f\w*|--force)$/.test(f)) && !flags.some(f => /^(-\w*n\w*|--dry-run)$/.test(f)) || verb === 'checkout' && flags.some(f => /^(-f|--force)$/.test(f))) out.push(...(verb === 'clean' && said.length ? each(said) : [all]));
    /* "git checkout main" is a branch: only what is a file or a folder there counts, unless "--" says it */
    else if (verb === 'checkout' && !flags.some(f => /^-[bB]$/.test(f))) out.push(...each(said.filter(x => cut >= 0 || /^(\.\/?|:\/|\*)$/.test(x) || fs.existsSync(path.resolve(at, x)))));
    else if (verb === 'restore' && !(flags.some(f => /^(-S|--staged)$/.test(f)) && !flags.some(f => /^(-W|--worktree)$/.test(f)))) out.push(...each(said));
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
