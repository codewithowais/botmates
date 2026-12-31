/* Several agents side by side in one folder: who may write what, what a command of one does to the work of the others, and who counts as a builder. The model is played, the files are real. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { drive, installs, sameNumber, takesBack, writes } from '../server/beside.js';
import { builds, progress, stageOf } from '../server/progress.js';
import { kindOf, rolesRules } from '../server/standards.js';
import { ROLES } from '../server/library.js';

const FOLDS = process.platform !== 'linux', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
process.env.BOTMATES_COPIES = path.join(temp(), 'copies');
const until = async f => { for (let i = 0; i < 1600; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out'); };
/* A team at work. go: an agent begins; over: it ends; edit, run: what it does, first asked of the hooks and then really done. They give back the refusal, or what was said beside it in brackets. */
async function team() {
  const dir = temp(), store = new Store(path.join(dir, 'data')), app = path.join(dir, 'app'); fs.mkdirSync(app); const project = store.addProject(app); let hooks;
  const r = new Runner(store, () => {}, { query: ({ prompt, options }) => { hooks = options.hooks; return Object.assign((async function* () { for await (const m of prompt) { void m; yield { type: 'system', subtype: 'init', session_id: 's' }; } })(), { interrupt: async () => {}, setPermissionMode: async () => {}, close() {} }); } });
  const chat = store.newChat(project.id, null); await r.send(chat, 'go'); await until(() => chat.sessionId); const l = r.live.get(chat.id); let n = 0;
  const fire = async (event, i) => { let said = ''; for (const m of hooks[event]) if (!m.matcher || new RegExp(`^(${m.matcher})$`).test(i.tool_name)) for (const f of m.hooks) { const o = (await f({ hook_event_name: event, cwd: app, ...i })).hookSpecificOutput; if (o?.permissionDecision === 'deny') return o.permissionDecisionReason; if (o?.additionalContext) said += `[${o.additionalContext}]`; } return said; };
  const write = (f, text) => { fs.mkdirSync(path.dirname(path.resolve(app, f)), { recursive: true }); fs.writeFileSync(path.resolve(app, f), text); };
  return { app, r, l, chat, write, read: f => fs.readFileSync(path.join(app, f), 'utf8'),
    go(id, who, job) { r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: who, description: job, run_in_background: true } }] } }); r.handle(l, { type: 'system', subtype: 'task_started', task_id: `${id}k`, tool_use_id: id }); },
    wake(id, of) { r.handle(l, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'SendMessage', input: { to: `${of}k`, message: 'more' } }] } }); r.handle(l, { type: 'system', subtype: 'task_started', task_id: `${of}k`, tool_use_id: id }); },
    over(id, status = 'completed', agent = id) { r.handle(l, { type: 'system', subtype: 'task_notification', task_id: `${agent}k`, tool_use_id: id, status, summary: 'x' }); },
    async edit(id, f, tool = 'Edit') { const i = { agent_id: id && `${id}k`, tool_name: tool, tool_use_id: `e${++n}`, tool_input: { [tool === 'NotebookEdit' ? 'notebook_path' : 'file_path']: f, x: n } }, no = await fire('PreToolUse', i); if (!no || no[0] === '[') { write(f, `${id} ${n}`); await fire('PostToolUse', i); } return no; },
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
  const bad = await t.begin('c', 'make'); t.write('src/stock.js', 'broken by make'); assert.match(await t.end(bad.i, 'PostToolUseFailure'), /src\/stock\.js/); assert.match(await t.run(undefined, 'make', () => t.write('src/stock.js', 'again, by make')), /look at them when the reports are there/);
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

test('Windows: Git Bash and PowerShell each write a path in their own way', async () => {
  for (const [a, b] of [['/c/Users/x', 'c:/Users/x'], ['/D', 'D:/'], ['/code/x', '/code/x'], ['src/c/x', 'src/c/x'], ['C:/x', 'C:/x']]) assert.equal(drive(a, true), b); assert.equal(drive('/c/Users/x', false), '/c/Users/x', 'elsewhere it is a folder like any other');
  const t = await team(); t.go('a', 'backend-engineer', '[Orders] server'); t.go('b', 'tech-writer', 'Manual'); t.write('docs/a.md', ''); await t.edit('b', 'docs/a.md');
  assert.match((await t.begin('a', 'git checkout -- .\\docs\\a.md', {}, 'PowerShell')).no, /tech-writer/); assert.equal((await t.begin('a', 'git checkout -- .\\src\\a.js', {}, 'PowerShell')).no, '');
  if (process.platform === 'win32') assert.match(await t.run('a', `cd / && cd ${t.app.replace(/^(\w):/, (m, d) => `/${d.toLowerCase()}`).replaceAll('\\', '/')} && git stash`), /tech-writer/);
  t.r.close(t.chat.id);
});

