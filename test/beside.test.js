/* Several agents side by side in one folder: who may write what, what a command of one does to the work of the others, and who counts as a builder. The model is played, the files are real. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';
import { mayRead } from '../server/skills.js';
import { Runner } from '../server/runner.js';
import { elsewhere, foreign, placeNamed } from '../server/platform.js';
import { toItems, serves, unended } from '../server/messages.js';
import { drive, howItEnded, installs, onlyWaits, patches, sameNumber, takesBack, waitsLong, wholeCheck, writes } from '../server/beside.js';
import { builds, progress, stageOf } from '../server/progress.js';
import { kindOf, managerPrompt, rolesRules } from '../server/standards.js';
import { codeRules, eyeOf } from '../server/skills.js';
import { setLook } from '../server/extras.js';
import { sameAgent, titled } from '../web/role.js';
import { ROLES } from '../server/library.js';

const FOLDS = process.platform !== 'linux', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');
/* Git Bash takes a backslash away, so a command of Windows names a folder with / */
const slash = p => p.replaceAll('\\', '/');
const until = async f => { for (const end = Date.now() + 60000; Date.now() < end;) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };
/* A team at work. go: an agent begins; over: it ends; edit, run: what it does, first asked of the hooks and then really done. They give back the refusal, or what was said beside it in brackets. */
async function team(names = []) {
  const dir = temp(), store = new Store(path.join(dir, 'data')), app = path.join(dir, 'app'); fs.mkdirSync(path.join(app, '.claude/agents'), { recursive: true }); for (const n of names) fs.writeFileSync(path.join(app, '.claude/agents', `${n}.md`), `---\nname: ${n}\ndescription: x\n---\nx`); const project = store.addProject(app); let hooks;
  const r = new Runner(store, () => {}, { query: ({ prompt, options }) => { hooks = options.hooks; return Object.assign((async function* () { for await (const m of prompt) { void m; yield { type: 'system', subtype: 'init', session_id: 's' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); } });
  const chat = store.newChat(project.id, null); await r.send(chat, 'go'); await until(() => chat.sessionId); const l = r.live.get(chat.id); let n = 0;
  const fire = async (event, i) => { let said = ''; for (const m of hooks[event]) if (!m.matcher || new RegExp(`^(${m.matcher})$`).test(i.tool_name)) for (const f of m.hooks) { const o = (await f({ hook_event_name: event, cwd: app, ...i })).hookSpecificOutput; if (o?.permissionDecision === 'deny') return o.permissionDecisionReason; if (o?.additionalContext) said += `[${o.additionalContext}]`; } return said; };
  const write = (f, text) => { fs.mkdirSync(path.dirname(path.resolve(app, f)), { recursive: true }); fs.writeFileSync(path.resolve(app, f), text); };
  return { app, r, l, chat, write, read: f => fs.readFileSync(path.join(app, f), 'utf8'),
    report(id, text) { l.items.find(i => i.id === id).result = text; this.over(id); },
    go(id, who, job) { r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, description: job, run_in_background: true } }] } }); r.handle(l, { type: 'system', subtype: 'task_started', task_id: `${id}k`, tool_use_id: id }); },
    wake(id, of) { r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'SendMessage', input: { to: `${of}k`, message: 'more' } }] } }); r.handle(l, { type: 'system', subtype: 'task_started', task_id: `${of}k`, tool_use_id: id }); },
    over(id, status = 'completed', agent = id) { r.handle(l, { type: 'system', subtype: 'task_notification', task_id: `${agent}k`, tool_use_id: id, status, summary: 'x' }); },
    async edit(id, f, tool = 'Edit') { const i = { agent_id: id && `${id}k`, tool_name: tool, tool_use_id: `e${++n}`, tool_input: { [tool === 'NotebookEdit' ? 'notebook_path' : 'file_path']: f, x: n } }, no = await fire('PreToolUse', i); if (!no || no[0] === '[') { if (!/^[\\/]{2}/.test(f)) write(f, `${id} ${n}`); await fire('PostToolUse', i); } return no; },
    begin: (id, command, more = {}, tool = 'Bash') => { const i = { agent_id: id && `${id}k`, tool_name: tool, tool_use_id: `c${++n}`, tool_input: { command, ...more } }; return fire('PreToolUse', i).then(no => ({ no, i })); }, end: (i, event = 'PostToolUse') => fire(event, i),
    async run(id, command, does = () => {}) { const { no, i } = await this.begin(id, command); if (no && no[0] !== '[') return no; does(); return await fire('PostToolUse', i) || no; } };
}

test('one file is one file, however it is spelled and whichever tool writes it', async () => {
  const t = await team(); t.go('a', 'backend-engineer', 'Orders: server'); t.go('b', 'backend-engineer', 'Stock: server'); t.write('src/shared/other.js', ''); t.write('docs/x', '');
  const nfc = 'src/caf\u00e9.js', nfd = 'src/cafe\u0301.js'; for (const f of ['src/routes.js', nfc, 'nb.ipynb']) assert.equal(await t.edit('a', path.join(t.app, f), 'Write'), '');
  fs.symlinkSync(path.join(t.app, 'src'), path.join(t.app, 'link'), 'junction'); if (process.platform !== 'win32') fs.symlinkSync(path.join(t.app, 'src/routes.js'), path.join(t.app, 'r.js'));
  const ways = [path.join(t.app, 'src/routes.js'), 'src/routes.js', './docs/../src/routes.js', `${t.app}/src//routes.js`, 'link/routes.js', ...(process.platform === 'win32' ? [] : ['r.js']), ...(FOLDS ? ['SRC/Routes.js', nfd] : [])];
  for (const f of ways) for (const tool of ['Edit', 'MultiEdit', 'Write']) assert.match(await t.edit('b', f, tool), /backend-engineer \(Orders\) is at work/, `${tool} ${f}`);
  assert.match(await t.edit('b', 'nb.ipynb', 'NotebookEdit'), /\(Orders\)/); assert.equal(await t.edit('b', 'src/routes2.js'), '', 'another file'); t.r.close(t.chat.id);
});

test('however an agent ends, its files are free, and two that want each other\'s file never wait for ever', async () => {
  for (const status of ['completed', 'failed', 'stopped']) { const t = await team(); t.go('a', 'database-engineer', 'x'); t.go('b', 'mobile-engineer', 'y'); await t.edit('a', 'one'); await t.edit('b', 'two');
    /* crosswise: both have an answer at once that names the other one and says how to go on */
    assert.match(await t.edit('a', 'two'), /mobile-engineer is at work.*try once more when all else is done/); assert.match(await t.edit('b', 'one'), /database-engineer is at work/);
    t.over('a', status); assert.equal(await t.edit('b', 'one'), '', status); t.wake('c', 'a'); assert.match(await t.edit('a', 'one'), /mobile-engineer/, 'woken again: who has it now keeps it'); t.over('b'); assert.equal(await t.edit('a', 'one'), ''); t.r.close(t.chat.id); }
  /* Claude Code itself ends in the middle, or the owner stops everything */
  const t = await team(); t.go('a', 'devops-engineer', 'x'); await t.edit('a', 'one'); await t.r.stop(t.chat.id); assert.equal(await t.edit(undefined, 'one'), '');
});

