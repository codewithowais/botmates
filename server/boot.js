/* The start of a downloaded BotMates. Claude's agent kit belongs to Anthropic, so it is not inside the download:
   it comes from npm at the first start, in exactly the version and with the checksum noted in package-lock.json. */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLAUDE, WIN, findProgram } from './platform.js';
import { mark } from './swap.js';
import { knownPath, pathReady } from './shell.js';

const KIT = '@anthropic-ai/claude-agent-sdk', root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const say = t => console.log(`botmates-step: ${t}`), stop = t => { console.log(`botmates-problem: ${t}`); process.exit(1); };

/* The parts that are needed. When Claude Code is on the computer already, its own program is used and the large part stays away. */
export function parts(lock, { claude, platform = process.platform, arch = process.arch } = {}) {
  return [KIT, ...(claude ? [] : [`${KIT}-${platform}-${arch}`])].map(name => { const p = lock.packages[`node_modules/${name}`]; if (!p) throw new Error(`Claude\u2019s agent kit does not exist for this computer (${platform} ${arch}). Install Claude Code first.`); return { name, version: p.version, url: p.resolved, integrity: p.integrity }; });
}
export const isThere = (p, dir) => fs.existsSync(path.join(dir, 'node_modules', ...p.name.split('/'), 'package.json'));
export async function fetchPart(p, dir, { get = fetch, tell = () => {} } = {}) {
  const to = path.join(dir, 'node_modules', ...p.name.split('/')); if (isThere(p, dir)) return to;
  const url = new URL(p.url); if (url.protocol !== 'https:' || url.host !== 'registry.npmjs.org' || !/^sha512-/.test(p.integrity)) throw new Error('The address of Claude\u2019s agent kit is not right.');
  const work = `${to}.new-${process.pid}`, hash = createHash('sha512'); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
  try {
    const r = await get(p.url); if (!r.ok) throw new Error(`npm answered with ${r.status}.`);
    const all = Number(r.headers.get('content-length')) || 0, f = fs.openSync(path.join(work, 'kit.tgz'), 'w'); let have = 0, shown = 0;
    try { for await (const c of r.body) { hash.update(c); fs.writeSync(f, c); have += c.length; if (have - shown > 3e6) { shown = have; tell(have, all); } } } finally { fs.closeSync(f); }
    if (`sha512-${hash.digest('base64')}` !== p.integrity) throw new Error('The download is damaged or was changed on its way.');
    await new Promise((ok, no) => execFile(WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xzf', 'kit.tgz'], { cwd: work }, (e, out, err) => e ? no(new Error((err || e.message).trim().slice(0, 300))) : ok()));
    fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(path.join(work, 'package'), to); return to;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mark('begun'); process.on('exit', code => { if (code && !mark.open) mark('failed'); });
  /* the shell around this server says when to end; if it is gone, this server ends too */
  if (process.channel) { process.on('message', m => { if (m === 'quit') process.emit('SIGTERM'); }); process.on('disconnect', () => process.emit('SIGTERM')); }
  if (process.env.BOTMATES_ENDS_WITH_INPUT) { delete process.env.BOTMATES_ENDS_WITH_INPUT; const end = () => process.emit('SIGTERM') || process.exit(0); process.stdin.on('end', end).on('close', end).on('error', end).resume(); }
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')), home = process.env.BOTMATES_KIT || path.join(os.homedir(), '.botmates', 'kit'); let dir;
  /* scripts that were read once are kept in the form the machine runs, which saves most of the reading at the next start */
  const own = `compiled-${lock.version}`; try { module.enableCompileCache?.(path.join(home, own)); } catch { /* only slower */ }
  try {
    const paths = process.env.BOTMATES_DATA && path.join(process.env.BOTMATES_DATA, 'path'), claude = () => findProgram('claude', CLAUDE); if (paths) await pathReady(paths); if (paths && !claude()) await knownPath(paths);   /* it may be new since the last start */
    const list = parts(lock, { claude: claude() }); dir = path.join(home, list[0].version);
    for (const p of list) if (!isThere(p, dir)) { say(`Getting ${p.name === KIT ? 'Claude\u2019s agent kit' : 'Claude Code'} from npm`); await fetchPart(p, dir, { tell: (n, all) => say(`Getting Claude Code from npm, ${Math.round(n / 1e6)}${all ? ` of ${Math.round(all / 1e6)}` : ''} MB`) }); }
    if (list[1]) process.env.BOTMATES_CLAUDE = path.join(dir, 'node_modules', ...list[1].name.split('/'), WIN ? 'claude.exe' : 'claude');
    for (const d of fs.readdirSync(home)) if (/^\d+\.\d+\.\d+$/.test(d) && d !== list[0].version || /^compiled-/.test(d) && d !== own) fs.rmSync(path.join(home, d), { recursive: true, force: true });
  } catch (e) { stop(`BotMates needs the internet once, to get Claude\u2019s agent kit from npm. ${e.cause?.code || e.message}`); }
  const from = pathToFileURL(path.join(dir, 'node_modules', 'x.js')).href;
  module.registerHooks({ resolve: (name, context, next) => next(name, name === KIT || name.startsWith(`${KIT}/`) ? { ...context, parentURL: from } : context) });
  say('Opening BotMates'); const main = path.join(root, 'server', 'index.js'); process.argv[1] = main; await import(pathToFileURL(main).href); setTimeout(() => { try { module.flushCompileCache?.(); } catch { /* only slower */ } }, 4000).unref();
}
