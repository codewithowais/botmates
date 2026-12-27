import { readFileSync } from 'node:fs'; /* The friendly side: what the bots do when nobody has work, the titles in the library, and a marketplace that speaks the language of the page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reader, flat } from '../web/lang.js';
import { APPS } from '../server/apps.js';
import { ownSkills } from '../server/market.js';
import { ROLES } from '../server/library.js';
import { Shelf, templates } from '../server/home.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('the whole marketplace and every finished app has its words in each language', () => {
  const words = [...ownSkills().flatMap(s => [s.title, s.about, s.group]), ...ROLES.map(r => r.title.split(': ').pop()), ...APPS.flatMap(a => [a.about, a.group]), ...templates().map(t => t.about)]; assert.ok(words.every(Boolean) && words.length > 150);
  for (const f of fs.readdirSync(path.join(ROOT, 'web/lang'))) { const known = flat(JSON.parse(read(`web/lang/${f}`))); assert.deepEqual([...new Set(words)].filter(w => !Object.hasOwn(known, w)), [], f); }
});

test('a sentence made of parts is found with its parts', () => {
  const look = reader(flat(JSON.parse(read('web/lang/ur-Latn.json')))), own = s => assert.notEqual(look(s), s, s);
  for (const s of ['1 check failed: build', '3 checks running: build, test', 'All 4 checks passed', 'This kind of file often holds keys or passwords. It stays here unless you mark it.', 'It seems to contain an API key. It stays here unless you mark it.', 'a.env, b.env were sent earlier. Leaving them out now takes them out of the newest state only: the history of the branch on GitHub keeps what was sent. If a real key or password was in there, replace it.', '2 files with changes you have not committed', '1 changed file in this task', 'Pull request #12 is open.', '3 looks of agents', '2 folders are not on this computer', 'Give the 3 comments to the team too', 'The update to 0.9.0 did not finish. BotMates stayed on 0.8.0.']) own(s);
  /* a longer sentence with the same start is not cut into the short one */
  assert.match(look('Not sent: 1 file. If the task needs them, it may not work on GitHub without them.'), /GitHub par shayad na chale\.$/);
});

test('a screenshot in the library has the words QA wrote under it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alive-')); try {
    for (const f of ['shot-1.png', 'shot-2.png']) fs.writeFileSync(path.join(dir, f), 'x');
    const store = { data: { projects: [{ id: 'p' }], made: [], chats: [{ id: 'a' }, { id: 'c', proof: [{ alt: 'The coupon lowers the total', path: path.join(dir, 'shot-1.png') }, { alt: '', path: path.join(dir, 'shot-2.png') }] }] } };
    const list = new Shelf(store, { proofDir: () => dir }).list((p, f) => f), of = n => list.find(f => f.name === n).title; assert.equal(of('shot-1.png'), 'The coupon lowers the total'); assert.equal(of('shot-2.png'), undefined);
    /* a second task with a picture of the same name keeps its own words, or none */
    fs.mkdirSync(path.join(dir, 'other')); fs.writeFileSync(path.join(dir, 'other', 'shot-1.png'), 'y');
    assert.deepEqual(new Shelf(store, { proofDir: () => dir }).list((p, f) => f).filter(f => f.name === 'shot-1.png').map(f => [path.basename(path.dirname(f.file)) === 'other', f.title]).sort(), [[false, 'The coupon lowers the total'], [true, undefined]]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('what the bots do out of boredom ends, and moves only what the graphics chip can move', () => {
  const css = read('web/life.css'), js = read('web/life.js'), times = [.../IDLE = \{ (.+?) \}/.exec(js)[1].matchAll(/(\w+): (\d+)/g)]; assert.equal(times.length, 3);
  for (const [, name, ms] of times) for (const m of css.matchAll(new RegExp(`\\[data-does=${name}\\][^{}]*\\{animation:([^}]+)\\}`, 'g'))) { assert.doesNotMatch(m[1], /infinite/); const [long, wait = 0] = [...m[1].matchAll(/([\d.]+)s/g)].map(x => Number(x[1])), times2 = Number(/ (\d)$/.exec(m[1])?.[1] || 1); assert.ok((long * times2 + wait) * 1000 <= Number(ms), `${name}: ${m[1]}`); }
  for (const k of ['peep', 'lean1', 'toss', 'watch1', 'yawn1', 'sleepy', 'wide']) { const at = css.indexOf(`@keyframes ${k}{`); assert.ok(at > 0, k); let i = css.indexOf('{', at), deep = 0; const from = i; do { if (css[i] === '{') deep++; if (css[i] === '}') deep--; i++; } while (deep); for (const [, p] of css.slice(from + 1, i).matchAll(/[{;]([a-z-]+):/g)) assert.match(p, /^(transform|opacity|animation-timing-function)$/, k); }
});
/* The parts of a bot have plain names (ball, wide, prop). A rule for one that names no bot would also move a window or a line of the settings with the same name, as in 0.9.0. */
test('the moves of the bots stay with the bots', () => {
  const read = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8'), parts = new Set([...(read('life.js') + read('people.js')).matchAll(/class="([a-z][a-z -]*)"/g)].flatMap(m => m[1].split(' '))); assert.ok(parts.has('wide') && parts.has('ball'));
  const others = ['app.js', 'settings.js', 'board.js', 'cards.js', 'home.js', 'index.html'].map(read).join('\n'), used = n => new RegExp(`(class(Name)?\\s*[=:][^;{}<]{0,80}['" ])${n}['" ]`).test(others) || new RegExp(`dialog\\.${n}\\b`).test(read('style.css')), bad = [];
  for (const [, list] of read('life.css').replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) for (const one of list.split(/,(?![^()]*\))/)) { const m = /^\.([a-z]+)$/.exec(one.trim()); if (m && parts.has(m[1]) && used(m[1])) bad.push(one.trim()); }
  assert.deepEqual(bad, []);
});