test('a command that would take back the work of the others is refused, only while there are others, and only here', async () => {
  const t = await team(); t.go('a', 'backend-engineer', '[Orders] server'); t.write('docs/a.md', ''); assert.equal(await t.run('a', 'git stash'), '', 'alone it may'); assert.equal(await t.run('a', 'npm install x'), '');
  t.go('b', 'tech-writer', 'Manual'); await t.edit('b', 'docs/a.md'); await t.edit('a', 'src/a.js');
  for (const c of ['git stash', 'npm test; git stash -u && npm test && git stash pop', 'git stash push -m "my work"', 'git stash save x', 'git stash 2>&1 | tail -1', 'git checkout .', 'git checkout -- .', 'git restore .', 'git reset --hard', 'git clean -fd', 'cd src && git checkout -- ..', 'git -C . stash', 'git checkout HEAD -- docs', 'git restore docs/a.md', 'git checkout -f main', 'X=1 git stash',
    /* patterns */ "git checkout -- '*.md'", 'git checkout -- docs/*', "git restore 'docs/**'", "git restore ':(glob)**/*.md'", 'git checkout -- "d?cs/a.*"', "git checkout '[d]ocs/a.md'", 'git checkout -- :/', 'git stash push docs/a.md', 'git clean -fd docs',
    /* branches */ 'git switch -f main', 'git switch --force main', 'git switch --discard-changes main',
    /* brackets, wrappers, words of the shell, one shell in another */ '(cd /elsewhere && ls) && git stash', '(cd docs; git checkout .)', 'cd "$X" && ls; (git status)\ncd /; cd \'' + t.app + '\' && git stash', '/usr/bin/git stash', 'command git stash', 'env -i X=1 git stash', 'nohup git stash &', 'time -p git stash', 'timeout 20 git stash', 'if npm test; then git stash; fi', 'for i in 1 2; do git checkout .; done', 'npm test || { git reset --hard; }', 'bash -c "npm test && git stash"', "sh -lc 'git checkout -- docs'", 'cat > x <<EOF\nhello\nEOF\ngit stash']) assert.match(await t.run('a', c), /tech-writer is at work in the same files.*mktemp -d/, c);
  assert.match(await t.run(undefined, 'git stash'), /are at work/, 'the manager too'); assert.equal(await t.run('nobody', 'git stash'), '', 'who is not known is not stopped');
  for (const c of ['git status', 'git stash list', 'git diff', 'git checkout -- src/a.js', 'git restore src/a.js', 'git restore --staged .', 'git reset', 'git clean -n', 'git log -- .', 'echo "git stash"', 'git commit -m "no git stash"', 'cd "$(mktemp -d)" && git stash', `cp -R . '${os.tmpdir()}/copy' && cd '${os.tmpdir()}/copy' && git checkout .`, 'git -C /elsewhere stash', 'grep -rn "git checkout ." docs',
    /* it only talks about it */ 'echo git stash', "printf '%s' 'x; git stash'", 'git commit -m "undo\ngit stash\ngit checkout ."', 'git commit -m "$(cat <<\'EOF\'\ngit stash\nEOF\n)"', "cat > notes.md <<'EOF'\ngit stash\ngit checkout .\nEOF", 'tee n <<-END\n\tgit reset --hard\n\tEND\nls', 'ls # git stash', 'command -v git stash',
    /* its own, or nobody's, or not to be placed */ "git checkout -- 'src/*'", "git checkout -- '*.js'", "git restore ':(glob)*.md'", "git restore ':!docs'", 'git stash push -- src/a.js', 'git stash push src/a.js -m mine', 'git stash pop', 'git stash apply', 'git switch main', 'git switch -c new', 'git checkout -b new', 'for f in $LIST; do git checkout -- $f; done', '(cd /elsewhere && git stash)', '(cd "$(mktemp -d)" && git init && git stash)', 'cd ~/x && git stash', 'bash -c "cd /elsewhere && git stash"', 'bash run.sh git stash']) assert.equal(await t.run('a', c), '', c);
  t.over('b'); assert.equal(await t.run('a', 'git stash'), ''); t.go('e', 'Explore', 'look'); assert.equal(await t.run('a', 'git stash'), '', 'who only looks around loses nothing'); t.r.close(t.chat.id);
});

test('two installers never run at once in one folder', async () => {
  const t = await team(); t.go('a', 'frontend-engineer', 'Screens'); t.go('b', 'backend-engineer', 'Server'); const first = await t.begin('a', 'npm install dayjs'); assert.equal(first.no, '');
  assert.match(await t.run('b', 'npm i zod --save'), /frontend-engineer is installing packages/); assert.equal(await t.run('b', 'npm test'), ''); assert.equal(await t.run('b', 'cd web && npm ci'), '', 'another folder'); assert.equal((await t.begin('a', 'npm i more')).no, '', 'its own');
  await t.end(first.i, 'PostToolUseFailure'); t.over('a'); assert.equal(await t.run('b', 'npm i zod'), ''); t.r.close(t.chat.id);
  for (const c of ['npm i', 'npm ci', 'yarn', 'yarn add x', 'pnpm add -D x', 'bun install', 'pip install x', 'CI=1 npm install --silent', '/usr/local/bin/npm ci', 'env X=1 npm i', 'nohup npm i > log 2>&1 &', 'time npm ci', 'if true; then npm i; fi', 'bash -c "npm i x"', '(cd . && npm i)']) assert.ok(installs(c, t.app), c); for (const c of ['npm run install-all', 'npm i -g x', 'npm test', 'yarn build', 'echo npm i', 'npm ls', 'git commit -m "npm i"', 'cat <<X\nnpm i\nX']) assert.equal(installs(c, t.app), '', c);
});

test('a command that writes over the files of others is noticed: who ran it and who wrote them hear of it once', async () => {
  const t = await team(); t.go('a', 'frontend-engineer', '[Orders] screens'); t.go('b', 'frontend-engineer', '[Stock] screens'); t.go('c', 'devops-engineer', 'CI'); await t.edit('a', 'src/Orders.js'); await t.edit('a', 'src/old.js'); await t.edit('b', 'src/stock.js');
  assert.equal(await t.run('b', 'npx prettier --write .', () => t.write('src/stock.js', 'nice')), '', 'its own');
  const said = await t.run('b', 'npx prettier --write .', () => { t.write('src/Orders.js', 'nice and longer'); fs.rmSync(path.join(t.app, 'src/old.js')); }); assert.match(said, /src\/Orders\.js \(frontend-engineer \(Orders\)\), src\/old\.js.*name these files in your report/);
  assert.match((await t.begin('a', 'ls')).no, /^\[BotMates: a command of frontend-engineer \(Stock\) has changed files that you wrote: src\/Orders\.js, src\/old\.js\. Read them again/); assert.equal(await t.run('a', 'pwd'), '', 'once');
  assert.equal(await t.run('c', 'ls'), '', 'nobody else is told');
  /* the writer was at it meanwhile, by an edit or by a command of its own: nothing is claimed */
  const slow = await t.begin('b', 'npm test'); await t.edit('a', 'src/Orders.js'); assert.equal(await t.end(slow.i), ''); const other = await t.begin('b', 'npm test'); await t.run('a', 'sed -i s/a/b/ src/Orders.js', () => t.write('src/Orders.js', 'by a itself')); assert.equal(await t.end(other.i), '');
  /* a failed command counts too, the manager's as well, and work that has ended is no longer watched */
  const bad = await t.begin('c', 'make'); t.write('src/stock.js', 'broken by make'); assert.match(await t.end(bad.i, 'PostToolUseFailure'), /src\/stock\.js/); assert.match(await t.run(undefined, 'make', () => t.write('src/stock.js', 'and once more, by make')), /look at them when the reports are there/);
  t.over('b'); assert.equal(await t.run('c', 'make', () => t.write('src/stock.js', 'later')), ''); t.r.close(t.chat.id);
});

test('two that take the same next number for a migration are told in time', async () => {
  const t = await team(); t.go('a', 'database-engineer', '[Orders] data'); t.go('b', 'database-engineer', '[Stock] data'); t.write('db/0006_old.sql', ''); assert.equal(await t.edit('a', 'db/0007_orders.sql', 'Write'), ''); assert.equal(await t.edit('a', 'db/0007_orders.down.sql', 'Write'), '', 'its own');
  assert.match(await t.edit('b', 'db/0007_stock.sql', 'Write'), /\(Orders\) has written 0007_orders\.sql.*number is taken/); assert.equal(await t.edit('b', 'db/0007_stock.sql', 'Write'), '', 'said once'); assert.equal(await t.edit('b', 'db/0008_stock.sql', 'Write'), '');
  t.r.close(t.chat.id);
  assert.equal(sameNumber('/d/0007_orders.up.sql', '/d/0007_orders.down.sql'), false); assert.equal(sameNumber('/d/20270131_a.sql', '/d/20270131_b.sql'), false, 'a day'); assert.equal(sameNumber('/d/007_a.sql', '/e/007_b.sql'), false); assert.equal(sameNumber('/d/1.html', '/d/1a.html'), false);
});

test('who builds and who looks is known by the name, for all ready roles, own ones, and linked projects', () => {
  const stage = { Plan: { product: 0, architect: 1, 'ux-designer': 1 }, Build: 2, Check: { reviewer: 3, 'security-reviewer': 3, 'qa-engineer': 4 }, Explain: 2 };
  for (const r of ROLES) for (const n of [r.name, `web-${r.name}`]) { const s = stage[r.group]; assert.equal(stageOf(n), s[r.name] ?? s, n); assert.equal(builds({ who: n }), r.group === 'Build', n); assert.ok(rolesRules(n), `${n} gets the rules of its work`); }
  for (const n of ['refactor-engineer', 'vector-engineer', 'factory-app-developer', 'preview-engineer', 'product-engineer', 'production-engineer', 'fullstack', 'senior-dev', 'sre']) { assert.equal(kindOf(n), 'builder', n); assert.ok(builds({ who: n }), n); }
  for (const n of ['helper', 'general-purpose', 'translator']) assert.ok(builds({ who: n }), `${n}: without a known role it may change anything`);
  assert.equal(kindOf('cto'), 'architect'); assert.equal(kindOf('product-owner'), 'product'); assert.equal(kindOf('code-reviewer'), 'reviewer'); assert.equal(kindOf('product-manager'), 'product');
  /* what it is for: work after the review makes the review old, whoever did it */
  const done = who => ({ kind: 'tool', id: who, who, job: 'x', status: 'done', result: 'APPROVED' }), old = who => progress([done('backend-engineer'), done('reviewer'), done(who)])[3].old; assert.ok(old('refactor-engineer')); assert.ok(old('product-engineer')); assert.ok(!old('web-product'));
  assert.deepEqual(takesBack('', '/x'), []);
});

test('a role is known in every spelling, and the server and the page agree', async () => {
  for (const [n, kind, stage] of [['Backend_Engineer', 'builder', 2], ['QA_Engineer', 'qa', 4], ['QA Engineer', 'qa', 4], ['CTO', 'architect', 1], ['UX_Designer', 'builder', 1], ['Product_Manager', 'product', 0], ['Code_Reviewer', 'reviewer', 3], ['Security-Reviewer', 'reviewer', 3], ['product-reviewer', 'reviewer', 3], ['architecture-reviewer', 'reviewer', 3]]) {
    assert.equal(kindOf(n), kind, n); assert.equal(stageOf(n), stage, n); assert.equal(builds({ who: n }), stage === 2, n); assert.ok(rolesRules(n), n); const plain = n.toLowerCase().replace(/[_ ]/g, '-');
    assert.equal(rolesRules(n), rolesRules(plain), n); assert.equal(eyeOf(n), eyeOf(plain), n); assert.equal(codeRules(n, '/x'), codeRules(plain, '/x'), n); }
  for (const n of ['Tech_Writer', 'Explore', 'explore']) assert.ok(!builds({ who: n }), n);
  assert.match(managerPrompt([{ name: 'Backend_Engineer' }, { name: 'Security_Reviewer' }, { name: 'Code_Reviewer' }, { name: 'QA_Engineer' }], false), /start Code_Reviewer and QA_Engineer|start Security_Reviewer and QA_Engineer/, 'called as the owner wrote them');
  /* the page has no way to say it differently: it looks at names through the same function */
  for (const f of ['about', 'people', 'more', 'app']) assert.match(fs.readFileSync(new URL(`../web/${f}.js`, import.meta.url), 'utf8'), /import \{[^}]*\brole\b[^}]*\} from '\/role\.js'/, f);
});

