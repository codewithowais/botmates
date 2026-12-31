/* What helps while writing a task: the files that go with it, and the list after "/". The page's own code runs here, on the few parts of a page it needs. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL('../web/' + f, import.meta.url), 'utf8'), wait = (ms = 5) => new Promise(r => setTimeout(r, ms));
class Part extends EventTarget {
  constructor(tag, props = {}, ...kids) { super(); this.tag = tag; this.kids = []; this.dataset = {}; this.value = ''; this.selectionStart = 0; this.classList = { add() {}, remove() {}, toggle() {} }; Object.assign(this, props); this.append(...kids); }
  append(...kids) { for (const k of kids.flat()) if (k instanceof Part) { k.parentNode = this; this.kids.push(k); } else if (k) this.kids.push(k); }
  replaceChildren(...kids) { this.kids = []; this.append(...kids); }
  before(n) { n.parentNode = this.parentNode; } remove() { this.parentNode = null; }
  get children() { return this.kids.filter(k => k instanceof Part); } get isConnected() { return !!this.root || !!this.parentNode?.isConnected; }
  dispatchEvent(e) { this['on' + e.type]?.(e); return super.dispatchEvent(e); }
  setAttribute(k, v) { (this.said ||= {})[k] = v; } removeAttribute() {} scrollIntoView() {} focus() {} querySelector() { return null; } querySelectorAll() { return []; } closest() { return null; }
}
const el = (tag, props, ...kids) => new Part(tag, props, ...kids), guard = f => async (...a) => { try { return await f(...a); } catch (e) { guard.last = e.message; } };
const piece = (file, from) => { const s = read(file), at = s.indexOf(from); assert.ok(at >= 0, from); const pad = /^ */.exec(from)[0]; return s.slice(at, s.indexOf(`\n${pad}}\n`, at) + pad.length + 2); };
class FileReader { readAsDataURL(f) { setTimeout(() => { this.result = 'data:,' + f.name; this.onload(); }); } }

test('files added to a new task are still there after a look at another page, and go with it', async () => {
  let up = Promise.resolve(), work = () => {}; const sent = [], post = async (url, b) => { await up; return { path: `/up/${b.name}` }; };
  const attach = new Function('el', 'guard', 'post', 'toast', 'icon', 'own', 'pic', 'nameOf', 'canPick', 'ATTACHED', 'FileReader', piece('more.js', '  function attach(') + 'return attach;')(el, guard, post, () => {}, () => '', s => s, () => '', f => f, true, '\n\nAttached files:\n', FileReader);
  const drafts = new Map(), draftFiles = new Map(), names = ['el', 'icon', 'drafts', 'draftFiles', 'extra', 'guard', 'stopListening', 'placeOf', 'jobs', 'busyOn', 'startTask', 'grows', 'mic', 'toast', 'newTask', 'begin', 'state', 'guiding', 'guide', 'ideas', 'starters', 'room', '$', 'sends'];
  const app = read('app.js'), more = /^const asking = .*$/m.exec(app)?.[0] || ''; const ask = new Function(...names, `let coach = null; ${more}\n${piece('app.js', 'function ask(p) {')}; return ask;`)(el, () => '', drafts, draftFiles, { hints() {}, attach }, guard, () => {}, () => 0, new Map(), (b, p) => p, async v => { await work(); sent.push(v); }, () => {}, () => el('i'), () => {}, () => {}, () => {}, {}, () => false, () => {}, () => [], () => el('div'), () => {}, () => null, () => false);
  const show = id => { const s = ask({ id, agents: [] }), form = s.children[0], find = (n, f) => f(n) ? n : n.children.map(k => find(k, f)).find(Boolean); s.root = true; return { t: find(s, n => n.id === 'ask'), pick: find(s, n => n.type === 'file'), row: () => 0, go: () => form.onsubmit({ preventDefault() {} }), leave: () => { s.root = false; } }; };
  const add = (a, ...n) => { a.pick.files = n.map(name => ({ name, size: 1 })); a.pick.onchange(); }, type = (a, s) => { a.t.value = s; a.t.oninput(); };
  let a = show('p1'); type(a, 'Build it'); add(a, 'plan.pdf'); await wait(); a.leave();
  let b = show('p2'); type(b, 'Other'); await b.go(); assert.deepEqual(sent, ['Other']); b.leave();   /* the files of one project never go with another */
  a = show('p1'); assert.equal(a.t.value, 'Build it');
  /* one that is still on its way when the page is left comes too, whether the page is open again by then or not */
  let off; up = new Promise(r => { off = r; }); add(a, 'late.png'); await wait(); a.leave(); off(); await wait(); a = show('p1'); up = new Promise(r => { off = r; }); add(a, 'later.png'); await wait(); a.leave(); a = show('p1'); off(); await wait();
  /* it could not start: words and files are there again, each once */
  work = () => { throw new Error('No room.'); }; sent.length = 0; await a.go(); assert.equal(guard.last, 'No room.'); assert.equal(a.t.value, 'Build it'); a.leave(); a = show('p1'); work = () => {};
  await a.go(); assert.deepEqual(sent, ['Build it\n\nAttached files:\n- /up/plan.pdf\n- /up/late.png\n- /up/later.png']);
  a.leave(); a = show('p1'); assert.equal(a.t.value, ''); type(a, 'Next'); await a.go(); assert.equal(sent[1], 'Next');   /* what was sent is not sent again */
});

