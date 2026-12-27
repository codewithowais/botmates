/* Reads what a project brings (ownCommands in server/access.js) beside the server, in a thread that lives for this one look. A large project takes seconds, and nobody else has to wait meanwhile.
   Nothing is kept from one look to the next. It says what it found or why it could not look; whoever asked decides. */
import { parentPort, workerData } from 'node:worker_threads';
import { ownCommands } from './access.js';
import { UserError } from './store.js';

const { dir, most, port = parentPort } = workerData; let said;
try { said = { items: ownCommands(dir, most) }; } catch (e) { said = { error: String(e?.message || e), forOwner: e instanceof UserError }; }
port.postMessage(said);
