/* What QA can do with a page before and between its pictures: click, write, choose, press a key, load it again, cut it off from its server, wait for something, read it, take a picture of it. It happens in the same locked browser (server/camera.js), so it reaches the task's own page and nothing else.
   The page is asked in a world of its own, where the scripts of the page cannot change what BotMates looks for. A thing is only pressed when a person could press it too: it is seen, switched on, and nothing lies over it. */
export const DOES = ['click', 'write', 'choose', 'press', 'open', 'reload', 'wait', 'read', 'picture', 'offline', 'online'], MOST = 60, PICTURES = 12, PEOPLE = 3;
export const SIZE = { width: [320, 1920, 1280], height: [320, 3000, 800] };
export const sizeOf = (kind, n) => { const [min, max, usual] = SIZE[kind]; if (n === undefined) return usual; if (!Number.isInteger(n) || n < min || n > max) throw new Error(`The ${kind} must be between ${min} and ${max}.`); return n; };
export const fromOf = n => { if (n === undefined) return 0; if (!Number.isInteger(n) || n < 0 || n > 30000) throw new Error('The place to begin must be between 0 and 30000.'); return n; };
export const picturesIn = steps => steps.reduce((n, s) => n + (s.widths?.length || 0), 0);
/* who else is there, besides the one the steps without a name belong to */
export const othersIn = steps => new Set(steps.map(s => s.as).filter(Boolean)).size;
/* seconds that the steps may wait on purpose */
export const waitsIn = steps => steps.reduce((n, s) => n + (s.do === 'wait' ? s.for : 0), 0);
const KEYS = { Enter: [13, '\r'], Escape: [27], Tab: [9], Backspace: [8], Delete: [46], ArrowUp: [38], ArrowDown: [40], ArrowLeft: [37], ArrowRight: [39], Home: [36], End: [35], Space: [32, ' ', ' '], ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, [112 + i]])) };
/* A shortcut as people write it: "k", "?", "Ctrl+K", "Cmd+Enter", "Shift+Tab". Signs lie where they are on an American keyboard. null when it is none. */
const HOLD = { alt: 1, option: 1, ctrl: 2, control: 2, cmd: 4, command: 4, meta: 4, shift: 8 }, SIGNS = [[';:', 'Semicolon', 186], ['=+', 'Equal', 187], [',<', 'Comma', 188], ['-_', 'Minus', 189], ['.>', 'Period', 190], ['/?', 'Slash', 191], ['`~', 'Backquote', 192], ['[{', 'BracketLeft', 219], ['\\|', 'Backslash', 220], [']}', 'BracketRight', 221], ['\'"', 'Quote', 222], ...[...')!@#$%^&*('].map((c, n) => [`${n}${c}`, `Digit${n}`, 48 + n])];
export function keyOf(said) {
  let rest = String(said), held = 0; for (let m; (m = /^([a-z]+)\+(?=.)/i.exec(rest)) && Object.hasOwn(HOLD, m[1].toLowerCase());) { held |= HOLD[m[1].toLowerCase()]; rest = rest.slice(m[0].length); }
  if (Object.hasOwn(KEYS, rest)) { const [code, text, key] = KEYS[rest]; return { key: key || rest, code: rest, windowsVirtualKeyCode: code, modifiers: held, ...(text && !(held & 7) ? { text } : {}) }; }
  if (rest.length !== 1) return null; let key = rest, code, n; const low = rest.toLowerCase(), sign = SIGNS.find(([both]) => both.includes(rest));
  /* "Ctrl+K" means the key K without Shift; "K" alone is the capital letter */
  if (/[a-z]/.test(low)) { if (rest !== low && !held) held = 8; key = held & 8 ? low.toUpperCase() : low; code = `Key${low.toUpperCase()}`; n = low.toUpperCase().charCodeAt(0); }
  else if (sign) { if (sign[0][1] === rest) held |= 8; key = sign[0][held & 8 ? 1 : 0]; [, code, n] = sign; } else return null;
  return { key, code, windowsVirtualKeyCode: n, modifiers: held, ...(held & 7 ? {} : { text: key }) };
}
/* Only plain words and numbers come through. usual: the size of the call, for the pictures that name none. */
export function stepsOf(list, usual = {}) {
  if (list === undefined) return []; if (!Array.isArray(list) || list.length > MOST) throw new Error(Array.isArray(list) ? `These are ${list.length} steps, and one call takes up to ${MOST}. Nothing was done. Divide them into two calls; each one signs in again.` : 'The steps are no list.');
  const one = (s, i) => { const bad = why => { throw new Error(`Step ${i + 1}: ${why}`); }, words = (k, max) => s[k] === undefined ? '' : typeof s[k] === 'string' && s[k].length <= max ? s[k] : bad(`"${k}" is too long or no text.`);
    if (!s || !DOES.includes(s.do)) bad(`"do" is one of ${DOES.join(', ')}.`);
    if (s.do === 'picture') try {
      const widths = s.widths === undefined ? [sizeOf('width', usual.width)] : s.widths; if (!Array.isArray(widths) || !widths.length || widths.length > PICTURES) throw new Error(`"widths" is a list of up to ${PICTURES} numbers, such as [1280, 390].`);
      return { do: 'picture', on: '', text: '', ok: true, widths: [...new Set(widths.map(n => sizeOf('width', n ?? 0)))], height: sizeOf('height', s.height ?? usual.height), from: fromOf(s.from), dark: (s.dark ?? usual.dark) === true };
    } catch (e) { bad(e.message); }
    const on = words('on', 300), text = words('text', 2000); if (['click', 'write', 'choose'].includes(s.do) && !on.trim()) bad('"on" is missing: the words on the thing, or a CSS selector.');
    /* the words to wait for, written into the other field */
    if (s.do === 'wait' && !on.trim() && text.trim() && isNaN(Number(text))) return { do: 'wait', on: text, text: '', ok: true, for: 10 };
    if (s.do === 'wait') { const n = text.trim() ? Number(text) : on.trim() ? 10 : 0; if (!(n >= 0.1 && n <= 90)) bad(text.trim() ? '"text" is a number of seconds, from 0.1 to 90.' : '"on" is missing: the words that will appear, or a CSS selector. Or give "text", a number of seconds up to 90.'); return { do: 'wait', on, text: on.trim() ? '' : text, ok: true, for: n }; }
    if (s.do === 'open' && (!text.startsWith('/') || text.startsWith('//') || /[\\\x00-\x20\x7f]/.test(text))) bad('"text" is the path of a page in this app, for example /students.');
    const key = text || on; if (s.do === 'press' && !keyOf(key)) bad(`"text" is one letter, digit or sign, or one of ${Object.keys(KEYS).join(', ')}, also with Ctrl, Cmd, Alt or Shift before it, such as Ctrl+K.`); return { do: s.do, on: ['press', 'open'].includes(s.do) ? '' : on, text: s.do === 'press' ? key : text, ok: s.ok !== false }; };
  const steps = list.map((s, i) => { const step = one(s, i); if (s.as === undefined) return step; const as = typeof s.as === 'string' ? s.as.trim() : ''; if (!as || as.length > 40 || /[\x00-\x1f\x7f]/.test(as)) throw new Error(`Step ${i + 1}: "as" is a short name for a second person, such as Omar.`); return { ...step, as }; });
  if (othersIn(steps) >= PEOPLE) throw new Error(`One call has up to ${PEOPLE} people at the same time: the one without a name and ${PEOPLE - 1} others.`);
  if (steps.reduce((n, s) => n + (s.do === 'wait' && !s.on.trim() ? s.for : 0), 0) > 120) throw new Error('The steps wait more than 120 seconds together. Can the test set the time of the app instead?');
  if (picturesIn(steps) > PICTURES) throw new Error(`One call takes up to ${PICTURES} pictures; every width of a picture step is one.`); return steps;
}
/* These two run inside the page. */
function find(on, kind) {
  const FIELD = 'input,textarea,select,[contenteditable=""],[contenteditable=true]', plain = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(), want = plain(on), seen = n => n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && n.getClientRects().length > 0;
  const names = n => [n.ariaLabel, n.innerText, n.placeholder, n.title, n.alt, n.name, /^(submit|button|reset)$/.test(n.type) && n.value, ...[...n.labels || []].map(l => l.innerText), ...(n.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => i && document.getElementById(i)?.innerText)].map(plain).filter(Boolean);
  const take = l => l.find(seen); /* "Menu" and "Code" are names of buttons and of HTML too: one plain word is looked for as a name first */
  let n = null, hidden = false; const word = /^[a-z]+\d?$/i.test(on.trim()), pick = () => { try { const l = [...document.querySelectorAll(on)]; n = take(l); hidden ||= !n && l.length > 0; } catch { /* words, and no selector */ } }; if (!word) pick();
  if (!n) { const l = [...document.querySelectorAll(kind === 'click' ? `button,a,summary,label,option,[role],[onclick],[tabindex],${FIELD}` : kind === 'choose' ? 'select' : FIELD)]; n = take(l.filter(x => names(x).includes(want))) || take(l.filter(x => names(x).some(t => t.includes(want))).sort((a, b) => a.innerText.length - b.innerText.length)); hidden ||= !n && l.some(x => names(x).includes(want)); }
  if (!n && kind === 'click') { const l = [...document.body.querySelectorAll('*')].filter(x => plain(x.innerText) === want); n = take(l.reverse()); }
  if (!n && word && !hidden) pick(); if (!n) return { no: hidden ? 'is on the page, but it cannot be seen' : 'was not found', there: [...new Set([...document.querySelectorAll(kind === 'click' ? 'button,a[href],summary,[role=button],[role=tab],[role=menuitem],input[type=submit],input[type=checkbox],input[type=radio]' : kind === 'choose' ? 'select' : FIELD)].filter(seen).map(x => (plain(kind !== 'click' && x.labels?.[0]?.innerText.replace(x.tagName === 'SELECT' ? x.innerText : '', '')) || names(x)[0] || '').slice(0, 40)).filter(Boolean))].slice(0, 15) };
  const link = n.closest('a[href]'); if (kind === 'click' && link && !/^(https?|blob|javascript|data):$/.test(link.protocol)) return { no: `opens another program (${link.protocol.slice(0, 20)}), so it was not pressed` };
  if (n.disabled || n.closest('fieldset[disabled],[inert]')) return { no: 'is switched off' }; if (kind === 'write' && n.readOnly) return { no: 'cannot be changed' }; if (n.type === 'file') return { no: 'asks for a file, and there is none to give' };
  n.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  if (kind === 'choose') { if (n.tagName !== 'SELECT') return { no: 'is no list to choose from' }; return { choose: true }; }
  const r = [...n.getClientRects()].find(r => r.width && r.height) || n.getBoundingClientRect(), x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); let top = document.elementFromPoint(x, y); while (top?.shadowRoot?.elementFromPoint(x, y) && top.shadowRoot.elementFromPoint(x, y) !== top) top = top.shadowRoot.elementFromPoint(x, y);
  const mine = top && (n === top || n.contains(top) || top.contains(n) || [...n.labels || []].some(l => l.contains(top)) || n.tagName === 'LABEL' && n.control === top); if (!mine) return { no: `is covered by ${top ? `<${top.tagName.toLowerCase()}${top.id ? ` id="${top.id.slice(0, 40)}"` : ''}>` : 'something'}, so nobody could press it` };
  const special = n.tagName === 'INPUT' && /^(date|time|datetime-local|month|week|range|color)$/.test(n.type); if (special && kind === 'write') n.focus(); return { x, y, special: special && kind === 'write', secret: n.type === 'password' };
}
/* gives a value as if a person had chosen it; the field that was found before has the focus */
function put(on, text, kind) {
  const plain = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(), said = () => { n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); }; let n = document.activeElement;
  if (kind === 'choose') { const names = s => [s.ariaLabel, s.name, s.title, ...[...s.labels || []].map(l => l.innerText)].map(plain); let l = []; try { l = [...document.querySelectorAll(on)].filter(s => s.tagName === 'SELECT'); } catch { /* words */ } if (!l.length) { const all = [...document.querySelectorAll('select')]; l = all.filter(s => names(s).includes(plain(on))); if (!l.length) l = all.filter(s => names(s).some(t => t.includes(plain(on)))); } n = l.find(s => s.checkVisibility()); if (!n) return 'was not found';
    const o = [...n.options].find(o => plain(o.text) === plain(text) || o.value === text); if (!o) return `has no choice "${text.slice(0, 60)}". It has: ${[...n.options].slice(0, 12).map(o => o.text.trim().slice(0, 40)).join(', ')}`; if (o.disabled) return `does not let "${text.slice(0, 60)}" be chosen`; n.focus(); n.value = o.value; said(); return ''; }
  if (kind === 'all') { if (n.select) n.select(); else getSelection().selectAllChildren(n); return ''; }
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(n, text); said(); return n.value || !text ? '' : `does not take "${text.slice(0, 60)}"`;
}
/* Is it there, seen by a person? For "wait". */
function there(on) { const seen = n => n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && n.getClientRects().length > 0, plain = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); if (!/^[a-z]+\d?$/i.test(on.trim())) try { if ([...document.querySelectorAll(on)].some(seen)) return true; } catch { /* words, and no selector */ } return plain(document.body?.innerText).includes(plain(on)) || /^[a-z]+\d?$/.test(on.trim()) && [...document.querySelectorAll(on.trim())].some(seen); }
/* The browser itself stops a form with an empty or wrong field, and its bubble is not in the page or in a picture. */
function bubble() { const n = document.activeElement; return n?.validationMessage ? `The browser itself stopped the form at "${(n.ariaLabel || n.labels?.[0]?.innerText || n.name || n.placeholder || '').trim().slice(0, 40)}": ${n.validationMessage.slice(0, 160)}` : ''; }
/* Resolves when the page has not changed for a moment and nothing on it moves, or after "most" at the latest. */
export function calmed(least, most) {
  return new Promise(ok => { const begun = performance.now(); let last = begun; const eye = new MutationObserver(() => { last = performance.now(); }); eye.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const look = () => { const now = performance.now(), moves = document.readyState !== 'complete' || document.getAnimations().some(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime)); if (moves) last = now; if (now - last >= least || now - begun >= most) { eye.disconnect(); ok(now - last >= least); } else setTimeout(look, 15); }; requestAnimationFrame(() => requestAnimationFrame(look)); setTimeout(look, 60); });
}
/* The words on the page, with what stands in its fields: a model that sees no pictures can check with them. The choices of a long list would push the rest out, so of a list only the chosen one is told. */
function words() {
  const lists = [...document.querySelectorAll('select')].map(s => s.innerText).filter(t => t.length > 60).sort((a, b) => b.length - a.length), short = t => lists.reduce((t, l) => t.split(l).join(''), String(t || ''));
  const fields = [...document.querySelectorAll('input,textarea,select')].filter(n => n.type !== 'password' && n.type !== 'hidden' && n.checkVisibility()).slice(0, 40).map(n => `[${(n.ariaLabel || n.labels?.[0]?.innerText.replace(n.tagName === 'SELECT' ? n.innerText : '', '') || n.placeholder || n.name || n.id || n.type || '').trim().slice(0, 40)}: ${/^(checkbox|radio)$/.test(n.type) ? n.checked ? 'on' : 'off' : String(n.tagName === 'SELECT' ? n.selectedOptions[0]?.text || '' : n.value).slice(0, 80)}${n.disabled ? ', switched off' : ''}]`);
  return `${short(document.body?.innerText).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 2500)}${fields.length ? `\n${fields.join(' ')}` : ''}`;
}
const rest = ms => new Promise(r => setTimeout(r, ms));
/* ask: speaks to this page. check(): throws when the page has left the app. look(step, width): takes a picture and says of which page. usual(wait): back to the size of the call, where the other steps happen. quiet(most): waits until nothing moves or loads any more, at most so long. begin(name): which step is next. cut(off): takes the server away from this page, or gives it back. before(): notes which errors stand on the page before something is pressed. turn(as): the same things for the page of another person, when a step belongs to one. Gives back a line for each step; the first one that fails ends them, because the next ones build on it. */
/* Between two steps nothing sleeps longer than the page needs. But a page may do something after a moment that nobody can see coming, such as a search that begins when the writing stops: so a picture, a reading and the end come "settle" after the last step at the earliest, and so does what follows a writing. */
export async function act(ask, steps, { check, again, open, answer, look, usual = () => {}, begin = () => {}, quiet = rest, settle = 300, cut, turn, before = () => {} }) {
  const inside = async (f, ...args) => { const { frameTree } = await ask('Page.getFrameTree'), { executionContextId } = await ask('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'botmates' }), r = await ask('Runtime.callFunctionOn', { functionDeclaration: String(f), executionContextId, returnByValue: true, arguments: args.map(value => ({ value })) }); if (r.exceptionDetails) throw new Error('The page could not be read.'); return r.result.value; };
  let since = Date.now(); const calm = async whole => { since = Date.now(); if (whole) await rest(settle); else await quiet(settle); for (let i = 0; i < 40; i++) { try { if (await inside(function () { return document.readyState; }) === 'complete') break; } catch { /* the page is changing */ } await rest(100); } await check(); };
  const out = []; let failed = false, now = '';
  for (const [i, s] of steps.entries()) {
    begin(`${i + 1} (${s.do})`); if ((s.as || '') !== now) { answer(false); ({ ask, check, again, open, answer, look, usual, quiet, cut, before = () => {} } = await turn(now = s.as || '')); since = Date.now(); }
    const name = `${i + 1}. ${s.do}${s.on ? ` "${s.on.slice(0, 80)}"` : ''}${s.text ? `: ${s.text.slice(0, 80)}` : ''}${now ? ` as ${now}` : ''}`, no = (why, more = '') => { out.push(`${name} - FAILED, it ${why}.${more ? ` ${more}.` : ''}`); failed = true; }; let secret = false; answer(s.ok);
    if (s.do === 'picture') { let at; for (const w of s.widths) at = await look(s, w); out.push(`${name} of ${at.slice(0, 80)}, ${s.widths.join(', ')} wide - done`); continue; }
    await usual(!['open', 'reload'].includes(s.do));
    if (s.do === 'wait') {
      if (!s.on.trim()) await rest(s.for * 1000);
      else { const till = Date.now() + s.for * 1000; let seen = false; for (;;) { try { seen = await inside(there, s.on); } catch { /* the page is changing */ } if (seen || Date.now() > till) break; await rest(50); } await check(); if (!seen) { const why = await inside(bubble).catch(() => ''); no(`did not appear within ${s.for} seconds`, why || 'What the page says now stands below'); break; } }
      since = Date.now(); out.push(`${name}${s.on.trim() ? '' : ' seconds'} - done`); continue;
    }
    if (s.do === 'read') { out.push(`${name}:\n${await inside(words)}`); continue; }
    if (s.do === 'reload') await again();
    else if (s.do === 'open') await open(s.text);
    else if (s.do === 'offline' || s.do === 'online') await cut(s.do === 'offline');
    else if (s.do === 'press') { await before(); const { text, ...k } = keyOf(s.text); await ask('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...k, ...(text ? { text } : {}) }); await ask('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); }
    else {
      let at = await inside(find, s.on, s.do); while (at.no && Date.now() - since < (/not found|cannot be seen/.test(at.no) ? i ? 20 : 60 : 1) * settle) { await rest(50); await check(); at = await inside(find, s.on, s.do); }   /* it may just be coming, above all on the first page of a slow start: a call that stops here loses all its steps */ if (at.no) { no(at.no, [/>>|:has-text|:text|^(text|role|xpath)=/.test(s.on) && 'Give the words on it or a plain CSS selector, nothing of Playwright', at.there?.length && `There is: ${at.there.join(', ')}`].filter(Boolean).join('. ')); break; } secret = at.secret;   /* nothing searches while a password is written */
      if (at.choose) { let why; do { if (why) await rest(50); why = await inside(put, s.on, s.text, 'choose'); } while (/^(has no choice|was not found)/.test(why) && Date.now() - since < 5 * settle); /* the choices may just be loading */ if (why) { no(why); break; } }
      else {
        if (s.do === 'click') await before(); const mouse = (type, more) => ask('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, ...more });
        if (!at.special) { await mouse('mouseMoved'); await mouse('mousePressed', { button: 'left', clickCount: 1 }); await mouse('mouseReleased', { button: 'left', clickCount: 1 }); }
        if (s.do === 'write') { if (at.special) { const why = await inside(put, s.on, s.text, 'value'); if (why) { no(why); break; } } else { await inside(put, s.on, '', 'all'); if (s.text) await ask('Input.insertText', { text: s.text }); else await ask('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 }); } }
      }
    }
    const next = steps[i + 1]?.do; await calm(!next || ['picture', 'read'].includes(next) || s.do === 'write' && next !== 'write' && !secret); out.push(`${name} - done`);
  }
  answer(false); begin(''); return { lines: out, failed, words: await inside(words) };
}
