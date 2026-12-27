/* What a project probably is, how it starts and is tested, and which of the others it uses. Only read from its files, and only a proposal: the owner's own words count. */
import fs from 'node:fs';
import path from 'node:path';
import { ownText, namesIn } from './store.js';
import { guess, pageIn } from './preview.js';

/* the first one that fits says it */
const KINDS = [[/^(expo|react-native)$/, 'Mobile app (React Native)'], [/^electron$/, 'Desktop app (Electron)'], [/^next$/, 'Web app (Next.js)'], [/^nuxt$/, 'Web app (Nuxt)'], [/^@angular\/core$/, 'Web app (Angular)'], [/^@nestjs\/core$/, 'API (NestJS)'], [/^(express|fastify|koa|hono)$/, 'API ($)'], [/^(svelte|vue|react|solid-js|preact)$/, 'Web app ($)']];
const PYTHON = [[/\bdjango\b/i, 'Web app (Django)'], [/\bfastapi\b/i, 'API (FastAPI)'], [/\bflask\b/i, 'Web app (Flask)']], big = s => s[0].toUpperCase() + s.slice(1), object = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
export function factsOf(dir) {
  const read = f => ownText(dir, path.join(dir, f)) || '', has = f => fs.existsSync(path.join(dir, f)), out = { what: '', pack: '', start: guess(dir), test: '', needs: [], folders: [] }; let j = null;
  try { j = object(JSON.parse(read('package.json'))); } catch { /* none, or not to be read */ }
  if (j) {
    const deps = { ...object(j.peerDependencies), ...object(j.devDependencies), ...object(j.dependencies) }, names = Object.keys(deps), main = Object.keys({ ...object(j.dependencies), ...object(j.peerDependencies) }), scripts = object(j.scripts), kind = KINDS.map(([re, say]) => [names.find(n => re.test(n)), say]).find(x => x[0]);
    out.pack = typeof j.name === 'string' ? j.name.slice(0, 200) : ''; out.needs = names;
    for (const v of Object.values(deps)) { const m = /^(?:file|link|portal):(.+)$/.exec(String(v)); if (m) out.folders.push(path.resolve(dir, m[1])); }
    if (typeof scripts.test === 'string' && !/no test specified/.test(scripts.test)) out.test = `${/^(pnpm|yarn|bun)/.exec(out.start)?.[1] || 'npm'} test`;
    out.what = kind ? kind[1].replace('$', big(kind[0])) : pageIn(dir) ? 'Web page' : j.bin ? 'Command line tool' : !out.start && (j.exports || j.main || j.types || !main.length) ? 'Shared library' : 'Node.js program';
    if (typeof j.description === 'string' && j.description.trim()) out.what += `: ${j.description.replace(/\s+/g, ' ').trim().slice(0, 120)}`; return out;
  }
  const py = read('pyproject.toml') + read('requirements.txt'), go = read('go.mod'), rust = read('Cargo.toml'), flutter = read('pubspec.yaml'), php = read('composer.json'), ruby = read('Gemfile'), top = namesIn(dir);
  if (flutter) { out.what = 'Mobile app (Flutter)'; out.pack = /^name:\s*(\S+)/m.exec(flutter)?.[1] || ''; out.test = 'flutter test'; }
  else if (py || has('manage.py')) { out.what = PYTHON.find(([re]) => re.test(py))?.[1] || (has('manage.py') ? 'Web app (Django)' : 'Python program'); out.pack = /^name\s*=\s*"([^"]+)"/m.exec(py)?.[1] || ''; if (/\bpytest\b/.test(py)) out.test = 'pytest'; out.needs = [...py.matchAll(/^\s*"?([\w.-]+)/gm)].map(m => m[1]); }
  else if (go) { out.what = 'Go program'; out.pack = /^module\s+(\S+)/m.exec(go)?.[1] || ''; out.test = 'go test ./...'; out.needs = [...go.matchAll(/^\s*(?:require\s+)?([\w.-]+\.[\w./-]+)\s+v/gm)].map(m => m[1]); }
  else if (rust) { out.what = 'Rust program'; out.pack = /^name\s*=\s*"([^"]+)"/m.exec(rust)?.[1] || ''; out.test = 'cargo test'; out.needs = [...rust.matchAll(/^([\w-]+)\s*=/gm)].map(m => m[1]); }
  else if (php) out.what = /laravel\/framework/.test(php) ? 'Web app (Laravel)' : 'PHP program'; else if (ruby) out.what = /\brails\b/.test(ruby) ? 'Web app (Rails)' : 'Ruby program';
  else if (has('pom.xml') || has('build.gradle') || has('build.gradle.kts')) out.what = 'Java or Kotlin program'; else if (top.some(f => /\.(sln|csproj)$/.test(f))) out.what = '.NET program'; else if (top.some(f => /\.xcodeproj$/.test(f)) || has('Package.swift')) out.what = 'Apple app';
  else if (pageIn(dir)) out.what = 'Web page'; return out;
}
/* list: [{ id, path }]. Which one uses which other one, and whether it takes it straight from its folder: then it does not run without that folder. */
export function usesOf(list) {
  const all = list.map(m => ({ ...m, ...factsOf(m.path) })), real = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  for (const a of all) { const at = new Set(a.folders.map(real)); a.uses = all.filter(b => b !== a).map(b => ({ id: b.id, pack: b.pack, folder: at.has(real(b.path)), known: !!b.pack && a.needs.includes(b.pack) })).filter(u => u.folder || u.known); }
  return all;
}
