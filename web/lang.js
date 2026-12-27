/* The language of the page. The code is written in English; a file in web/lang/ gives the same words in another language.
   Words are looked up where they meet the page: in el(), in toast() and with tr(). What has no translation stays English as a whole.
   What people and agents wrote is never looked up: it stands in something with dir="auto", in code, or went through own().

   A line in a language file is "English": "translation". Places in it:
     {n}, {n2}     a number                {file|files}  one of these words
     {name}        any text, kept as is    {+why}        any text that must have a translation of its own, else the whole line stays English */
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/, PLACE = /\{([^{}]+)\}/g, plain = s => s.replace(/[.*+?^$()[\]\\|{}]/g, '\\$&');
/* the start of a line up to its first place, as whole words: it says which patterns are worth trying */
const first = s => /^[^\s{]+(?=\s)/.exec(s)?.[0] || '';
export function reader(strings) {
  const known = new Map(), exact = new Map(), shapes = new Map();
  for (const [en, to] of Object.entries(strings)) {
    if (!/\{[^{}]+\}/.test(en)) { exact.set(en, to); continue; }
    const names = [], re = en.split(PLACE).map((x, i) => i % 2 === 0 ? plain(x) : (names.push(x), /^n\d*$/.test(x) ? '(\\d[\\d.,]*)' : x.includes('|') ? `(${x.split('|').map(plain).join('|')})` : '([\\s\\S]+?)')).join('');
    const k = first(en); if (!shapes.has(k)) shapes.set(k, []); shapes.get(k).push({ re: new RegExp(`^${re}$`), names, to, own: en.replace(PLACE, '').length + (en.includes('{+') ? .5 : 0) });
  }
  /* the one with the most words of its own is tried first: "Open {name}" may not take a whole sentence that begins with Open */
  for (const l of shapes.values()) l.sort((a, b) => b.own - a.own);
  const match = s => {
    for (const k of new Set([first(s), ''])) for (const { re, names, to } of shapes.get(k) || []) {
      const m = re.exec(s); if (!m) continue; const got = {}; let whole = true;
      names.forEach((n, i) => { const v = m[i + 1]; if (n[0] !== '+') return void (got[n] = v); const w = exact.get(v) ?? match(v); if (w === undefined) whole = false; got[n] = w; });
      if (whole) return to.replace(PLACE, (all, n) => got[n] ?? got[`+${n}`] ?? all);
    }
  };
  function look(s) {
    if (typeof s !== 'string' || !s || s.length > 900) return s; let r = known.get(s); if (r !== undefined) return r;
    const t = s.trim(), hit = t && (exact.get(t) ?? match(t)); r = hit === undefined || !t ? s : s.replace(t, () => hit);
    if (known.size > 4000) known.clear(); known.set(s, r); return r;
  }
  look.known = known; return look;
}
/* a language file keeps its words in groups, so a person can read it from top to bottom */
export const flat = file => Object.assign({}, ...Object.values(file.strings));

const page = globalThis.document, KEY = 'botmates-page-lang'; let look = null;
/* [code, name, the question whether you want it] of each file; the server writes them into the page */
export const LANGUAGES = (() => { try { return JSON.parse(page.documentElement.dataset.languages); } catch { return []; } })();
export const language = () => { try { const c = localStorage.getItem(KEY); return LANGUAGES.some(l => l[0] === c) ? c : ''; } catch { return ''; } };
export const wasAsked = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };
export const setLanguage = code => { try { localStorage.setItem(KEY, code); } catch { /* private window */ } };
/* what was looked up until now: [English, what is shown] */
export const looked = () => [...look?.known || []];

export const tr = s => look ? look(s) : s;
/* a name or a title somebody chose, inside a sentence: never translated, and Urdu or Arabic in it cannot turn the words around it */
export const own = s => s && (look || RTL.test(s)) ? `\u2068${s}\u2069` : s;
/* Urdu is read in its own style of letters (Nastaliq); these letters are in Urdu and not in Arabic */
export const script = (n, text) => { if (/[\u0679\u0688\u0691\u06ba\u06d2]/.test(text)) n.lang = 'ur'; return n; };
export const bare = s => String(s ?? '').replace(/[\u2068\u2069]/g, '');

const OWN = new Set(['code', 'pre', 'bdi', 'kbd', 'textarea']), WORDS = ['title', 'ariaLabel', 'placeholder', 'alt'];
/* makes one node of the page. Every script uses this one, so it is the place where words are looked up */
export function el(tag, props = {}, ...kids) {
  const n = page.createElement(tag); let mine = false;
  if (look) { mine = !!props.dir || OWN.has(tag); const field = tag === 'textarea' || tag === 'input'; if (!mine || field) for (const k of WORDS) if (props[k]) { const w = look(props[k]); if (w !== props[k]) props = { ...props, [k]: w }; } }
  /* Urdu or Arabic typed into a field runs from the right; paths, keys and commands (spellcheck: false) stay as they are */
  if ((tag === 'textarea' || tag === 'input' && ['text', 'search', undefined].includes(props.type)) && props.dir === undefined && props.spellcheck !== false) n.dir = 'auto';
  Object.assign(n, props); n.append(...(look && !mine ? kids.filter(k => k != null && k !== false).map(look) : kids.filter(k => k != null && k !== false))); return n;
}

const code = page ? language() : '';
if (code) {
  try { const r = await fetch(`/lang/${code}.json`); if (r.ok) { look = reader(flat(await r.json())); page.documentElement.lang = code; } } catch { /* then it is English */ }
  /* the words that stand in the page itself */
  if (look && page.body) { const w = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT); for (let n; n = w.nextNode();) if (n.data.trim() && n.parentNode.tagName !== 'SCRIPT') { const s = look(n.data); if (s !== n.data) n.data = s; } for (const a of ['aria-label', 'title', 'placeholder']) for (const n of page.body.querySelectorAll(`[${a}]`)) n.setAttribute(a, look(n.getAttribute(a))); }
}