test('the list after "/" is asked for each time it opens, shows the old one meanwhile, and forgets a failed answer', async () => {
  const asked = []; let have = ['one'], gate = null, bad = false; const api = async (m, url) => { asked.push(url); const h = have; if (gate) await gate; if (bad) throw new Error('gone'); return h.map(name => ({ name, about: '' })); };
  const state = { projects: [{ id: 'p1', agents: [{ name: 'qa' }] }, { id: 'p2', agents: [] }] }; let id = 'p1', off;
  const hints = new Function('el', 'api', 'state', 'label', 'jobOf', 'seal', 'own', 'combo', 'points', 'skills', piece('more.js', '  function hints(') + 'return hints;')(el, api, () => state, s => s, () => '', () => '', s => s, () => {}, () => {}, new Map());
  const area = el('textarea'), box = el('div'); hints(area, box, () => id); const list = box.children[0], names = () => list.hidden ? null : list.children.map(b => b.children[0].children[0].kids[0]);
  const type = async s => { area.value = s; area.selectionStart = s.length; area.dispatchEvent(new Event('input')); await wait(1); }, leave = () => area.dispatchEvent(new Event('blur'));
  await type('/'); assert.deepEqual(names(), ['/one']); await type('/o'); await type('/ox'); assert.equal(names(), null); await type('/o'); assert.deepEqual(names(), ['/one']); assert.equal(asked.length, 1);   /* once while it is open, not at each letter */
  /* a skill came in the meantime: the old list first, then the new one */
  await type(''); have = ['one', 'two']; gate = new Promise(r => { off = r; }); await type('/'); assert.deepEqual(names(), ['/one']); off(); await wait(1); assert.deepEqual(names(), ['/one', '/two']); assert.equal(asked.length, 2); gate = null;
  /* the owner looked away: an answer that comes then opens nothing */
  leave(); have = ['three']; gate = new Promise(r => { off = r; }); await type('/'); leave(); off(); await wait(1); assert.equal(names(), null); gate = null; await type('/'); assert.deepEqual(names(), ['/three']);
  /* no answer: the old list stays; where there was none, it is asked for again */
  await type(''); bad = true; await type('/'); assert.deepEqual(names(), ['/three']); await type(''); id = 'p2'; await type('/'); assert.equal(names(), null); bad = false; have = ['four']; await type(''); await type('/'); assert.deepEqual(names(), ['/four']);
  /* the line that was chosen stays chosen when the fresh list comes */
  const chosen = () => names()[list.children.findIndex(b => b.said['aria-selected'])]; await type(''); have = ['aaa', 'five', 'four']; gate = new Promise(r => { off = r; }); await type('/f'); assert.equal(chosen(), '/four'); off(); await wait(1); assert.deepEqual(names(), ['/five', '/four']); assert.equal(chosen(), '/four'); await type('/fi'); assert.equal(chosen(), '/five'); await type('@'); assert.equal(names(), null);
});