test('a file that a command wrote belongs to its agent, like one that a file tool wrote', async () => {
  const PY = "python3 - <<'EOF'\np = 'src/app.js'; s = open(p).read()\nopen(p, 'w').write(s.replace('a', 'b'))\nEOF", t = await team(); t.go('a', 'frontend-engineer', '[Orders] screens');
  /* it was alone when it wrote the first one */
  assert.equal(await t.run('a', "mkdir -p src && cat > src/orders.js <<'EOF'\nexport const a = 1;\nEOF", () => t.write('src/orders.js', '1')), ''); t.go('b', 'frontend-engineer', '[Stock] screens');
  t.write('src/app.js', 'a'); t.write('src/read.js', 'a'); t.write('src/same.js', 'a'); assert.equal(await t.run('a', PY, () => t.write('src/app.js', 'bb')), ''); assert.equal(await t.run('a', 'cat src/read.js; echo x > src/same.js'), '', 'nothing changed, so nothing is held');
  for (const f of ['src/orders.js', 'src/app.js']) assert.match(await t.edit('b', f), /frontend-engineer \(Orders\) is at work and has written this file/, f); assert.equal(await t.edit('b', 'src/read.js'), ''); assert.equal(await t.edit('b', 'src/same.js'), '');
  /* what plainly writes there is refused before it is done, in the same words */
  for (const c of ['echo x > src/app.js', 'echo x >> ./src/app.js', "cat > src/app.js <<'E'\nx\nE", "cat <<'E' >src/app.js\nx\nE", 'npm test | tee -a src/app.js', "sed -i '' 's/a/b/' src/app.js", "sed -i 's/a/b/; s/c/d/' src/new.js src/app.js", "sed -i.bak -e 's/a/b/' src/app.js", "sed -i '' s/a/b/ src/*.js", "perl -pi -e 's/a/b/' src/app.js", 'cp /elsewhere/x.js src/app.js', 'cp /elsewhere/app.js src/', 'mv src/app.js src/main.js', 'mv x.js src/app.js', 'rm src/app.js', 'rm -rf src', `cd /elsewhere; cd ${t.app}/src && echo x > app.js`, PY, "python3 -c \"open('src/app.js','w').write('x')\"", "python3 - <<'E'\ndef sub(f, a, b):\n    s = open(f).read()\n    open(f, 'w').write(s.replace(a, b))\nt = 'src/app.js'\nsub(t, 'a', 'b')\nE", "python3 - <<'E'\nfrom pathlib import Path\np = Path('src/app.js')\np.write_text(p.read_text())\nE", "node --input-type=module -e \"import fs from 'node:fs'; fs.writeFileSync('src/app.js', 'x')\""])
    assert.match(await t.run('b', c), /\(Orders\) is at work and has written src\/app\.js|\(Orders\) is at work and has written src\/orders\.js, .*Nothing of this command was done/, c);
  assert.match(await t.run('b', 'echo x > src/app.js'), /Nothing of this command was done\.$/); assert.match(await t.run(undefined, 'echo x > src/app.js'), /Send frontend-engineer \(Orders\)/, 'the manager too');
  /* in doubt it goes through */
  for (const c of ['cat src/app.js', 'node --test > /dev/null 2>&1', 'grep -n a src/app.js > /tmp/x', 'cat < src/app.js', 'echo "x > src/app.js"', "sed -n '1,5p' src/app.js", "sed 's/a/b/' src/app.js", 'cp src/app.js /tmp/old.js', 'cp src/app.js src/copy.js', 'D=$(mktemp -d); cp -R src $D; cd $D && echo x > src/app.js', '(cd "$(mktemp -d)" && echo x > src/app.js)', `cd ${os.tmpdir()} && echo x > src/app.js`, 'echo x > "$F"', "cat > src/mine.js <<'E'\nimport './app.js'; // echo x > src/app.js\nE", "python3 - <<'E'\ns = open('src/app.js').read(); open('src/mine.js', 'w').write(s)\nE", "python3 - <<'E'\nimport os; os.chdir('/tmp/x'); open('src/app.js', 'w').write('')\nE", "python3 - <<'E'\np = 'src/app.js'\np = make(p)\nopen(p, 'w').write('')\nE", "for f in src/*.js; do sed -i '' s/a/b/ $f; done", 'git diff src/app.js', 'npx prettier --write .']) assert.equal(await t.run('b', c), '', c);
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
  assert.equal(await t.run('b', "cat > $TMPDIR/edit.py <<'E'\ndef sub(f, a, b):\n    s = open(f).read()\n    open(f, 'w').write(s.replace(a, b))\nE\ncat > $TMPDIR/go.py <<'E'\nfrom edit import sub\nsub('src/four.js', 'a', 'b')\nE"), ''); await t.run('b', 'cd $TMPDIR && ls'); t.write('src/four.js', 'a');
  assert.equal(await t.run('b', 'python3 "$TMPDIR/go.py"', () => t.write('src/four.js', 'bb')), ''); assert.match(await t.edit('a', 'src/four.js'), /\(Stock\)/); assert.equal(await t.run('a', 'python3 "$TMPDIR/go.py"'), '', 'what one of them put there says nothing about another');
  /* a script changes a file of another one: both hear of it, also when that one ran its tests meanwhile */
  a = await t.begin('a', script('src/four.js')); b = await t.begin('b', 'npm test'); t.write('src/four.js', 'ccc'); await t.end(b.i); assert.match(await t.end(a.i), /src\/four\.js \(backend-engineer \(Stock\)\)/); assert.match(await t.run('b', 'ls'), /a command of backend-engineer \(Orders\) has changed files that you wrote: src\/four\.js/);
  await t.run('a', 'echo x > db/0007_orders.sql', () => t.write('db/0007_orders.sql', 'x')); assert.match(await t.run('b', 'echo x > db/0007_stock.sql'), /has written 0007_orders\.sql meanwhile.*Nothing of this command was done/); assert.equal(await t.run('b', 'echo x > db/0008_stock.sql'), ''); t.r.close(t.chat.id);
  /* odd text neither throws nor takes long */
  const from = Date.now(); for (const c of ['', '>', '> ', '<<', 'cat <<E', 'sed -i', 'sed -i ""', 'cp a', 'mv', 'python3 -c', 'node -e', "python3 - <<'E'\n" + "open(f, 'w') sub('a', ".repeat(5000) + '\nE', "python3 - <<'E'\n" + 'a/b.c('.repeat(20000) + "open(x, 'w')\nE"]) writes(c, t.app); assert.ok(Date.now() - from < 2000, `${Date.now() - from} ms`);
});

