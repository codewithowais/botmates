/* Collects what a downloaded BotMates needs in one folder: the server, the pages and three small libraries. Claude's agent kit is left out on purpose, see server/boot.js. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* sources, tests, types and maps are for people who work on a library. Its licence always stays. */
export const needed = f => !/(^|[\\/])(src|tests?|__tests__|docs|examples)([\\/]|$)|\.(map|md|ts|cts|mts|flow)$/i.test(f) || /licen[cs]e|notice/i.test(path.basename(f));
export function pack(to) {
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(path.join(to, 'native'), { recursive: true });
  for (const f of ['server', 'web', 'library', 'package.json', 'package-lock.json', 'LICENSE', 'native/loading.html']) fs.cpSync(path.join(root, f), path.join(to, f), { recursive: true, filter: f => !f.endsWith('.DS_Store') });
  const take = name => { const from = path.join(root, 'node_modules', name), into = path.join(to, 'node_modules', name); if (fs.existsSync(into)) return; fs.cpSync(from, into, { recursive: true, filter: f => needed(path.relative(from, f)) }); for (const d of Object.keys(JSON.parse(fs.readFileSync(path.join(from, 'package.json'))).dependencies || {})) take(d); };
  for (const d of Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).dependencies)) if (!d.startsWith('@anthropic-ai/')) take(d);
  if (JSON.stringify(fs.readdirSync(path.join(to, 'node_modules'))).includes('anthropic')) throw new Error('Claude\u2019s agent kit must not be in the download.');
  return to;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(pack(process.argv[2] || path.join(root, 'desktop', 'bundle')));
