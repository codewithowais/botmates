import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeCertificate, read, signer } from '../desktop/mac-certificate.mjs';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-'))), MAC = process.platform === 'darwin';
test('without a certificate the seal is the plain one, but a release that needs it stops', () => {
  assert.deepEqual(signer('/x', { secret: '', known: '', release: true }).args, ['--sign', '-']); assert.deepEqual(signer('/x', { secret: '', known: 'AB', release: false }).args, ['--sign', '-']);
  assert.throws(() => signer('/x', { secret: ' ', known: 'AB', release: true }), /is not there/); assert.throws(() => signer('/x', { secret: 'nonsense', known: '' }), /the whole file/);
});
test('two versions with the same certificate are one app for macOS', { skip: !MAC && 'only on a Mac' }, () => {
  const dir = temp(), { file, mark } = makeCertificate(path.join(dir, 'a.pem')), other = makeCertificate(path.join(dir, 'b.pem')), text = fs.readFileSync(file, 'utf8'); assert.equal(fs.statSync(file).mode & 0o777, 0o600); assert.equal(read(text).mark, mark);
  assert.throws(() => makeCertificate(file), { code: 'EEXIST' }); assert.throws(() => makeCertificate(path.join(import.meta.dirname, 'x.pem')), /outside/); assert.throws(() => read(text.split('-----BEGIN CERT')[0] + '-----BEGIN CERT' + fs.readFileSync(other.file, 'utf8').split('-----BEGIN CERT')[1]), /does not belong/);
  assert.throws(() => signer(dir, { secret: text, known: other.mark }), /not the certificate/);
  const lists = () => execFileSync('/usr/bin/security', ['list-keychains']).toString(), before = lists(), app = (n, secret) => { const a = path.join(dir, `${n}.app`); fs.mkdirSync(path.join(a, 'Contents/MacOS'), { recursive: true }); fs.copyFileSync('/usr/bin/true', path.join(a, 'Contents/MacOS/x')); fs.writeFileSync(path.join(a, 'Contents/Info.plist'), `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>x</string><key>CFBundleIdentifier</key><string>t.x</string><key>CFBundleVersion</key><string>${n}</string></dict></plist>`);
    process.env.BOTMATES_MAC_CERTIFICATE = secret; const s = signer(dir, { known: '' }); assert.equal(process.env.BOTMATES_MAC_CERTIFICATE, undefined, 'no other program gets it'); try { execFileSync('/usr/bin/codesign', ['--force', ...s.args, a], { stdio: 'pipe' }); } finally { s.done(); } return a; };
  const one = app(1, text), two = app(2, text), strange = app(3, fs.readFileSync(other.file, 'utf8')), rule = execFileSync('/usr/bin/codesign', ['-d', '-r-', one], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().replace(/^.*designated => /s, '').trim(), fits = a => spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', `-R=${rule}`, a]).status === 0;
  assert.match(rule, new RegExp(mark, 'i')); assert.ok(fits(two)); assert.ok(!fits(strange)); assert.equal(lists(), before, 'the owner\u2019s keychains are as they were'); assert.deepEqual(fs.readdirSync(dir).filter(f => /^sign/.test(f)), [], 'the key is gone again');
});
