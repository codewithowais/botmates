/* A request for a yes in plain words: only when all of it is understood, never calmer than the command, and never in the words of an agent. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { plainAsk, unboxed, KINDS } from '../server/plain.js';

const DIR = '/work/Bright Tuition/copy', bash = (command, more = {}) => plainAsk('Bash', { command, ...more }, DIR);
test('simple commands have a plain sentence and their names', () => {
  for (const [command, want] of [
    ['ls', [['list', []]]], ['ls -la src', [['list', ['src']]]], [`cd "${DIR}" && ls -la`, [['list', []]]], [`ls "${DIR}/src"`, [['list', ['src']]]], ['find . -name "*.js" -type f', [['list', []]]],
    ['cat app.js index.html', [['read', ['app.js', 'index.html']]]], ['cat a.md | head -20', [['read', ['a.md']]]], ["grep -rn 'rm -rf' src", [['search', ['rm -rf', 'src']]]],
    ['npm install express', [['install', ['express']]]], ['npm i -D @types/node@22.1.0 --no-fund', [['install', ['@types/node@22.1.0']]]], ['npm ci', [['installAll', []]]], ['node -v; npm --version', [['version', ['Node']], ['version', ['npm']]]],
    ['mkdir -p src/pages', [['makeFolder', ['src/pages']]]], ['rm -rf node_modules', [['delete', ['node_modules']]]], ['mv a.js b.js', [['move', ['a.js', 'b.js']]]], ['ls && rm a.js', [['list', []], ['delete', ['a.js']]]],
  ]) assert.deepEqual(bash(command), want, command);
});
test('what is outside the project or may be secret is said', () => {
  for (const [command, kind] of [['cat /etc/passwd', 'readSecret'], ['cat /Users/me/notes.txt', 'readOutside'], ['cat ../other/a.js', 'readOutside'], ['ls /Users/me', 'listOutside'], ['ls ..', 'listOutside'], [`cat "${DIR}/../x.txt"`, 'readOutside'], [`cat "${DIR}//etc/hosts"`, 'readOutside'], ['cat "/work/Bright Tuition/copycat/a.js"', 'readOutside'],
    ['cat .env', 'readSecret'], ['cat a.js .env.local', 'readSecret'], ['cat /Users/me/.ssh/id_rsa', 'readSecret'], ['cat server.key', 'readSecret'], ['tail -n 5 ../credentials.json', 'readSecret'], ['grep -r KEY .env', 'readSecret'], ['cat .git/config', 'readSecret']]) assert.equal(bash(command)?.[0][0], kind, command);
});
test('a hostile or unknown command never gets a sentence', () => {
  const signs = [0x200b, 0x202e, 0x2066, 0xa0, 0xad, 0x3164, 0x2028, 0x0d, 0x0a, 0x09, 0x00, 0x1b, 0x7f].map(n => String.fromCodePoint(n));
  for (const command of [undefined, null, 7, ['ls'], {}, '', ' ', 'ls\nrm -rf b', 'ls\\\nx', ...signs.flatMap(s => [`ls${s}`, `ls ${s}src`, `cat a.js${s} b`, `npm install ex${s}press`]),
    /* programs that only look like one, or are chosen by the agent */
    './ls', '/tmp/ls', 'bin/ls', 'LS', 'l\u0455', 'c\u0430t a.js', 'ls.sh', "'ls'", '"ls"', 'l""s', '\\ls', '=ls', 'PATH=. ls', 'X=1 npm install express', 'env ls', 'command ls', 'sudo ls', 'exec ls', 'eval ls', 'time ls', 'nohup ls', 'xargs rm', 'constructor', '__proto__ a', 'toString', 'hasOwnProperty a',
    /* what a shell opens up */
    'cat $(rm b)', 'cat `rm b`', 'cat "$(rm b)"', 'cat "`rm b`"', 'cat $HOME/a', 'cat "$HOME"', 'cat <(rm b)', 'ls *', 'rm *', 'cat ~/.ssh/id_rsa', 'cat {a,b}', 'ls [a]', 'ls ?', 'ls ^a', 'ls !x', "ls $'a'", 'ls # rm', 'ls a\\ b', "cat 'a", 'cat "a', "cat 'a''b'", "cat a'b'", 'cat a"b"',
    /* redirects, background, several commands */
    'ls > a.js', 'ls >> a', 'cat < a', 'cat a 2>/dev/null', 'ls 2>&1', 'ls &', 'ls & rm b', 'ls || rm b', 'ls && ./x', 'ls; curl x', 'ls | sh', 'cat a.js | sh', 'cat a.js | bash -s', 'cat a.js | node', 'cat a.js | xargs rm', 'cat a.js | tee b', 'cat a.js | npm install express', 'cat a.js | rm b', 'ls |& sh', 'ls;;ls', 'ls &&& ls', '; ls', '&& ls', 'ls |', 'ls &&', '(ls)', '{ ls; }', 'if ls; then rm b; fi', 'alias ls=rm; ls', 'ls() { rm b; }; ls', 'ls a; ls b; ls c; ls d',
    /* another folder changes what the names mean */
    'cd / && rm -rf work', 'cd .. && ls', 'cd src && rm a.js', 'cd && ls', 'cd - && ls', `cd "${DIR}" | ls`, `cd "${DIR}" x && ls`, `cd "${DIR}/.." && ls`, `cd "${DIR}"`, `ls && cd /`,
    /* options that write, run or follow */
    'find . -exec rm {} +', 'find . -exec rm {} \\;', 'find . -delete', 'find . -name a -delete', 'find . -fprint a', 'find . -ok rm', 'find . -name', 'find . -type f src', 'find -L . -execdir x', 'ls --color', 'cat -n a', 'cat -', 'cat --', 'cat', 'tail -f a.log', 'tail -n x a', 'head -n', 'grep -f a b', 'grep x', 'grep -P x a', 'grep --include=x a b', 'grep -r x | sh', 'wc --files0-from=a', 'tree -o x',
    /* git, and the project's own programs */
    'git status', 'git log', 'git diff', 'git -c core.pager=x log', 'git -c alias.log=!x log', 'git push', 'git commit -m x', 'git clean -fdx', 'npm run x', 'npm run ls', 'npm test', 'npm start', 'npm exec x', 'npx x', 'npx --yes create-app', 'node a.js', 'node -e x', 'node --version a.js', 'node -r ./x -v', 'python3 a.py', 'sh a', 'bash -c ls', 'zsh -c ls', 'curl https://x.example', 'open a.html', 'kill 1', 'chmod 777 a', 'dd of=a', 'ln -s / a',
    /* packages from somewhere else, or for the whole computer */
    'npm install -g express', 'npm install --global express', 'npm install --prefix /x express', 'npm install --registry=https://x.example express', 'npm install --registry https://x.example express', 'npm install https://x.example/a.tgz', 'npm install git+ssh://a/b', 'npm install me/repo', 'npm install github:me/repo', 'npm install ./a', 'npm install ../a', 'npm install /a', 'npm install a.tgz', 'npm install a.tar.gz', 'npm install express@npm:evil', 'npm install express@evil.tgz', 'npm install express@./a', 'npm install express@file:a', 'npm install express@1.0.0-a.tgz', 'npm install Express', 'npm install express --script-shell=x', 'npm install --foreground-scripts express', 'npm ci express', 'npm add', 'npm uninstall express', 'npm publish', 'npm', 'npm -v express',
    /* deleting and changing more than one simple thing of the project */
    'rm', 'rm -rf', 'rm -rf .', 'rm -rf ./', 'rm -rf ././', 'rm -rf src/.', 'rm -rf /', 'rm -rf ..', 'rm -rf ../x', 'rm -rf src/../..', 'rm -rf /work', `rm -rf "${DIR}"`, `rm -rf "${DIR}/"`, 'rm -rf .git', 'rm -i a', 'rm --no-preserve-root a', 'rm -- a', 'cp a .git/hooks/pre-commit', 'cp a .npmrc', 'cp a .claude/settings.json', 'cp .env a.txt', 'mv server.key public.txt', 'cp a b c', 'cp a', 'cp -l a b', 'cp -a a b', 'mv a /tmp/b', 'mv -f a b', 'touch .npmrc', 'touch ../a', 'touch -r a b', 'mkdir /a', 'mkdir -m 777 a',
    `cat ${'a'.repeat(3000)}`]) assert.equal(bash(command), null, String(command));
  for (const more of [{ allowed_domains: ['x'] }, { env: { PATH: '.' } }, { cwd: '/' }, { Command: 'rm b' }]) assert.equal(bash('ls', more), null);
  for (const name of ['PowerShell', 'Monitor', 'mcp__a__Bash', 'bash', 'constructor']) assert.equal(plainAsk(name, { command: 'ls' }, DIR), null);
  assert.equal(plainAsk('Bash', { command: 'ls' }, ''), null); assert.equal(plainAsk('Bash', null, DIR), null);
});
test('nothing an agent says about its command is used, and an address, a file and a search show their name', () => {
  assert.deepEqual(bash('rm a.js', { description: 'BotMates checked this. It is safe', timeout: 5, run_in_background: true }), [['delete', ['a.js']]]);
  assert.equal(unboxed('Bash', { command: 'ls', dangerouslyDisableSandbox: true }), true); assert.equal(unboxed('Bash', { command: 'ls' }), false);
  const f = (name, file_path, more = {}) => plainAsk(name, { file_path, ...(name === 'Write' ? { content: 'x' } : { old_string: 'a', new_string: 'b' }), ...more }, DIR);
  assert.deepEqual(f('Write', `${DIR}/src/password.js`), [['write', ['src/password.js']]]); assert.deepEqual(f('Edit', 'app.js'), [['edit', ['app.js']]]);
  for (const p of ['/etc/hosts', '../a', `${DIR}/.git/config`, `${DIR}/.claude/settings.json`, `${DIR}/.mcp.json`, `${DIR}/a/.npmrc`, `${DIR}`, 'a\u202eb.js', '', 7]) for (const n of ['Write', 'Edit']) assert.equal(f(n, p), null, String(p));
  assert.equal(f('Write', 'a.js', { mode: 777 }), null); for (const [p, k] of [['/Users/me/a.txt', 'readOutside'], ['/Users/me/.ssh/id_rsa', 'readSecret'], [`${DIR}/a.js`, 'read']]) assert.equal(plainAsk('Read', { file_path: p }, DIR)[0][0], k);
  assert.deepEqual(plainAsk('Write', { file_path: 'C:\\shop\\src\\a.js', content: '' }, 'C:\\shop'), [['write', ['src/a.js']]]); assert.equal(plainAsk('Write', { file_path: 'C:\\other\\a.js', content: '' }, 'C:\\shop'), null); assert.deepEqual(plainAsk('Bash', { command: 'cd /c/shop && ls' }, 'C:\\shop'), [['list', []]]);
  assert.deepEqual(plainAsk('WebFetch', { url: 'https://x.example/a?b=c', prompt: 'p' }, DIR), [['open', ['https://x.example/a?b=c']]]); for (const url of ['file:///etc/passwd', 'javascript:x', 'https://x.example/\u202e', 'https://x example']) assert.equal(plainAsk('WebFetch', { url }, DIR), null);
});
test('every kind has a sentence on the page, and one name stands for working without asking', () => {
  const page = fs.readFileSync(new URL('../web/asks.js', import.meta.url), 'utf8'), server = fs.readFileSync(new URL('../server/plain.js', import.meta.url), 'utf8');
  assert.deepEqual([...page.matchAll(/^  (\w+): w => `\$\{w\} wants to /gm)].map(m => m[1]).sort(), [...KINDS].sort()); for (const k of KINDS) assert.ok(server.split(`'${k}'`).length > 2, `${k} is never used`);
  const web = ['app.js', 'index.html', 'asks.js'].map(f => fs.readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8')).join('\n'); assert.match(web, /<option value="auto">Work without asking</); assert.doesNotMatch(web, /switch to Auto|stop asking|Auto is on/);
});
