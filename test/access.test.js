/* Everybody can use it: each control has a name, each text can be read, and the language files fit to the page. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reader, flat } from '../web/lang.js';
import { says, tells, proud } from '../web/board.js';
import { ownSkills } from '../server/market.js';
import { templates } from '../server/home.js';
import { ROLES } from '../server/library.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), scripts = dir => fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.js')).map(f => `${dir}/${f}`);

/* prefs.js itself needs the page, so its colours are read from the text */
const ACCENTS = Object.fromEntries([.../ACCENTS = \{(.+?)\};/.exec(read('web/prefs.js'))[1].matchAll(/(\w+): \['(#\w+)', '(#\w+)'\]/g)].map(m => [m[1], [m[2], m[3]]]));

/* Goes through a script: every string and template (places as {}), and every call of el() with its parts as text. */
function scan(code) {
  const words = [], nodes = [], n = code.length; let i = 0;
  const letter = () => { const c = code[i + 1]; if (c === 'u') { const s = String.fromCharCode(parseInt(code.slice(i + 2, i + 6), 16)); i += 6; return s; } i += 2; return c === 'n' ? '\n' : c; };
  const quoted = q => { let s = ''; i++; while (i < n && code[i] !== q) s += code[i] === '\\' ? letter() : code[i++]; i++; words.push(s); };
  const template = () => { let s = ''; i++; while (i < n && code[i] !== '`') { if (code[i] === '\\') s += letter(); else if (code[i] === '$' && code[i + 1] === '{') { i += 2; s += '{}'; walk('}'); i++; } else s += code[i++]; } i++; words.push(s); };
  function walk(end) {
    let depth = 0, last = ''; const open = [];
    while (i < n) {
      const c = code[i]; if (end && c === end && !depth) return;
      if (c === '/' && code[i + 1] === '*') { i = code.indexOf('*/', i) + 2; continue; }
      if (c === '/' && code[i + 1] === '/') { const e = code.indexOf('\n', i); i = e < 0 ? n : e; continue; }
      if (c === "'" || c === '"') { quoted(c); last = 'x'; continue; }
      if (c === '`') { template(); last = 'x'; continue; }
      if (c === '/' && (!last || /[(,=:[!&|?{};>]/.test(last) || /\breturn\s*$/.test(code.slice(i - 8, i)))) { let set = false; i++; while (i < n && (code[i] !== '/' || set)) { if (code[i] === '\\') i++; else if (code[i] === '[') set = true; else if (code[i] === ']') set = false; i++; } i++; last = 'x'; continue; }
      if (c === '(') open.push(/(^|[^\w.])el$/.test(code.slice(Math.max(0, i - 4), i)) ? { from: i + 1 } : null);
      if (c === ')') { const o = open.pop(); if (o) nodes.push({ text: code.slice(o.from, i), at: code.slice(0, o.from).split('\n').length, before: code.slice(Math.max(0, o.from - 90), o.from), after: i }); }
      if (c === '{') depth++; if (c === '}') depth--; if (!/\s/.test(c)) last = c; i++;
    }
  }
  walk(); return { words, nodes };
}
const web = scripts('web').map(f => ({ f, code: read(f) })).map(x => ({ ...x, ...scan(x.code) }));

test('every button and field has a name for a screen reader', () => {
  const without = [];
  for (const { f, code, nodes } of web) for (const { text, at, before, after } of nodes) {
    const tag = /^'(button|input|select|textarea|dialog|iframe)'/.exec(text)?.[1]; if (!tag) continue; if (/type: '(hidden|file)'|hidden: true/.test(text)) continue;
    const named = /ariaLabel|title:|\btitle\b|alt:/.test(text), props = text.replace(/^'\w+'\s*,?\s*/, ''), id = /(?:const|let|,|\[|\()\s*([\w$]+)\s*=\s*(?:\(?\)?\s*=>\s*)?el\($/.exec(before)?.[1] || /([\w$.]+)\s*=\s*el\($/.exec(before)?.[1] || /([\w$]+) = [\w.]+\.map\(\w+ => el\($/.exec(before)?.[1];
    if (named) continue; const esc = id?.replace(/[$.]/g, '\\$&');
    /* a button is named by what is written in it, or by the words given to it later */
    if (tag === 'button') { const kids = props.replace(/^\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}\s*,?\s*/, '').trim(); if (kids && !/^(icon|seal|bot|sign)\([^)]*\)$/.test(kids)) continue; if (esc && new RegExp(`\\b${esc}\\b[^\\n]{0,400}(append|textContent|replaceChildren|aria-label)`).test(code)) continue; }
    /* a field is named by its label: field('Name', x), a row of the settings, or a <label> around it */
    else { if (esc && new RegExp(`${esc}\\.setAttribute\\('aria-label'|field\\([^\\n]*?\\b${esc}\\b|el\\('label'[^\\n]*?\\b${esc}\\b|row\\([^\\n]*?\\b${esc}\\b|htmlFor[^\\n]*?${esc}|el\\('label'[^\\n]*?\\b${esc}\\[`).test(code)) continue; const line = code.slice(code.lastIndexOf('\n', after) + 1, after); /* pairs such as [skill, checkbox] are drawn as a <label> or a row right after */ if (/\bbox: el\($/.test(before) && /field\([^\n]*\.box/.test(code)) continue; if (/\[[\w.]+, el\($/.test(before) && /el\('label'|row\(t\.name/.test(code.slice(after, after + 1500))) continue; if (/(field|row)\([^\n]*$|el\('label'[^\n]*$/.test(line)) continue; }
    without.push(`${f}:${at} ${text.slice(0, 110)}`);
  }
  const html = read('web/index.html');
  for (const m of html.matchAll(/<(button|input|select|textarea|dialog)\b([^>]*)>([\s\S]*?)(?=<\/\1>|<(?:button|input|select|textarea)\b|$)/g)) if (m[1] !== 'dialog' && !/aria-label|title=|hidden/.test(m[2]) && !(m[1] === 'button' && m[3].replace(/<svg[\s\S]*?<\/svg>|<[^>]+>/g, '').trim())) without.push(`index.html <${m[1]}${m[2]}>`);
  assert.deepEqual(without, []);
  /* the one dialog takes its name from its heading */
  const app = read('web/app.js'); assert.match(app, /setAttribute\('aria-labelledby', 'dlgname'\)/); assert.match(app, /id: 'dlgname'/);
});

test('a language file has only words that are on the page, and keeps their places', () => {
  /* the sentences about a task are put together, so all of them are made here */
  const made = new Set(), step = state => ({ who: 'qa', state }), all = [];
  for (const state of ['queued', 'copying', 'waiting', 'working', 'cloud', 'failed', 'interrupted', 'added', 'ready', 'done']) for (const more of [{}, { budget: 1 }, { limit: 1 }, { goOnAt: Date.now() }, { goOnAt: Date.now() + 3 * 864e5 }, { limit: 1, goOnAt: Date.now() }, { limit: 1, goOnAt: Date.now() + 2 * 864e5 }, { stopped: 1 }, { fetching: 1 }, { link: 'x' }, { now: { who: 'qa' } }]) for (const files of [0, 1, 2]) for (let at = -1; at < 6; at++) for (let did = 0; did < 8; did++) all.push({ state, files, ...more, steps: [0, 1, 2, 3, 4, 5].map(k => k === at ? step('running') : k >= 2 && k <= 4 && did & 1 << k - 2 ? step('done') : null) });
  /* reviewed and tested at the same time, or before the last change */
  for (const r of [null, step('done'), { ...step('done'), old: true }, step('running')]) for (const q of [null, step('done'), { ...step('done'), old: true }, { ...step('done'), tried: 'none' }, { ...step('done'), tried: 'part' }, step('running')]) for (const state of ['working', 'ready']) all.push({ state, files: 2, steps: [null, null, step('done'), r, q, null], now: { who: 'qa' } });
  /* two builders with a part each */ all.push({ state: 'working', files: 2, steps: [null, null, { ...step('running'), all: ['a', 'b'].map(who => ({ who })) }], now: { who: 'a' } }, { state: 'working', files: 2, steps: [null, null, { ...step('running'), all: ['a', 'b', 'c', 'd'].map(who => ({ who })) }], now: { who: 'a' } });
  for (const s of ['Plan: no agent did this', 'Test: not done']) made.add(s);
  for (const t of all) for (const f of [says, tells, proud]) try { made.add(f(t, () => 'QA')); } catch { /* a state this sentence is not for */ }
  for (const s of ['Plan', 'Design', 'Build', 'Review', 'Test', 'Final check']) made.add(`${s}: nobody yet`); for (const s of ['Working', 'Worked', 'Needs your answer']) made.add(`${s} on: x`); for (const s of ['read', 'changed', 'ran'].flatMap((_, a) => [[a], [a, (a + 1) % 3].sort(), [0, 1, 2]]).flatMap(x => ['', ', 1 more step'].map(e => x.map(i => ['read 1 file', 'changed 1 file', 'ran 1 command'][i]).join(', ') + e))) made.add(s[0].toUpperCase() + s.slice(1)); made.add('2 steps');
  for (const s of [...Object.keys(ACCENTS), ...[...read('web/people.js').matchAll(/(\w+): (?:\[|'#|null)/g)].map(m => m[1])]) made.add(s);
  const known = new Set([...web, ...scripts('server').map(f => scan(read(f)))].flatMap(x => x.words).map(s => s.trim()));
  for (const m of read('web/index.html').matchAll(/>([^<>]+)<|(?:aria-label|title|placeholder)="([^"]+)"/g)) known.add((m[1] || m[2]).trim());
  /* the marketplace shows what stands in library/ */
  for (const x of [...ownSkills(), ...templates()]) for (const w of [x.title, x.about]) known.add(w); for (const r of ROLES) known.add(r.title.split(': ').pop());
  const files = fs.readdirSync(path.join(ROOT, 'web/lang')); assert.ok(files.length);
  for (const f of files) {
    const file = JSON.parse(read(`web/lang/${f}`)), strings = flat(file), gone = [], places = [], twice = []; assert.ok(file.name && file.offer, f); known.add(file.name); let n = 0; for (const g of Object.values(file.strings)) n += Object.keys(g).length;
    for (const [en, to] of Object.entries(strings)) {
      assert.ok(typeof to === 'string' && to.trim(), en); const P = /\{([^{}]+)\}/g;
      if (!known.has(en.replace(P, '{}'))) { const look = reader({ [en]: 'x', ...(/\{\+/.test(en) ? { Plan: 'Plan', Test: 'Test' } : {}) }); if (![...made].some(s => look(s) === 'x')) gone.push(en); }
      const has = new Set([...en.matchAll(P)].map(m => m[1].replace('+', ''))); for (const m of to.matchAll(P)) if (!has.has(m[1])) places.push(`${en} -> ${to}`); for (const p of has) if (!p.includes('|') && !to.includes(`{${p}}`)) places.push(`${en} -> ${to}`);
    }
    assert.deepEqual(gone, [], `${f}: these words are not on the page any more`); assert.deepEqual(places, [], `${f}: places that do not fit`); assert.equal(Object.keys(strings).length, n, `${f}: a line stands there twice`);
  }
});

test('text can be read in light and dark, with each of the accent colours', () => {
  /* the colours stand as light-dark(a,b) at the top of the page's style */
  const css = read('web/style.css'), pair = name => { const m = new RegExp(`--${name}:light-dark\\((#[0-9a-f]{3,6}),(#[0-9a-f]{3,6})\\)`).exec(css); assert.ok(m, name); return [m[1], m[2]]; };
  const rgb = c => { const h = c.slice(1), s = h.length === 3 ? [...h].map(x => x + x).join('') : h; return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)); }, mix = (a, b, part) => rgb(a).map((v, i) => v * part + rgb(b)[i] * (1 - part));
  const light = c => { const [r, g, b] = (Array.isArray(c) ? c : rgb(c)).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }, contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const low = [], check = (what, text, ground) => { const c = contrast(text, ground); if (c < 4.5) low.push(`${what}: ${c.toFixed(2)}`); }, floors = ['rail', 'desk', 'sheet', 'column', 'code', 'slip'];
  assert.equal(Object.keys(ACCENTS).length, 8);
  [0, 1].forEach(k => {
    const side = k ? 'dark' : 'light', ink = pair('ink')[k];
    for (const f of floors) for (const t of ['ink', 'soft', 'good', 'stamp', 'bad']) check(`${side} ${t} on ${f}`, pair(t)[k], pair(f)[k]);
    check(`${side} button`, pair('go-text')[k], pair('go')[k]); check(`${side} ink on raise`, ink, pair('raise')[k]); check(`${side} soft on raise`, pair('soft')[k], pair('raise')[k]); check(`${side} ink on mine`, ink, pair('mine')[k]); check(`${side} raised hand`, '#231500', pair('late')[k]);
    for (const [name, a] of Object.entries(ACCENTS)) {
      for (const f of floors) check(`${side} ${name} on ${f}`, a[k], pair(f)[k]);
      check(`${side} your message, ${name}, soft`, ink, k ? mix(a[0], '#1d1f23', .45) : mix(a[0], '#ffffff', .14)); check(`${side} your message, ${name}, strong`, '#ffffff', a[0]);
    }
  });
  assert.deepEqual(low, []);
  /* prefs.js mixes the bubbles with these numbers */
  assert.match(read('web/prefs.js'), /14%,#fff\).*45%,#1d1f23\)/);
});

test('a translation is whole or not there, and own words are never touched', () => {
  const look = reader({ Save: 'Save karein', '{n} {file|files} to add': '{n} files add karni hain', 'Open {+page}': '{page} kholein', Settings: 'Settings', 'Remove {name}?': '{name} hatayein?' });
  assert.equal(look('Save'), 'Save karein'); assert.equal(look(' Save '), ' Save karein '); assert.equal(look('1 file to add'), '1 files add karni hain'); assert.equal(look('1 filet to add'), '1 filet to add');
  assert.equal(look('Open Settings'), 'Settings kholein'); assert.equal(look('Open Budget'), 'Open Budget', 'half a sentence is not translated'); assert.equal(look('Remove Save?'), 'Save hatayein?', 'a name stays as it is'); assert.equal(look('\u2068Save\u2069'), '\u2068Save\u2069'); assert.equal(look('constructor'), 'constructor');
});