test('an agent that is called in another spelling is still the one of the team, and two that differ only in letters are never taken for each other', async () => {
  const agent = (t, n, file = n) => t.write(`.claude/agents/${file}.md`, `---\nname: ${n}\ndescription: x\n---\nx`), t = await team(['backend-engineer', 'QA_Engineer']);
  t.go('a', 'Backend_Engineer', 'x'); t.go('b', 'backend-engineer', 'y'); t.go('c', 'qa-engineer', 'z'); assert.deepEqual(t.l.items.filter(i => i.who).map(i => i.who), ['backend-engineer', 'backend-engineer', 'QA_Engineer']);
  assert.deepEqual(t.l.items.find(i => i.id === 'b').beside, ['a'], 'two of one role at work'); assert.match((await t.edit('a', 'one')) + await t.edit('b', 'one'), /backend-engineer is at work/); t.r.close(t.chat.id);
  const said = toItems([{ type: 'assistant', uuid: '1', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'Backend_Engineer', description: 'x' } }] } }], false, ['backend-engineer']); assert.equal(said[0].who, 'backend-engineer', 'also in a saved chat');
  assert.equal(sameAgent('Backend_Engineer', ['Backend-Engineer', 'backend-engineer']), 'Backend_Engineer', 'nobody knows which'); assert.equal(sameAgent('backend-engineer', ['Backend-Engineer', 'backend-engineer']), 'backend-engineer'); assert.equal(sameAgent('general-purpose', ['qa']), 'general-purpose');
  const store = t.r.store, id = t.chat.projectId; assert.throws(() => store.createAgent(id, { name: 'QA Engineer', title: 'x' }), /QA_Engineer already works/); agent(t, 'CTO'); assert.throws(() => store.createAgent(id, { name: 'cto', title: 'x' }), /CTO already works/);
  /* the owner's own look for such an agent */
  setLook(store, { name: 'QA_Engineer', shape: 'cat', color: 'red' }); assert.equal(store.data.looks.QA_Engineer.color, 'red'); for (const name of ['__proto__', 'a/b', '../x']) assert.throws(() => setLook(store, { name, shape: 'cat', color: 'red' }), /not found/); assert.equal({}.shape, undefined);
  /* on the page a name with letters of its own stays as it was written */
  assert.deepEqual(['backend-engineer', 'Backend-Engineer', 'QA_Engineer', 'qa-engineer', 'CTO', 'cto'].map(titled), ['Backend Engineer', 'Backend-Engineer', 'QA_Engineer', 'QA Engineer', 'CTO', 'CTO']);
});

test('what the owner writes to one of several of the same name reaches the one that is still at work', async () => {
  const t = await team(), to = async () => (await t.r.runFor(t.chat, 'frontend-engineer')).agentId; t.go('a', 'frontend-engineer', '[Orders] screens'); t.go('b', 'frontend-engineer', '[Stock] screens'); assert.equal(await to(), 'bk');
  t.over('b'); assert.equal(await to(), 'ak', 'the other one has finished'); t.over('a'); assert.equal(await to(), 'bk', 'nobody at work: the newest, as before'); t.r.close(t.chat.id);
});

test('Windows: Git Bash and PowerShell each write a path in their own way', async () => {
  for (const [a, b] of [['/c/Users/x', 'c:/Users/x'], ['/D', 'D:/'], ['/code/x', '/code/x'], ['src/c/x', 'src/c/x'], ['C:/x', 'C:/x']]) assert.equal(drive(a, true), b); assert.equal(drive('/c/Users/x', false), '/c/Users/x', 'elsewhere it is a folder like any other');
  const at = (c, scripts) => { const w = writes(c, '/x', scripts, true); return [...w.sure.map(f => f.path), ...w.maybe || []].map(f => path.relative('/x', f)); };
  for (const c of ['echo x > /c/p/a.js', 'cp b.js /c/p/a.js', 'mv /c/p/a.js b.js', 'rm /c/p/a.js', 'npm test | tee /c/p/a.js', "sed -i s/a/b/ /c/p/a.js", "python3 -c \"open('/c/p/a.js','w').write('x')\"", "python3 - <<'E'\nimport sys\nfor f in ['/c/p/a.js', '/c/p/b.js']:\n    open(f, 'w').write('x')\nE"]) assert.ok(at(c).includes(path.relative('/x', path.resolve('/x', 'c:/p/a.js'))), `${c}: ${at(c)}`);
  if (process.platform !== 'win32') { const d = temp(); fs.mkdirSync(path.join(d, 'c:/p'), { recursive: true }); assert.deepEqual(writes('cp b.js /c/p', d, new Map(), true).sure.map(f => path.relative(d, f.path)), ['c:/p/b.js'], 'into a folder that is there'); }
  const t = await team(); t.go('a', 'backend-engineer', '[Orders] server'); t.go('b', 'tech-writer', 'Manual'); t.write('docs/a.md', ''); await t.edit('b', 'docs/a.md');
  assert.match((await t.begin('a', 'git checkout -- .\\docs\\a.md', {}, 'PowerShell')).no, /tech-writer/); assert.equal((await t.begin('a', 'git checkout -- .\\src\\a.js', {}, 'PowerShell')).no, '');
  if (process.platform === 'win32') assert.match(await t.run('a', `cd / && cd ${t.app.replace(/^(\w):/, (m, d) => `/${d.toLowerCase()}`).replaceAll('\\', '/')} && git stash`), /tech-writer/);
  t.r.close(t.chat.id);
});

