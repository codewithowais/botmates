/* Puts the pictures of a check on the page of the run, in pieces of text, where everybody can read them. */
import fs from 'node:fs'; import path from 'node:path';
const [dir, name] = process.argv.slice(2), room = [['notice', 'window'], ['warning', 'screen']];
for (const [level, f] of room) { const p = path.join(dir, `${f}.jpg`); if (!fs.existsSync(p)) continue; const t = fs.readFileSync(p).toString('base64'), all = Math.ceil(t.length / 4000); console.log(`${f}: ${t.length}`); if (all <= 10) for (let i = 0; i < all; i++) console.log(`::${level} title=picture ${name} ${f} ${i}::${t.slice(i * 4000, i * 4000 + 4000)}`); }
