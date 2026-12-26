/* The key that signs releases.
   npm run release-key -- <file>              makes a new private key in a file outside this project, and says what to do with it
   node desktop/release-key.mjs sign <folder> <version>   signs SHA256SUMS.txt in the folder with the key in BOTMATES_RELEASE_KEY (used by release.yml) */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_KEY, signatureOk, signedText } from '../server/updater.js';
import { VERSION } from '../server/update.js';

const root = fs.realpathSync(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), publicOf = k => createPublicKey(k).export({ format: 'der', type: 'spki' }).toString('base64');
export function makeKey(file) {
  const to = path.resolve(file), dir = fs.realpathSync(path.dirname(to)); if (dir === root || dir.startsWith(root + path.sep)) throw new Error('Choose a place outside this project, so the private key can never be committed.');
  const { privateKey } = generateKeyPairSync('ed25519'); fs.writeFileSync(to, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' }); return { file: to, publicKey: publicOf(privateKey) };
}
/* With a public key in the code, a release without the right signature would be refused by every BotMates, so it stops here. Returns what was done. */
export function signRelease(folder, version, { secret = process.env.BOTMATES_RELEASE_KEY, known = PUBLIC_KEY } = {}) {
  if (!VERSION.test(version)) throw new Error(`${version} is not a version.`);
  if (!secret?.trim()) { if (known) throw new Error('The code asks for signed releases (PUBLIC_KEY in server/updater.js), but the secret BOTMATES_RELEASE_KEY is not there.'); return 'not signed: there is no key yet'; }
  const key = createPrivateKey(secret), mine = publicOf(key), sums = fs.readFileSync(path.join(folder, 'SHA256SUMS.txt')); if (key.asymmetricKeyType !== 'ed25519') throw new Error('The key must be an Ed25519 key.'); if (known && known !== mine) throw new Error('BOTMATES_RELEASE_KEY does not belong to PUBLIC_KEY in server/updater.js.');
  const sig = sign(null, signedText(version, sums), key).toString('base64'); if (!signatureOk(mine, version, sums, sig)) throw new Error('The signature could not be checked.');
  fs.writeFileSync(path.join(folder, 'SHA256SUMS.txt.sig'), sig + '\n'); return 'signed';
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) try {
  const [what, folder, version] = process.argv.slice(2);
  if (what === 'sign') console.log(signRelease(folder, version));
  else {
    const { file, publicKey } = makeKey(what || path.join(os.homedir(), 'botmates-release-key.pem'));
    console.log(`The private key is in ${file}. Only you can read it.

1. Keep a copy somewhere safe, for example in your password manager. If it is lost, everybody has to download BotMates by hand once.
2. Give it to GitHub, so releases are signed:
   gh secret set BOTMATES_RELEASE_KEY < "${file}"
3. Publish one release now, and see that it has the file SHA256SUMS.txt.sig.
4. Then put the public key into server/updater.js and release again. From that version on, BotMates installs only signed versions:
   export const PUBLIC_KEY = '${publicKey}';

Never put the private key into this project, a message or a chat. The public key is no secret.
Who can change the workflows of the repository can also use the secret. To be stricter, delete the secret, sign on your own computer and add the .sig file to the release by hand:
   BOTMATES_RELEASE_KEY="$(cat "${file}")" node desktop/release-key.mjs sign <folder with SHA256SUMS.txt> <version>`);
  }
} catch (e) { console.error(e.code === 'EEXIST' ? 'That file exists already. Nothing was changed.' : e.message); process.exit(1); }
