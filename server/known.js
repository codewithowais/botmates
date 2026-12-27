/* A fresh copy, known to Git from the start.
   Git's index knows each file by its size, times and place on the disk. The index of a new copy still has the places of the project's files, so Git would read every file again at the first look: over five seconds for 20,000 files.
   server/tasks.js calls this in the moment when both folders were just found to be the same and before any agent has seen the copy. Only the place and times of a file are written, never which content it has.
   A file is left out, and so read again, when anything about it is not exactly as expected. Also when it was made in the second that still goes on: some Gits compare whole seconds, and a change in the same second would not be seen. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const low = n => Number(BigInt.asUintN(32, n)), rest = () => new Promise(r => setImmediate(r));
/* Gives back how many files are known now. now: in whole seconds */
export async function known(index, dir, long = false, now = () => Math.floor(Date.now() / 1000)) {
  const b = fs.readFileSync(index), sum = long ? 32 : 20, kind = long ? 'sha256' : 'sha1'; if (b.length < 12 + sum || b.toString('latin1', 0, 4) !== 'DIRC' || ![2, 3].includes(b.readUInt32BE(4))) return 0;
  const { mtimeMs } = fs.statSync(index), all = b.readUInt32BE(8), end = b.length - sum, hash = b.subarray(end); if (hash.some(x => x) && !createHash(kind).update(b.subarray(0, end)).digest().equals(hash)) return 0;
  const found = []; let at = 12;
  for (let i = 0; i < all; i++) {
    const flags = at + 40 + sum, more = flags + 2 <= end && b.readUInt16BE(flags) & 0x4000 ? 2 : 0, name = flags + 2 + more, stop = b.indexOf(0, name); if (name >= end || stop < 0 || stop >= end) return 0;
    if (i % 400 === 399) await rest();   /* the page gets its answers meanwhile */
    /* a normal file in its normal state: not a link, not a clash, no special mark */
    if (!more && !(b.readUInt16BE(flags) & 0xb000) && b.readUInt32BE(at + 24) >>> 12 === 8) {
      const s = fs.lstatSync(path.join(dir, b.toString('utf8', name, stop)), { bigint: true, throwIfNoEntry: false });
      if (s?.isFile() && low(s.size) === b.readUInt32BE(at + 36) && low(s.mtimeNs / 1000000000n) === b.readUInt32BE(at + 8) && Number(s.mtimeNs % 1000000000n) === b.readUInt32BE(at + 12)) found.push([at, s]);
    }
    at = at + ((stop - at) & ~7) + 8;
  }
  const second = BigInt(now()); let n = 0;
  for (const [at, s] of found) { const c = s.ctimeNs / 1000000000n; if (c >= second) continue; b.writeUInt32BE(low(c), at); b.writeUInt32BE(Number(s.ctimeNs % 1000000000n), at + 4); b.writeUInt32BE(low(s.dev), at + 16); b.writeUInt32BE(low(s.ino), at + 20); b.writeUInt32BE(low(s.uid), at + 28); b.writeUInt32BE(low(s.gid), at + 32); n++; }
  if (!n) return 0; if (hash.some(x => x)) createHash(kind).update(b.subarray(0, end)).digest().copy(b, end);
  fs.writeFileSync(index, b); fs.utimesSync(index, mtimeMs / 1000, mtimeMs / 1000); return n;
}
