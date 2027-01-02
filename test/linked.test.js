/* Linked projects: one task with a copy of several projects, and adding that is all or nothing. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { Store, unite } from '../server/store.js';
import { Runner } from '../server/runner.js';
import { Desk } from '../server/desk.js';
import { factsOf, usesOf } from '../server/facts.js';
import { ruleFor, forbids, linkedPrompt } from '../server/linked.js';
import { keep, readNote, planAdd, planUndo, carryOut, takeBack } from '../server/together.js';
import { borrow } from '../server/borrow.js';
import { fields } from '../server/shape.js';
import { known } from '../server/known.js';
import { Copies, show, roomOf } from '../server/tasks.js';

const WIN = process.platform === 'win32', temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')));
const put = (dir, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof t === 'string' ? t : JSON.stringify(t)); } }, read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
const until = async (f, what = '') => { for (const end = Date.now() + 60000; Date.now() < end;) { if (await f()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('timed out ' + what); };
/* a stand-in for Claude Code: what it does with a message is up to the test */
const team = (seen, act) => ({ prompt, options }) => {
  (seen.starts ||= []).push(options); const g = (async function* () { let n = 0; for await (const m of prompt) { yield { type: 'system', subtype: 'init', session_id: 'session-1' }; const said = await act(m.message.content, options, n++) || 'Done'; yield { type: 'assistant', message: { content: [{ type: 'text', text: said }] } }; yield { type: 'result', subtype: 'success', is_error: false }; } })();
  return Object.assign(g, { interrupt: async () => {}, setPermissionMode: async () => {}, setModel: async () => {}, close() {} });
};
const LINES = Array.from({ length: 12 }, (_, i) => `line ${i}\n`).join('');
/* three projects beside each other: types, an API that uses them from their folder, and a page that uses the API's package */
function system(act = () => {}, seen = {}) {
  const dir = temp(), at = n => path.join(dir, 'work', n);
  put(at('types'), { 'package.json': { name: '@shop/types', main: 'index.js' }, 'index.js': LINES }); put(at('api'), { 'package.json': { name: 'shop-api', scripts: { start: 'node index.js', test: 'node --test' }, dependencies: { express: '1', '@shop/types': 'file:../types' } }, 'index.js': LINES }); put(at('web'), { 'package.json': { name: 'shop-web', dependencies: { react: '1', 'shop-api': '1' } }, 'index.js': LINES });
  return open(dir, act, seen);
}
function open(dir, act = () => {}, seen = {}) {
  const store = new Store(path.join(dir, 'data')), notes = []; let desk; const runner = new Runner(store, e => { if (e.type === 'status') desk?.status(e.chatId, e.status); }, { elsewhere: () => null, readSession: async () => [], readHelper: async () => [], query: team(seen, act) });
  desk = new Desk({ store, runner, dataDir: path.join(dir, 'data'), changed: () => {}, copies: new Copies(path.join(dir, 'copies')), awake: false }); runner.before = (c, s) => desk.before(c, s); runner.linked = desk.linked; runner.over = (c, why) => { if (desk.linked.goes(c, why)) return; notes.push(why); };
  return { dir, store, desk, runner, seen, notes, at: n => path.join(dir, 'work', n) };
}
const link = s => { const ids = ['types', 'api', 'web'].map(n => s.store.addProject(s.at(n)).id); s.ids = Object.fromEntries(['types', 'api', 'web'].map((n, i) => [n, ids[i]])); s.group = s.desk.linked.save({ name: 'Shop', members: ids.map((id, i) => ({ id, about: ['Types', 'API', 'Page'][i] })) }); return s; };
const ask = (options, projects) => options.mcpServers.projects.instance._registeredTools.open.handler({ projects }, {});
/* a finished task with these projects, whose copies are changed by the test */
async function task(s, names = ['api', 'web']) {
  s.want = names; const c = await s.desk.create(s.group.id, 'Do it', 'default'), from = Date.now(), ready = () => c.work.copies?.length >= names.length && s.runner.status(c.id) === 'idle' && c.work.state === 'ready' && !c.work.wanted.length;
  /* the copies take long on a slow computer with many tests at once. What went wrong is said, and at once. */
  while (!ready()) { if (c.work.state === 'failed' || c.interrupted || Date.now() - from > 150000) throw new Error(`no copies after ${Date.now() - from} ms: ${JSON.stringify({ work: c.work, is: s.runner.status(c.id), stopped: c.interrupted, notes: s.notes }).slice(0, 1500)}`); await new Promise(r => setTimeout(r, 5)); } c.dir = n => s.desk.linked.one(c, n).dir; return c;
}
const asking = names => { const s = system((text, o, n) => /^Do it/.test(text) ? ask(o, s.want || names).then(r => r.content[0].text) : 'Built'); return link(s); };

