/* The certificate that every BotMates for Mac is signed with.
   macOS remembers what an app may do (Downloads, screen, microphone) together with its signature. Without a certificate every version has another one, so macOS asks again after each update. With the same certificate each time the answers stay.
   It is made here and costs nothing. Apple does not know it, so the warning at the first start of a download stays; only a paid Apple account ends that.
   npm run mac-certificate -- <file>   makes one in a file outside this project, and says what to do with it */
import { execFileSync } from 'node:child_process';
import { X509Certificate, createHash, createPrivateKey, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* The mark (SHA-1, as macOS writes it) of the certificate in use. When it is set, a release with another one or none stops, because it would bring all the questions back. It is no secret. */
export const MAC_SIGNER = 'A2A03781D88E78B701DB716F49DE98D947BC4652';
const root = fs.realpathSync(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), run = (f, ...a) => execFileSync(f, a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const ASK = `[req]\ndistinguished_name=d\nx509_extensions=v\nprompt=no\n[d]\nCN=BotMates\n[v]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\nsubjectKeyIdentifier=hash\n`;
/* the key and its certificate, both as PEM in one text */
export function read(text) {
  const block = k => String(text).match(new RegExp(`-----BEGIN ${k}-----[^-]+-----END ${k}-----`))?.[0], key = block('PRIVATE KEY'), cert = block('CERTIFICATE'); if (!key || !cert) throw new Error('BOTMATES_MAC_CERTIFICATE must hold the whole file: the private key and the certificate.');
  const c = new X509Certificate(cert); if (!c.checkPrivateKey(createPrivateKey(key))) throw new Error('The certificate does not belong to this private key.'); if (Date.parse(c.validTo) < Date.now()) throw new Error('The certificate is no longer valid.');
  return { key: key + '\n', cert: cert + '\n', mark: createHash('sha1').update(c.raw).digest('hex').toUpperCase() };
}
export function makeCertificate(file) {
  const to = path.resolve(file), dir = fs.realpathSync(path.dirname(to)); if (dir === root || dir.startsWith(root + path.sep)) throw new Error('Choose a place outside this project, so the private key can never be committed.');
  if (fs.existsSync(to)) throw Object.assign(new Error(), { code: 'EEXIST' }); const work = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-cert-')), at = n => path.join(work, n);
  try { fs.writeFileSync(at('ask'), ASK); run('/usr/bin/openssl', 'req', '-x509', '-newkey', 'rsa:3072', '-nodes', '-days', '7300', '-sha256', '-config', at('ask'), '-keyout', at('key'), '-out', at('cert')); const text = fs.readFileSync(at('key'), 'utf8') + fs.readFileSync(at('cert'), 'utf8'), { mark } = read(text); fs.writeFileSync(to, text, { mode: 0o600, flag: 'wx' }); return { file: to, mark }; }
  finally { fs.rmSync(work, { recursive: true, force: true }); }
}
/* How this build is signed: the words for codesign, and what takes the key away again. The key lies only in a keychain of its own in the working folder, never in the owner's. */
export function signer(work, { secret = process.env.BOTMATES_MAC_CERTIFICATE, known = MAC_SIGNER, release = /^refs\/tags\/v/.test(process.env.GITHUB_REF || '') } = {}) {
  delete process.env.BOTMATES_MAC_CERTIFICATE;   /* no program that the build starts needs it */
  if (!secret?.trim()) { if (known && release) throw new Error('Releases for Mac are signed with a certificate (MAC_SIGNER in desktop/mac-certificate.mjs), but the secret BOTMATES_MAC_CERTIFICATE is not there.'); return { args: ['--sign', '-'], mark: '', done() {} }; }
  const { key, cert, mark } = read(secret); if (known && known !== mark) throw new Error('BOTMATES_MAC_CERTIFICATE is not the certificate in MAC_SIGNER in desktop/mac-certificate.mjs.');
  const chain = path.join(work, 'sign.keychain-db'), word = randomBytes(24).toString('hex'), k = path.join(work, 'sign-key.pem'), c = path.join(work, 'sign-cert.pem'), done = () => { for (const f of [k, c]) fs.rmSync(f, { force: true }); try { run('/usr/bin/security', 'delete-keychain', chain); } catch { fs.rmSync(chain, { force: true }); } };
  try {
    fs.writeFileSync(k, key, { mode: 0o600 }); fs.writeFileSync(c, cert); const s = (...a) => run('/usr/bin/security', ...a);
    s('create-keychain', '-p', word, chain); s('unlock-keychain', '-p', word, chain); s('import', k, '-k', chain, '-T', '/usr/bin/codesign'); s('import', c, '-k', chain); s('set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', word, chain); fs.rmSync(k);
    /* An older macOS finds the key only in a keychain that is on the owner's list. Then ours stands there until done(), which takes it off again (delete-keychain does both); everywhere else the list is not touched. */
    const probe = path.join(work, 'sign-probe'), args = ['--keychain', chain, '--timestamp=none', '--sign', mark]; try { fs.copyFileSync('/usr/bin/true', probe); run('/usr/bin/codesign', '--force', ...args, probe); }
    catch (e) { if (!/no identity found|could not be found in the keychain/.test(e.stderr)) throw e; s('list-keychains', '-d', 'user', '-s', ...[...s('list-keychains', '-d', 'user').matchAll(/"(.+)"/g)].map(m => m[1]), chain); run('/usr/bin/codesign', '--force', ...args, probe); } finally { fs.rmSync(probe, { force: true }); }
  } catch (e) { done(); throw new Error(`The certificate could not be used: ${String(e.stderr || e.code || 'unknown').trim().slice(0, 200)}`); }
  return { args: ['--keychain', chain, '--timestamp=none', '--sign', mark], mark, done };
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) try {
  const { file, mark } = makeCertificate(process.argv[2] || path.join(os.homedir(), 'botmates-mac-certificate.pem'));
  console.log(`The certificate with its private key is in ${file}. Only you can read it.

1. Copy it (nothing is shown):
   pbcopy < "${file}"
2. Open https://github.com/codewithowais/botmates/settings/secrets/actions/new
   Name: BOTMATES_MAC_CERTIFICATE
   Secret: paste, then "Add secret"
3. Keep the file somewhere safe, for example in your password manager. If it is lost, macOS asks everybody once more.
4. Copy something else, so the key does not stay in the clipboard.

Never put this file into the project, a message or a chat. Its mark is no secret: ${mark}`);
} catch (e) { console.error(e.code === 'EEXIST' ? 'That file exists already. Nothing was changed.' : e.message); process.exit(1); }
