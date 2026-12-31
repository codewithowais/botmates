/* Every test file loads this. When its tests are over, it closes what a test left open: a test that fails in the middle never reaches its own last line,
   and one open server would keep the file running for ever. So the suite needs no --test-force-exit. That flag can cut off the last words of a file,
   and Node 22 then waits for the rest in a loop without end, at full speed.
   Its temporary files go too (room.mjs), so this stands before every other import. */
import './room.mjs';
import { after } from 'node:test';
import { ChildProcess, spawnSync } from 'node:child_process';
import { Server } from 'node:net';

/* how much runs side by side depends on the memory of a computer; the tests are the same everywhere */
process.env.BOTMATES_TASKS ||= '3'; process.env.BOTMATES_OPEN ||= '4';

const close = () => { for (const h of process._getActiveHandles()) {
  if (h instanceof Server) { h.closeAllConnections?.(); h.close(); }
  /* on Windows the end of a program does not end what it started, so the whole tree goes; and the helper that is just ending one is left to do it */
  else if (h instanceof ChildProcess && h.exitCode === null && !/taskkill/i.test(h.spawnfile)) { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(h.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 5000 }); h.kill('SIGKILL'); h.unref(); }
} };
after(() => { close();
  /* something else is still going: say what, in words that reach the page of the run, and end */
  setTimeout(() => { console.error(`${process.argv[1]} left open: ${process.getActiveResourcesInfo().join(', ')}`); process.exitCode = 1; close(); setTimeout(() => process.exit(1), 500); }, 15000).unref();
});
