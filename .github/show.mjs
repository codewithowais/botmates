/* Puts the pictures of a check on the page of the run, as text, where everybody can read them. */
import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2]; for (const f of fs.readdirSync(dir)) if (f.endsWith('.jpg')) { const b = fs.readFileSync(path.join(dir, f)); if (b.length < 45000) console.log(`::notice title=picture ${process.argv[3]} ${f}::${b.toString('base64')}`); else console.log(`::notice title=picture ${process.argv[3]} ${f}::too large, ${b.length}`); }