test('Windows: a path to another computer in a command is judged by its text and never looked at', () => {
  const asked = [], real = {}; for (const f of ['existsSync', 'statSync', 'readlinkSync']) { real[f] = fs[f]; fs[f] = (p, ...a) => { asked.push(String(p)); return real[f](p, ...a); }; } const native = fs.realpathSync.native; fs.realpathSync.native = (p, ...a) => { asked.push(String(p)); return native(p, ...a); };
  try {
    for (const h of ['//evil/s', '\\\\evil\\s']) for (const c of [`git checkout '${h}/a.js'`, `git checkout -- '${h}/*'`, `git restore ':(top)${h}/a*'`, `git restore ':/${h}/a*'`, `cd '${h}' && git checkout x`, `cd '${h}' && git restore ':(top)a*'`, `git -C '${h}' checkout x`, `W='${h}'; cd $W && git checkout x`, `W='${h}'; git checkout $W/x`, `bash -c "git checkout '${h.replaceAll('\\', '/')}/x'"`, `cp a.js '${h}/'`, `cp a.js '${h}'`, `echo x > '${h}/*.js'`, `rm '${h}/a*'`, `python3 -c "open('${h}/a*.js','w').write('x')"`]) for (const f of [takesBack(c, '/x', true), writes(c, '/x', new Map(), true).sure]) assert.ok(!f.some(x => /evil/.test(x.path)), c);
    assert.deepEqual(asked.filter(p => /evil/.test(p)), []); assert.match(placeNamed('//evil/s/a.md', ['/x'], true), /evil/); assert.deepEqual(asked.filter(p => /evil/.test(p)), []);
  } finally { Object.assign(fs, real); fs.realpathSync.native = native; }
  /* other words for a place on this computer are no other computer, and ".." leads out of a folder that is ours */
  for (const [f, homes, is] of [['\\\\?\\C:\\p\\a.js', [], false], ['//./c:/p/a.js', [], false], ['\\\\?\\UNC\\evil\\s\\a', [], true], ['\\\\nas\\team\\p\\a.js', ['\\\\nas\\team\\p'], false], ['\\\\NAS\\team\\p', ['\\\\nas\\team\\p'], false], ['\\\\nas\\team\\p\\..\\b.js', ['\\\\nas\\team\\p'], true], ['\\\\nas\\team\\pp\\b.js', ['\\\\nas\\team\\p'], true]]) assert.equal(foreign(f, homes, true), is, f);
  assert.equal(foreign('//here/a.js', [], false), false); assert.equal(elsewhere('C:\\p', true), false); assert.equal(placeNamed('\\\\nas\\s\\p\\..\\..\\..\\b.md', [], true), '\\\\nas\\s\\b.md');
  assert.equal(takesBack("git checkout -- '//here/a.js'", '/x', false).length, 1, 'elsewhere it is a folder like any other');
});

test('Windows: the file tools do not look at another computer either', { skip: process.platform !== 'win32' && 'only there it is another computer' }, async () => {
  const t = await team(); t.go('a', 'backend-engineer', '[Orders] server'); t.go('b', 'backend-engineer', '[Stock] server'); t.write('db/001_a.sql', ''); await t.edit('a', 'db/001_a.sql');
  const asked = [], real = {}, native = fs.realpathSync.native; for (const f of ['existsSync', 'statSync', 'readlinkSync']) { real[f] = fs[f]; fs[f] = (p, ...a) => { asked.push(String(p)); return real[f](p, ...a); }; } fs.realpathSync.native = (p, ...a) => { asked.push(String(p)); return native(p, ...a); };
  try { for (const f of ['\\\\evil.invalid\\s\\001_b.sql', '//evil.invalid/s/x.md']) { await t.edit('b', f, 'Write'); assert.deepEqual(await mayRead([])({ tool_name: 'Read', tool_input: { file_path: f } }), {}); } } finally { Object.assign(fs, real); fs.realpathSync.native = native; }
  assert.deepEqual(asked.filter(p => /^[\\/]{2}evil/i.test(p)), []); t.r.close(t.chat.id);
});

test('a file that a command wrote belongs to its agent, like one that a file tool wrote', async () => {
  const PY = "python3 - <<'EOF'\np = 'src/app.js'; s = open(p).read()\nopen(p, 'w').write(s.replace('a', 'b'))\nEOF", t = await team(); t.go('a', 'frontend-engineer', '[Orders] screens');
  /* it was alone when it wrote the first one */
  assert.equal(await t.run('a', "mkdir -p src && cat > src/orders.js <<'EOF'\nexport const a = 1;\nEOF", () => t.write('src/orders.js', '1')), ''); t.go('b', 'frontend-engineer', '[Stock] screens');
  t.write('src/app.js', 'a'); t.write('src/read.js', 'a'); t.write('src/same.js', 'a'); assert.equal(await t.run('a', PY, () => t.write('src/app.js', 'bb')), ''); assert.equal(await t.run('a', 'cat src/read.js; echo x > src/same.js'), '', 'nothing changed, so nothing is held');
  for (const f of ['src/orders.js', 'src/app.js']) assert.match(await t.edit('b', f), /frontend-engineer \(Orders\) is at work and has written this file/, f); assert.equal(await t.edit('b', 'src/read.js'), ''); assert.equal(await t.edit('b', 'src/same.js'), '');
  /* what plainly writes there is refused before it is done, in the same words */
  for (const c of ['echo x > src/app.js', 'echo x >> ./src/app.js', "cat > src/app.js <<'E'\nx\nE", `W=${slash(t.app)}; cd $W && echo x > src/app.js`, `W=${slash(t.app)}\necho x > "$W/src/app.js"`, 'echo x > ${PWD}/src/app.js', "python3 - <<'E'\ndef sub(f, a, b):\n    s = open(f).read()\n    open(f, 'w').write(s.replace(a, b))\ns = 'src/app.js'\nsub(s, '''\ns = other()\n''', 'b')\nE", "python3 - <<'E'\ndef sub(a, b):\n    f = 'src/app.js'; s = open(f).read(); open(f, 'w').write(s.replace(a, b))\nsub('a', 'b')\nE", "cat <<'E' >src/app.js\nx\nE", 'npm test | tee -a src/app.js', "sed -i '' 's/a/b/' src/app.js", "sed -i 's/a/b/; s/c/d/' src/new.js src/app.js", "sed -i.bak -e 's/a/b/' src/app.js", "sed -i '' s/a/b/ src/*.js", "perl -pi -e 's/a/b/' src/app.js", 'cp /elsewhere/x.js src/app.js', 'cp /elsewhere/app.js src/', 'mv src/app.js src/main.js', 'mv x.js src/app.js', 'rm src/app.js', 'rm -rf src', `cd /elsewhere; cd ${slash(t.app)}/src && echo x > app.js`, PY, "python3 -c \"open('src/app.js','w').write('x')\"", "python3 - <<'E'\ndef sub(f, a, b):\n    s = open(f).read()\n    open(f, 'w').write(s.replace(a, b))\nt = 'src/app.js'\nsub(t, 'a', 'b')\nE", "python3 - <<'E'\nfrom pathlib import Path\np = Path('src/app.js')\np.write_text(p.read_text())\nE", "node --input-type=module -e \"import fs from 'node:fs'; fs.writeFileSync('src/app.js', 'x')\""])
    assert.match(await t.run('b', c), /\(Orders\) is at work and has written src\/app\.js|\(Orders\) is at work and has written src\/orders\.js, .*Nothing of this command was done/, c);
  assert.match(await t.run('b', 'echo x > src/app.js'), /Nothing of this command was done\.$/); assert.match(await t.run(undefined, 'echo x > src/app.js'), /Send frontend-engineer \(Orders\)/, 'the manager too');
  /* in doubt it goes through */
  for (const c of ['cat src/app.js', 'node --test > /dev/null 2>&1', 'grep -n a src/app.js > /tmp/x', 'cat < src/app.js', 'echo "x > src/app.js"', "sed -n '1,5p' src/app.js", "sed 's/a/b/' src/app.js", 'cp src/app.js /tmp/old.js', 'cp src/app.js src/copy.js', 'D=$(mktemp -d); cp -R src $D; cd $D && echo x > src/app.js', '(cd "$(mktemp -d)" && echo x > src/app.js)', `cd ${slash(os.tmpdir())} && echo x > src/app.js`, 'echo x > "$F"', 'W=$(mktemp -d); cd $W && echo x > src/app.js', `W=${slash(t.app)}; W=$(mktemp -d); echo x > $W/src/app.js`, 'for f in src/app.js; do cat $f > $f.txt; done', "cat > src/mine.js <<'E'\nimport './app.js'; // echo x > src/app.js\nE", "python3 - <<'E'\ns = open('src/app.js').read(); open('src/mine.js', 'w').write(s)\nE", "python3 - <<'E'\nimport os; os.chdir('/tmp/x'); open('src/app.js', 'w').write('')\nE", "python3 - <<'E'\np = 'src/app.js'\np = make(p)\nopen(p, 'w').write('')\nE", "for f in src/*.js; do sed -i '' s/a/b/ $f; done", 'git diff src/app.js', 'npx prettier --write .']) assert.equal(await t.run('b', c), '', c);
  t.over('a'); assert.equal(await t.run('b', 'echo x > src/app.js'), '', 'free when it has ended'); t.r.close(t.chat.id);
});

