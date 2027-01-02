/* A task that begins from a branch or a pull request, with real Git in temporary folders. The remote is a folder and gh is a stand-in (shop.mjs). */
import './tidy.mjs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { notHere, shopWithRemote, until2 } from './shop.mjs';

const ask = { title: 'Add coupons' }, read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8'), has = (d, f) => fs.existsSync(path.join(d, f));
/* everything of the owner that must stay: branches, what is staged, what is open, and every file */
const all = (s, but = []) => { const g = (...a) => s.g(s.d, ...a); return JSON.stringify([g('for-each-ref', '--format=%(refname) %(objectname)').split('\n').filter(l => !but.some(b => l.startsWith(`refs/heads/${b} `))), g('symbolic-ref', '-q', 'HEAD'), g('status', '--porcelain', '--ignored'), g('ls-files', '-s'), g('diff'), g('diff', '--cached')]); };
/* a colleague's branch, made in another clone so that it can also be only on the remote */
const shop = async () => {
  const s = await shopWithRemote(), other = path.join(s.dir, 'other'), { g, put } = s; s.desk.store.save = () => {}; g(s.dir, 'clone', '-q', s.far, other); g(other, 'checkout', '-qb', 'feature'); put(other, 'feature.txt', 'theirs\n'); put(other, 'a.txt', 'one\ntwo\nthree\nfour\nfive\nsix\nSEVEN\n'); g(other, 'add', '-A'); g(other, 'commit', '-qm', 'Their feature'); g(other, 'push', '-q', s.far, 'feature');
  const begin = async b => { const c = s.desk.store.newChat(s.project.id, null, { title: 'Go on', work: { state: 'queued', text: 'Go on', ...await s.desk.branches.pick(s.project.id, b) } }); s.desk.next(); await until2(() => !['queued', 'copying'].includes(c.work.state) && !s.desk.jobs.size); return c; };
  const give = async (c, more = {}) => { const d = await s.desk.look(c.id); return s.desk.branches.give(c.id, { ...ask, seen: d.tree, branch: d.from.branch, ...more }); };
  return { ...s, other, begin, give, here: () => g(s.d, 'fetch', '-q', s.far, 'feature:refs/heads/feature'), remote: () => g(s.d, 'fetch', '-q', s.far, 'feature:refs/remotes/origin/feature') };
};

