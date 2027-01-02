/* What the tests of pull requests share. The two files run side by side. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';


export const WIN = process.platform === 'win32', notHere = WIN && { skip: 'uses a shell script or a tool Windows does not have' } || {};
export const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');   /* never the real folder in your home */
export const setup = () => { const dir = temp(), store = new Store(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'app')); return { dir, store, project: store.addProject(path.join(dir, 'app')) }; };

/* ---------- pull requests. The remote is a folder here, and gh is a stand-in that writes down what it is asked. ---------- */
const GH = `#!${process.execPath}
const fs = require('fs'), dir = __dirname, a = process.argv.slice(2), input = a.includes('--body-file=-') ? fs.readFileSync(0, 'utf8') : '', s = JSON.parse(fs.readFileSync(dir + '/says.json', 'utf8'));
fs.appendFileSync(dir + '/asked.jsonl', JSON.stringify({ a, input }) + '\\n'); const no = (t, c = 1) => { console.error(t); process.exit(c); };
if (s.signedOut) no('To get started with GitHub CLI, please run:  gh auth login', 4); if (s.down) no(s.down);
const k = a[0] + ' ' + a[1]; if (k === 'repo view') console.log(JSON.stringify({ nameWithOwner: 'me/shop', visibility: 'PUBLIC', viewerPermission: 'WRITE', defaultBranchRef: { name: 'main' }, isArchived: false, isFork: false, parent: null, ...s.repo }));
else if (k === 'pr create') s.createFails ? no(s.createFails) : console.log('https://github.com/me/shop/pull/7');
else if (k === 'pr view') console.log(JSON.stringify({ number: 7, title: 'x', state: 'OPEN', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: '', statusCheckRollup: [], comments: [], reviews: [], headRefOid: '', ...s.pr }));
else if (k === 'run view') console.log(s.log || ''); else if (a[0] === 'api') console.log(JSON.stringify(s.inline || [])); else no('unknown');
`;
/* one project with its remote, made once and copied for each test */
const prepared = WIN ? null : (async () => {
  const { execFileSync: x } = await import('node:child_process'), dir = temp(), far = path.join(dir, 'far.git'), d = path.join(dir, 'app'), g = (at, ...a) => x('git', ['-C', at, '-c', 'user.name=other', '-c', 'user.email=o@o', ...a]), put = (at, f, t) => fs.writeFileSync(path.join(at, f), t); fs.mkdirSync(d);
  x('git', ['init', '-q', '--bare', '-b', 'main', far]); g(d, 'init', '-q', '-b', 'main'); put(d, 'a.txt', 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n'); put(d, 'b.txt', 'b\n'); g(d, 'add', '-A'); g(d, 'commit', '-qm', 'start'); g(d, 'push', '-q', far, 'main'); g(d, 'remote', 'add', 'origin', 'https://github.com/me/shop.git'); g(d, 'update-ref', 'refs/remotes/origin/main', 'HEAD'); g(d, 'config', 'user.name', 'Owner Name'); g(d, 'config', 'user.email', 'owner@users.noreply.github.com');
  return dir;
})();
export const shopWithRemote = async ({ pace = 1000 } = {}) => {
  const { Desk } = await import('../server/desk.js'), { Copies } = await import('../server/tasks.js'), { Pulls } = await import('../server/pulls.js'), { execFileSync: x } = await import('node:child_process'), { dir, store, project } = setup(), d = project.path, far = path.join(dir, 'far.git'), bin = path.join(dir, 'bin'), sent = [];
  const g = (at, ...a) => x('git', ['-C', at, '-c', 'user.name=other', '-c', 'user.email=o@o', ...a], { encoding: 'utf8' }).trim(), put = (at, f, t) => { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), t); };
  const t = await prepared; for (const [from, to] of [['far.git', far], ['app', d]]) fs.cpSync(path.join(t, from), to, { recursive: true });
  fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'gh'), GH, { mode: 0o755 }); const says = o => fs.writeFileSync(path.join(bin, 'says.json'), JSON.stringify(o)); says({}); const asked = () => { try { return fs.readFileSync(path.join(bin, 'asked.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
  const runner = { status: () => 'idle', live: new Map(), requests: () => [], items: async () => [{ kind: 'user', text: 'Add coupons to the cart\nPlease.' }, { kind: 'tool', who: 'qa', status: 'done', result: 'QA: PASS\n![x](/tmp/a.png)' }], send: async (c, text) => { sent.push(text); return {}; }, close() { sent.closed = (sent.closed || 0) + 1; } };
  const desk = new Desk({ store, runner, dataDir: dir, changed: () => {}, copies: new Copies(path.join(dir, 'copies')), awake: false }), pulls = desk.pulls = new Pulls({ desk, address: () => far, protocol: 'file', gh: () => path.join(bin, 'gh'), pace });
  const task = async () => { const c = store.newChat(project.id, null, { title: 'Add coupons', work: { state: 'ready' } }); c.work.dir = (await desk.copies.make(project, c.id)).dir; return c; };
  const press = async (c, more = {}) => { const p = await pulls.prepare(c.id); return pulls.send(c.id, { ...p, body: p.body, draft: false, allow: [], ...more }); };
  return { dir, d, far, store, project, desk, pulls, g, put, says, asked, task, press, sent, file: (ref, f) => g(far, 'show', `${ref}:${f}`), tree: ref => g(far, 'ls-tree', '-r', '--name-only', ref).split('\n') };
};
export const UserErr = e => e.constructor.name === 'UserError';
export const until2 = async f => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise(r => setTimeout(r, 30)); } throw new Error('timed out'); };