test('whose file it is, is only said when it is certain: several commands at the same time, scripts from before, numbers', async () => {
  const t = await team(), script = f => `python3 - <<'E'\nimport sys\nfor f in ['${f}', 'src/x.js']:\n    open(f, 'w').write('x')\nE`; t.go('a', 'backend-engineer', '[Orders] server'); t.go('b', 'backend-engineer', '[Stock] server'); t.go('c', 'qa-engineer', 'Tests'); t.write('src/one.js', ''); t.write('src/two.js', '');
  /* both scripts name the file, and it changed while both ran: nobody's */
  let a = await t.begin('a', script('src/one.js')), b = await t.begin('b', script('src/one.js')); t.write('src/one.js', '1'); await t.end(a.i); await t.end(b.i); assert.equal(await t.run('c', 'echo x > src/one.js'), '');
  /* the other one only reads it or runs the tests meanwhile */
  a = await t.begin('a', script('src/two.js')); b = await t.begin('b', 'cat src/two.js; npm test'); t.write('src/two.js', '1'); await t.end(b.i); await t.end(a.i); assert.match(await t.edit('c', 'src/two.js'), /\(Orders\)/); assert.match(await t.edit('b', 'src/two.js'), /\(Orders\)/);
  /* a command that ended in a fault may have written before */
  a = await t.begin('a', "echo x > src/three.js; npm test"); t.write('src/three.js', 'x'); await t.end(a.i, 'PostToolUseFailure'); assert.match(await t.edit('b', 'src/three.js'), /\(Orders\)/);
  /* a script that was put into a temporary folder before, by itself and as a module */
  assert.equal(await t.run('b', "cat > $TMPDIR/edit.py <<'E'\ndef sub(f, a, b):\n    s = open(f).read()\n    open(f, 'w').write(s.replace(a, b))\nE\ncat > $TMPDIR/go.py <<'E'\nimport os\nexec(open(os.environ['TMPDIR'] + '/edit.py').read())\nsub('src/four.js', 'a', 'b')\nE"), ''); await t.run('b', 'cd $TMPDIR && ls'); t.write('src/four.js', 'a');
  assert.equal(await t.run('b', 'python3 "$TMPDIR/go.py"', () => t.write('src/four.js', 'bb')), ''); assert.match(await t.edit('a', 'src/four.js'), /\(Stock\)/); assert.equal(await t.run('a', 'python3 "$TMPDIR/go.py"'), '', 'what one of them put there says nothing about another');
  /* a script changes a file of another one: both hear of it, also when that one ran its tests meanwhile */
  a = await t.begin('a', script('src/four.js')); b = await t.begin('b', 'npm test'); t.write('src/four.js', 'ccc'); await t.end(b.i); assert.match(await t.end(a.i), /src\/four\.js \(backend-engineer \(Stock\)\)/); assert.match(await t.run('b', 'ls'), /a command of backend-engineer \(Orders\) has changed files that you wrote: src\/four\.js/);
  await t.run('a', 'echo x > db/0007_orders.sql', () => t.write('db/0007_orders.sql', 'x')); assert.match(await t.run('b', 'echo x > db/0007_stock.sql'), /has written 0007_orders\.sql meanwhile.*Nothing of this command was done/); assert.equal(await t.run('b', 'echo x > db/0008_stock.sql'), ''); t.r.close(t.chat.id);
  /* odd text neither throws nor takes long */
  const from = Date.now(); for (const c of ['', '>', '> ', '<<', 'cat <<E', 'sed -i', 'sed -i ""', 'cp a', 'mv', 'python3 -c', 'node -e', "python3 - <<'E'\n" + "open(f, 'w') sub('a', ".repeat(5000) + '\nE', "python3 - <<'E'\n" + 'a/b.c('.repeat(20000) + "open(x, 'w')\nE"]) writes(c, t.app); assert.ok(Date.now() - from < 2000, `${Date.now() - from} ms`);
});

test('no text keeps BotMates waiting: long and odd commands are read in a moment', () => {
  const many = s => s.repeat(Math.ceil(2e5 / s.length)).slice(0, 2e5), long = [...['QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODk', 'p ', 'env ', 'A=1 ', 'for p in ', '"', "'", '"a" ', "'a' ", '`', '\\', '\\"', '(', ')', '()', '$(', '$( ', '[', '[a]', ']', '{ ', ' ', '\t', '\n', ';', '&', '|', '<', '> ', '<<A ', '<<A\n', '*', 'a*', '**/', '?', 'a.', './', '../', 'a/', '#', '1', ',', '-', '- ', '-k ', ':(top)', 'cd a;', 'cd aaaa\n', 'git stash;', 'open(', "open(p, 'w') ", "open(p, 'w')\n", 'def f(', 'def f(p)\n', 'f = ', "f = 'a' ", "p = 'a'\n", "f('a.js', ", 'f(p, \n', 'Path(', 'x=(', 'x=>', 'a.b(', 'é', 'a1_', 'from edit import sub\n', '$A ', 'A=$A$A;', 'A=$PWD;$A ', '"""', "'''\n", 'def f\n'].map(many), Array.from({ length: 2e4 }, (_, i) => `<<E${i}`).join(' ') + '\nx', Array.from({ length: 1e4 }, (_, i) => `open(v${i}, 'w')`).join('\n'), `<<E\n${many('\t')}`, `<<E\n${many('\t\t\t\t\t\t\t\t\n')}`],
    before = ['', 'for ', 'timeout ', 'git checkout -- ', "git checkout -- '", 'git stash push ', 'bash -c "', "bash -c '", 'npm i ', 'sed -i ', 'perl -pi -e ', 'rm ', 'cp ', 'tee ', '> ', "python3 - <<'E'\n", "python3 - <<'E'\nopen(p, 'w')\n", "python3 - <<'E'\ndef f(p):\n  open(p, 'w')\n", "node -e '"], slow = [];
  /* processor time, so it says the same on a busy computer */
  const once = f => { const from = process.cpuUsage(); f(); const { user, system } = process.cpuUsage(from); return Math.round((user + system) / 1000); };
  /* tidying the memory counts too, now and then: what is really slow is slow each time */
  const time = (what, f) => { let ms = once(f); for (let i = 0; ms > 200 && i < 2; i++) ms = Math.min(ms, once(f)); if (ms > 200) slow.push(`${what}: ${ms} ms`); };
  /* each reader with the beginnings that lead into it */
  for (const b of before) for (const t of long) for (const f of [...(/^(git|bash|timeout|npm|$)/.test(b) ? [takesBack] : []), ...(b === 'npm i ' ? [installs] : []), ...(/^(git|npm|for|timeout)/.test(b) ? [] : [writes])]) time(`${f.name} ${JSON.stringify(b + t.slice(0, 20))}`, () => f(b + t, os.tmpdir(), f === writes ? new Map([['edit.py', many('open(p, "w")\n')]]) : undefined)); for (const t of long) time(`sameNumber ${JSON.stringify(t.slice(0, 20))}`, () => sameNumber(`0001_${t}`, `0001_${t}b`));
  assert.deepEqual(slow, []);
});