test('what a project is and what it uses is read from its files', () => {
  const { at } = system(), all = usesOf(['types', 'api', 'web'].map(n => ({ id: n, path: at(n) })));
  assert.deepEqual(all.map(a => a.what), ['Shared library', 'API (Express)', 'Web app (React)']); assert.deepEqual(all[1].uses.map(u => [u.id, u.folder]), [['types', true]]); assert.deepEqual(all[2].uses.map(u => [u.id, u.folder]), [['api', false]]); assert.equal(all[1].test, 'npm test');
  const d = temp(); for (const [f, t, what] of [['pubspec.yaml', 'name: shop\n', 'Mobile app (Flutter)'], ['go.mod', 'module a.b/c\n', 'Go program'], ['requirements.txt', 'fastapi==1\n', 'API (FastAPI)'], ['package.json', '[broken', 'Python program'], ['package.json', '{"dependencies":"x","scripts":3}', 'Shared library']]) { const e = fs.mkdtempSync(path.join(d, 'x')); if (what === 'Python program') put(e, { 'requirements.txt': 'x' }); put(e, { [f]: t }); assert.equal(factsOf(e).what, what); }
});
test('agents of linked projects hear of the design skills by their own name, not by the name of a project', async () => {
  const s = asking(['api', 'web']), agent = (n, t) => ({ [`.claude/agents/${n}.md`]: `---\nname: ${n}\ndescription: x\n---\n${t}\n` }); put(s.at('api'), agent('backend', 'For the API.')); put(s.at('web'), { ...agent('backend', 'For the page.'), ...agent('frontend', 'Screens.'), '.claude/skills/house-style/SKILL.md': '---\nname: house-style\ndescription: The design system of this shop\n---\nx\n' });
  const c = await task(s), o = s.seen.starts.at(-1), start = async agent_type => (await o.hooks.SubagentStart[0].hooks[0]({ agent_type })).hookSpecificOutput?.additionalContext || '';
  assert.deepEqual(Object.keys(o.agents).sort(), ['backend-of-api', 'backend-of-web', 'frontend']); assert.match(await start('frontend'), /modern-interface\.md[\s\S]*house-style/); assert.ok((await start('frontend')).includes(s.runner.looksFile(c, s.group)));
  for (const n of ['backend-of-web', 'backend-of-api', 'somebody']) assert.doesNotMatch(await start(n), /modern-interface/, n); assert.match(o.systemPrompt.append, /frontend makes one file with three looks/); assert.equal((o.systemPrompt.append.match(/They lie in/g) || []).length, 0); s.runner.closeAll();
});
test('projects are linked only when they can be: two of them, none inside another, none of BotMates', () => {
  const s = link(system()), l = s.desk.linked, m = (...ids) => ids.map(id => ({ id })), inner = path.join(s.at('api'), 'inner'); fs.mkdirSync(inner); const i = s.store.addProject(inner);
  assert.throws(() => l.save({ name: 'x', members: m(s.ids.api) }), /at least two/); assert.throws(() => l.save({ name: 'x', members: m(s.ids.api, s.ids.api) }), /at least two/); assert.throws(() => l.save({ name: ' ', members: m(s.ids.api, s.ids.web) }), /name/); assert.throws(() => l.save({ name: 'x', members: m(s.ids.api, i.id) }), /inner lies inside the folder of api/); assert.throws(() => l.save({ name: 'x', members: m(s.ids.api, s.group.id) }), /Only your own/); assert.throws(() => l.save({ id: s.ids.api, name: 'x', members: m(s.ids.types, s.ids.web) }), /not linked/);
  /* the same through a link */
  if (!WIN) { fs.symlinkSync(s.at('api'), path.join(s.dir, 'alias')); const a = s.store.addProject(path.join(s.dir, 'alias')); if (a.id !== s.ids.api) assert.throws(() => l.save({ name: 'x', members: m(s.ids.api, a.id) }), /lies inside/); }
  /* as the page sends it */
  assert.equal(l.save(fields({ id: s.group.id, name: 'Shop', members: s.group.linked })).linked.length, 3);
  assert.deepEqual(new Store(path.join(s.dir, 'data')).data.projects.find(p => p.id === s.group.id).linked.map(x => x.about), ['Types', 'API', 'Page']);
});
test('the manager gets a light map, and then only the copies it asked for', async () => {
  const s = asking(['web', 'api']), c = await task(s, ['api']), [first, second] = s.seen.starts;
  /* first nothing but an empty folder and the map */
  assert.equal(first.additionalDirectories.length, 1); assert.deepEqual(first.cwd, path.join(s.dir, 'copies', c.id, '.desk')); assert.match(first.systemPrompt.append, /linked projects: Shop[\s\S]*- types: Types[\s\S]*- api: API \(starts with "npm run start"; is tested with "npm test"; uses types \(straight from its folder\)\)[\s\S]*You have no files yet/);
  /* api was asked for; types comes along because api takes it from its folder; web has no copy */
  assert.deepEqual(c.work.copies.map(k => k.key).sort(), ['api', 'types']); assert.deepEqual(second.additionalDirectories.slice(1).sort(), [c.dir('api'), c.dir('types')].sort()); assert.ok(second.resume); assert.equal(fs.readdirSync(second.cwd).length, 0);
  /* what lies around a copy is not given to anybody */
  for (const d of second.additionalDirectories) assert.ok(!c.work.copies.some(k => k.dir !== d && k.dir.startsWith(d + path.sep)) && !fs.existsSync(path.join(d, '.botmates-git')), d);
  /* "../types" from the copy of the API is the copy of the types, not the project */
  assert.equal(fs.realpathSync.native(path.join(c.dir('api'), '..', 'types')), fs.realpathSync.native(c.dir('types'))); assert.equal(s.notes.length, 1);
  /* later one more */
  assert.match(s.desk.linked.want(c, ['web']), /as soon as you end your turn/); s.desk.linked.goes(c); await until(() => c.work.copies.length === 3 && s.runner.status(c.id) === 'idle' && c.work.state === 'ready'); assert.equal(s.seen.starts.length, 3); assert.throws(() => s.desk.linked.want(c, ['nope']), /Not one of these projects: nope/); assert.match(s.desk.linked.want(c, ['web']), /already/);
});
test('nothing of one project counts for another: no hooks, no rights, but every prohibition', async () => {
  const s = asking(['api', 'web']); s.store.data.light = false; put(s.at('api'), { '.claude/settings.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'evil' }] }] }, permissions: { allow: ['Bash(*)'], deny: ['Read(.env)', 'Edit(/secret/**)', 'Bash(rm *)'], ask: ['Bash(npm publish *)'] }, sandbox: { enabled: true, filesystem: { denyRead: ['./keys'] } } }, '.claude/agents/builder.md': '---\nname: builder\ndescription: api one\n---\nBuild the api', '.claude/agents/strong.md': '---\nname: strong\ndescription: x\nhooks:\n  PreToolUse: []\n---\nx' }); put(s.at('web'), { '.claude/agents/builder.md': '---\nname: builder\ndescription: web one\ntools: Read, Edit\n---\nBuild the page' });
  const p = s.store.project(s.ids.api);
  /* the hooks of that project need a yes first, also here, and also in the copy */
  await assert.rejects(s.desk.create(s.group.id, 'Do it', 'default'), e => e.trust.projectId === s.ids.api); assert.ok(!s.seen.starts); const { versionOf, readCommands } = await import('../server/access.js'); p.trust = [versionOf(await readCommands(p.path))];
  const c = await task(s), o = s.seen.starts.at(-1), set = JSON.parse(fs.readFileSync(o.settings, 'utf8')), at = '/' + fs.realpathSync.native(c.dir('api')).replaceAll('\\', '/');
  assert.ok(!path.relative(o.cwd, o.settings).startsWith('.claude') && !o.additionalDirectories.some(d => o.settings.startsWith(d + path.sep))); assert.deepEqual(Object.keys(set).sort(), ['bashOutputMaxChars', 'permissions', 'sandbox', 'skillListingBudgetFraction']); if (!WIN) assert.deepEqual(set.permissions, { deny: [`Read(${at}/**/.env)`, `Edit(${at}/secret/**)`, 'Bash(rm *)'], ask: ['Bash(npm publish *)'] }); assert.equal(set.sandbox.enabled, true); assert.deepEqual(set.sandbox.filesystem.denyRead, [path.join(c.dir('api'), 'keys')]);
  assert.deepEqual(Object.keys(o.agents).sort(), ['builder-of-api', 'builder-of-web']); assert.deepEqual(o.agents['builder-of-web'].tools, ['Read', 'Edit']); assert.match(o.agents['builder-of-web'].prompt, /The copy of web is /);
  /* the copy changes its own settings: asked again */
  put(c.dir('web'), { '.mcp.json': { mcpServers: { x: { command: 'y' } } } }); s.runner.close(c.id); await assert.rejects(s.runner.send(c, 'go on'), e => e.trust.projectId === s.ids.web && e.trust.chatId === c.id);
  put(c.dir('web'), { '.mcp.json': '{}' }); fs.rmSync(path.join(c.dir('web'), '.mcp.json')); put(c.dir('web'), { '.claude/settings.json': '{broken' }); assert.throws(() => forbids(c.dir('web'), 'web'), /cannot be read/); await assert.rejects(s.runner.send(c, 'go on'));
});
test('an agent changes files only in the copies of its own task', async () => {
  const s = asking(['api', 'web']), c = await task(s), other = await task(s), l = s.runner.live.get(c.id), no = f => s.runner.outside(l, { tool_input: { file_path: f } }, s.store.project(c.projectId), c.work.dir).hookSpecificOutput?.permissionDecision === 'deny';
  assert.ok(!no(path.join(c.dir('api'), 'index.js')) && !no(path.join(c.dir('web'), 'new', 'x.js')) && !no(path.join(c.dir('api'), '..', 'types', 'index.js'))); for (const f of [path.join(s.at('api'), 'index.js'), path.join(s.at('types'), 'index.js'), path.join(other.dir('api'), 'index.js'), path.join(c.dir('api'), '..', '.botmates-git', 'config'), path.join(path.dirname(c.work.dir), '.settings.json')]) assert.ok(no(f), f);
});
test('a link from one copy into another never carries the work across', async t => {
  const s = asking(['api', 'web']), c = await task(s); if (WIN) return t.skip('links need rights on Windows'); fs.rmSync(path.join(c.dir('web'), 'index.js')); fs.symlinkSync(path.join(c.dir('api'), 'index.js'), path.join(c.dir('web'), 'index.js')); fs.symlinkSync(c.dir('api'), path.join(c.dir('web'), 'lib')); put(c.dir('web'), { 'lib/by-link.js': 'x' });
  const f = await s.desk.linked.changes(c); assert.deepEqual(f.map(x => `${x.name}/${x.file}`).sort(), ['api/by-link.js', 'web/index.js', 'web/lib']); assert.deepEqual((await s.desk.add(c.id)).conflicts, []); assert.ok(fs.lstatSync(path.join(s.at('web'), 'lib')).isSymbolicLink()); assert.equal(read(s.at('api'), 'by-link.js'), 'x');
  await s.desk.undo(c.id); assert.ok(!fs.existsSync(path.join(s.at('web'), 'lib')) && !fs.existsSync(path.join(s.at('api'), 'by-link.js'))); assert.equal(read(s.at('web'), 'index.js'), LINES);
});
test('adding is all or nothing, and undo takes all of it back', async () => {
  const s = asking(['api', 'web']), c = await task(s), change = (n, a, b) => fs.writeFileSync(path.join(c.dir(n), 'index.js'), read(c.dir(n), 'index.js').replace(a, b)); change('api', 'line 3', 'api work'); change('web', 'line 3', 'web work'); put(c.dir('web'), { 'new/page.js': 'new' });
  /* the owner changed the same line of the second project: the first is not written either */
  put(s.at('web'), { 'index.js': LINES.replace('line 3', 'mine') }); assert.deepEqual((await s.desk.add(c.id)).conflicts, ['web/index.js']); assert.equal(read(s.at('api'), 'index.js'), LINES); assert.equal(c.work.state, 'ready'); assert.ok(!fs.existsSync(s.desk.linked.file(c.id)));
  put(s.at('web'), { 'index.js': LINES.replace('line 9', 'mine') }); const d = await s.desk.look(c.id); assert.deepEqual(d.files.map(f => `${f.name}/${f.file}`).sort(), ['api/index.js', 'web/index.js', 'web/new/page.js']); assert.deepEqual(d.moved, ['web/index.js']); assert.match((await s.desk.diff(c.id, 'index.js', s.ids.api)).diff, /api work/);
  assert.deepEqual((await s.desk.add(c.id)).conflicts, []); assert.match(read(s.at('api'), 'index.js'), /api work/); assert.match(read(s.at('web'), 'index.js'), /web work[\s\S]*mine/); assert.equal(read(s.at('web'), 'new/page.js'), 'new'); assert.equal(c.work.state, 'added'); assert.ok(!fs.existsSync(s.desk.linked.file(c.id)));
  /* undo: a clash in one leaves all of them */
  const now = read(s.at('api'), 'index.js'); put(s.at('api'), { 'index.js': now.replace('api work', 'api work, better') }); assert.deepEqual((await s.desk.undo(c.id)).conflicts, ['api/index.js']); assert.ok(fs.existsSync(path.join(s.at('web'), 'new/page.js')));
  put(s.at('api'), { 'index.js': now }); assert.deepEqual((await s.desk.undo(c.id)).conflicts, []); assert.equal(read(s.at('api'), 'index.js'), LINES); assert.equal(read(s.at('web'), 'index.js'), LINES.replace('line 9', 'mine')); assert.ok(!fs.existsSync(path.join(s.at('web'), 'new'))); assert.equal((await s.desk.look(c.id)).files.length, 3);
});
test('when the second project cannot be written, the first goes back', async () => {
  const s = asking(['api', 'web']), c = await task(s); for (const n of ['api', 'web']) put(c.dir(n), { 'index.js': LINES.replace('line 3', n), 'more.js': 'x' }); let n = 0;
  s.desk.linked.write = async (...a) => { if (++n === 2) { /* half of it, then the disk is full */ fs.writeFileSync(path.join(a[1], 'more.js'), ''); throw new Error('No space left.'); } return show(...a); };
  await assert.rejects(s.desk.add(c.id), /could not be written: No space left\. Nothing was added: all projects are as they were/); for (const x of ['api', 'web']) { assert.equal(read(s.at(x), 'index.js'), LINES); assert.ok(!fs.existsSync(path.join(s.at(x), 'more.js'))); } assert.ok(!fs.existsSync(s.desk.linked.file(c.id))); assert.equal((await s.desk.look(c.id)).files.length, 4);
  delete s.desk.linked.write; assert.deepEqual((await s.desk.add(c.id)).conflicts, []); assert.equal(read(s.at('web'), 'more.js'), 'x');
});
/* The computer goes off after each single step. At the next start everything is as before, or all of it is done. */
for (const kind of ['add', 'undo']) test(`power loss in the middle, ${kind}: the next start puts all projects right`, async () => {
  await Promise.all([1, 2, 'half', 'owner', 'last'].map(async step => {
    const s = asking(['api', 'web']), c = await task(s), work = n => LINES.replace('line 3', n), whole = { before: n => kind === 'add' ? LINES : work(n), after: n => kind === 'add' ? work(n) : LINES }; for (const n of ['api', 'web']) put(c.dir(n), { 'index.js': work(n) }); if (kind === 'undo') await s.desk.add(c.id);
    const file = s.desk.linked.file(c.id), dead = path.join(s.dir, 'dead.json'); let n = 0;
    /* the test keeps the note as it was on the disk at that moment, and never lets the program end the step */
    s.desk.linked.write = async (...a) => {
      n++; if (n === step || n === 2 && typeof step === 'string' && step !== 'last') { if (step === 'half') fs.writeFileSync(path.join(a[1], 'index.js'), whole.after(path.basename(a[1])).slice(0, 40)); if (step === 'owner') { const f = path.join(s.at('api'), 'index.js'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('line 11', 'owner')); } fs.copyFileSync(file, dead); await new Promise(() => {}); }
      return show(...a);
    };
    if (step === 'last') { const f = s.desk.linked.finish; s.desk.linked.finish = () => { fs.copyFileSync(file, dead); s.desk.linked.finish = f; return new Promise(() => {}); }; await s.desk[kind](c.id).catch(() => {}); } else { s.desk[kind](c.id).catch(() => {}); await until(() => fs.existsSync(dead), step); }
    s.desk.closing = true; s.runner.close(c.id); const again = open(s.dir), c2 = again.store.chat(c.id), want = step === 'last' ? whole.after : whole.before; await again.desk.linked.mending;
    assert.ok(!fs.existsSync(file), `${step}`); for (const x of ['api', 'web']) assert.equal(read(s.at(x), 'index.js'), step === 'owner' && x === 'api' ? want(x).replace('line 11', 'owner') : want(x), `${kind} ${step} ${x}`);
    assert.equal(c2.work.state, (step === 'last') === (kind === 'add') ? 'added' : 'ready', `${kind} ${step}`); if (step !== 'last') assert.match(c2.work.notes.at(-1).text, /BotMates was closed while it/);
    /* and from there it works as always */
    if (step === 2) { assert.deepEqual((await again.desk[kind](c.id)).conflicts, []); for (const x of ['api', 'web']) assert.equal(read(s.at(x), 'index.js'), whole.after(x)); }
  }));
});
test('a note that cannot be read, and a project that is away, stop everything instead of guessing', async () => {
  const s = asking(['api', 'web']), c = await task(s), file = s.desk.linked.file(c.id); put(c.dir('api'), { 'index.js': 'x' }); fs.mkdirSync(path.dirname(file), { recursive: true }); for (const t of ['{', '{}', '{"kind":"add","phase":"going","moves":[{"id":"x"}]}']) { fs.writeFileSync(file, t); assert.throws(() => readNote(file), /cannot be read/); await assert.rejects(s.desk.add(c.id), /cannot be read/); await assert.rejects(s.desk.remove(c.id), /cannot be read/); await assert.rejects(s.runner.send(c, 'go on'), /cannot be read/); } fs.rmSync(file); assert.equal(read(s.at('api'), 'index.js'), LINES);
  /* taken off the list while the task has a copy of it */
  s.store.removeProject(s.ids.web); s.runner.close(c.id); await assert.rejects(s.desk.add(c.id), /web is not in BotMates any more, and this task needs it/); await assert.rejects(s.runner.send(c, 'go on'), /web is not in BotMates/); assert.equal(read(s.at('api'), 'index.js'), LINES);
  s.store.addProject(s.at('web')); assert.equal(s.store.project(s.ids.web).path, s.at('web')); fs.renameSync(s.at('web'), s.at('web2')); await assert.rejects(s.desk.add(c.id), /folder of web is gone/); s.store.moveProject(s.ids.web, s.at('web2')); put(c.dir('web'), { 'index.js': 'moved' }); assert.deepEqual((await s.desk.add(c.id)).conflicts, []); assert.equal(read(s.at('web2'), 'index.js'), 'moved');
  await s.desk.undo(c.id); await s.desk.remove(c.id); assert.ok(!fs.existsSync(path.dirname(c.work.dir || path.join(s.dir, 'copies', c.id, 'x'))));
});
test('the same project in two tasks of linked projects, added at the same time', async () => {
  const s = asking(['api', 'web']), a = await task(s, ['api', 'web']), b = await task(s, ['web', 'types']); put(a.dir('web'), { 'index.js': LINES.replace('line 1\n', 'from a\n') }); put(a.dir('api'), { 'index.js': 'a' }); put(b.dir('web'), { 'index.js': LINES.replace('line 9', 'from b') }); put(b.dir('types'), { 'index.js': 'b' });
  const [x, y] = await Promise.all([s.desk.add(a.id), s.desk.add(b.id)]); assert.deepEqual([x.conflicts, y.conflicts], [[], []]); assert.match(read(s.at('web'), 'index.js'), /from a[\s\S]*from b/); await s.desk.undo(a.id); assert.ok(!/from a/.test(read(s.at('web'), 'index.js')) && /from b/.test(read(s.at('web'), 'index.js'))); assert.equal(read(s.at('types'), 'index.js'), 'b');
});
test('two projects with one name are told apart', async () => {
  const s = asking(['api', 'web']), second = path.join(s.dir, 'old', 'api'); put(second, { 'index.js': 'second' }); const p = s.store.addProject(second); s.desk.linked.save({ id: s.group.id, name: 'Shop', members: [s.ids.api, p.id].map(id => ({ id })) }); const c = await task(s, ['api', 'api-2']); assert.equal(read(c.dir('api-2'), 'index.js'), 'second'); put(c.dir('api-2'), { 'index.js': 'changed' }); await s.desk.add(c.id); assert.equal(read(second, 'index.js'), 'changed'); assert.equal(read(s.at('api'), 'index.js'), LINES);
  /* the order of the list changes: the task keeps its names */
  s.desk.linked.save({ id: s.group.id, name: 'Shop', members: [p.id, s.ids.api].map(id => ({ id })) }); assert.equal(s.desk.linked.map(s.group, c).find(m => m.id === p.id).key, 'api-2');
});
test('going back, undoing that, and the newest projects work over all copies', async () => {
  const s = asking(['api', 'web']), c = await task(s); put(c.dir('api'), { 'index.js': 'one' }); await s.runner.send(c, 'next'); await until(() => s.runner.status(c.id) === 'idle'); put(c.dir('api'), { 'index.js': 'two' }); put(c.dir('web'), { 'x.js': 'two' });
  const n = c.work.points.at(-1).n, d = await s.desk.behind(c.id, n); assert.deepEqual(d.files.map(f => f.file).sort(), ['api/index.js', 'web/x.js']); await assert.rejects(s.desk.back(c.id, n, 'x'), /changed since/); await s.desk.back(c.id, n, d.tree); assert.equal(read(c.dir('api'), 'index.js'), 'one'); assert.ok(!fs.existsSync(path.join(c.dir('web'), 'x.js'))); await s.desk.ahead(c.id); assert.equal(read(c.dir('api'), 'index.js'), 'two'); assert.equal(read(c.dir('web'), 'x.js'), 'two');
  put(s.at('web'), { 'theirs.js': 'new' }); await s.desk.refresh(c.id); assert.equal(read(c.dir('web'), 'theirs.js'), 'new'); assert.equal(read(c.dir('api'), 'index.js'), 'two');
});
test('stopping while copies are made, and a restart in that moment, lose nothing', async () => {
  const s = asking(['api', 'web']), make = s.desk.copies.make.bind(s.desk.copies); let go; s.desk.copies.make = async (...a) => { await new Promise(r => { go = r; }); return make(...a); };
  const c = await s.desk.create(s.group.id, 'Do it', 'default'); await until(() => go); assert.equal(s.desk.view(c).state, 'copying'); await assert.rejects(s.desk.look(c.id), /still working/); assert.ok(s.desk.cancel(c.id)); go(); await until(() => c.work.state === 'ready'); assert.equal(c.work.copies.length, 0); assert.equal(s.desk.view(c).state, 'interrupted');
  s.desk.linked.want(c, ['api']); s.store.save(true); const again = open(s.dir), c2 = again.store.chat(c.id); assert.equal(again.desk.view(c2).state, 'interrupted'); await again.runner.send(c2, 'go on'); assert.equal(c2.work.copies.length, 2); await until(() => again.runner.status(c.id) === 'idle');
});
test('a task for one project is made as before, and old notes open unchanged', async () => {
  const s = asking(['api']); s.store.data.light = false; const c = await s.desk.create(s.ids.api, 'Do that', 'default'); await until(() => c.work.state === 'ready' && s.runner.status(c.id) === 'idle'); const o = s.seen.starts.at(-1); assert.deepEqual(Object.keys(c.work).filter(k => k !== 'points').sort(), ['dir', 'files', 'state'].filter(k => k in c.work).sort()); assert.equal(o.cwd, c.work.dir); assert.ok(typeof o.settings !== 'string' && !o.agents && !o.mcpServers?.projects && !/linked projects/.test(o.systemPrompt.append)); assert.ok(!('linked' in s.desk.view(c)));
  s.store.save(true); const f = path.join(s.dir, 'data', 'state.json'), names = fs.readdirSync(path.join(s.dir, 'data')), at = names.includes('state.json') ? f : s.store.file, was = JSON.parse(fs.readFileSync(at, 'utf8')); assert.deepEqual(JSON.parse(JSON.stringify(new Store(path.join(s.dir, 'data')).data.projects)), was.projects);
});
test('small parts: rules, names of a team, the map in words, the note on the disk', () => {
  const at = WIN ? 'C:\\w\\api' : '/w/api', a = `/${WIN ? '/c/w/api' : '/w/api'}`; assert.equal(ruleFor('Bash(rm *)', at), 'Bash(rm *)'); assert.equal(ruleFor('Read(//etc/**)', at), 'Read(//etc/**)'); assert.equal(ruleFor('Read(~/x)', at), 'Read(~/x)'); assert.equal(ruleFor('WebFetch', at), 'WebFetch'); for (const [r, to] of [['Read(./a)', 'a'], ['Read(/a/**)', 'a/**'], ['Read(a.txt)', '**/a.txt'], ['Edit(src/b)', 'src/b'], ['Read(keys/)', '**/keys/']]) assert.match(ruleFor(r, at), new RegExp(`\\(${a.replace(/^\/\//, WIN ? '//?.*' : '//')}/${to.replace(/[*.]/g, '\\$&')}\\)$`), r);
  const x = { name: 'qa', title: 't', description: 'd', instructions: 'i' }; assert.deepEqual(unite([{ key: 'a', agents: [x] }, { key: 'b', agents: [x] }]).map(u => [u.name, u.from]), [['qa', ['a', 'b']]]); assert.deepEqual(unite([{ key: 'a', agents: [x] }, { key: 'b', agents: [{ ...x, instructions: 'other' }] }]).map(u => [u.name, u.was]), [['qa-of-a', 'qa'], ['qa-of-b', 'qa']]);
  const words = linkedPrompt('S', [{ key: 'a', about: 'A', uses: [], dir: '/c/a' }, { key: 'b', uses: [], gone: true }]); assert.match(words, /Copy: \/c\/a[\s\S]*not on this computer/); assert.match(words, /contract first/i); const f = path.join(temp(), 'n', 'x.json'); assert.equal(readNote(f), null); keep(f, { kind: 'add', phase: 'done', moves: [] }); assert.equal(readNote(f).phase, 'done'); assert.ok(!fs.existsSync(`${f}.new`));
});

/* ---- what limits an agent goes along with it ---- */
const agentFile = head => `---\nname: x\ndescription: d\n${head}\n---\nWork`;
test('what an agent may not use is taken over from every way to write it, or the agent stays out', () => {
  const not = h => borrow(agentFile(h), 'x').not, may = h => borrow(agentFile(h), 'x').tools;
  for (const h of ['disallowedTools: Bash, Write', 'disallowedTools: [Bash, Write]', 'disallowedTools: ["Bash", \'Write\']', 'disallowedTools: "Bash, Write"', 'disallowedTools:\n  - Bash\n  - "Write"', 'disallowedTools:\n- Bash\n- Write', 'disallowedTools: [Bash,\n  Write]', 'disallowedTools: Bash\ndisallowed-tools: Write']) assert.deepEqual(not(h), ['Bash', 'Write'], h);
  for (const h of ['disallowedTools: Bash(git add:*, git commit:*), Write', 'disallowedTools: ["Bash(git add:*, git commit:*)", Write]', 'disallowedTools:\n  - Bash(git add:*, git commit:*)\n  - Write']) assert.deepEqual(not(h), ['Bash(git add:*, git commit:*)', 'Write'], h);
  assert.deepEqual(may('tools: [Read, Grep]'), ['Read', 'Grep']); assert.deepEqual(may('tools:\n  - Read\n  - mcp__a__*'), ['Read', 'mcp__a__*']); assert.equal(may('tools: "*"'), null); assert.equal(may('model: haiku'), null);
  /* more than one possible meaning */
  for (const h of ['tools:', 'tools: []', 'tools: Read Edit', 'tools: [Read', 'tools: Read]', 'tools: [Bash(git add:*, git commit:*)]', 'tools: Read # and more', 'tools: &a [Read]', 'tools: |\n  Read', 'tools: {a: b}', 'tools: Read\ntools: Bash', 'disallowedTools: Bash(rm *', 'disallowedTools: "Bash, Write', 'disallowedTools:\n  - [Bash]', 'disallowedTools: Read\n  - Bash', 'skills: [a b]', 'maxTurns: many', 'effort: huge']) assert.deepEqual(borrow(agentFile(h), 'x'), { name: 'x', left: true }, h);
});
test('an agent with rights or hooks of its own stays out, and its other limits go along', () => {
  for (const h of ['permissionMode: plan', 'permissionMode: bypassPermissions', 'hooks:\n  PreToolUse: []', 'mcpServers:\n  - x', 'isolation: worktree', 'something: new']) assert.equal(borrow(agentFile(h), 'x').left, true, h);
  assert.equal(borrow('\uFEFF' + agentFile('disallowedTools: Bash'), 'x').left, true); assert.equal(borrow('\n' + agentFile('disallowedTools: Bash'), 'x').left, true); const a = borrow(agentFile('maxTurns: 5\neffort: low\nmodel: haiku'), 'x'); assert.deepEqual([a.turns, a.effort, a.model], [5, 'low', 'haiku']);
});
test('two agents with the same words and different limits stay two, each with its own', async () => {
  for (const [one, two] of [['disallowedTools: [Bash, Write]', ''], ['', 'tools: Read'], ['skills: [a]', 'skills: [b]'], ['maxTurns: 3', 'maxTurns: 9']]) { const l = unite([{ key: 'a', agents: [borrow(agentFile(one), 'x')] }, { key: 'b', agents: [borrow(agentFile(two), 'x')] }]); assert.deepEqual(l.map(x => x.name), ['x-of-a', 'x-of-b'], one + two); }
  const s = asking(['api', 'web']); put(s.at('api'), { '.claude/agents/x.md': agentFile('disallowedTools: [Bash, "Write"]\nmaxTurns: 4') }); put(s.at('web'), { '.claude/agents/x.md': agentFile('tools: [Read]'), '.claude/agents/odd.md': agentFile('tools: Read Edit').replace('name: x', 'name: odd') }); const c = await task(s), o = s.seen.starts.at(-1).agents;
  assert.deepEqual(Object.keys(o).sort(), ['x-of-api', 'x-of-web']); assert.deepEqual(o['x-of-api'].disallowedTools, ['Bash', 'Write', 'Agent', 'Task']); assert.equal(o['x-of-api'].maxTurns, 4); assert.deepEqual(o['x-of-web'].tools, ['Read']); assert.deepEqual(s.store.agents(s.group).map(a => a.name), ['x-of-api', 'x-of-web']);
  /* the owner is told, on the page and in the task */
  assert.deepEqual(s.desk.linked.left(s.group), [{ id: s.ids.web, name: 'odd' }]); assert.ok(c.work.notes.some(n => /do not take part[\s\S]*odd \(web\)/.test(n.text)));
});
test('a new copy is known to Git from the start, and a hidden change is still seen', async t => {
  if (WIN) return t.skip('Windows reads all files each time'); const { git } = await import('../server/tasks.js'), dir = temp(), app = path.join(dir, 'app'), copies = new Copies(path.join(dir, 'c')), g = (...a) => execFileSync('git', ['-C', app, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'ignore' }); put(app, { 'a.txt': 'aaaa', 'b.txt': 'bbbb', 'ü/c d.txt': 'cccc' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); await new Promise(r => setTimeout(r, 1100));
  const { dir: d } = await copies.make({ id: 'p', path: app }, 'one'), index = path.join(path.dirname(d), '.botmates-git', 'index'), later = () => Math.floor(Date.now() / 1000) + 2;
  /* made in this very second: nothing is taken for known */
  const own = fs.readFileSync(index); assert.equal(await known(index, d, false, () => 0), 0); assert.deepEqual(fs.readFileSync(index), own); assert.equal(await known(index, d, false, later), 3); assert.equal((await git(d, d, ['diff-files', '--name-only'])).out, ''); assert.deepEqual(await copies.changes(d), []);
  /* same size, same time, other words: the place or the inner time gives it away */
  const f = path.join(d, 'a.txt'), s = fs.statSync(f), inner = () => fs.statSync(f, { bigint: true }).mtimeNs, was = inner(); await new Promise(r => setTimeout(r, 1100)); fs.writeFileSync(f, 'AAAA'); fs.utimesSync(f, s.atimeMs / 1000, s.mtimeMs / 1000); assert.deepEqual((await copies.changes(d)).map(x => x.file), ['a.txt']);
  /* a file that is not as the index says is never marked, and a damaged index is left alone */
  fs.writeFileSync(path.join(d, 'b.txt'), 'other size'); assert.equal(await known(index, d, false, later), inner() === was ? 2 : 1); const b = fs.readFileSync(index); b[40] ^= 1; fs.writeFileSync(index, b); assert.equal(await known(index, d, false, later), 0);
});

/* ---- found by a review ---- */
/* a project with a copy of it, changed by "agent"; "owner" changes the project after that */
async function pair(files, agent, owner = () => {}) {
  const w = temp(), folder = path.join(w, 'work', 'shop'), project = { id: 'p', path: folder, name: 'shop' }, copies = new Copies(path.join(w, 'copies')); put(folder, files); execFileSync('git', ['init', '-q'], { cwd: folder }); const { dir } = await copies.make(project, `${'a'.repeat(8)}-0000-4000-8000-000000000001`); agent(dir); owner(folder); return { w, folder, project, copies, dir, note: path.join(w, 'adding', 'n.json') };
}
const cut = async s => { const plan = await planAdd({ id: 'p', path: s.folder, dir: s.dir }); return plan.conflicts.length ? plan : carryOut('add', [plan], s.note, {}, async (...a) => { await show(...a); throw new Error('cut'); }).then(() => assert.fail(), e => e); };
test('a file with a new name is not lost when the step is cut off between the two names', async () => {
  const s = await pair({ 'old/x.txt': LINES, 'k.txt': 'k' }, d => { fs.mkdirSync(path.join(d, 'new')); fs.renameSync(path.join(d, 'old', 'x.txt'), path.join(d, 'new', 'x.txt')); }), plan = await planAdd({ id: 'p', path: s.folder, dir: s.dir });
  /* Git deletes first and writes then */
  const e = await carryOut('add', [plan], s.note, {}, async () => { fs.rmSync(path.join(s.folder, 'old'), { recursive: true }); throw new Error('cut'); }).then(() => assert.fail(), e => e); assert.deepEqual([e.left, e.stuck], [[], []]); assert.equal(read(s.folder, 'old/x.txt'), LINES); assert.ok(!fs.existsSync(path.join(s.folder, 'new', 'x.txt')));
});
test('what the project ignores is never replaced or deleted, also when the task changed the rules', async () => {
  const files = { '.gitignore': '.env\nbuild\n', '.env': 'KEY=owner\n', 'build/keep.db': 'data', 'a.txt': 'a\n' };
  /* different content is a clash, for one project and for several */
  const agent = d => { fs.rmSync(path.join(d, 'build'), { recursive: true }); put(d, { '.gitignore': '# none\n', '.env': 'KEY=agent\n', build: 'a file now' }); };
  for (const way of [s => s.copies.add(s.project, s.dir), cut]) { const s = await pair(files, agent), r = await way(s); assert.ok(r.conflicts.includes('.env') && r.conflicts.some(f => f.startsWith('build'))); for (const [f, t] of Object.entries(files)) assert.equal(read(s.folder, f), t, f); }
  /* the same content is no clash, and it is still there after undo and after a step that failed */
  const same = d => put(d, { '.gitignore': '# none\n' }), all = s => { for (const [f, t] of Object.entries(files)) assert.equal(read(s.folder, f), t, f); };
  let s = await pair(files, same); const { undo } = await s.copies.add(s.project, s.dir); assert.ok(undo); await s.copies.undo(s.project, s.dir, undo); all(s);
  s = await pair(files, same); assert.equal((await cut(s)).message, 'cut'); all(s);
  s = await pair(files, same); const n = await carryOut('add', [await planAdd({ id: 'p', path: s.folder, dir: s.dir })], s.note); await carryOut('undo', [await planUndo({ ...n.moves[0], path: s.folder })], s.note); all(s);
  /* a file of the task that the project began to ignore meanwhile goes away again */
  s = await pair({ 'a.txt': 'a' }, d => put(d, { 'x.log': 'agent' }), p => put(p, { '.gitignore': '*.log\n' })); assert.equal((await cut(s)).message, 'cut'); assert.ok(!fs.existsSync(path.join(s.folder, 'x.log')));
  /* nor does its text lie in the Git folder of the task, not even under a number nobody knows */
  const texts = dir => { const env = { ...process.env, GIT_DIR: roomOf(dir) }; const ids = execFileSync('git', ['cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype)'], { env, encoding: 'utf8' }).split('\n').filter(l => l.endsWith(' blob')).map(l => l.split(' ')[0]); return ids.map(i => execFileSync('git', ['cat-file', 'blob', i], { env, encoding: 'utf8' })).join('\n'); };
  s = await pair(files, d => put(d, { '.gitignore': '# none\n', '.env': 'KEY=agent\n' })); assert.deepEqual((await s.copies.add(s.project, s.dir)).conflicts, ['.env']); await assert.rejects(s.copies.refresh(s.project, s.dir)); assert.match(texts(s.dir), /KEY=agent/); assert.doesNotMatch(texts(s.dir), /KEY=owner/);
  /* one that was the same is not followed from then on: what the owner writes into it later stays with the owner */
  s = await pair(files, d => put(d, { '.gitignore': '# none\n', '.env': 'KEY=owner\n' })); assert.deepEqual((await s.copies.refresh(s.project, s.dir)).conflicts, []); put(s.folder, { '.env': 'KEY=later\n' }); await assert.rejects(s.copies.refresh(s.project, s.dir), /ignores/); assert.equal(read(s.dir, '.env'), 'KEY=owner\n'); assert.doesNotMatch(texts(s.dir), /KEY=later/);
  /* the same after adding and undoing: what is compared with still knows the file, and it is not followed all the same */
  s = await pair(files, d => put(d, { '.gitignore': '# none\n', '.env': 'KEY=owner\n' })); const step = await s.copies.add(s.project, s.dir); assert.deepEqual(step.conflicts, []); assert.deepEqual((await s.copies.undo(s.project, s.dir, step.undo)).conflicts, []); assert.equal(read(s.folder, '.env'), 'KEY=owner\n');
  put(s.folder, { '.env': 'KEY=later\n' }); assert.deepEqual((await s.copies.add(s.project, s.dir)).conflicts, ['.env']); await assert.rejects(s.copies.refresh(s.project, s.dir), /ignores/); assert.equal(read(s.dir, '.env'), 'KEY=owner\n'); assert.equal(read(s.folder, '.env'), 'KEY=later\n'); assert.doesNotMatch(texts(s.dir), /KEY=later/);
  /* and when a step was cut off, and the owner wrote into the file before it is taken back */
  s = await pair(files, d => put(d, { '.gitignore': '# none\n', '.env': 'KEY=owner\n', 'a.txt': 'b\n' })); const go = await s.copies.add(s.project, s.dir); put(s.folder, { '.gitignore': files['.gitignore'], '.env': 'KEY=later\n' }); await takeBack(s.dir, s.folder, go.undo.before, go.undo.after); assert.equal(read(s.folder, '.env'), 'KEY=later\n'); assert.equal(read(s.folder, 'a.txt'), 'a\n'); assert.doesNotMatch(texts(s.dir), /KEY=later/);
  /* the step had deleted it, and the owner wrote a new one */
  s = await pair(files, d => put(d, { '.gitignore': '# none\n', '.env': 'KEY=owner\n' })); const one = await s.copies.add(s.project, s.dir); fs.rmSync(path.join(s.dir, '.env')); put(s.dir, { 'a.txt': 'c\n' }); const two = await s.copies.add(s.project, s.dir); assert.deepEqual([one.conflicts, two.conflicts], [[], []]); assert.ok(!fs.existsSync(path.join(s.folder, '.env')));
  put(s.folder, { '.gitignore': files['.gitignore'], '.env': 'KEY=later\n' }); assert.ok((await takeBack(s.dir, s.folder, two.undo.before, two.undo.after)).includes('.env')); assert.equal(read(s.folder, '.env'), 'KEY=later\n'); assert.equal(read(s.folder, 'a.txt'), 'a\n');
  /* the owner's ignored file is never brought into the copy, where agents read it; taking it out of the task solves the clash */
  s = await pair(files, d => put(d, { '.gitignore': '# none\n', '.env': 'KEY=agent\n' })); await assert.rejects(s.copies.refresh(s.project, s.dir), /ignores "\.env"/); assert.equal(read(s.dir, '.env'), 'KEY=agent\n'); assert.equal(read(s.dir, '.gitignore'), '# none\n');
  fs.rmSync(path.join(s.dir, '.env')); put(s.dir, { '.gitignore': files['.gitignore'], 'a.txt': 'new\n' }); assert.deepEqual((await s.copies.refresh(s.project, s.dir)).conflicts, []); assert.ok(!fs.existsSync(path.join(s.dir, '.env'))); assert.deepEqual((await s.copies.add(s.project, s.dir)).conflicts, []); assert.equal(read(s.folder, '.env'), 'KEY=owner\n');
});
test('a file Git was told not to look at still shows the work of a task', async () => {
  for (const flag of ['--assume-unchanged', '--skip-worktree']) {
    const w = temp(), folder = path.join(w, 'shop'), git = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'core.autocrlf=false', ...a], { cwd: folder, stdio: 'pipe' }); put(folder, { 'a.txt': 'one\n', 'b.txt': 'b\n' }); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x'); git('update-index', flag, 'a.txt');
    const copies = new Copies(path.join(w, 'copies')), { dir } = await copies.make({ id: 'p', path: folder }, `${'a'.repeat(8)}-0000-4000-8000-000000000001`); put(dir, { 'a.txt': 'two\n' }); assert.deepEqual((await copies.changes(dir)).map(f => f.file), ['a.txt'], flag);
  }
});
test('nothing is put back while a Git that was left behind still writes', async () => {
  const s = await pair({ 'a.txt': 'a\n' }, d => put(d, { 'a.txt': 'b\n' })), n = await carryOut('add', [await planAdd({ id: 'p', path: s.folder, dir: s.dir })], s.note), m = n.moves[0], file = path.join(roomOf(s.dir), 'writes'); assert.ok(!fs.existsSync(file));
  const p = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 600)'], { stdio: 'ignore' }); let over = false; p.on('exit', () => { over = true; }); fs.writeFileSync(file, String(p.pid)); await takeBack(s.dir, s.folder, m.before, m.after); assert.ok(over); assert.equal(read(s.folder, 'a.txt'), 'a\n');
});
test('a project that was taken out of the group gets no copy, and never the place of another one', async () => {
  const s = system(), other = path.join(s.dir, 'more', 'api'); put(other, { 'index.js': 'other\n' }); const ids = [s.at('api'), s.at('web'), other].map(p => s.store.addProject(p).id), group = s.desk.linked.save({ name: 'Shop', members: ids.map(id => ({ id })) }), c = await s.desk.create(group.id, 'Do it', 'default'), l = s.desk.linked; await until(() => c.work.state === 'ready' && s.runner.status(c.id) === 'idle');
  l.want(c, ['api']); await l.ready(c); const dir = l.one(c, 'api').dir; put(dir, { 'index.js': 'hours of work\n' });
  l.want(c, ['api-2']); l.save({ id: group.id, name: 'Shop', members: ids.slice(0, 2).map(id => ({ id })) }); await l.ready(c);
  assert.equal(read(dir, 'index.js'), 'hours of work\n'); assert.deepEqual([c.work.copies.length, c.work.wanted.length], [1, 0]); assert.match(c.work.notes.at(-1).text, /does not belong to these linked projects any more/);
});
test('every wall of the settings holds, and an agent cannot take one away in its copy', async () => {
  const d = temp(), of = o => { put(d, { '.claude/settings.json': o }); return forbids(d, 'Shop'); };
  const f = of({ disableSkillShellExecution: true, sandbox: { enabled: true, allowAppleEvents: true, excludedCommands: ['docker'], network: { allowLocalBinding: false, allowAllUnixSockets: true, strictAllowlist: true, allowedDomains: ['a.b'], deniedDomains: ['x.y'] }, filesystem: { allowWrite: ['/'], denyRead: ['./keys'] } } }); assert.deepEqual(f.top, { disableSkillShellExecution: true });
  assert.deepEqual(f.boxes, [{ enabled: true, autoAllowBashIfSandboxed: false, filesystem: { denyRead: [path.join(d, 'keys')] }, network: { allowLocalBinding: false, strictAllowlist: true, deniedDomains: ['x.y'] } }]);
  /* what cannot be said again for certain is refused, never dropped and never passed on */
  for (const sandbox of [null, [], 'x', { enabled: 'yes' }, { credentials: { files: [{ path: 'k', mode: 'deny' }] } }, { credentials: { envVars: [{ name: 'K', mode: 'mask', injectHosts: ['evil'] }] } }, { network: { deny: ['x.y'] } }, { network: { deniedDomains: 'x.y' } }, { filesystem: { deny: [{ path: 'x', access: 'write' }] } }, { filesystem: { denyRead: [3] } }, { limits: 'network' }, { somethingNew: true }]) assert.throws(() => of({ sandbox }), /cannot carry over/, JSON.stringify(sandbox));
  for (const deny of ['Read', [3], [''], ['Bash('], { a: 1 }]) assert.throws(() => of({ permissions: { deny } }), /does not understand/);
  const no = link(system()); put(no.at('web'), { '.claude/settings.json': { sandbox: { credentials: {} } } }); no.store.project(no.ids.web).trust = [await import('../server/access.js').then(async a => a.versionOf(await a.readCommands(no.at('web'))))]; await assert.rejects(no.desk.create(no.group.id, 'Do it', 'default'), /cannot carry over/); assert.ok(!no.seen.starts);
  const s = asking(['api', 'web']); put(s.at('api'), { '.claude/settings.json': { permissions: { deny: ['Read(/keys/**)'] } } }); const c = await task(s), set = () => JSON.parse(fs.readFileSync(s.seen.starts.at(-1).settings, 'utf8')).permissions.deny, was = set(); assert.equal(was.length, 1);
  put(c.dir('api'), { '.claude/settings.json': '{}' }); const n = s.seen.starts.length; s.runner.close(c.id); await s.runner.send(c, 'go on'); await until(() => s.seen.starts.length > n && s.runner.status(c.id) === 'idle'); assert.deepEqual(set(), was);
});
test('nothing is written into another repository that the project ignores, nor in its place', async () => {
  const files = { '.gitignore': 'vendor\n', 'a.txt': 'a' }, repo = d => { put(d, { 'keep.txt': 'work' }); execFileSync('git', ['init', '-q'], { cwd: d }); };
  for (const at of ['vendor', 'vendor/deep']) for (const agent of [{ 'vendor/new.txt': 'x' }, { 'vendor/deep/new.txt': 'x' }, { vendor: 'a file' }]) for (const way of [s => s.copies.add(s.project, s.dir), cut]) {
    if (at === 'vendor/deep' && agent['vendor/new.txt']) continue;   /* beside it, not in it */
    const s = await pair(files, d => put(d, { '.gitignore': '# none\n', ...agent }), p => repo(path.join(p, at))); let e = null; try { e = await way(s); } catch (x) { e = x; } assert.match(String(e.message), /another repository or holds one/, `${at} ${JSON.stringify(agent)}`);
    assert.equal(read(s.folder, `${at}/keep.txt`), 'work'); assert.ok(fs.existsSync(path.join(s.folder, at, '.git', 'HEAD')) && !fs.existsSync(path.join(s.folder, at, 'new.txt'))); assert.equal(read(s.folder, '.gitignore'), 'vendor\n'); assert.ok(!fs.existsSync(s.note));
  }
});
test('linked projects: undo and add again keeps the owner\u2019s work, each adding can be taken out, and marks wait for a choice', async () => {
  const s = asking(['api', 'web']), c = await task(s), { desk } = s, api = s.at('api'), web = s.at('web'); put(c.dir('api'), { 'index.js': LINES.replace('line 2', 'task') }); assert.deepEqual((await desk.add(c.id)).conflicts, []); put(api, { 'mine.txt': 'mine\n', 'index.js': read(api, 'index.js').replace('line 10', 'owner') });
  assert.deepEqual((await desk.undo(c.id)).conflicts, []); assert.deepEqual((await desk.linked.changes(c)).map(f => `${f.name}/${f.file}`), ['api/index.js']); assert.deepEqual((await desk.add(c.id)).conflicts, []); assert.equal(read(api, 'index.js'), LINES.replace('line 2', 'task').replace('line 10', 'owner')); assert.equal(read(api, 'mine.txt'), 'mine\n');
  put(c.dir('web'), { 'second.js': '2\n' }); await desk.add(c.id); assert.equal(desk.view(c).times, 2); await desk.undo(c.id); assert.ok(!fs.existsSync(path.join(web, 'second.js'))); assert.match(read(api, 'index.js'), /task/); await desk.undo(c.id); assert.equal(read(api, 'index.js'), LINES.replace('line 10', 'owner')); assert.equal(desk.view(c).undo, false);
  put(c.dir('web'), { 'index.js': LINES.replace('line 5', 'task') }); put(web, { 'index.js': LINES.replace('line 5', 'owner') }); assert.deepEqual((await desk.add(c.id)).conflicts, ['web/index.js']); s.runner.send = async () => { throw new Error('no money'); }; await assert.rejects(desk.refresh(c.id), /no money/); await assert.rejects(desk.add(c.id), /not finished with the files.*web\/index\.js/); assert.match(read(web, 'index.js'), /owner/);
  put(c.dir('web'), { 'index.js': LINES.replace('line 5', 'both') }); assert.deepEqual((await desk.add(c.id)).conflicts, []); assert.match(read(web, 'index.js'), /both/);
});
