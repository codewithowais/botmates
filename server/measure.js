/* What is wrong with the layout of a page, measured while its picture is taken (server/camera.js). An agent easily overlooks a button of 36 px or a title under a message on its own picture; numbers it reads.
   One rule stands above all others: what is not sure is not said. A false line costs more than a fault that is not found, because then nobody reads the lines any more.
   It only reads. It does not scroll, set a focus, or put anything into the page. */

/* Runs inside the page, in a world of its own, so everything it needs stands in it.
   width, height: the size of the window that was asked for. known: the errors that stood there before the last press, as errors: true gave them; without it nobody pressed anything in this size, and nothing is said about errors and the focus.
   most: how many lines. time: after so many milliseconds it ends with what it has. Gives back lines, the worst first. */
export function measure({ width, height, known, errors = false, most = 8, time = 400 } = {}) {
  const begun = performance.now(), late = () => performance.now() - begun > time, root = document.documentElement, body = document.body; if (!body) return [];
  const clean = (t, n = 40) => { t = String(t || '').slice(0, 400).replace(/[\p{C}\s]+/gu, ' ').replace(/["`<>]/g, "'").trim(); return [...t].length > n ? `${[...t].slice(0, n - 1).join('').trim()}…` : t; };
  const styles = new Map(), css = n => { let s = styles.get(n); if (!s) styles.set(n, s = getComputedStyle(n)); return s; }, rects = new Map(), box = n => { let r = rects.get(n); if (!r) { const b = n.getBoundingClientRect(); rects.set(n, r = { l: b.left, t: b.top, r: b.right, b: b.bottom }); } return r; };
  const up = n => n.assignedSlot || n.parentElement || n.parentNode?.host || null, within = (a, n) => { for (; n; n = up(n)) if (n === a) return true; return false; }, above = (n, f) => { for (; n; n = up(n)) if (f(n)) return n; return null; };
  const meet = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) }), w = r => r.r - r.l, h = r => r.b - r.t, some = r => w(r) > 1 && h(r) > 1;
  const shown = n => n.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  /* ---- names ---- */
  /* without a name of its own it is called by what it stands in */
  const short = n => { const safe = t => String(t).replace(/[^\w-]/g, '').slice(0, 30), c = [...n.classList].map(safe).filter(Boolean).slice(0, 2); return `${n.localName.slice(0, 30)}${n.id && safe(n.id) ? `#${safe(n.id)}` : c.length ? `.${c.join('.')}` : up(n) && up(n) !== body && up(n) !== root ? ` in ${short(up(n))}` : ''}`; };
  const KIND = { a: 'link', input: 'field', textarea: 'field', select: 'list' }, FIELD = 'input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=image]),textarea,select,[contenteditable=""],[contenteditable=true]';
  const label = n => clean(n.ariaLabel || (n.labels?.[0] && (n.localName === 'select' ? '' : n.labels[0].innerText)) || (/^(submit|button|reset)$/.test(n.type) && n.value) || (/^(input|select|textarea)$/.test(n.localName) ? '' : n.innerText) || n.placeholder || n.title || n.alt || n.name);
  const name = n => { const t = label(n), c = /^(checkbox|radio)$/.test(n.type) ? n.type : /^(submit|button|reset)$/.test(n.type) ? 'button' : KIND[n.localName] || n.localName; return t ? `${c} "${t}"` : short(n); };
  const place = r => `${Math.round(w(r))}x${Math.round(h(r))} at ${Math.round(r.l + scrollX)},${Math.round(r.t + scrollY)}`;

  /* ---- errors that a person has to see ---- */
  const wrong = () => {
    const l = [...document.querySelectorAll('[role=alert],[aria-live=assertive],[aria-invalid=true],form [class*=error i],form [class*=invalid i],dialog [class*=error i],[role=dialog] [class*=error i]')].slice(0, 200).filter(n => shown(n) && !n.closest('[aria-hidden=true],[inert]') && (n.matches(FIELD) || !n.matches('button,a,svg,svg *') && /[\p{L}\p{N}]/u.test(n.innerText || '')));
    return l.filter(n => !l.some(m => m !== n && n.contains(m))).map(n => ({ n, key: n.matches(FIELD) ? `field ${label(n)}` : clean(n.innerText, 200) }));
  };
  if (errors) return [location.pathname, ...wrong().map(e => e.key)];

  /* On a phone that had to zoom out, more than the window is seen. */
  const W = root.clientWidth, zoomed = innerWidth > W + 20, H = height, phone = width < 600, page = document.scrollingElement || root;
  if (phone && W > width + 1 && !document.querySelector('meta[name=viewport i]')) return [`The page has no <meta name="viewport" content="width=device-width">, so a phone shows it ${W} px wide and very small.`];
  const view = { l: 0, t: 0, r: W, b: H };
  const found = new Map(), add = (kind, n, r, what, { key = '', who = name(n) } = {}) => { const k = `${kind} ${key || `${n.localName}.${n.getAttribute('class') || `in ${up(n)?.localName}.${up(n)?.getAttribute('class')}`}`}`, f = found.get(k); if (f) f.n++; else found.set(k, { kind, who, at: r && place(r), what, n: 1 }); };

  /* ---- what moves is looked at by nobody ---- */
  const moving = new Set(); try { for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.target) moving.add(a.effect.target); } catch { /* none */ }
  const moves = new Map(), stirs = n => { if (!n) return false; let v = moves.get(n); if (v === undefined) moves.set(n, v = moving.has(n) || stirs(up(n))); return v; };
  const rtl = css(root).direction === 'rtl' || css(body).direction === 'rtl', away = r => !rtl && r.r + scrollX < 1 || r.b + scrollY < 1;   /* moved off the page on purpose, such as a link that only comes with the keyboard */
  const bent = n => css(n).transform !== 'none' || css(n).translate !== 'none';

  /* ---- what cuts: for each thing the boxes around it that hide or scroll what is outside of them, from the inside out ---- */
  const mode = o => o === 'visible' ? 'free' : /hidden|clip/.test(o) ? 'cut' : 'scroll', rs = css(root), bs = css(body), vs = rs.overflowX === 'visible' && rs.overflowY === 'visible' ? bs : rs, turn = o => mode(o) === 'cut' ? 'cut' : 'scroll';
  /* While a menu is open, many pages are held still. What lies further down is not lost then. */
  const held = page.scrollTop > 0 || [root, body].some(n => /hidden|clip/.test(n.style.overflow + n.style.overflowY) || n.matches('[data-scroll-locked]')) || [...document.querySelectorAll('[role=menu],[role=listbox],[role=dialog]')].some(shown);
  const VIEW = { el: null, ...view, x: turn(vs.overflowX), y: held ? 'scroll' : turn(vs.overflowY), up: null }, FIXED = { el: null, ...view, x: 'cut', y: 'cut', up: null, fixed: true };
  const holds = s => s.transform !== 'none' || s.translate !== 'none' || s.filter !== 'none' || s.perspective !== 'none' || (s.backdropFilter || 'none') !== 'none' || /paint|layout|strict|content/.test(s.contain) || /transform|filter/.test(s.willChange), links = new Map(), rooms = new Map();
  const inner = p => { if (p === body || p === root) return VIEW; const s = css(p); if (s.overflowX === 'visible' && s.overflowY === 'visible' || s.display === 'inline' || s.display === 'contents') return room(p); let l = links.get(p); if (!l) { const r = box(p), e = k => parseFloat(s[`border${k}Width`]) || 0, free = s.overflowClipMargin && s.overflowClipMargin !== '0px' && /clip/.test(s.overflowX + s.overflowY); links.set(p, l = { el: p, l: r.l + e('Left'), t: r.t + e('Top'), r: r.r - e('Right'), b: r.b - e('Bottom'), x: free ? 'free' : mode(s.overflowX), y: free ? 'free' : mode(s.overflowY), up: room(p) }); } return l; };
  const room = n => { let v = rooms.get(n); if (v) return v; const at = css(n).position, p = up(n); if (!p || n === body) v = VIEW; else if (at === 'fixed') { const q = above(p, x => holds(css(x))); v = q && q !== root && q !== body ? inner(q) : FIXED; } else if (at === 'absolute') { const q = above(p, x => css(x).position !== 'static' || holds(css(x))); v = q ? inner(q) : VIEW; } else v = inner(p); rooms.set(n, v); return v; };
  /* the part that can be seen now, when the page itself is not scrolled any further; ever: also what comes when a box is scrolled */
  const seen = (n, r, from = room(n), ever = false) => { for (let l = from; l; l = l.up) { if (ever && l.y === 'scroll') break; if (l === VIEW) { if (l.x === 'cut') r = meet(r, { ...r, l: 0, r: W }); if (l.y === 'cut') r = meet(r, { ...r, t: 0, b: H }); } else r = meet(r, { l: l.x === 'free' ? -1e9 : l.l, r: l.x === 'free' ? 1e9 : l.r, t: l.y === 'free' ? -1e9 : l.t, b: l.y === 'free' ? 1e9 : l.b }); } return r; };
  /* how far it sticks out of the first box that hides it, where nothing can be scrolled to show it */
  const cuts = (n, r, from = room(n)) => { const out = {}; let x = true, y = true; for (let l = from; l && (x || y); l = l.up) {
    if (x && l.x === 'scroll') x = false; if (y && l.y === 'scroll') y = false;
    if (x && l.x === 'cut') { const a = l.l - r.l, b = r.r - l.r; if (Math.max(a, b) > 1) { out.x = { px: Math.max(a, b), side: a > b ? 'left' : 'right', both: a > 1 && b > 1, l }; x = false; } }
    if (y && l.y === 'cut') { const a = l.t - r.t, b = r.b - l.b; if (Math.max(a, b) > 1) { out.y = { px: Math.max(a, b), side: a > b ? 'top' : 'bottom', both: a > 1 && b > 1, l }; y = false; } } } return out; };
  const between = (n, l, f) => { for (; n && n !== l.el; n = up(n)) if (f(n)) return n; return null; };
  /* a slider that stands somewhere in the middle, a box that was scrolled by a script, and a soft edge are made so on purpose */
  const meant = (n, l, axis) => stirs(n) || between(n, l, bent) && !(l.fixed && above(n, x => x.matches('dialog,[role=dialog],[role=alertdialog]'))) || l.el && (axis === 'x' ? l.el.scrollLeft : l.el.scrollTop) || l.el && (css(l.el).maskImage || 'none') !== 'none';
  const hider = l => l.el ? short(l.el) : 'the window';

  /* ---- what is on the page ---- */
  const CONTROL = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[role=radio],[contenteditable=""],[contenteditable=true]', SKIP = new Set(['script', 'style', 'template', 'noscript', 'head', 'option', 'optgroup', 'datalist', 'br', 'wbr', 'title', 'meta', 'link']), MEDIA = new Set(['img', 'svg', 'canvas', 'video', 'iframe', 'object', 'embed']);
  const NOTICE = /toast|snackbar|(^|[-_\s])(notice|notification)s?([-_\s]|$)/i, controls = [], texts = [], layers = [], notices = [], boxes = []; let whole = true;
  const ink = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }), colors = new Map();
  const color = c => { let v = colors.get(c); if (v) return v; const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(c); if (m) v = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]]; else { ink.canvas.width = ink.canvas.height = 1; ink.fillStyle = '#000'; ink.fillStyle = c; ink.fillRect(0, 0, 1, 1); const d = ink.getImageData(0, 0, 1, 1).data; v = [d[0], d[1], d[2], d[3] / 255]; } colors.set(c, v); return v; };
  const painted = s => s.backgroundImage !== 'none' || color(s.backgroundColor)[3] > 0.02;
  const range = document.createRange(), linesOf = node => { range.selectNodeContents(node); const out = []; for (const b of range.getClientRects()) { if (b.width < 0.5) continue; const l = out.at(-1); if (l && Math.min(l.b, b.bottom) - Math.max(l.t, b.top) > 0.5 * Math.min(h(l), b.height)) { l.l = Math.min(l.l, b.left); l.r = Math.max(l.r, b.right); l.t = Math.min(l.t, b.top); l.b = Math.max(l.b, b.bottom); } else out.push({ l: b.left, t: b.top, r: b.right, b: b.bottom }); } return out; };
  /* hush: for the eye only, such as a drawing behind the page. It is no text and no button, but it can lie behind one. */
  const todo = [[body, false, 1]]; let count = 0;
  while (todo.length) {
    if (++count % 64 === 0 && late() || count > 20000) { whole = false; break; }
    let [n, hush, faint] = todo.pop(); const s = css(n), tag = n.localName; if (s.display === 'none' || s.contentVisibility === 'hidden') continue; faint *= +s.opacity; if (faint < 0.05) continue;
    hush ||= n.getAttribute('aria-hidden') === 'true' || n.inert; const r = box(n), flat = s.display !== 'contents' && s.display !== 'inline' && (s.overflowX !== 'visible' || s.overflowY !== 'visible') && (w(r) < 2 || h(r) < 2), loose = s.position === 'absolute' || s.position === 'fixed';
    if (flat || loose && (s.clip !== 'auto' || /inset\((50|100)%/.test(s.clipPath) || w(r) < 2 && h(r) < 2 && !n.firstElementChild)) continue;   /* closed, or only for a screen reader */
    const visible = s.visibility === 'visible';
    if (visible && some(r)) {
      const media = MEDIA.has(tag), paint = media || painted(s); if (paint) { boxes.push({ n, r }); if (media || loose || s.position !== 'static' || s.zIndex !== 'auto') layers.push({ n, r, z: parseInt(s.zIndex) || 0 }); }
      if (!hush && n.matches(CONTROL)) controls.push({ n, s, r, faint });
    }
    if (visible && !hush && (n.matches('[role=alert],[role=status],[aria-live=polite],[aria-live=assertive]') || NOTICE.test(`${n.id} ${n.getAttribute('class') || ''}`))) notices.push(n);
    if (media(tag) || tag === 'select' || tag === 'textarea') continue;
    const kids = tag === 'slot' && n.assignedNodes().length ? n.assignedNodes() : n.shadowRoot ? n.shadowRoot.childNodes : n.childNodes, shut = tag === 'details' && !n.open;
    for (let i = kids.length - 1; i >= 0; i--) { const k = kids[i]; if (k.nodeType === 1) { if (!SKIP.has(k.localName) && !(shut && k.localName !== 'summary')) todo.push([k, hush, faint]); } else if (k.nodeType === 3 && visible && !hush && !shut && /\S/.test(k.data) && !/^[^,]*(icon|awesome|material)/i.test(s.fontFamily)) { const l = linesOf(k); if (l.length) texts.push({ n, s, node: k, lines: l, faint }); } }
  }
  function media(tag) { return MEDIA.has(tag); }

  /* While a window lies over the page, only that window is looked at. */
  const deep = (x, y) => { let t = document.elementFromPoint(x, y); while (t?.shadowRoot) { const i = t.shadowRoot.elementFromPoint(x, y); if (!i || i === t) break; t = i; } return t; };
  let over = [...document.querySelectorAll('dialog:modal,[aria-modal=true]')].filter(n => shown(n) && some(meet(box(n), view))).at(-1) || null;
  if (!over) { const sheet = (x, y) => { let f = null; for (let n = deep(x, y); n; n = up(n)) if (css(n).position === 'fixed') f = n; return f; }, big = n => n && w(meet(box(n), view)) * h(meet(box(n), view)) > 0.8 * W * H, mid = sheet(W / 2, H / 2), veil = [mid, sheet(3, 3), sheet(W - 3, H - 3), sheet(3, H - 3)].find(big); if (veil) over = mid || veil; }
  const mine = n => !over || within(over, n), told = new Set(), off = n => n.disabled || n.ariaDisabled === 'true' || !!n.closest('fieldset[disabled]');

  /* ---- 1. the page is wider than its window ---- */
  const wide = page.scrollWidth - W;
  if (wide > 2 && VIEW.x !== 'cut') {
    const out = r => rtl ? -r.l - scrollX : r.r + scrollX - W, free = n => { for (let l = room(n); l; l = l.up) { if (l === FIXED) return false; if (l !== VIEW && l.x !== 'free') return false; } return true; }; let worst = null;
    for (const n of body.querySelectorAll('*')) { const r = box(n), o = out(r); if (o > 1 && o > (worst?.o || 0) + 1 && w(r) > 0 && free(n) && !stirs(n)) worst = { n, r, o }; if (late()) break; }
    for (const t of texts) for (const l of t.lines) { const o = out(l); if (o > 1 && o > (worst?.o || 0) + 1 && free(t.n) && !stirs(t.n)) worst = { n: t.n, r: l, o, words: t.node.data }; }
    /* what swings out for a moment is no fault */
    if (worst || !moving.size) found.set('wide', { kind: 'wide', who: `The page is ${W + Math.round(worst ? worst.o : wide)} px wide in a window of ${W}`, what: worst ? `${worst.words ? `the text "${clean(worst.words)}" in ${short(worst.n)}` : short(worst.n)} (${place(worst.r)}) reaches ${Math.round(worst.o)} px too far` : 'it can be scrolled sideways', n: 1 });
  }

  /* ---- 2. buttons, links and fields that are cut off ---- */
  for (const { n, s, r } of controls) {
    if (late()) break; if (!mine(n) || stirs(n) || away(r)) continue; const c = cuts(n, r);
    for (const axis of ['x', 'y']) {
      const k = c[axis]; if (!k) continue; const size = axis === 'x' ? w(r) : h(r), left = size - k.px, box1 = axis === 'x' ? k.l.r - k.l.l : k.l.b - k.l.t; if (k.px <= 4 || k.px <= size * 0.1 || box1 < 8 || meant(n, k.l, axis)) continue;
      const loose = between(n, k.l, x => /absolute|fixed/.test(css(x).position)), frame = k.l.fixed && above(n, x => css(x).position === 'fixed');
      if (left < 4) {
        /* Wholly outside: mostly closed on purpose. Only a frame as high as the window that hides what does not fit, and a window that begins on the screen and goes on below it, are surely none. */
        if (axis === 'x' || k.side !== 'bottom' || n.localName === 'a' || r.t > k.l.b + 300) continue;
        if (!(frame ? loose === frame && box(frame).t < H && box(frame).b > H + 4 : !loose && k.l.b >= H - 2 && k.l.b <= H + 2 && box1 > 0.6 * H)) continue;
        told.add(n); add('cut', n, r, `below what can be seen, and nothing scrolls to it: ${hider(k.l)} hides what does not fit`); break;
      }
      if (axis === 'x' && box1 < 100 && k.px > size * 0.5) continue;   /* a narrow bar that shows only its icons */
      if (frame && axis === 'x' && k.side === 'left' && !k.both) continue;   /* a drawer that is half way in */
      if (axis === 'y' && n.localName === 'a' && k.l.el && (css(k.l.el).maxHeight !== 'none' || css(k.l.el).webkitLineClamp !== 'none')) continue;   /* a text that is opened with "more" */
      told.add(n); add('cut', n, r, `${Math.round(k.px)} px at the ${k.side}${k.both ? ' and the other side' : ''} cut off by ${hider(k.l)}`); break;
    }
    /* A box that scrolls may cut what it likes. But a small one that is only a little too low for its form hides the button that sends it, and nobody looks for it there. */
    if (n.type === 'submit' && n.form && !told.has(n) && !off(n) && n.form.querySelector(FIELD)) { let l = room(n); while (l && l.y === 'free') l = l.up; const e = l?.el, rest = e && l.y === 'scroll' ? e.scrollHeight - e.clientHeight : 0, gone = l ? r.b - l.b : 0; if (rest > 4 && rest < 120 && !e.scrollTop && h(l) < 0.6 * H && gone > Math.max(4, h(r) * 0.1) && l.b <= H && !between(n, l, x => /absolute|fixed|sticky/.test(css(x).position))) { told.add(n); add('cut', n, r, `${gone >= h(r) ? 'cannot be seen' : `only ${Math.round(h(r) - gone)} of ${Math.round(h(r))} px can be seen`} before ${short(e)} is scrolled by ${Math.round(gone)} px: the box is too low for its form`); } }
  }

  /* ---- 3. covered ---- */
  /* can it be scrolled to a place where the thing that stays does not cover it? */
  const comes = (n, r, c) => { if (above(n, x => css(x).position === 'fixed')) return false; for (let l = room(n); l; l = l.up) { if (l.y !== 'scroll') continue; const e = l.el || page, top = Math.max(0, l.t), end = Math.min(H, l.b), down = e.scrollHeight - e.clientHeight - e.scrollTop; if (r.b - c.t <= down && c.t - top >= h(r) || c.b - r.t <= e.scrollTop && end - c.b >= h(r)) return true; } return false; };
  const cards = [], lifted = x => /absolute|fixed|sticky/.test(css(x).position), full = x => color(css(x).backgroundColor)[3] > 0.5 || css(x).backgroundImage !== 'none';
  for (const m of notices) {
    /* what is read out may be a plain box with the message that floats inside of it */
    const lift = above(m, lifted) || [...m.querySelectorAll('*')].slice(0, 200).find(x => lifted(x) && shown(x)); if (!lift || cards.some(c => within(c.n, m)) || above(m, x => x.matches(CONTROL))) continue;
    const own = within(lift, m) ? above(m, x => full(x) || x === lift) : lift, card = full(own) ? own : [...own.querySelectorAll('*')].slice(0, 200).find(x => full(x) && shown(x) && w(box(x)) > 60); if (!card || cards.some(c => c.n === card) || !/\S/.test(card.innerText || '')) continue;
    const r = meet(seen(card, box(card)), view); if (some(r) && w(r) * h(r) < 0.5 * W * H && !stirs(card)) cards.push({ n: card, r, through: css(card).pointerEvents === 'none' });
  }
  const titles = texts.filter(t => above(t.n, x => /^h[1-3]$/.test(x.localName))).map(t => ({ n: above(t.n, x => /^h[1-3]$/.test(x.localName)), r: { l: Math.min(...t.lines.map(l => l.l)), t: t.lines[0].t, r: Math.max(...t.lines.map(l => l.r)), b: t.lines.at(-1).b } }));
  const veiled = s => color(s.backgroundColor)[3] < 0.02 && s.backgroundImage === 'none', OVERLAY = 'dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=tooltip],[role=combobox],[popover]';
  for (const { n, r } of [...controls, ...titles]) {
    if (late()) break; if (!mine(n) || told.has(n) || stirs(n)) continue; const v = meet(seen(n, r), view); if (w(v) < 8 || h(v) < 8) continue; const title = /^h\d$/.test(n.localName);
    const card = cards.find(c => { if (within(c.n, n) || within(n, c.n)) return false; const o = meet(v, c.r), x = w(o), y = h(o); if (!(x > 6 && y > 0.3 * h(v) && (x > 20 || x > 0.25 * w(v)))) return false; const hit = deep((o.l + o.r) / 2, (o.t + o.b) / 2); return hit && (within(c.n, hit) || c.through && (within(n, hit) || within(hit, n))) && !comes(n, r, c.r); });
    if (card) { told.add(n); add('over', n, r, `covered by the message "${clean(card.n.innerText)}"`, { key: `card ${title} ${n.localName}` }); continue; }
    if (title || off(n)) continue; const x = (v.l + v.r) / 2, y = (v.t + v.b) / 2, hit = deep(x, y); if (!hit || within(n, hit) || within(hit, n) || [...n.labels || []].some(l => within(l, hit)) || above(n, q => q.localName === 'label' && within(q, hit)) || css(n).pointerEvents === 'none') continue;
    let layer = null, bad = false, clear = false; for (let q = hit; q && !within(q, n); q = up(q)) { const s = css(q); if (q.matches(OVERLAY) || stirs(q)) bad = true; if (+s.opacity < 0.1) clear = true; if (!layer && /absolute|fixed|sticky/.test(s.position)) layer = q; }
    if (bad || clear || hit.matches('input,select,textarea,label')) continue; const c = layer ? box(layer) : null, other = above(hit, q => q.matches('a,button'));
    if (!layer && other && !within(other, n) && !(x > box(other).l && x < box(other).r && y > box(other).t && y < box(other).b)) { told.add(n); add('over', n, r, `covered by the area of ${name(other)}, so a press goes there`); continue; }   /* a link that was stretched over its whole card */
    if (layer) {
      const at = css(layer).position, bar = w(c) > 0.9 * W && h(c) < 0.35 * H && (c.t < 2 || c.b > H - 2);
      if (at === 'absolute' ? !(veiled(css(layer)) && !layer.firstElementChild && !/\S/.test(layer.textContent) && w(c) * h(c) < 0.5 * W * H && getComputedStyle(layer, '::before').content === 'none') : !bar || comes(n, r, c)) continue;
    } else if (veiled(css(hit)) && !/\S/.test(hit.innerText || '') && !media(hit.localName)) continue;
    told.add(n); add('over', n, r, `covered by ${short(layer || hit)}, so a press goes there`);
  }

  /* ---- 4. after a press: the error and the focus can be seen ---- */
  if (known) {
    const view1 = (n, r) => { const v = meet(seen(n, r), view); return some(v) && h(v) >= Math.min(12, h(r) * 0.5); }, way = (n, r) => { let t = 0, b = H; for (let l = room(n); l; l = l.up) if (l.y !== 'free' && l !== VIEW) { t = Math.max(t, l.t); b = Math.min(b, l.b); } return r.b <= t + 12 ? `${Math.round(t - r.t)} px above what is seen` : r.t >= b - 12 ? `${Math.round(r.b - b)} px below what is seen` : 'outside of what is seen'; };
    const now = known[0] === location.pathname ? wrong().filter(e => mine(e.n) && !stirs(e.n)) : [], fresh = now.filter(e => !known.includes(e.key) && !e.n.matches(FIELD)); if (fresh.length && !now.some(e => view1(e.n, box(e.n)))) { const e = fresh[0]; add('hid', e.n, box(e.n), `out of sight after this step, ${way(e.n, box(e.n))}`, { who: `The error "${clean(e.key, 60)}"` }); }
    let f = document.activeElement; while (f?.shadowRoot?.activeElement) f = f.shadowRoot.activeElement; if (f && f !== body && f.matches(FIELD) && shown(f) && w(box(f)) > 8 && h(box(f)) > 8 && !stirs(f) && !f.closest('[aria-hidden=true]') && !view1(f, box(f))) add('hid', f, box(f), `has the focus, but is out of sight, ${way(f, box(f))}`);
  }

  /* ---- 5. the page scrolls, and nothing is there ---- */
  const more = page.scrollHeight - H;
  /* A page that should stand still is moved all the same when the focus goes to something below it. */
  if (whole && !zoomed && more > 8 && (page.scrollTop > 0 || mode(vs.overflowY) !== 'cut') && VIEW.y !== 'cut' && !over) {
    let low = 0, end = H, frame = false; const put = (n, r, from) => { const s = seen(n, r, from); if (!some(s)) return; if (above(n, x => css(x).position === 'fixed')) { if (r.b > H - 2 && r.t > H / 2) end = Math.min(end, r.t); } else low = Math.max(low, s.b + scrollY); };
    for (const t of texts) put(t.n, t.lines.at(-1), inner(t.n)); for (const c of controls) put(c.n, c.r); for (const b of boxes) if (h(b.r) < H || media(b.n.localName)) put(b.n, b.r);
    for (const l of links.values()) if (l.y === 'scroll' && l.b <= H + 2 && h(l) > 0.4 * H && l.el.scrollHeight > l.el.clientHeight) { frame = true; low = Math.max(low, l.b + scrollY); }
    const tail = page.scrollHeight - low; if (low && (low <= end + 2 && (frame || tail > 120) || tail > 0.6 * H && tail > 300)) {
      const goes = n => { for (let l = room(n); l; l = l.up) if (l === FIXED || l !== VIEW && l.y !== 'free') return false; return true; }; let n1 = null, b1 = low + 8; for (const n of body.querySelectorAll('*')) { const r = n.getBoundingClientRect(); if (r.bottom + scrollY > b1 + 1 && goes(n)) { b1 = r.bottom + scrollY; n1 = n; } if (late()) break; }
      found.set('blank', { kind: 'blank', who: `The page scrolls ${Math.round(Math.min(more, tail))} px into empty space`, what: `its last content ends at ${Math.round(low)}, the page at ${page.scrollHeight}${n1 ? `; ${short(n1)} reaches down there` : ''}`, n: 1 });
    }
  }

  /* ---- 6. texts ---- */
  const fontOf = s => `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, cased = (t, s) => { t = /pre/.test(s.whiteSpaceCollapse || s.whiteSpace) ? t : t.replace(/\s+/g, ' ').trim(); return s.textTransform === 'uppercase' ? t.toUpperCase() : s.textTransform === 'lowercase' ? t.toLowerCase() : t; }, sizes = new Map();
  const setup = s => { ink.font = fontOf(s); ink.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing; ink.direction = s.direction; ink.textAlign = 'left'; ink.textBaseline = 'alphabetic'; };
  /* how far the letters themselves reach from the line they stand on; the box of a line says nothing about that, least of all in Urdu */
  const reach = (t, s) => { const k = `${fontOf(s)}|${t}`; let v = sizes.get(k); if (!v) { setup(s); const m = ink.measureText(t); sizes.set(k, v = { up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent, base: Math.round(m.fontBoundingBoxAscent) }); } return v; };
  /* the words of each line; null when a word goes over two lines */
  const rows = t => { if (t.rows !== undefined) return t.rows; if (t.lines.length === 1) return t.rows = [cased(t.node.data, t.s)]; const out = t.lines.map(() => []); let last = 0, i = 0; for (const m of t.node.data.matchAll(/\S+/g)) { if (++i > 300) return t.rows = null; range.setStart(t.node, m.index); range.setEnd(t.node, m.index + m[0].length); const b = range.getClientRects(); if (!b.length) continue; const mid = q => (q.top + q.bottom) / 2, a = t.lines.findIndex((l, j) => j >= last && mid(b[0]) > l.t && mid(b[0]) < l.b), z = b[b.length - 1]; if (a < 0 || mid(z) > t.lines[a].b) return t.rows = null; last = a; out[a].push(m[0]); } return t.rows = out.map(l => cased(l.join(' '), t.s)); };
  /* do the letters of two lines really stand on each other? Both are drawn here, on paper that nobody sees, and the dots that both need are counted. */
  const clash = (a, ra, sa, b, rb, sb) => { const pa = reach(a, sa), pb = reach(b, sb), ya = ra.t + pa.base, yb = rb.t + pb.base, o = meet({ l: ra.l, r: ra.r, t: ya - pa.up, b: ya + pa.down }, { l: rb.l, r: rb.r, t: yb - pb.up, b: yb + pb.down }); if (w(o) < 2 || h(o) < 2) return 0; const cw = Math.min(600, Math.ceil(w(o))), ch = Math.min(200, Math.ceil(h(o))), draw = (t, x, y, s) => { ink.canvas.width = cw; ink.canvas.height = ch; setup(s); ink.fillStyle = '#000'; ink.fillText(t, x - o.l, y - o.t); return ink.getImageData(0, 0, cw, ch).data; }, da = draw(a, ra.l, ya, sa), db = draw(b, rb.l, yb, sb); let n = 0; for (let i = 3; i < da.length; i += 4) if (da[i] > 140 && db[i] > 140) n++; return n; };
  const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u, flatText = s => s.writingMode === 'horizontal-tb', who = t => `text "${clean(t.node.data)}"`, good = []; let drawn = 0;
  for (const t of texts) {
    if (late()) break; const { n, s, lines } = t; if (!mine(n) || stirs(n) || !flatText(s) || above(n, x => told.has(x))) continue; const r = lines[0], size = parseFloat(s.fontSize), all = lines.length === 1 ? r : { l: Math.min(...lines.map(l => l.l)), t: r.t, r: Math.max(...lines.map(l => l.r)), b: lines.at(-1).b }; if (away(all) || size < 4) continue;
    if (some(seen(n, all, inner(n))) && !bent(n) && t.faint > 0.95) good.push({ ...t, all });
    /* broken words: only where the page allows it, and only plain words, no address */
    if (lines.length > 1 && /break|anywhere/.test(s.wordBreak + s.overflowWrap) && s.hyphens !== 'auto' && !n.closest('code,pre,kbd') && !CJK.test(t.node.data)) { let i = 0, hit = ''; for (const m of t.node.data.matchAll(/(?<!\S)[("'“]?\p{L}[\p{L}\p{M}]{2,19}[.,;:!?)"'”]*(?!\S)/gu)) { if (++i > 60) break; range.setStart(t.node, m.index); range.setEnd(t.node, m.index + m[0].length); const b = range.getClientRects(); if (b.length > 1 && b[b.length - 1].top > b[0].top + size * 0.6) { hit = m[0]; break; } } if (hit) { told.add(n); add('word', n, all, `the word "${clean(hit, 24)}" is broken in the middle, there are only ${Math.round(w(box(above(n, x => css(x).display !== 'inline') || n)))} px for it`, { who: who(t) }); continue; } }
    /* cut at the side, and no dots say so */
    const c = cuts(n, all, inner(n)), k = c.x; let done = false;
    if (k && k.px > 3 && w(all) - k.px > 3 && !meant(n, k.l, 'x') && !between(n, k.l, x => css(x).textOverflow !== 'clip') && !(k.l.el && (css(k.l.el).textOverflow !== 'clip' || css(k.l.el).webkitLineClamp !== 'none' || w(k.l) < 100 && all.l > k.l.l + 0.5 * w(k.l)))) { add('text', n, all, `${Math.round(k.px)} px at the ${k.side} cut off by ${hider(k.l)}, without "…"`, { who: who(t) }); done = true; }
    /* letters cut above or below */
    let v = { l: inner(n) }; while (v.l && v.l.y === 'free') v.l = v.l.up; const el = v.l?.y === 'cut' && v.l.el; if (!done && el && (all.t - size * 1.5 < v.l.t || all.b + size * 1.5 > v.l.b) && h(v.l) >= 8 && !meant(n, v.l, 'y') && !between(n, v.l, x => /absolute|fixed/.test(css(x).position))) {
      const clamp = css(el).webkitLineClamp !== 'none' || !!between(n, v.l, x => css(x).webkitLineClamp !== 'none');   /* there whole lines are hidden on purpose, but not the tops of the first one */
      const p = reach(cased(t.node.data, s), s), could = lines.some(l => l.t + p.base - p.up < v.l.t - 1 || l.t + p.base + p.down > v.l.b + 1), words = could && rows(t), soft = ['::before', '::after'].some(q => { const e = getComputedStyle(el, q); return e.content !== 'none' && e.position === 'absolute'; });
      if (words && !soft) for (const [i, l] of lines.entries()) { if (!words[i]) continue; const q = reach(words[i], s), y = l.t + q.base, tall = q.up + q.down, a = v.l.t - (y - q.up), b = y + q.down - v.l.b, px = Math.max(a, b), least = Math.max(1.6, tall * 0.08); if (!(px > least) || px > tall - 2 || clamp && (i || b > a)) continue; if (lines.length > 1 && b > a && (css(el).maxHeight !== 'none' || i < lines.length - 2)) break; add('text', n, l, `its letters are cut by ${Math.round(px)} px at the ${a > b ? 'top' : 'bottom'}: ${short(el)} hides what is outside, and has ${Math.round(h(v.l))} px`, { who: who(t) }); done = true; break; }
    }
    if (done) { told.add(n); continue; }
    /* the lines of one text stand on each other */
    if (lines.length > 1 && drawn < 12) { const p = reach(cased(t.node.data, s), s), gap = Math.min(...lines.slice(1).map((l, i) => l.t - lines[i].t)); if (p.up + p.down > gap + 2) { const words = rows(t); if (words) for (let i = 1; i < lines.length && drawn < 12; i++) { if (!words[i] || !words[i - 1]) continue; drawn++; if (clash(words[i - 1], lines[i - 1], s, words[i], lines[i], s) > Math.max(10, size * 0.6)) { told.add(n); add('mix', n, all, `its lines stand on each other, ${Math.round(gap)} px from line to line are too few for these letters`, { who: who(t) }); break; } } } }
    /* longer than the box it was painted in */
    if (!told.has(n)) { let q = n; for (let i = 0; q && i < 6; i++, q = up(q)) { const e = css(q); if (q === body || /absolute|fixed/.test(e.position) && !painted(e) || e.overflowX !== 'visible' || bent(q)) { q = null; break; } if (color(e.backgroundColor)[3] > 0.02 || parseFloat(e.borderLeftWidth) && parseFloat(e.borderRightWidth)) break; if (e.position === 'absolute' || e.position === 'fixed') { q = null; break; } } if (q && css(q).display !== 'inline' && css(q).display !== 'contents' && (q.matches(CONTROL) || parseFloat(css(q).paddingLeft) + parseFloat(css(q).paddingRight) >= 4)) {   /* the number beside a short bar of a chart is meant to stand outside */ const e = box(q), px = Math.max(all.r - e.r, e.l - all.l); if (px > 4 && w(e) > 8) { told.add(n); add('mix', n, all, `runs ${Math.round(px)} px out of its box ${short(q)}`, { who: who(t) }); } } }
  }
  /* two texts in one place. With a colour behind one of them it lies over the other on purpose, as a menu does. */
  const list = []; for (const t of good) if (!told.has(t.n)) for (const [i, l] of t.lines.entries()) { const r = seen(t.n, l, inner(t.n)); if (w(r) > 3 && h(r) > 4) list.push({ t, i, r, l }); } list.sort((a, b) => a.r.t - b.r.t);
  for (let i = 0; i < list.length && !late() && drawn < 40; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; if (b.r.t >= a.r.b) break; if (a.t.node === b.t.node) continue; const o = meet(a.r, b.r); if (w(o) < 3 || h(o) < 0.3 * Math.min(h(a.r), h(b.r)) || told.has(a.t.n) || told.has(b.t.n)) continue;
    const apart = (n, m) => above(n, x => within(x, m) || painted(css(x)) || css(x).backfaceVisibility === 'hidden' || bent(x)), ca = apart(a.t.n, b.t.n), cb = apart(b.t.n, a.t.n); if (!ca || !cb || !within(ca, b.t.n) || !within(cb, a.t.n)) continue; const wa = rows(a.t), wb = rows(b.t); if (!wa || !wb) continue; drawn++;
    if (clash(wa[a.i], a.l, a.t.s, wb[b.i], b.l, b.t.s) > 10) { told.add(a.t.n); told.add(b.t.n); add('mix', a.t.n, a.r, `stands on the ${who(b.t)}`, { who: who(a.t) }); break; }
  }

  /* ---- 7. contrast, only where it is known what lies behind ---- */
  const mix = (a, b) => { const k = a[3] + b[3] * (1 - a[3]); return k ? [0, 1, 2].map(i => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / k).concat(k) : [0, 0, 0, 0]; }, light = c => { const [r, g, b] = c.map(x => (x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, hex = c => `#${c.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`, drapes = new Map();
  const draped = n => { let v = drapes.get(n); if (v === undefined) drapes.set(n, v = ['::before', '::after'].some(q => { const s = getComputedStyle(n, q); return s.content !== 'none' && /absolute|fixed/.test(s.position) && painted(s); })); return v; };
  const contrast = (n, r) => {
    let fore = color(css(n).webkitTextFillColor || css(n).color), back = [0, 0, 0, 0], ground = null; if (css(n).textShadow !== 'none') return null;
    const under = color(rs.backgroundColor)[3] > 0.02 || rs.backgroundImage !== 'none';
    for (let p = n; p; p = up(p)) { const s = css(p), full = back[3] > 0.995, all = p === root || p === body && !under;   /* the colour of the body fills the window */ if (s.filter !== 'none' || s.mixBlendMode !== 'normal' || /text/.test(s.webkitBackgroundClip || '')) return null;
      const q = box(p); if (!full && !all && p !== n && mode(s.overflowY) === 'scroll' && s.display !== 'inline') { const x = Math.max(0, r.r - q.r) || Math.min(0, r.l - q.l), y = Math.max(0, r.b - q.b) || Math.min(0, r.t - q.t); r = { l: r.l - x, r: r.r - x, t: r.t - y, b: r.b - y }; }   /* where it will be when it is scrolled into sight */
      if (!full && painted(s)) { const room1 = h(r) * 0.3; if (!all && (q.l > r.l + 2 || q.r < r.r - 2 || q.t > r.t + room1 || q.b < r.b - room1) || s.backgroundImage !== 'none') return null; const c = color(s.backgroundColor); fore = mix(fore, c); back = mix(back, c); if (back[3] > 0.995) ground = p; }
      if (+s.opacity < 1) { fore = [...fore.slice(0, 3), fore[3] * s.opacity]; back = [...back.slice(0, 3), back[3] * s.opacity]; } }
    if (back[3] < 0.995) { if (/dark/.test(rs.colorScheme)) return null; fore = mix(fore, [255, 255, 255, 1]); back = mix(back, [255, 255, 255, 1]); }
    const a = light(fore), b = light(back); return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fore, back, ground };
  };
  const plainly = (n, r, c) => !above(n, draped) && !layers.some(l => some(meet(l.r, r)) && !within(l.n, n) && !within(n, l.n) && !(l.z < 0 && c.ground && c.ground !== body && c.ground !== root)), checked = new Set();
  if (whole) for (const t of [...texts.map(t => ({ n: t.n, r: t.lines[0], words: t.node.data })), ...controls.filter(c => c.n.matches('input,textarea') && c.n.value && !/^(checkbox|radio|range|color|file|image|password)$/.test(c.n.type)).map(c => ({ n: c.n, r: c.r, words: '' }))]) {
    if (late()) break; const { n, r, words } = t; if (checked.has(n) || !mine(n) || stirs(n) || away(r) || words && !/[\p{L}\p{N}]/u.test(words) || !some(seen(n, r, words ? inner(n) : room(n), true))) continue; checked.add(n); const c = contrast(n, r); if (!c) continue; const s = css(n), size = parseFloat(s.fontSize), need = size >= 24 || size >= 18.6 && +s.fontWeight >= 700 ? 3 : 4.5; if (c.ratio >= need - 0.05 || above(n, x => x.matches(':disabled,[aria-disabled=true]')) || !plainly(n, r, c)) continue;
    const field = above(n, x => x.localName === 'label'); if (field?.control?.disabled) continue;
    add('pale', n, r, `contrast ${(Math.floor(c.ratio * 10) / 10).toFixed(1)}:1, ${hex(c.fore)} on ${hex(c.back)}, needs ${need}:1`, { who: words ? `text "${clean(words)}"` : name(n), key: `${hex(c.fore)} ${hex(c.back)} ${need}` });
  }

  /* ---- 8. too small to press ---- */
  const least = phone ? 40 : 24, aims = controls.filter(c => mine(c.n) && !off(c.n) && !/^(range|file)$/.test(c.n.type) && !stirs(c.n));
  for (const c of aims) {
    if (late()) break; const { n, s } = c; let r = c.r; if (told.has(n) || away(r) || Math.min(w(r), h(r)) >= (phone && n.matches(FIELD) && w(r) > 120 ? 30 : least) - 0.5 || !some(seen(n, r, room(n), true))) continue;
    const grow = b => { if (some(b)) r = { l: Math.min(r.l, b.l), t: Math.min(r.t, b.t), r: Math.max(r.r, b.r), b: Math.max(r.b, b.b) }; }; for (const l of n.labels || []) if (shown(l)) grow(box(l));
    /* the thing around it that is pressed in its place, such as a row or a label */
    for (let p = up(n), i = 0; p && i < 3; p = up(p), i++) if (p.matches('label,button,a,[onclick],[role=button],[role=option],[role=row][tabindex]') || css(p).cursor === 'pointer') grow(box(p)); if (Math.min(w(r), h(r)) >= least - 0.5) continue;
    if (s.display.startsWith('inline') && n.matches('a,button,[role=button],[role=link]')) { const p = above(up(n), x => css(x).display !== 'inline'), rest = (p?.textContent || '').replace(n.textContent, '').trim(); if (s.display === 'inline' && (!phone || p && [...p.childNodes].some(k => k.nodeType === 3 && /[\p{L}\p{N}]/u.test(k.data)) && rest.length > 3) || n.localName !== 'a' && s.display === 'inline' && rest) continue; }
    if (['::before', '::after'].some(q => { const e = getComputedStyle(n, q); return e.content !== 'none' && e.position === 'absolute'; })) continue;   /* made larger in a way that no box shows */
    if (!phone && !aims.some(o => { if (o === c || within(o.n, n) || within(n, o.n)) return false; const x = (r.l + r.r) / 2, y = (r.t + r.b) / 2, q = o.r; return Math.hypot(Math.max(q.l - x, 0, x - q.r), Math.max(q.t - y, 0, y - q.b)) < 12; })) continue;   /* with a mouse a small one is fine while nothing else is near */
    add('small', n, r, `too small to press ${phone ? 'with a finger' : 'beside its neighbour'}, needs ${least} px`);
  }

  const ORDER = ['wide', 'cut', 'over', 'hid', 'blank', 'mix', 'text', 'word', 'pale', 'small'], all = [...found.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.n - a.n), used = {}, lines = all.filter(f => (used[f.kind] = (used[f.kind] || 0) + 1) <= 3);
  return lines.slice(0, most).map(f => `${f.who}${f.at ? ` (${f.at}${f.n > 1 ? `, and ${f.n - 1} more like it` : ''})` : ''}: ${f.what}`);
}
/* What came back holds words of the page, so it is looked at again on this side: a few short lines and nothing else. */
export const measured = l => Array.isArray(l) ? l.filter(x => typeof x === 'string').slice(0, 8).map(x => x.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 300)).filter(Boolean) : [];