/* The order in which Claude Code 2.1.358 really tells it when an agent ends its turn while its own command still runs: first who is alive, then the notice "completed", then who will be woken. */
async function waiting(who = 'backend-engineer', command = 'npm run prove', words = 'It runs.') {
  const t = await team(), over = [], sys = (subtype, more) => t.r.handle(t.l, { type: 'system', subtype, ...more }), A = { task_id: 'ak' }, B = { task_id: 'b1', task_type: 'local_bash', parent_task_id: 'ak' }, alive = (tasks, soon) => sys('background_tasks_changed', { tasks, ...(soon ? { waiting_task_ids: soon } : {}) });
  t.r.over = (c, why) => over.push(why); t.r.pictures.stop = () => {}; const end = () => t.r.handle(t.l, { type: 'result', subtype: 'success' }), turn = () => sys('init', { session_id: 's' });
  alive([A]); t.go('a', who, 'Orders: server'); await t.edit('a', 'one.js');
  t.r.handle(t.l, { type: 'assistant', parent_tool_use_id: 'a', message: { content: [{ type: 'tool_use', id: 'in1', name: 'Bash', input: { command, run_in_background: true } }] } });
  alive([A, B]); sys('task_started', { ...B, tool_use_id: 'in1', owned_by_subagent: true }); end();
  const notice = (summary, status = 'completed') => sys('task_notification', { task_id: 'ak', tool_use_id: 'a', status, summary }); notice(words); alive([B], ['ak']);
  return { ...t, over: over, item: t.l.items.find(i => i.id === 'a'), sys, alive, notice, end, turn, A, B, state: () => t.r.status(t.chat.id), wakes() { alive([], ['ak']); alive([A]); sys('task_started', { task_id: 'ak', tool_use_id: 'a' }); } };
}

test('an agent that waits for its own command is not finished: its files are held and the chat goes on until it has reported', async () => {
  const t = await waiting(); t.turn(); t.end();
  assert.deepEqual([t.item.status, t.item.now, t.state(), t.over], ['running', 'Waits for its own command', 'working', []]);
  t.go('b', 'frontend-engineer', 'Orders: screens'); assert.match(await t.edit('b', 'one.js'), /is at work/); t.r.close(t.chat.id);
  const u = await waiting(); u.wakes(); assert.deepEqual([u.item.status, u.item.now], ['running', undefined]); u.notice('READY.'); u.alive([]);
  assert.deepEqual([u.item.status, u.item.result, u.over], ['done', 'It runs.\n\nREADY.', []], 'both are its report'); u.turn(); u.end(); assert.deepEqual([u.state(), u.over], ['idle', ['']]); u.r.close(u.chat.id);
  /* a notice without a new beginning ends it too */
  const v = await waiting(); v.alive([]); v.notice('stopped', 'failed'); assert.equal(v.item.status, 'failed'); v.r.close(v.chat.id);
});

test('who has reported does not wait: a server that is left running, a look with its verdict, a report handed over', async () => {
  for (const [who, command, words] of [['backend-engineer', 'cd x && PORT=4781 node index.js', 'Built.'], ['backend-engineer', 'npm run dev', 'Built.'], ['security-reviewer', 'npm run prove', 'I read it.\n**CHANGES NEEDED** (1 to 3)'], ['qa-engineer', 'npm test', 'PASS\nTESTED: yes']]) { const t = await waiting(who, command, words); assert.equal(t.item.status, 'done', `${who} ${command}`); t.turn(); t.end(); assert.equal(t.state(), 'idle'); t.r.close(t.chat.id); }
  /* woken all the same, it is at work again, and what it said stays */
  const t = await waiting('security-reviewer', 'npm run prove', 'CHANGES NEEDED: one'); t.turn(); t.end(); assert.equal(t.state(), 'idle'); t.wakes(); assert.deepEqual([t.item.status, t.state()], ['running', 'working']); t.notice('Nothing new.'); assert.match(t.item.result, /^CHANGES NEEDED: one\n\nNothing new\.$/); t.r.close(t.chat.id);
  for (const c of ['npm run dev', 'npx vite --port 4000', 'node server/index.js', 'tail -f x']) assert.ok(serves(c), c); for (const c of ['npm run prove > p.txt', 'vite build', 'npx vitest run', 'npm test', 'node scripts/load-data.ts --keep']) assert.ok(!serves(c), c);
});

test('nobody waits for ever: a command that woke nobody, one without an end, a message, a stop', async () => {
  const t = await waiting(); t.turn(); t.end(); t.r.overdue(t.l); t.r.limits = { ...t.r.limits, wake: -1 }; t.r.overdue(t.l); assert.equal(t.item.status, 'running', 'its command is alive');
  t.alive([], ['ak']); t.r.overdue(t.l); assert.equal(t.item.status, 'running', 'it will be woken'); t.alive([]); t.r.overdue(t.l); assert.deepEqual([t.item.status, t.item.result, t.state(), t.over], ['done', 'It runs.', 'idle', ['']]); t.r.close(t.chat.id);
  const u = await waiting(); u.turn(); u.r.limits = { ...u.r.limits, wait: -1 }; u.r.overdue(u.l); assert.equal(u.item.status, 'done'); assert.match(u.l.items.at(-1).text, /has waited .* minutes for a command of its own/); assert.deepEqual([u.state(), u.over], ['working', []], 'the manager still speaks'); u.r.close(u.chat.id);
  const v = await waiting(); v.wake('m', 'a'); assert.deepEqual([v.item.status, v.l.items.at(-1).status, v.l.items.at(-1).who], ['done', 'running', 'backend-engineer']); v.r.close(v.chat.id);
  const w = await waiting(); w.go('q', 'qa-engineer', 'Tests'); assert.deepEqual([w.item.status, w.l.items.at(-1).early], ['done', undefined], 'who sends QA takes the work for ready'); w.r.close(w.chat.id);
  const x = await waiting(); await x.r.stop(x.chat.id); assert.deepEqual([x.item.status, x.state()], ['failed', 'idle']); x.r.limits = { ...x.r.limits, wait: -1 }; x.r.overdue(x.l); assert.equal(x.item.status, 'failed', 'a stop stays a stop');
});

test('read again after a restart, an agent that was waiting is only done when its command had ended', async () => {
  const note = (summary, result) => ({ type: 'user', uuid: summary, message: { content: `<task-notification>\n<task-id>ak</task-id>\n<tool-use-id>a</tool-use-id>\n<status>completed</status>\n<summary>Agent "x" ${summary}</summary>\n<result>${result}</result>\n</task-notification>` } });
  const start = [{ type: 'assistant', uuid: '1', message: { content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'backend-engineer', description: 'x', run_in_background: true } }] } }, { type: 'user', uuid: '2', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'Async agent launched successfully.\nagentId: ak' }] } }], W = 'is waiting on its own background work';
  const own = more => [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'in1', name: 'Bash', input: { command: 'npm run prove', run_in_background: true } }] } }, ...more, { type: 'assistant', message: { content: [{ type: 'text', text: 'It runs.' }] } }], ended = own([{ type: 'user', message: { content: '<task-notification>\n<tool-use-id>in1</tool-use-id>\n</task-notification>' } }]);
  assert.ok(unended(own([]))); assert.ok(!unended(ended));
  const read = async (saved, helper) => { const dir = temp(), r = new Runner(new Store(path.join(dir, 'data')), () => {}, { readSession: async () => saved, readHelper: async () => helper }); return (await r.told('s')).find(i => i.who); };
  assert.equal((await read([...start, note(W, 'It runs.')], own([]))).status, 'failed'); assert.equal((await read([...start, note(W, 'It runs.')], ended)).status, 'done');
  const both = await read([...start, note(W, 'It runs.'), note('finished', 'READY.')], own([])); assert.deepEqual([both.status, both.result], ['done', 'It runs.\n\nREADY.']);
  assert.equal((await read([...start, note(W, 'APPROVED')], own([]))).status, 'done', 'its verdict was given'); assert.ok(toItems([...start, note(W, 'x')]).every(i => !i.waits));
});