describe('tasks from a branch', { concurrency: true }, () => {
test('a local branch: the copy has its files, nothing unsaved comes along, and the work goes back as one commit', notHere, async () => {
  const s = await shop(), { d, g, put, desk } = s; s.here(); put(d, '.gitignore', 'node_modules\n.env\n'); g(d, 'add', '.gitignore'); g(d, 'commit', '-qm', 'rules'); put(d, 'node_modules/x/i.js', 'pack\n'); put(d, '.env', 'KEY=1\n');
  put(d, 'a.txt', 'MINE, not saved\n'); put(d, 'notes.txt', 'mine, not in Git\n'); put(d, 'b.txt', 'staged\n'); g(d, 'add', 'b.txt'); put(d, '.claude/agents/qa.md', '---\nname: qa\n---\nTest.\n'); const was = all(s, ['feature']), tip = g(d, 'rev-parse', 'feature');
  const rows = (await desk.branches.list(s.project.id)).rows; assert.ok(rows.some(r => r.ref === 'refs/heads/feature' && !r.remote && r.said === 'Their feature')); assert.ok(!rows.some(r => r.ref === 'refs/remotes/origin/main' && rows.some(x => x.ref === 'refs/heads/main' && x.at === r.at)) || g(d, 'rev-parse', 'main') !== g(d, 'rev-parse', 'origin/main'));
  const c = await s.begin({ from: 'branch', ref: 'refs/heads/feature' }), copy = c.work.dir; assert.equal(c.work.state, 'ready', c.work.error); assert.equal(read(copy, 'a.txt'), 'one\ntwo\nthree\nfour\nfive\nsix\nSEVEN\n'); assert.equal(read(copy, 'feature.txt'), 'theirs\n'); assert.equal(read(copy, 'b.txt'), 'b\n'); assert.ok(!has(copy, 'notes.txt'));
  /* what the project ignores is there for the work, but never a part of it, although this branch has no such rules; and so is the team */
  assert.ok(has(copy, 'node_modules/x/i.js') && has(copy, '.env') && has(copy, '.claude/agents/qa.md')); assert.deepEqual((await desk.look(c.id)).files, []); assert.equal(g(copy, 'rev-parse', 'HEAD'), tip); assert.equal(g(copy, 'status', '--porcelain'), ''); assert.equal(all(s, ['feature']), was);
  put(copy, 'coupon.js', 'new\n'); put(copy, 'a.txt', 'ONE\ntwo\nthree\nfour\nfive\nsix\nSEVEN\n'); const l = await desk.look(c.id); assert.deepEqual(l.files.map(f => f.file), ['a.txt', 'coupon.js']); assert.equal(l.from.why, ''); assert.equal(l.from.branch, 'feature'); assert.deepEqual(l.moved, []);
  /* the other ways into the open files are closed */
  await assert.rejects(desk.add(c.id, l.tree), /not into your open files/); await assert.rejects(desk.refresh(c.id), /not into your open files/); await assert.rejects(s.pulls.prepare(c.id), /began from a branch/); assert.equal(g(d, 'rev-parse', 'feature'), tip);
  put(copy, 'late.txt', 'x'); assert.deepEqual(await s.desk.branches.give(c.id, { ...ask, seen: l.tree, branch: 'feature' }), { moved: true }); fs.rmSync(path.join(copy, 'late.txt'));
  assert.deepEqual(await s.give(c), { branch: 'feature', made: false }); assert.equal(g(d, 'rev-parse', 'feature^'), tip); assert.equal(g(d, 'log', '-1', '--format=%s %an', 'feature'), 'Add coupons Owner Name'); assert.equal(g(d, 'diff', '--name-only', `${tip}..feature`), 'a.txt\ncoupon.js'); assert.equal(all(s, ['feature']), was); g(d, 'fsck', '--strict');
  const v = desk.view(c); assert.deepEqual([v.state, v.files, v.from.given, v.undo], ['added', 0, 'feature', false]); await desk.count(c); assert.equal(c.work.files, 0); await assert.rejects(s.give(c), /already has all changes/);
  /* the team goes on: only the new part is a second commit */
  put(copy, 'coupon.js', 'better\n'); await desk.count(c); assert.equal(c.work.files, 2); await s.give(c, { title: 'Better' }); assert.equal(g(d, 'diff', '--name-only', 'feature^..feature'), 'coupon.js'); assert.equal(g(d, 'rev-list', '--count', `${tip}..feature`), '2'); assert.equal(all(s, ['feature']), was);
  assert.equal(await desk.spareCopy(c.id), true); assert.ok(!has(d, 'coupon.js'));
});
test('a branch that is open, has moved, or is gone is not touched: the work goes to a new one', notHere, async () => {
  const s = await shop(), { d, g, put } = s; s.here(); const tip = g(d, 'rev-parse', 'feature'), c = await s.begin({ from: 'branch', ref: 'refs/heads/feature' }); put(c.work.dir, 'coupon.js', 'new\n'); const from = async () => (await s.desk.look(c.id)).from;
  g(d, 'checkout', '-q', 'feature'); let was = all(s), f = await from(); assert.deepEqual([f.why, f.branch], ['open', 'feature-2']); await assert.rejects(s.give(c, { branch: 'feature' }), /is open in your project/); assert.equal(all(s), was); g(d, 'checkout', '-q', 'main');
  const two = path.join(s.dir, 'two'); g(d, 'worktree', 'add', '-q', two, 'feature'); assert.equal((await from()).why, 'open', 'open in another working folder'); g(d, 'worktree', 'remove', two);
  put(s.other, 'more.txt', 'more\n'); g(s.other, 'add', '-A'); g(s.other, 'commit', '-qm', 'more'); g(s.other, 'push', '-q', s.far, 'feature'); s.here(); const moved = g(d, 'rev-parse', 'feature'); was = all(s); f = await from(); assert.deepEqual([f.why, f.branch], ['moved', 'feature-2']);
  await assert.rejects(s.give(c, { branch: 'feature' }), /has moved since/); for (const branch of ['main', 'MAIN', 'feature/x', '-f', '--force', 'a b', '', 'refs/heads/x']) await assert.rejects(s.give(c, { branch }), /already a branch|does not work|Write a name/, branch); await assert.rejects(s.give(c, { title: ' ' }), /Write what changed/); assert.equal(all(s), was);
  assert.deepEqual(await s.give(c), { branch: 'feature-2', made: true }); assert.equal(g(d, 'rev-parse', 'feature'), moved); assert.equal(g(d, 'rev-parse', 'feature-2^'), tip); assert.equal(g(d, 'show', 'feature-2:coupon.js'), 'new');
  g(d, 'branch', '-qD', 'feature-2'); f = await from(); assert.equal(f.why, 'gone'); assert.equal(await s.desk.branches.holds(c), false); assert.equal(await s.desk.spareCopy(c.id), false, 'the copy has the only one now');
});
test('a branch that is only on the remote becomes a branch here, and the remote stays as it is', notHere, async () => {
  const s = await shop(), { d, g, put } = s; s.remote(); const r = (await s.desk.branches.list(s.project.id)).rows.find(r => r.remote); assert.equal(r.ref, 'refs/remotes/origin/feature'); const c = await s.begin({ from: 'branch', ref: r.ref }); put(c.work.dir, 'feature.txt', 'theirs and ours\n'); const was = all(s, ['feature']), far = g(s.far, 'rev-parse', 'feature');
  const f = (await s.desk.look(c.id)).from; assert.deepEqual([f.why, f.branch, f.name], ['remote', 'feature', 'origin/feature']); await s.give(c); assert.equal(g(d, 'rev-parse', 'feature^'), g(d, 'rev-parse', 'origin/feature')); assert.equal(g(d, 'show', 'feature:feature.txt'), 'theirs and ours'); assert.equal(all(s, ['feature']), was); assert.equal(g(s.far, 'rev-parse', 'feature'), far);
});
test('a branch that is gone when its turn comes is said in words, and can be tried again', notHere, async () => {
  const s = await shop(), { d, g, desk } = s; s.here(); await assert.rejects(desk.branches.pick(s.project.id, { from: 'branch', ref: 'refs/heads/none' }), /The branch none is not there any more/); desk.atOnce = 0;
  const c = s.store.newChat(s.project.id, null, { title: 'x', work: { state: 'queued', text: 'x', ...await desk.branches.pick(s.project.id, { from: 'branch', ref: 'refs/heads/feature' }) } }); g(d, 'branch', '-qD', 'feature'); desk.atOnce = 3; desk.next(); await until2(() => c.work.state === 'failed' && !desk.jobs.size); assert.match(c.work.error, /The branch feature is not there any more/); assert.ok(!has(desk.copies.root, c.id));
  s.here(); await desk.retry(c.id); await until2(() => c.work.state === 'ready'); assert.ok(has(c.work.dir, 'feature.txt'));
});
test('a name that looks like an option, or like something worse, stays a name', notHere, async () => {
  const s = await shop(), { d, g, put, desk } = s; s.here(); const names = ['--upload-pack=touch x', '-f', '<img src=x onerror=alert(1)>', '$(touch x);x'].map(n => n.replace(/ /g, '')), tip = g(d, 'rev-parse', 'feature'); for (const n of names) g(d, 'update-ref', `refs/heads/${n}`, tip); const was = all(s, ['-f']);
  const rows = (await desk.branches.list(s.project.id)).rows; for (const n of names) assert.ok(rows.some(r => r.name === n), n); for (const ref of ['-f', '--all', 'HEAD', 'refs/tags/x', 'refs/heads/a..b', 'refs/heads/x^{/y}', 'refs/heads/x\n-f', 'refs/heads/*', '']) await assert.rejects(desk.branches.pick(s.project.id, { from: 'branch', ref }), /Choose a branch/, ref);
  const c = await s.begin({ from: 'branch', ref: 'refs/heads/-f' }); assert.equal(c.work.state, 'ready', c.work.error); put(c.work.dir, 'n.txt', 'n\n'); await s.give(c); assert.equal(g(d, 'rev-parse', 'refs/heads/-f^'), tip); assert.equal(all(s, ['-f']), was); assert.ok(!has(d, 'x'));
  const odd = await s.begin({ from: 'branch', ref: `refs/heads/${names[2]}` }); g(d, 'update-ref', `refs/heads/${names[2]}`, 'main'); assert.match((await desk.look(odd.id)).from.branch, /^[\w./-]+$/);
});
test('files that the project ignores make room for those of the branch, and a folder of packages is not lost', notHere, async () => {
  const s = await shop(), { d, g, put } = s; g(d, 'checkout', '-qb', 'built'); put(d, 'dist/app.js', 'built\n'); put(d, 'out', 'a file\n'); g(d, 'add', '-A'); g(d, 'commit', '-qm', 'built'); g(d, 'checkout', '-q', 'main'); put(d, '.gitignore', 'dist\nout\ncache \\[1\\]/\n'); put(d, 'dist/app.js', 'local\n'); put(d, 'out/deep/x.js', 'local\n'); put(d, 'cache [1]/x', 'c\n'); g(d, 'add', '.gitignore'); g(d, 'commit', '-qm', 'rules'); const was = all(s);
  const c = await s.begin({ from: 'branch', ref: 'refs/heads/built' }); assert.equal(c.work.state, 'ready', c.work.error); assert.equal(read(c.work.dir, 'dist/app.js'), 'built\n'); assert.equal(read(c.work.dir, 'out'), 'a file\n'); assert.ok(has(c.work.dir, 'cache [1]/x')); assert.deepEqual((await s.desk.look(c.id)).files, []); assert.equal(all(s), was); assert.equal(read(d, 'dist/app.js'), 'local\n'); assert.equal(read(d, 'out/deep/x.js'), 'local\n');
});
test('a shallow clone works where the commit is whole, and says so in words where it is not', notHere, async () => {
  const s = await shop(), { d, g, put, desk } = s; fs.rmSync(path.join(d, '.git'), { recursive: true }); for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { recursive: true }); execFileSync('git', ['clone', '-q', '--depth=1', '--no-single-branch', `file://${s.far}`, d], { stdio: 'pipe' }); g(d, 'config', 'user.name', 'Owner Name'); g(d, 'config', 'user.email', 'o@o');
  const ref = 'refs/remotes/origin/feature', c = await s.begin({ from: 'branch', ref }); assert.equal(c.work.state, 'ready', c.work.error); assert.match(g(c.work.dir, 'log', '--oneline'), /Their feature/); put(c.work.dir, 'n.txt', 'n\n'); await s.give(c); assert.equal(g(d, 'show', 'feature:n.txt'), 'n'); assert.equal(g(d, 'rev-parse', 'feature^'), g(d, 'rev-parse', ref)); g(d, 'fsck');
  /* a file of the branch that never came here: a clone with --filter=blob:none */
  const part = path.join(s.dir, 'part'); g(s.far, 'config', 'uploadpack.allowFilter', 'true'); execFileSync('git', ['clone', '-q', '--filter=blob:none', `file://${s.far}`, part], { stdio: 'pipe' }); const p = s.store.addProject(part), x = s.store.newChat(p.id, null, { title: 'x', work: { state: 'queued', text: 'x', ...await desk.branches.pick(p.id, { from: 'branch', ref }) } }); desk.next(); await until2(() => x.work.state === 'failed'); assert.match(x.work.error, /only a part of its history/);
  /* and a name whose commit is not here at all does not hide the other branches */
  fs.writeFileSync(path.join(d, '.git/refs/heads/broken'), `${'1'.repeat(40)}\n`); assert.ok((await desk.branches.list(s.project.id)).rows.some(r => r.ref === 'refs/heads/main')); await assert.rejects(desk.branches.pick(s.project.id, { from: 'branch', ref: 'refs/heads/broken' }), /only a part of its history/);
});
test('commands that only the branch brings are read by the owner before anything runs', notHere, async () => {
  const s = await shop(), { d, g, put, desk } = s, { mustTrust } = await import('../server/access.js'); g(d, 'checkout', '-qb', 'hooks'); put(d, '.claude/settings.json', '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"x"}]}]}}'); g(d, 'add', '-A'); g(d, 'commit', '-qm', 'hooks'); g(d, 'checkout', '-q', 'main'); desk.runner.send = async c => { await mustTrust(s.project, c.work.dir, c.id); return {}; };
  const c = await s.begin({ from: 'branch', ref: 'refs/heads/hooks' }); assert.equal(c.work.state, 'failed'); assert.match(c.work.error, /brings its own commands/); let t; await assert.rejects(desk.retry(c.id), e => { t = e.trust; return t.chatId === c.id && /Stop/.test(t.items[0].text); }); s.project.trust = [t.version]; s.store.project(s.project.id).trust = [t.version]; await desk.retry(c.id); await until2(() => c.work.state === 'ready');
});
test('a pull request: the work goes on top of it, also when others have added to it, and never into the open files', notHere, async () => {
  const s = await shop(), { d, g, put, desk } = s, pr = { title: 'Their feature', state: 'OPEN', headRefName: 'feature', baseRefName: 'main', isCrossRepository: false }, head = g(s.far, 'rev-parse', 'feature'); put(d, 'a.txt', 'mine\n'); const was = all(s);
  s.says({ pr: { ...pr, isCrossRepository: true } }); await assert.rejects(desk.branches.pick(s.project.id, { from: 'pull', number: 7 }), /comes from a fork[\s\S]*gh pr checkout 7/); s.says({ pr: { ...pr, state: 'MERGED' } }); await assert.rejects(desk.branches.pick(s.project.id, { from: 'pull', number: 7 }), /not open any more/); s.says({ pr, repo: { viewerPermission: 'READ' } }); await assert.rejects(desk.branches.pick(s.project.id, { from: 'pull', number: 7 }), /may not write/); s.says({ pr });
  const c = await s.begin({ from: 'pull', number: 7 }), copy = c.work.dir; assert.equal(c.work.state, 'ready', c.work.error); assert.equal(read(copy, 'feature.txt'), 'theirs\n'); assert.deepEqual((await desk.look(c.id)).files, []); assert.equal(g(copy, 'rev-parse', 'HEAD'), head); assert.match(g(copy, 'log', '--oneline'), /Their feature/); assert.equal(g(copy, 'status', '--porcelain'), '');
  put(copy, 'coupon.js', 'new\n'); await desk.count(c); assert.equal(c.work.files, 1); await assert.rejects(desk.add(c.id, 'x'), /from a pull request/); await assert.rejects(desk.branches.give(c.id, { ...ask, seen: 'x', branch: 'x' }), /did not begin from a branch/);
  put(s.other, 'more.txt', 'more\n'); g(s.other, 'add', '-A'); g(s.other, 'commit', '-qm', 'more'); g(s.other, 'push', '-q', s.far, 'feature');
  /* it clashes with main on GitHub: their part must stay in it all the same */
  s.says({ pr: { ...pr, mergeable: 'CONFLICTING' } }); const p = await s.pulls.prepare(c.id); assert.equal(p.update, true); assert.deepEqual(p.files.map(f => f.file), ['coupon.js']); assert.deepEqual(p.stays, { commits: 0, files: 0 }); await s.press(c, { title: 'Add coupons' });
  assert.deepEqual(s.tree('feature'), ['a.txt', 'b.txt', 'coupon.js', 'feature.txt', 'more.txt']); assert.match(s.file('feature', 'a.txt'), /SEVEN/); assert.equal(g(s.far, 'rev-list', '--count', `${head}..feature`), '2'); const v = desk.view(c); assert.deepEqual([v.state, v.files, v.from.kind, v.from.number], ['added', 0, 'pull', 7]); assert.equal(all(s), was);
  s.says({ pr: { ...pr, state: 'CLOSED' } }); put(copy, 'coupon.js', 'again\n'); await s.pulls.look(c.id); await assert.rejects(s.pulls.prepare(c.id), /not open any more/); s.pulls.closeAll();
});
test('the lists say what cannot be chosen, and a second chat from such a task goes back to the same place', notHere, async () => {
  const s = await shop(), { d, g, put, desk } = s, { FromHere } = await import('../server/fromhere.js'); const gh = s.pulls.gh.bind(s.pulls); s.pulls.gh = (a, i) => a[1] === 'list' ? Promise.resolve(JSON.stringify([{ number: 7, title: 'Their\u202e feature\n', author: { login: 'mina' }, headRefName: 'feature', baseRefName: 'main', isCrossRepository: false, updatedAt: '2026-01-01T00:00:00Z' }, { number: 8, title: 'x', headRefName: 'y', baseRefName: 'main', isCrossRepository: true }, { number: '9; rm' }])) : gh(a, i);
  const l = await desk.branches.pulls(s.project.id); assert.deepEqual(l.rows.map(r => [r.number, r.title, r.fork]), [[7, 'Their feature', false], [8, 'x', true]]); s.pulls.gh = gh; s.pulls.find = () => undefined; await assert.rejects(desk.branches.pick(s.project.id, { from: 'pull', number: 7 }), /GitHub CLI is not installed/); await assert.rejects(desk.branches.pick(s.project.id, { from: 'branch', ref: 'refs/heads/main', ways: 2 }), /one way only/);
  s.here(); const c = await s.begin({ from: 'branch', ref: 'refs/heads/feature' }); put(c.work.dir, 'n.txt', 'n\n'); const id = '11111111-2222-4333-8444-555555555555', r = await desk.copies.twin(c.work.dir, id), n = s.store.newChat(s.project.id, null, { id, title: 'Second', work: { state: 'ready', dir: r.dir, files: r.files, ...FromHere.prototype.start.call({ desk }, c.work.from) } }); await s.give(c); put(r.dir, 'm.txt', 'm\n');
  const f = (await desk.look(n.id)).from; assert.deepEqual([f.why, f.branch], ['moved', 'feature-2']); await s.give(n); assert.equal(g(d, 'diff', '--name-only', `${c.work.from.tip}..feature-2`), 'm.txt\nn.txt');
});
test('a folder that is not the top of its own repository is refused in words', notHere, async () => {
  const s = await shop(), { d, g } = s, two = path.join(s.dir, 'two'); s.here(); g(d, 'worktree', 'add', '-q', two, 'feature'); const p = s.store.addProject(two); await assert.rejects(s.desk.branches.list(p.id), /top folder of its own Git repository/); assert.deepEqual(await s.desk.branches.pick(p.id, {}), {});
});
test('files that others may have written get no free hand: each step of such a task is asked for', notHere, async () => {
  const { ownCopy } = await import('../server/walls.js'), s = await shop(); s.here(); const c = await s.begin({ from: 'branch', ref: 'refs/heads/feature' }); assert.ok(c.work.dir, c.work.error); assert.equal(ownCopy(c), false);
});
test('a commit with names that lead out of the copy takes nothing away and is refused', notHere, async () => {
  const { badName } = await import('../server/tasks.js'); for (const f of ['../x', 'a/../x', '..', '/etc/x', 'a//b', './a', '.git/config', 'a/.GIT/hooks/x', '.g\u200cit/config', 'git~1/x', '.git /x']) assert.equal(badName(f), true, f); for (const f of ['a.txt', 'src/..a', '.gitignore', '.github/x', 'a b/c', 'گاہک/فیس.txt', 'x.git/y']) assert.equal(badName(f), false, f);
  const s = await shop(), { d } = s, raw = (type, data) => execFileSync('git', ['hash-object', '-t', type, '-w', '--stdin', '--literally'], { cwd: d, input: data, encoding: 'utf8' }).trim(), row = (mode, name, id) => Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(id, 'hex')]);
  const blob = raw('blob', 'x'), inner = raw('tree', row('100644', 'victim.txt', blob)), up = raw('tree', row('40000', '..', inner)), top = raw('tree', row('40000', '..', up)), bad = s.g(d, 'commit-tree', top, '-m', 'x'); s.g(d, 'update-ref', 'refs/heads/evil', bad);
  const victim = path.join(s.desk.copies.root, 'victim.txt'); fs.mkdirSync(s.desk.copies.root, { recursive: true }); fs.writeFileSync(victim, 'of the owner'); const c = await s.begin({ from: 'branch', ref: 'refs/heads/evil' }); assert.equal(c.work.state, 'failed'); assert.match(c.work.error, /name that Git does not allow/); assert.equal(fs.readFileSync(victim, 'utf8'), 'of the owner');
});
});
