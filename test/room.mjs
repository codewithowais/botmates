/* One folder for everything that this program puts among the temporary files: the tests make hundreds of folders and need them to the end, and the browsers and servers they start make their own. It is gone when the program is, also after a test that failed.
   It has to be loaded before anything asks where the temporary files go, so it stands first in a file. A short name: programs talk through files here whose path may have only about 100 letters. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WIN, clearAfter, ownerless } from '../server/platform.js';

/* Where the system keeps them, for what should stay, such as the pictures of a run */
export const outside = os.tmpdir();
/* A test may take the right to open a folder away; a link is never followed. */
const open = d => { fs.chmodSync(d, 0o700); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) open(path.join(d, e.name)); };
/* A browser that is just ending still writes into its profile. The retries of rmSync ask only for the same folder again and never see a file that came meanwhile (ENOTEMPTY to the end), so here each try looks at everything anew. What is left all the same goes with the room. */
const nap = new Int32Array(new SharedArrayBuffer(4));
export const away = (d, tries = 12) => { for (let n = 1; ; n++) try { return fs.rmSync(d, { recursive: true, force: true }); } catch { if (n >= tries) return; Atomics.wait(nap, 0, 0, 200); } };
/* No test fails because of this: what Windows still holds goes at the next run, elsewhere the helper of clearAfter() goes on a little. */
const clear = d => { const go = () => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); try { go(); } catch { try { open(d); go(); } catch { /* later */ } } return !fs.existsSync(d); };

if (WIN) for (const d of ownerless(outside, 'bt')) clear(d);
export const room = fs.mkdtempSync(path.join(outside, WIN ? `bt-${process.pid}-` : 'bt-')), cleared = clearAfter(room);
for (const n of WIN ? ['TEMP', 'TMP'] : ['TMPDIR', 'MAC_CHROMIUM_TMPDIR']) process.env[n] = room;   /* a Mac's Chrome has a name of its own for it */
process.on('exit', () => { if (clear(room)) cleared(); });