test('a patch that is put into the files is a change of them', () => {
  for (const [c, at] of [['git apply x.patch', '/p'], ['cd web && git apply --3way x', '/p/web'], ['git -C sub am < x', '/p/sub'], ['patch -p1 < x', '/p'], ['git apply --check x', ''], ['git apply --stat x', ''], ['patch --dry-run < x', ''], ['git diff', ''], ['echo git apply x', '']]) assert.deepEqual(patches(c, path.resolve('/p')), at ? [path.resolve(at)] : [], c);
});
test('a long check of the whole is not started again by a builder, and a part of it always may', async () => {
  for (const [c, whole] of [['npm test', 'npm test'], ['cd web && npm run prove', 'npm prove'], ['PORT=1 npx vitest run --project server --reporter=dot', 'npx vitest --project server'], ['node --test', 'node --test'], ['npm test > out.txt 2>&1', 'npm test'], ['npx playwright test', 'npx playwright test'], ['npx playwright install', ''], ['npx vitest run tests/a.test.ts', ''], ['npm test -- tests/a.test.ts', ''], ['npx vitest run -t "one"', ''], ['node --test test/a.test.js', ''], ['npm run build', ''], ['npm run dev', ''], ['npm install', ''], ['echo npm test', '']]) assert.equal(wholeCheck(c), whole, c);
  const t = await team(); t.r.limits.whole = -1; t.go('q', 'qa-engineer', 'x'); assert.equal(await t.run('q', 'true; npm test'), ''); t.go('a', 'backend-engineer', 'y');
  assert.match(await t.run('a', 'npm test'), /takes long.*Run only the tests of what you changed/); assert.equal(await t.run('a', 'npm test'), '', 'the second try goes through'); assert.equal(await t.run('a', 'npm run lint'), ''); assert.equal(await t.run('q', 'npm test'), '', 'who tests may');
  t.go('b', 'frontend-engineer', 'z'); t.r.limits.whole = 60000; assert.equal(await t.run('b', 'npm run check'), ''); assert.equal(await t.run('b', 'npm run check'), '', 'a quick one holds nobody up'); for (const x of 'qab') t.over(x); t.r.close(t.chat.id);
});
test('a setting in front of a command does not hide it, also when its value is a path', () => {
  for (const c of ['npm test', 'A=1 npm test', 'LOG=/tmp/x/y.log npm test', 'LOG=/tmp/x; npm test', 'A=/a/b B=/c/d npm test']) assert.equal(wholeCheck(c), 'npm test', c);
});
test('an agent waits at most four minutes in one step, and a command that works may take its time', async () => {
  const loop = 'until grep -q "^prove [0-9]" /tmp/x/b.output; do sleep 15; done; tail -20 /tmp/x/b.output', long = [['sleep 590; uptime'], ['cd /p; sleep 420; grep -n "a" b.ts | head'], ['sleep 5m'], ['sleep 340; node a.mjs'], [loop, 600000], ['f=/tmp/l; for i in $(seq 1 118); do grep -q "^exit" $f && break; sleep 5; done; cat $f', 600000], ['until [ -s /tmp/a ]; do sleep 2; done', 300000]];
  const fine = [['sleep 240; cat out.txt'], ['sleep 3; npm test', 600000], [loop, 240000], [loop], ['until curl -sf localhost:4630; do sleep 1; done; node setup.mjs', 600000], ['npm test', 600000], ['echo sleep 900'], ['grep -rn "sleep 900" server', 600000], ['node -e "setTimeout(() => {}, 9e5)"', 600000], ['for f in a b; do node $f; sleep 1; done', 600000]];
  for (const [c, t] of long) assert.ok(waitsLong(c, t), c); for (const [c, t] of fine) assert.equal(waitsLong(c, t), false, c);
  const t = await team(); t.go('a', 'backend-engineer', 'x'); assert.match(await t.run('a', 'sleep 590'), /at most 240 seconds at a time/); assert.match(await t.run('a', 'sleep 590'), /240 seconds/, 'each time'); assert.equal(await t.run('a', 'sleep 240'), ''); assert.deepEqual(t.r.mayRun(t.l, { tool_name: 'Bash', tool_use_id: 'bg', agent_id: 'a', tool_input: { command: 'sleep 9000', run_in_background: true } }, t.app), {}, 'beside the talk it holds up nobody'); t.over('a'); t.r.close(t.chat.id);
});
test('the manager does not wait with a command while its agents work', async () => {
  const t = await team(); assert.equal(await t.run('', 'sleep 5'), '', 'nobody is at work'); t.go('a', 'backend-engineer', 'x');
  for (const c of ['sleep 5', 'sleep 5 && echo ok', 'sleep 60; true', 'sleep 2m; sleep 3']) { assert.ok(onlyWaits(c), c); assert.match(await t.run('', c), /End your turn now: you are told when they finish/, c); assert.equal(await t.run('a', c), '', 'an agent may wait for its server'); }
  for (const c of ['sleep 5 && cat out.txt', 'echo x > a.txt', 'echo $(npm test)', 'true && npm test', 'echo `cat out.txt`', 'cd "$X" && npm test; true', 'date', 'sleep 1; curl localhost:3000', 'npm test', 'sleep 1; echo x > a.txt']) assert.equal(onlyWaits(c), false, c);
  for (const c of ['true', ':', 'echo "No-op"', 'echo waiting; true', '# No-op', '', ' ', 'printf ok', 'wait', 'echo sleep 5']) { assert.ok(onlyWaits(c), c); assert.match(await t.run('', c), /End your turn now/, c); assert.equal(await t.run('a', c), '', c); }
  /* said once, then its turn ends by itself, until somebody else is at work */
  const ask = () => t.r.mayRun(t.l, { tool_name: 'Bash', tool_use_id: 'z', tool_input: { command: 'true' } }, t.app); assert.equal(ask().continue, false); t.go('b', 'qa-engineer', 'x'); assert.equal(ask().continue, undefined); assert.equal(ask().continue, false); t.over('b');
  t.over('a'); for (const c of ['sleep 5', 'true']) assert.equal(await t.run('', c), ''); t.r.close(t.chat.id);
});

