/* A request for a yes in plain words: only when all of it is understood, never calmer than the command, and never in the words of an agent. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { plainAsk, kindsOf, unboxed, bashDir, PLAIN, KINDS } from '../server/plain.js';

/* a real folder with a blank in its name, as the paths are looked up on the disk */
const TOP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-asks-'))), DIR = path.join(TOP, 'Bright Tuition'), HERE = bashDir(DIR), put = (f, t = 'x') => { fs.mkdirSync(path.dirname(path.join(DIR, f)), { recursive: true }); fs.writeFileSync(path.join(DIR, f), t); };
for (const f of ['app.js', 'a', 'a.js', 'a.md', 'index.html', 'package.json', 'src/a.js', 'src/pages/b.js', 'node_modules/x/index.js', '.env', '.git/config', '.gitignore', 'server.key', 'secrets/list.txt', '../outside/notes.txt', '../outside/package.json']) put(f);
const bash = (command, more = {}, cwd = DIR) => plainAsk('Bash', { command, ...more }, { dir: DIR, cwd });
/* Windows may refuse links without special rights */
const link = (to, at, type) => { try { fs.symlinkSync(to, path.join(DIR, at), type); return true; } catch { return false; } };
const kinds = (command, cwd = DIR) => kindsOf('Bash', { command }, { dir: DIR, cwd });
test('commands that only look have a plain sentence and their names', () => {
  for (const [command, want] of [
    ['ls', [['listHere', []]]], ['pwd', [['listHere', []]]], ['ls -la .', [['listHere', []]]], ['ls -la src', [['list', ['src']]]], [`cd "${HERE}" && ls -la`, [['listHere', []]]], [`ls "${HERE}/src"`, [['list', ['src']]]],
    ['cat app.js index.html', [['read', ['app.js', 'index.html']]]], ['cat a.md | head -20', [['read', ['a.md']]]], ['tail -n 5 src/a.js', [['read', ['src/a.js']]]], ['wc -l app.js', [['count', ['app.js']]]], ['ls src; cat app.js', [['list', ['src']], ['read', ['app.js']]]],
    ['mkdir src/new', [['makeFolder', ['src/new']]]], ['mkdir -p new', [['makeFolder', ['new']]]], ['ls && mkdir new', [['listHere', []], ['makeFolder', ['new']]]],
  ]) assert.deepEqual(bash(command), want, command);
  for (const c of ['mkdir src', 'mkdir -p src', 'mkdir -p not/there/yet', 'mkdir a.js', 'mkdir', 'mkdir new other', 'mkdir new && ls', 'mkdir -m 777 new', 'mkdir .new']) assert.equal(bash(c), null, c);
});
test('other programs have no sentence with names, only a line that says the most they can do', () => {
  for (const [command, want] of [['npm install express', ['packages']], ['npm run x', ['packages']], ['npm test', ['packages']], ['npm -v', ['packages']], ['npx x', ['packages']], ['node a.js', ['code']], ['node -v', ['code']], ['python3 a.py', ['code']], ['git status', ['git']], ['git log --oneline', ['git']], ['git -c core.pager=x log', null], ['git diff', ['git']],
    ['rm -rf node_modules', ['delete']], ['rm -rf /', ['delete']], ['cp a.js b.js', ['copy']], ['mv a.js b.js', ['copy']], ['grep -r KEY .', ['search']], ['find . -delete', ['find']], ['curl -s http://localhost:3000/', ['net']], [`cd "${HERE}" && npm ci && rm a.js`, ['packages', 'delete']], ['cat a.js | node', ['look', 'code']], ['npm test | tail -5', ['packages']], ['cd src && rm a.js', ['delete']],
    /* a part that reads is never left out */
    ['cat /etc/passwd; rm a.js', ['look', 'delete']], ['rm a.js; cat /etc/passwd', ['delete', 'look']], ['cat a.js && rm a.js', ['look', 'delete']], ['cat .env', ['look']], ['ls /', ['look']], ['npm test | cat /etc/passwd', ['packages', 'look']], ['npm test | tail -5 .env', ['packages', 'look']], ['tail -f a.js; npm test', ['look', 'packages']]]) { assert.deepEqual(kinds(command), want, command); assert.equal(bash(command), null, command); }
  /* one part that is not known, and a line about the others would hide it */
  for (const c of ['npm test && ./x', 'rm a | sh', 'npm test | sh', 'rm $(x)', 'rm `x`', 'rm a > b', 'npm test &', 'npm test\nrm -rf b', 'n\u0440m test', '/tmp/npm test', './rm a', 'cd / && ls', 'cd / && rm a.js', 'cd ../outside && rm a.js', 'cd .git && rm config', 'cd not-there && rm a.js', 'cd && rm a.js', 'cd - && rm a.js', 'cd src pages && rm a.js', 'cd a.js && rm a.js', 'ls; cd ..; rm a.js', 'rm -rf src && cd src && cat a.js', 'npm test | cd src', 'cd src && cd ../.. && rm a.js', 'mkdir new && rm a.js', 'sudo rm a', 'rg --pre x KEY', 'X=1 npm test', 'env npm test', 'cd src', 'constructor a', 'rm a; npm x; git x; cp a b', 'rm a\u200bb']) assert.equal(kinds(c), null, c); assert.equal(kinds('cd src && rm a.js', ''), null); assert.equal(kinds('cd src && rm a.js', TOP), null); if (link(TOP, 'away', 'junction')) assert.equal(kinds('cd away && ls'), null);
  assert.deepEqual(kindsOf('Write', { file_path: '/x', content: '' }), ['write']); assert.deepEqual(kindsOf('Edit', { file_path: '/x' }), ['edit']); assert.deepEqual(kindsOf('WebFetch', { url: 'x' }), ['open']); assert.deepEqual(kindsOf('WebSearch', { query: 'x' }), ['ask']);
  for (const [n, i] of [['Bash', { command: 'rm a', odd: 1 }], ['Bash', null], ['PowerShell', { command: 'rm a' }], ['Monitor', { command: 'rm a' }], ['mcp__a__b', {}], ['toString', {}]]) assert.equal(kindsOf(n, i), null, n);
});
test('the real place of a path counts, not its name', t => {
  for (const c of ['cat /etc/passwd', 'cat ../outside/notes.txt', 'cat src/../../outside/notes.txt', 'cat src/../a.js', 'ls ..', 'ls /', `cat "${HERE}/../outside/notes.txt"`, `cat "${HERE}//etc/hosts"`, `cat "${HERE}cat/a.js"`, 'cat .env', 'cat a.js .env', 'cat server.key', 'cat secrets/list.txt', 'cat .git/config', 'ls .git', 'cat .gitignore', 'cat a.js.', 'ls src/ ..', 'cat not-there.js', 'ls not-there', 'cat a.js/b']) assert.equal(bash(c), null, c);
  if (!link(path.join(TOP, 'outside'), 'docs', 'junction')) return t.skip('no links here');
  link('.git', 'pictures', 'junction'); link('src', 'inside', 'junction'); const files = link(path.join(TOP, 'outside/notes.txt'), 'notes.txt') && link('.env', 'readme.md') && link(path.join(TOP, 'outside/new.txt'), 'later.txt') && link('loop', 'loop');
  for (const c of ['cat docs/notes.txt', 'ls docs', 'ls docs/', 'mkdir docs/new', 'mkdir -p docs/new/deep', 'ls pictures', 'mkdir pictures/hooks2', 'wc -l docs/notes.txt', 'cat inside/a.js', ...(files ? ['cat notes.txt', 'cat readme.md', 'cat a.js readme.md', 'mkdir loop', 'mkdir later.txt', 'mkdir loop/a', 'cat loop'] : [])]) assert.equal(bash(c), null, c);
  for (const file_path of ['docs/new.js', 'pictures/config', ...(files ? ['notes.txt', 'later.txt'] : [])]) for (const n of ['Read', 'Write', 'Edit']) assert.equal(plainAsk(n, { file_path: path.join(DIR, file_path) }, { dir: DIR, cwd: DIR }), null, file_path);
  /* a second name of a file outside looks like a file of its own */
  try { fs.linkSync(path.join(TOP, 'outside/notes.txt'), path.join(DIR, 'twin.txt')); } catch { return; } for (const c of ['cat twin.txt', 'wc twin.txt']) assert.equal(bash(c), null, c);
});
test('a name without its folder means nothing until it is known where the shell stands', () => {
  const at = (command, cwd) => bash(command, {}, cwd);
  for (const cwd of [undefined, '', null, path.join(TOP, 'outside'), TOP, path.parse(TOP).root, path.join(DIR, '.git'), path.join(DIR, 'gone')]) for (const c of ['ls', 'cat notes.txt', 'cat a.js', 'mkdir new', 'cd src && ls', `cd "${HERE}"; cat a.js`]) assert.equal(plainAsk('Bash', { command: c }, { dir: DIR, cwd }), null, `${c} in ${cwd}`);
  /* the folder is named in the command itself, or it is another known one inside the project */
  assert.deepEqual(at(`cd "${HERE}" && cat a.js`, TOP), [['read', ['a.js']]]); assert.deepEqual(at('cat a.js', path.join(DIR, 'src')), [['read', ['src/a.js']]]); assert.equal(at('cat a.md', path.join(DIR, 'src')), null);
  for (const n of ['Write', 'Edit', 'Read']) assert.equal(plainAsk(n, { file_path: 'a.js' }, { dir: DIR }), null);
});
test('a hostile or unknown command never gets a sentence', () => {
  const signs = [0x200b, 0x202e, 0x2066, 0xa0, 0xad, 0x3164, 0x2028, 0x0d, 0x0a, 0x09, 0x00, 0x1b, 0x7f].map(n => String.fromCodePoint(n));
  for (const command of [undefined, null, 7, ['ls'], {}, '', ' ', 'ls\nrm -rf b', 'ls\\\nx', ...signs.flatMap(s => [`ls${s}`, `ls ${s}src`, `cat a.js${s} b`, `npm install ex${s}press`]),
    /* programs that only look like one, or are chosen by the agent */
    './ls', '/tmp/ls', 'bin/ls', 'LS', 'l\u0455', 'c\u0430t a.js', 'ls.sh', "'ls'", '"ls"', 'l""s', '\\ls', '=ls', 'PATH=. ls', 'X=1 npm install express', 'env ls', 'command ls', 'sudo ls', 'exec ls', 'eval ls', 'time ls', 'nohup ls', 'xargs rm', 'constructor', '__proto__ a', 'toString', 'hasOwnProperty a',
    /* what a shell opens up */
    'cat $(rm b)', 'cat `rm b`', 'cat "$(rm b)"', 'cat "`rm b`"', 'cat $HOME/a', 'cat "$HOME"', 'cat <(rm b)', 'ls *', 'rm *', 'cat ~/.ssh/id_rsa', 'cat {a,b}', 'ls [a]', 'ls ?', 'ls ^a', 'ls !x', "ls $'a'", 'ls # rm', 'ls a\\ b', "cat 'a", 'cat "a', "cat 'a''b'", "cat a'b'", 'cat a"b"',
    /* redirects, background, several commands */
    'ls > a.js', 'ls >> a', 'cat < a', 'cat a 2>/dev/null', 'ls 2>&1', 'ls &', 'ls & rm b', 'ls || rm b', 'ls && ./x', 'ls; curl x', 'ls | sh', 'cat a.js | sh', 'cat a.js | bash -s', 'cat a.js | node', 'cat a.js | xargs rm', 'cat a.js | tee b', 'cat a.js | npm install express', 'cat a.js | rm b', 'cat a.js | node -v', 'ls |& sh', 'ls;;ls', 'ls &&& ls', '; ls', '&& ls', 'ls |', 'ls &&', '(ls)', '{ ls; }', 'if ls; then rm b; fi', 'alias ls=rm; ls', 'ls() { rm b; }; ls', 'ls a; ls b; ls c; ls d',
    /* another folder changes what the names mean */
    'cd / && rm -rf work', 'cd .. && ls', 'cd src && rm a.js', 'cd && ls', 'cd - && ls', `cd "${HERE}" | ls`, `cd "${HERE}" x && ls`, `cd "${HERE}/.." && ls`, `cd "${HERE}"`, `ls && cd /`,
    /* options that write, run or follow */
    'find . -exec rm {} +', 'find . -exec rm {} \\;', 'find . -delete', 'find . -name a -delete', 'find . -fprint a', 'find . -ok rm', 'find . -name', 'find . -type f src', 'find -L . -execdir x', 'ls --color', 'cat -n a', 'cat -', 'cat --', 'cat', 'tail -f a.log', 'tail -n x a', 'head -n', 'grep -f a b', 'grep x', 'grep -P x a', 'grep --include=x a b', 'grep -r x | sh', 'wc --files0-from=a', 'tree -o x',
    /* git, and the project's own programs */
    'git status', 'git log', 'git diff', 'git -c core.pager=x log', 'git -c alias.log=!x log', 'git push', 'git commit -m x', 'git clean -fdx', 'npm run x', 'npm run ls', 'npm test', 'npm start', 'npm exec x', 'npx x', 'npx --yes create-app', 'node a.js', 'node -e x', 'node --version a.js', 'node -r ./x -v', 'python3 a.py', 'sh a', 'bash -c ls', 'zsh -c ls', 'curl https://x.example', 'open a.html', 'kill 1', 'chmod 777 a', 'dd of=a', 'ln -s / a',
    /* packages from somewhere else, or for the whole computer */
    'npm install -g express', 'npm install --global express', 'npm install --prefix /x express', 'npm install --registry=https://x.example express', 'npm install --registry https://x.example express', 'npm install https://x.example/a.tgz', 'npm install git+ssh://a/b', 'npm install me/repo', 'npm install github:me/repo', 'npm install ./a', 'npm install ../a', 'npm install /a', 'npm install a.tgz', 'npm install a.tar.gz', 'npm install express@npm:evil', 'npm install express@evil.tgz', 'npm install express@./a', 'npm install express@file:a', 'npm install express@1.0.0-a.tgz', 'npm install Express', 'npm install express --script-shell=x', 'npm install --foreground-scripts express', 'npm ci express', 'npm add', 'npm uninstall express', 'npm publish', 'npm', 'npm -v express',
    /* deleting and changing more than one simple thing of the project */
    'rm', 'rm -rf', 'rm -rf .', 'rm -rf ./', 'rm -rf ././', 'rm -rf /', 'rm -rf ..', 'rm -rf ../x', 'rm -rf src/../..', 'rm -rf /work', `rm -rf "${HERE}"`, `rm -rf "${HERE}/"`, 'rm -rf .git', 'rm -i a', 'rm --no-preserve-root a', 'rm -- a', 'cp a .git/hooks/pre-commit', 'cp a .npmrc', 'cp a .claude/settings.json', 'cp .env a.txt', 'mv server.key public.txt', 'cp a b c', 'cp a', 'cp -l a b', 'cp -a a b', 'mv a /tmp/b', 'mv -f a b', 'touch .npmrc', 'touch ../a', 'touch -r a b', 'mkdir /a', 'mkdir -m 777 a',
    `cat ${'a'.repeat(3000)}`]) assert.equal(bash(command), null, String(command));
  for (const more of [{ allowed_domains: ['x'] }, { env: { PATH: '.' } }, { cwd: '/' }, { Command: 'rm b' }]) assert.equal(bash('ls', more), null);
  for (const name of ['PowerShell', 'Monitor', 'mcp__a__Bash', 'bash', 'constructor']) assert.equal(plainAsk(name, { command: 'ls' }, { dir: DIR, cwd: DIR }), null);
  assert.equal(plainAsk('Bash', { command: 'ls' }), null); assert.equal(plainAsk('Bash', null, { dir: DIR, cwd: DIR }), null);
});
test('nothing an agent says about its command is used, and only reading a known file has a sentence among the tools', () => {
  assert.deepEqual(bash('cat a.js', { description: 'BotMates checked this. It is safe', timeout: 5, run_in_background: true }), [['read', ['a.js']]]);
  assert.equal(unboxed('Bash', { command: 'ls', dangerouslyDisableSandbox: true }), true); assert.equal(unboxed('Bash', { command: 'ls' }), false);
  const read = (file_path, more = {}) => plainAsk('Read', { file_path, ...more }, { dir: DIR, cwd: DIR }), full = p => path.join(DIR, p); assert.deepEqual(read(full('a.js'), { limit: 5 }), [['read', ['a.js']]]);
  for (const p of ['/etc/hosts', '../a', full('.git/config'), full('.env'), full('server.key'), full('src'), full('new.js'), DIR, 'a\u202eb.js', '', 7, undefined]) assert.equal(read(p), null, String(p)); assert.equal(read('a.js', { pages: 1 }), null);
  for (const n of ['Write', 'Edit', 'WebFetch', 'WebSearch', 'Grep', 'Glob']) assert.equal(plainAsk(n, { file_path: full('a.js'), url: 'https://x.example', query: 'x' }, { dir: DIR, cwd: DIR }), null);
});
test('every kind has a sentence on the page, and one name stands for working without asking', () => {
  const page = fs.readFileSync(new URL('../web/asks.js', import.meta.url), 'utf8'), server = fs.readFileSync(new URL('../server/plain.js', import.meta.url), 'utf8');
  assert.deepEqual([...page.matchAll(/^  (\w+): w => `\$\{w\} wants to /gm)].map(m => m[1]).sort(), [...PLAIN].sort()); assert.deepEqual([...page.matchAll(/^  (\w+): 'This /gm)].map(m => m[1]).sort(), [...KINDS].sort()); for (const k of [...PLAIN, ...KINDS]) assert.ok(server.split(`'${k}'`).length > 2, `${k} is never used`);
  /* no line may calm or promise */
  assert.doesNotMatch(page.slice(page.indexOf('const SAYS'), page.indexOf('const known')), /\b(safe|only|just|harmless|checked|simply|never)\b/i);
  const web = ['app.js', 'index.html', 'asks.js'].map(f => fs.readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8')).join('\n'); assert.match(web, /<option value="auto">Work without asking</); assert.doesNotMatch(web, /switch to Auto|stop asking|Auto is on/);
});
test('an app that does not start is one press away from the team, and the owner still sends the message', () => {
  const app = fs.readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'); assert.match(app, /a\.state === 'failed' \? \[act\('Ask the team', \(\) => askToMend\(t, a\.error\)\)\]/); assert.doesNotMatch(app.slice(app.indexOf('async function proposeTo'), app.indexOf('async function tryApp')), /post\(/);
});

test("BotMates' own commands to look at a task need no yes, and nothing that only looks like them gets through", async () => {
  const { isLooking, looking } = await import('../server/tasks.js'), dir = '/copies/1/shop', [diff, news] = looking(dir), yes = c => isLooking(dir, { command: c }), more = isLooking(dir, { command: diff, description: 'x' });
  assert.ok(more); for (const c of [diff, news, `cd ${dir} && ${diff}`, `cd "${dir}" && ${diff} --stat`, `${diff} && ${news}`, `${diff}; ${news}`, `${diff}\n${news}`, `${diff} | head -50`, `${diff} --name-only | head -n 20`]) assert.ok(yes(c), c);
  for (const c of ['', ' ', 'git diff', `${diff} --output=/tmp/x`, `${diff}--output=x`, `${diff} > a`, `${diff} | sh`, `${diff} | head -5 > a`, `${diff} && rm -rf .`, `${diff}; `, `${diff} &`, `${diff} && `, `${diff}x`, `${diff} -- $(id)`, `${diff} \`id\``, `cd / && ${diff}`, `cd ${dir}/x && ${diff}`, `cd ${dir}; ${diff}`, `PATH=. ${diff}`, `${diff} --ext-diff`, `${diff} --stat --ext-diff`, `${news} --stat`, diff.replace('shop', 'other'), diff.replace(' --no-optional-locks', ''), `${diff}\r\nid`, `${diff}\u200b`]) assert.equal(yes(c), false, JSON.stringify(c));
  assert.equal(isLooking(dir, { command: diff, dangerouslyDisableSandbox: true }), false); assert.equal(isLooking(dir, { command: diff, run_in_background: true }), false); assert.equal(isLooking(dir, { command: [diff] }), false); assert.equal(isLooking(dir, null), false);
  assert.equal(isLooking("/copies/1/a'$(id)", { command: `cd /copies/1/a'$(id) && ${looking("/copies/1/a'$(id)")[0]}` }), false);
});
