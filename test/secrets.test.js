import './tidy.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { notHere, shopWithRemote } from './shop.mjs';

describe('what a pull request shows and holds back', { concurrency: true }, () => {
test('files that look like secrets are named', async () => {
  const { riskIn } = await import('../server/pulls.js');
  for (const f of ['.env', 'a/.env.local', 'deploy.pem', 'id_ed25519', '.npmrc', 'x/service-account.json', 'infra/prod.tfvars']) assert.ok(riskIn(f), f); for (const f of ['.env.example', 'src/env.js', 'keys.js', 'monkey.md', 'docs/secrets.md']) assert.equal(riskIn(f), '', f);
  assert.match(riskIn('a.js', 'const k = "ghp_' + 'a'.repeat(36) + '"'), /GitHub token/); assert.match(riskIn('a.yml', 'url: postgres://me:hunter2222@db.example.com/x'), /password/); assert.equal(riskIn('a.yml', 'url: postgres://me:${PASSWORD}@db.example.com/x'), ''); const old = '-----BEGIN RSA PRIVATE KEY-----'; assert.ok(riskIn('t.txt', old)); assert.equal(riskIn('t.txt', old + '\nmore', old), '');
});
test('a pull request leaves secrets here, and knows work that is already in the project', notHere, async () => {
  const s = await shopWithRemote(), { d, g, put } = s, c = await s.task(), copy = c.work.dir, b = 'botmates/add-coupons-to-the-cart';
  put(copy, 'a.txt', 'ONE\ntwo\nthree\nfour\nfive\nsix\nseven\n'); put(copy, 'conf/prod.pem', 'x'); put(copy, 'b.txt', 'token ghp_' + 'b'.repeat(36)); assert.deepEqual((await s.pulls.prepare(c.id)).files.filter(f => f.risk).map(f => f.file), ['b.txt', 'conf/prod.pem']);
  /* added to the project first: the pull request still has the whole task */
  assert.deepEqual((await s.desk.add(c.id)).conflicts, []); assert.equal(c.work.files, 0); const r = await s.press(c); assert.deepEqual(r.left, ['b.txt', 'conf/prod.pem']); assert.equal(s.file(b, 'a.txt').split('\n')[0], 'ONE'); assert.equal(s.file(b, 'b.txt'), 'b'); assert.ok(!s.tree(b).includes('conf/prod.pem'));
  put(copy, 'c.txt', 'more\n'); await s.pulls.stale(c); assert.equal(c.work.pr.changed, true); await s.press(c, { allow: ['conf/prod.pem'] }); assert.deepEqual(s.tree(b), ['a.txt', 'b.txt', 'c.txt', 'conf/prod.pem']); assert.equal(s.file(b, 'a.txt').split('\n')[0], 'ONE');
  /* taken out of the project and changed there meanwhile: the owner's part does not travel */
  await s.desk.undo(c.id); put(d, 'mine.txt', 'mine'); await s.desk.copies.refresh(s.project, copy); put(copy, 'c.txt', 'even more\n'); await s.press(c, { allow: ['conf/prod.pem'] }); assert.ok(!s.tree(b).includes('mine.txt')); assert.equal(s.file(b, 'c.txt'), 'even more');
  s.pulls.closeAll();
});
test('secrets are found in any kind of file, and a file too large to look at is said to be so', async () => {
  const { riskIn, LARGE } = await import('../server/pulls.js'), token = 'ghp_' + 'a'.repeat(36), png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1'), Buffer.from(Array.from({ length: 300000 }, (_, i) => (i * 7919 + (i >> 3) * 31) % 256))]);
  assert.equal(riskIn('logo.png', png), ''); assert.match(riskIn('logo.png', Buffer.concat([png, Buffer.from(token)])), /GitHub token/); assert.match(riskIn('a.bin', Buffer.from(`\0${token}\0`)), /GitHub token/);
  for (const t of [Buffer.from('\ufeffkey = ' + token, 'utf16le'), Buffer.from('key = ' + token, 'utf16le').swap16()]) assert.match(riskIn('a.txt', t), /GitHub token/); assert.match(riskIn('film.mp4', null), /too large/); assert.ok(LARGE >= 10e6);
  /* every added line with a token is named, also when the token was here before: GitHub may not have it. An untouched line is not. */
  assert.match(riskIn('a.js', `x ${token}`, token), /GitHub token/); assert.match(riskIn('a.js', `${token}\n${token}`, token), /GitHub token/); assert.equal(riskIn('a.js', `new\n${token}`, `${token}\nold`), ''); assert.match(riskIn('a.js', 'ghp_' + 'b'.repeat(36), token), /GitHub token/); const pem = c => `-----BEGIN PRIVATE KEY-----\n${c.repeat(64)}\n`; assert.match(riskIn('a', pem('B'), pem('A')), /private key/); assert.equal(riskIn('a', pem('A'), pem('A')), '');
});
test('large files, other kinds of files and unusual names cannot slip past the look for secrets', notHere, async () => {
  const s = await shopWithRemote(), c = await s.task(), copy = c.work.dir, b = 'botmates/add-coupons-to-the-cart', { LARGE } = await import('../server/pulls.js');
  s.put(copy, 'big.txt', Buffer.concat([Buffer.alloc(LARGE), Buffer.from('ghp_' + 'c'.repeat(36))])); s.put(copy, 'notes.bin', Buffer.from('\0ghp_' + 'd'.repeat(36))); s.put(copy, 'schl\u00fcssel \u{1f511}.pem', 'my key'); s.put(copy, 'readme-too.md', 'my key'); s.put(copy, 'ok.txt', 'fine\n');
  const p = await s.pulls.prepare(c.id), by = Object.fromEntries(p.files.map(f => [f.file, f.risk || ''])); assert.match(by['big.txt'], /too large/); assert.match(by['notes.bin'], /GitHub token/); assert.match(by['schl\u00fcssel \u{1f511}.pem'], /keys or passwords/); assert.match(by['readme-too.md'], /same content/); assert.equal(by['ok.txt'], '');
  await s.press(c); assert.deepEqual(s.tree(b), ['a.txt', 'b.txt', 'ok.txt']);
  /* the last look before a push: a left out path or its content in the result stops everything */
  const room = await s.pulls.room(c), { all } = await s.pulls.spans(c), files = await s.pulls.files(c, room, all), none = new Set(['schl\u00fcssel \u{1f511}.pem', 'readme-too.md', 'big.txt', 'notes.bin']), on = c.work.pr.on; await s.pulls.verify(room, c.work.pr.tree, [on], files, none); await assert.rejects(s.pulls.verify(room, all[0].to, [on], files, none), /left out/);
  const moved = await s.pulls.put(room, on, [['hidden.txt', { mode: '100644', id: (await s.pulls.delta(room, all[0].from, all[0].to)).find(x => x.file.endsWith('.pem')).is.id }]]); await assert.rejects(s.pulls.verify(room, moved, [on], files, none), /left out/);
  /* a name that is not readable text is refused, not changed */
  const id = await room.must(['hash-object', '-w', '--stdin'], { input: 'x' }), odd = await room.must(['mktree'], { input: Buffer.concat([Buffer.from(`100644 blob ${id}\tsecret-`), Buffer.from([0xff]), Buffer.from('.pem\n')]) }), empty = await room.must(['mktree'], { input: '' }); await assert.rejects(s.pulls.delta(room, empty, odd), /name of a file/); s.pulls.closeAll();
});
test('a yes for a file that looks like a secret counts for that content only', notHere, async () => {
  const s = await shopWithRemote(), c = await s.task(), b = 'botmates/add-coupons-to-the-cart'; s.put(c.work.dir, 'conf/test.pem', 'made up'); await s.press(c, { allow: ['conf/test.pem'] }); assert.equal(s.file(b, 'conf/test.pem'), 'made up'); await s.pulls.stale(c); assert.equal(c.work.pr.changed, false); assert.deepEqual((await s.pulls.prepare(c.id)).allowed, ['conf/test.pem']);
  s.put(c.work.dir, 'conf/test.pem', 'the real key'); await s.pulls.stale(c); assert.equal(c.work.pr.changed, true); assert.deepEqual((await s.pulls.prepare(c.id)).allowed, []); s.put(c.work.dir, 'n.txt', 'x'); assert.deepEqual((await s.press(c)).left, ['conf/test.pem']); assert.ok(!s.tree(b).includes('conf/test.pem'));
  /* what was once sent stays in the history of the branch, and the dialog says so */
  s.put(c.work.dir, 'n.txt', 'y'); await s.press(c); assert.deepEqual((await s.pulls.prepare(c.id)).history, ['conf/test.pem']); s.pulls.closeAll();
});
test('a change shows what the lines alone do not say', notHere, async () => {
  const s = await shopWithRemote(), c = await s.task(), copy = c.work.dir; fs.symlinkSync('/etc/passwd', path.join(copy, 'l')); s.put(copy, 'run.sh', '#!/bin/sh\n'); fs.chmodSync(path.join(copy, 'run.sh'), 0o755); fs.chmodSync(path.join(copy, 'b.txt'), 0o755); s.put(copy, 'x.bin', Buffer.from([0, 1, 2])); fs.rmSync(path.join(copy, 'a.txt')); fs.symlinkSync('../other', path.join(copy, 'a.txt'));
  for (const [f, w] of [['l', /link to another place: \/etc\/passwd/], ['run.sh', /run as a program/], ['b.txt', /run as a program/], ['x.bin', /not a text file/], ['a.txt', /link to another place: \.\.\/other/]]) for (const d of [await s.pulls.diff(c.id, f), await s.desk.copies.diff(copy, f)]) { assert.match(d.notes.join(' '), w, f); assert.doesNotMatch(d.diff, /^(diff --git|index|\+\+\+|old mode|new file)/m); }
  s.pulls.closeAll();
});
test('a change is drawn line by line, whatever is written in it', async () => {
  const { diffView } = await import('../web/diff.js'), el = (tag, props = {}, ...kids) => ({ tag, dataset: {}, ...props, kids: kids.flat() }), text = '@@ -1 +1,4 @@\n-old\n+````\n+<img src=x onerror=alert(1)> **Safe**\n+++count;\n+a\u202eb', pre = diffView(el, text).kids[0].kids[0], rows = pre.kids[0].kids;
  assert.equal(pre.dataset.lang, 'diff'); assert.deepEqual(rows.map(r => r.className), ['at', 'minus', 'plus', 'plus', 'plus', 'plus']); assert.equal(rows[2].kids[0], '+````\n'); assert.equal(rows[3].kids[0], '+<img src=x onerror=alert(1)> **Safe**\n'); assert.match(rows[5].kids[0], /U\+202E/); const odd = diffView(el, '@@ -0,0 +1,3 @@\n+a\rb\n+c\u2028d\u2029e\n+windows\r').kids[0].kids[0].kids[0].kids.map(x => x.kids[0]); assert.deepEqual(odd.slice(1), ['+a\u2039U+000D\u203ab\n', '+c\u2039U+2028\u203ad\u2039U+2029\u203ae\n', '+windows\n']); assert.equal(diffView(el, '').kids[0].kids[0].kids[0].kids[0].kids[0], 'No text to show.\n');
});
test('signs that only look like the end of a line hide nothing', notHere, async () => {
  const { explain } = await import('../server/tasks.js'), s = await shopWithRemote(), c = await s.task(), body = ['start', 'x\rdiff --git a/x b/x', 'evil1()', 'y\u2028@@ -0,0 +1 @@', 'z\u2029diff --git a/q b/q', 'new file mode 120000\rBinary files a and b differ', 'evil2()']; s.put(c.work.dir, 'h.txt', body.join('\n') + '\n'); s.put(c.work.dir, 'a.txt', 'one\n\u2028diff --git x\ntwo\nthree\nfour\nfive\nsix\nseven');
  for (const d of [await s.pulls.diff(c.id, 'h.txt'), await s.desk.copies.diff(c.work.dir, 'h.txt')]) { assert.deepEqual(d.diff.trimEnd().split('\n').slice(1), body.map(l => '+' + l)); assert.deepEqual(d.notes, []); } assert.match((await s.pulls.diff(c.id, 'a.txt')).diff, /\n\+\u2028diff --git x\n[\s\S]*\n-seven\n\+seven\n\\ No newline/);
  const head = 'diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n'; assert.deepEqual(explain(`${head}@@ -1,3 +1,3 @@\n a\n\n-b\n+c\n@@ -9 +9 @@\n-d\n+e\n`), { diff: '@@ -1,3 +1,3 @@\n a\n\n-b\n+c\n@@ -9 +9 @@\n-d\n+e\n', cut: false, notes: [] });
  for (const t of [`${head}strange\n@@ -1 +1 @@\n-a\n+b\n`, `${head}@@ -1 +1 @@\n-a\n+b\n+more than told\n`, `${head}@@ -1,5 +1 @@\n-a\n+b\n`, `before\n${head}`]) { const d = explain(t); assert.match(d.notes.join(), /not be read/); assert.ok(t.split('\n').filter(l => /strange|more|before/.test(l)).every(l => d.diff.includes(l))); } s.pulls.closeAll();
});
test('only what GitHub already has counts as known, and a new name does not hide a file with keys', notHere, async () => {
  const s = await shopWithRemote(), token = 'ghp_' + 'e'.repeat(36); s.put(s.d, 'conf/my.key', 'plain words'); s.put(s.d, 'old.pem', 'other words'); s.put(s.d, 'local.js', `const t = "${token}";\nx\n`); s.g(s.d, 'add', '-A'); s.g(s.d, 'commit', '-qm', 'never pushed'); const c = await s.task(), copy = c.work.dir;
  fs.renameSync(path.join(copy, 'conf/my.key'), path.join(copy, 'notes.md')); s.put(copy, 'copy.txt', 'other words'); s.put(copy, 'moved.js', `const t = "${token}";\n`); s.put(copy, 'ok.txt', 'fine'); const risk = Object.fromEntries((await s.pulls.prepare(c.id)).files.map(f => [f.file, f.risk])); assert.match(risk['notes.md'], /same content as conf\/my\.key/); assert.match(risk['copy.txt'], /same content as old\.pem/); assert.match(risk['moved.js'], /GitHub token/); assert.equal(risk['ok.txt'], undefined);
  await s.press(c); assert.deepEqual(s.tree('botmates/add-coupons-to-the-cart'), ['a.txt', 'b.txt', 'ok.txt']);
  /* the last look compares with GitHub, not with this computer */
  const room = await s.pulls.room(c), on = c.work.pr.on, blob = t => room.must(['hash-object', '-w', '--stdin'], { input: t }), tree = async (from, f, t) => s.pulls.put(room, from, [[f, { mode: '100644', id: await blob(t) }]]), bad = await tree(on, 'a.txt', `one\n${token}\n`), has = await tree(on, 'a.txt', `${token}\n`), none = new Set();
  await assert.rejects(s.pulls.verify(room, bad, [on], [], none), /GitHub token[\s\S]*a\.txt/); await s.pulls.verify(room, bad, [on], [{ file: 'a.txt', risk: 'x', ids: [] }], none); await s.pulls.verify(room, bad, [has], [], none); await s.pulls.verify(room, bad, [on, has], [], none); await s.pulls.verify(room, await tree(on, 'a.txt', 'one\n'), [on], [], none); s.pulls.closeAll();
});
});