test('a repair begins while a test still runs: it reads and prepares, and its first change waits for the end of the test', async () => {
  const soon = p => Promise.race([p.then(no => no || 'done'), new Promise(r => setTimeout(r, 450, 'waits'))]), begin = async (looks = [['r', 'reviewer', 'CHANGES NEEDED'], ['q', 'qa-engineer']]) => { const t = await team(); t.go('f', 'frontend-engineer', 'Build'); t.over('f'); for (const [id, who] of looks) t.go(id, who, 'x'); for (const [id, , said] of looks) if (said) t.report(id, said); return t; };
  let t = await begin(); t.go('g', 'frontend-engineer', 'Repair'); t.go('h', 'backend-engineer', 'Repair');
  const out = path.join(temp(), 'try.js'); assert.equal(await soon(t.edit('g', out)), 'done', 'outside the project it may try things'); assert.equal(await soon(t.run('g', 'npm test')), 'done'); assert.equal(await soon(t.run('g', `cat src/a.js > ${slash(out)}`)), 'done');
  const all = [t.edit('g', 'src/a.js'), t.edit('h', 'src/b.js', 'Write'), t.run('h', "sed -i '' s/a/b/ src/c.js"), t.run('g', 'npm install x')]; for (const p of all) assert.equal(await soon(p), 'waits'); assert.ok(!fs.existsSync(path.join(t.app, 'src/a.js'))); assert.match(t.l.items.find(i => i.id === 'g').now, /waits until the test has ended/);
  /* the end of the test lets all of them go on. Two who waited for one file do not write over each other */
  const two = ['g', 'h'].map(id => t.begin(id, '', { file_path: 'src/e.js' }, 'Edit').then(x => x.no)); assert.equal(await soon(two[1]), 'waits'); t.report('q', 'PASS\nTESTED: yes'); assert.deepEqual(await Promise.all(all), ['', '', '', '']); const said = await Promise.all(two); assert.equal(said.filter(Boolean).length, 1, 'also when neither has written yet'); assert.match(said.join(''), /is at work and has written/); assert.equal(await t.edit('g', 'src/d.js'), ''); assert.match(await t.edit('h', 'src/d.js'), /is at work and has written/); t.r.close(t.chat.id);
  /* nobody waits for who only reads, without a finding, or for a test that began while somebody built */
  for (const looks of [[['q', 'qa-engineer', 'FAIL'], ['r', 'reviewer']], [['r', 'reviewer', 'APPROVED'], ['q', 'qa-engineer']], [['r', 'reviewer'], ['q', 'qa-engineer']]]) { t = await begin(looks); t.go('g', 'frontend-engineer', 'x'); assert.equal(await soon(t.edit('g', 'src/a.js')), 'done', JSON.stringify(looks)); t.r.close(t.chat.id); }
  t = await begin([['r', 'reviewer', 'CHANGES NEEDED']]); t.go('g', 'frontend-engineer', 'x'); t.go('q', 'qa-engineer', 'x'); assert.equal(await soon(t.edit('g', 'src/a.js')), 'done'); t.r.close(t.chat.id);
  /* one of two testers, a builder that was woken, a test that was cut off */
  t = await begin([['s', 'qa-engineer', 'FAIL'], ['q', 'qa-engineer']]); t.wake('w', 'f'); let p = t.edit('f', 'src/a.js'); assert.equal(await soon(p), 'waits'); t.over('q', 'failed'); assert.equal(await p, ''); t.r.close(t.chat.id);
  /* the review approved and named small things: who is woken for them waits too, a fresh builder has new work, and while no look has ended nobody repairs */
  t = await begin([['r', 'reviewer', 'APPROVED'], ['q', 'qa-engineer']]); t.wake('w', 'f'); p = t.edit('f', 'src/a.js'); assert.equal(await soon(p), 'waits'); t.report('q', 'PASS\nTESTED: yes'); assert.equal(await p, ''); t.r.close(t.chat.id);
  t = await begin([['r', 'reviewer'], ['q', 'qa-engineer']]); t.wake('w', 'f'); assert.equal(await soon(t.edit('f', 'src/a.js')), 'done'); t.r.close(t.chat.id);
  /* never for ever: after the limit it goes on, and a stop ends it */
  t = await begin(); t.r.limits.tested = 0.005; t.go('g', 'frontend-engineer', 'x'); assert.equal(await t.edit('g', 'src/a.js'), ''); t.r.close(t.chat.id);
  t = await begin(); t.go('g', 'frontend-engineer', 'x'); p = t.edit('g', 'src/a.js'); assert.equal(await soon(p), 'waits'); t.l.stopping = true; assert.match(await p, /stopped/); t.r.close(t.chat.id);
});

test('how a check of the whole really ended is read from the computer, and in doubt nothing is claimed', async () => {
  const bad = { error: 'Exit code 1\nboom' }, tap = n => ({ output: `# tests 9\n# pass ${9 - n}\n# fail ${n}\n# cancelled 0` });
  for (const [c, how, is] of [['npm test', {}, true], ['cd app && npm test 2>&1', {}, true], ['npm test', bad, false], ['npm run build && npm test', bad, false], ['npm test', { error: 'Command timed out' }, null], ['npm test', { error: 'Exit code 143' }, null], ['npm test', { error: 'Exit code 1\nlisten EPERM' }, null],
    ['npm test | grep fail', bad, null], ['npm test; echo done', {}, null], ['npm test || true', {}, null], ['npm test && git diff --quiet', bad, null], ['npm test & sleep 1', {}, null], ['npm test 2>&1 | tail -5', tap(0), true], ['npm test 2>&1 | tail -5', tap(2), false],
    ['npx vitest run | tail', { output: '      Tests  \x1b[31m2 failed\x1b[39m | 7 passed (9)' }, false], ['npx vitest run | tail', { output: '      Tests  7 passed (7)' }, true], ['npx jest | tail', { output: 'Tests:       1 skipped, 2 failed, 7 passed, 10 total' }, false], ['npx jest | tail', { output: 'Tests:       7 passed, 7 total' }, true], ['pytest | tail', { output: '==== 2 failed, 7 passed in 1.20s ====' }, false], ['pytest | tail', { output: '==== 7 passed in 1.20s ====' }, true]]) assert.equal(howItEnded(c, how), is, `${c} ${JSON.stringify(how)}`);
  const t = await team(); t.chat.work = { dir: t.app }; const go = async (command, event, more, tool) => { const { i } = await t.begin(undefined, command, tool); Object.assign(i, more); await t.end(i, event); return (t.chat.work.proof || []).map(p => [p.command, p.ok]); };
  assert.deepEqual(await go('npm test', 'PostToolUseFailure', { error: 'Exit code 1' }), [['npm test', false]]); assert.deepEqual(await go('npm test -- a.test.js'), [['npm test', false]], 'a part says nothing about the whole'); assert.deepEqual(await go('npm run check'), [['npm test', false], ['npm check', true]]);
  assert.deepEqual(await go('npm test', 'PostToolUse', {}, { run_in_background: true }), [['npm test', false], ['npm check', true]].reverse(), 'a failure stays until it is seen to pass'); assert.deepEqual(await go('npm run check; true'), [['npm test', false]], 'passed is no longer the last word'); await go('npm run check'); assert.deepEqual(await go('npm test'), [['npm check', true], ['npm test', true]]); assert.deepEqual(await go('npm test', 'PostToolUseFailure', { error: 'Exit code 1', cwd: '/elsewhere' }), [['npm check', true], ['npm test', false]], 'where it began counts'); fs.mkdirSync(path.join(t.app, 'web')); assert.deepEqual(await go(`cd ${slash(temp())} && npm test`), [['npm check', true], ['npm test', false]], 'somewhere else it proves nothing'); assert.deepEqual(await go('cd "$SOMEWHERE" && npm test'), [['npm check', true], ['npm test', false]]); assert.deepEqual(await go('cd web && npm test'), [['npm check', true], ['npm test', false], ['cd web && npm test', true]]);
  const from = Date.now(); howItEnded('pytest | tail', { output: `=${' 1 passed'.repeat(3000)}\n`.repeat(3) }); howItEnded('pytest | tail', { output: '='.repeat(20000) }); assert.ok(Date.now() - from < 300, 'no output takes long'); t.r.close(t.chat.id);
});
test('a file of tests that could not even begin is no pass', () => {
  const sum = { vitest: (files, errors = '') => ` Test Files  ${files}\n      Tests  10 passed (10)\n${errors}   Start at  10:00:00\n   Duration  1.2s`, jest: suites => `Test Suites: ${suites}\nTests:       10 passed, 10 total\nSnapshots:   0 total`, node: gone => `\u2139 tests 9\n\u2139 pass 8\n\u2139 fail 0\n\u2139 cancelled ${gone}\n\u2139 skipped 0` };
  for (const [c, output, is] of [['npx vitest run', sum.vitest('1 failed | 3 passed (4)'), false], ['npx vitest run', sum.vitest('4 passed (4)'), true], ['npx vitest run', sum.vitest('4 passed (4)', '     Errors  1 error\n'), false], ['npx jest', sum.jest('1 failed, 3 passed, 4 total'), false], ['npx jest', sum.jest('4 passed, 4 total'), true], ['pytest', '==== 10 passed, 1 error in 1.20s ====', false], ['pytest', '==== 2 errors in 0.31s ====', false], ['npm test', sum.node(1), false], ['npm test', sum.node(0), true]]) assert.equal(howItEnded(`${c} 2>&1 | tail -12`, { output }), is, output);
});
test('a failed check says in which folder it ran, so that the team can repeat exactly that', async () => {
  const t = await team(); t.chat.work = { dir: t.app }; fs.mkdirSync(path.join(t.app, 'apps/api'), { recursive: true }); const go = async (command, event, more) => { const { i } = await t.begin(undefined, command); Object.assign(i, more); await t.end(i, event); };
  await go('cd apps/api && npm test', 'PostToolUseFailure', { error: 'Exit code 1' }); await go('npm test'); assert.deepEqual(t.chat.work.proof.map(p => [p.command, p.ok]), [['cd apps/api && npm test', false], ['npm test', true]]);
  await go(t.chat.work.proof[0].command); assert.ok(t.chat.work.proof.every(p => p.ok), 'exactly that again clears it'); t.r.close(t.chat.id);
});
