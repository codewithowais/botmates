/* Whose server is it? An agent may start its app inside its own sandbox, where it can listen on a port. Before BotMates opens the locked browser on that port, it asks the system which program listens there,
   and shows it only when this task's own Claude Code started it: it stands under it, or it has the word in its environment that BotMates made up for this one start (server/leftovers.js). The word is what is left when a server was started with "&" and the command around it has ended. BotMates itself, the owner's database page or the app of another task are never shown.
   Only on a Mac: on Linux the sandbox has a network of its own that nobody outside can reach, and Windows has no sandbox. */
import { execFile } from 'node:child_process';
import { MAC } from './platform.js';

const say = (cmd, args) => new Promise(r => execFile(cmd, args, { timeout: 10000, maxBuffer: 16 << 20, env: {} }, (e, out) => r(String(out || ''))));   /* lsof ends with 1 when it finds nothing */
/* all: the number of each program and of the one that started it */
export function under(pid, root, all) { if (!(root > 1)) return false; for (let i = 0; i < 100 && pid > 1; i++) { if (pid === root) return true; pid = all.get(pid); } return false; }
const HOSTS = { '127.0.0.1': '127.0.0.1', '*': '127.0.0.1', '[::1]': '::1' };
/* Gives the address to go to, and a key that says which program it was. Throws the reason in plain words. */
export async function listener(port, root, env = {}) {
  if (!MAC) throw new Error('Here BotMates cannot look at an app that you started yourself. If your own browser does not work either, say in your report that nobody saw it, and that the owner can look with "Try it".');
  const out = await say('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn']), found = []; let pid = 0;
  for (const l of out.split('\n')) if (l[0] === 'p') pid = Number(l.slice(1)); else if (l[0] === 'n') found.push([pid, l.slice(1).replace(/:\d+$/, '')]);
  if (!found.length) throw Object.assign(new Error(`Nothing listens on port ${port}. Either the app was not started or it ended: look at what its command wrote. Start it with Bash and run_in_background: true, wait until it answers, and call this tool again.`), { nobody: true });
  const all = new Map((await say('/bin/ps', ['-axo', 'pid=,ppid='])).split('\n').map(l => l.trim().split(/\s+/).map(Number)));
  /* everybody on this port, not only one of them: two programs can share a number on different addresses */
  const [name, word] = Object.entries(env)[0] || [], own = new Set(); for (const [p] of word ? found : []) if (!under(p, root, all)) { const [has, args] = await Promise.all([say('/bin/ps', ['-Eww', '-o', 'command=', '-p', String(p)]), say('/bin/ps', ['-ww', '-o', 'command=', '-p', String(p)])]); if (args.trim() && !args.includes(word) && has.includes(` ${name}=${word}`)) own.add(p); }
  if (!found.every(([p]) => own.has(p) || under(p, root, all))) throw new Error(`The program on port ${port} was not started by this task, so it is not shown. Start the app yourself on a free port, with Bash and run_in_background: true (not with "&"), and give that port.`);
  const host = found.map(([, h]) => HOSTS[h]).filter(Boolean).sort()[0]; if (!host) throw new Error(`The app on port ${port} does not listen on this computer's own address (127.0.0.1).`);
  return { host, key: found.map(f => f.join(' ')).sort().join(',') };
}