test('no text keeps BotMates waiting: long and odd commands are read in a moment', () => {
  const many = s => s.repeat(Math.ceil(2e5 / s.length)).slice(0, 2e5), long = [...['QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODk', 'p ', 'env ', 'A=1 ', 'for p in ', '"', "'", '"a" ', "'a' ", '`', '\\', '\\"', '(', ')', '()', '$(', '$( ', '[', '[a]', ']', '{ ', ' ', '\t', '\n', ';', '&', '|', '<', '> ', '<<A ', '<<A\n', '*', 'a*', '**/', '?', 'a.', './', '../', 'a/', '#', '1', ',', '-', '- ', '-k ', ':(top)', 'cd a;', 'cd aaaa\n', 'git stash;', 'open(', "open(p, 'w') ", "open(p, 'w')\n", 'def f(', 'def f(p)\n', 'f = ', "f = 'a' ", "p = 'a'\n", "f('a.js', ", 'f(p, \n', 'Path(', 'x=(', 'x=>', 'a.b(', 'é', 'a1_', 'from edit import sub\n'].map(many), Array.from({ length: 2e4 }, (_, i) => `<<E${i}`).join(' ') + '\nx', Array.from({ length: 1e4 }, (_, i) => `open(v${i}, 'w')`).join('\n'), `<<E\n${many('\t')}`, `<<E\n${many('\t\t\t\t\t\t\t\t\n')}`],
    before = ['', 'for ', 'timeout ', 'git checkout -- ', "git checkout -- '", 'git stash push ', 'bash -c "', "bash -c '", 'npm i ', 'sed -i ', 'perl -pi -e ', 'rm ', 'cp ', 'tee ', '> ', "python3 - <<'E'\n", "python3 - <<'E'\nopen(p, 'w')\n", "python3 - <<'E'\ndef f(p):\n  open(p, 'w')\n", "node -e '"], slow = [];
  /* processor time, so it says the same on a busy computer */
  const time = (what, f) => { const from = process.cpuUsage(); f(); const { user, system } = process.cpuUsage(from), ms = Math.round((user + system) / 1000); if (ms > 200) slow.push(`${what}: ${ms} ms`); };
  /* each reader with the beginnings that lead into it */
  for (const b of before) for (const t of long) for (const f of [...(/^(git|bash|timeout|npm|$)/.test(b) ? [takesBack] : []), ...(b === 'npm i ' ? [installs] : []), ...(/^(git|npm|for|timeout)/.test(b) ? [] : [writes])]) time(`${f.name} ${JSON.stringify(b + t.slice(0, 20))}`, () => f(b + t, os.tmpdir(), f === writes ? new Map([['edit.py', many('open(p, "w")\n')]]) : undefined)); for (const t of long) time(`sameNumber ${JSON.stringify(t.slice(0, 20))}`, () => sameNumber(`0001_${t}`, `0001_${t}b`));
  assert.deepEqual(slow, []);
});
