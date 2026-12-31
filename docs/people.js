/* Every agent is a little toy friend. Its body, colour and what it wears come from its job, or from what the owner chose.
   Its face shows what it is doing: awake, at work, asking, happy or asleep (see style.css). */
import { icon } from './icons.js';
import { role } from './role.js';
export const COLORS = { blue: '#6f80ff', sky: '#45b0f8', teal: '#22c3cf', mint: '#5fdcb4', green: '#35cc85', lime: '#a0cf45', yellow: '#fbc540', sand: '#e6c491', orange: '#ff9550', coral: '#ff7d6b', red: '#ef5a5f', pink: '#fb8cbd', magenta: '#e066c8', violet: '#b088fb', navy: '#5570d6', brown: '#bb8a62', slate: '#94a1b5', cream: '#f1e8da' };
const ring = (n, r, k, cy = 26) => { let d = ''; for (let i = 0; i < n; i++) { const p = a => `${(24 + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`, a = i * 2 * Math.PI / n - Math.PI / n - Math.PI / 2; d += `${i ? '' : 'M' + p(a)}A${k} ${k} 0 0 1 ${p(a + 2 * Math.PI / n)}`; } return d + 'Z'; };
const spikes = (() => { const p = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 11.2 : 16.4, a = i * Math.PI / 5 - Math.PI / 2; p.push(`${(24 + r * Math.cos(a)).toFixed(1)} ${(26.500 + r * Math.sin(a)).toFixed(1)}`); } return 'M' + p.join('L') + 'Z'; })();
/* body, width of its round edge, what grows on its head, where the head ends, and how far the face sits from the middle */
export const SHAPES = {
  block: ['M19 10h10a12 12 0 0 1 12 12v8a12 12 0 0 1-12 12H19A12 12 0 0 1 7 30v-8A12 12 0 0 1 19 10z', 0, 'mast', 10, 0], round: ['M24 9a16.800 16.800 0 1 1 0 33.600A16.800 16.800 0 0 1 24 9z', 0, 'twins', 9, 0],
  cat: ['M24 11.500c11 0 17.500 6 17.500 15.500S35 42.500 24 42.500 6.500 36.500 6.500 27 13 11.500 24 11.500z', 0, 'cat', 12, 1], bunny: ['M24 14c10 0 16 5.500 16 14.500S34 42.800 24 42.800 8 37.500 8 28.500 14 14 24 14z', 0, 'bunny', 14, 2.500],
  bear: ['M24 10.500c10.500 0 17 6.500 17 16S34.500 42.500 24 42.500 7 36 7 26.500 13.500 10.500 24 10.500z', 0, 'bear', 11, 0.500], cloud: [ring(7, 12.6, 6.6), 3, '', 9, 0],
  drop: ['M24 7.500C28 13 40 19 40 29a16 13.800 0 0 1-32 0C8 19 20 13 24 7.500z', 2, '', 10, 3], star: [spikes, 9, '', 7, 1],
  hex: ['M24 12.500 36 19.300v13.400L24 39.500 12 32.700V19.300z', 9, 'ears', 9, 0], tall: ['M24 7a14.500 14.500 0 0 1 14.500 14.500v7a14.500 14.500 0 0 1-29 0v-7A14.500 14.500 0 0 1 24 7z', 0, 'leaf', 8, 0],
  wide: ['M19 13h10a14 14 0 0 1 14 14v1.500a14 14 0 0 1-14 14H19a14 14 0 0 1-14-14V27a14 14 0 0 1 14-14z', 0, 'mast', 13, 1.500], shield: ['M24 10.500 37 15v12c0 7-5.500 11.300-13 13.500C16.500 38.300 11 34 11 27V15z', 7, '', 9, -1],
  ghost: ['M8 40V24a16 16 0 0 1 32 0v16q-4 4-8 0t-8 0-8 0-8 0z', 2, '', 8, 0], flower: [ring(8, 14.2, 6.3), 2, '', 7, 0],
};
const HEAD = { '': '', mast: '<path d="M24 14V6"/><circle cx="24" cy="4.500" r="2.800"/>', twins: '<path d="M17.500 11l-3-5M30.500 11l3-5"/><circle cx="14" cy="5" r="2.500"/><circle cx="34" cy="5" r="2.500"/>', ears: '<path d="M6 22v8M42 22v8" stroke-width="5.500"/>', leaf: '<path d="M24 8.500c0-3.500 1.200-6 6-6.500 0 4.200-2.400 6.500-6 6.500zM24 8.500c0-3-1.800-4.800-5.400-5.200 0 3.400 1.800 5.200 5.400 5.200z"/>',
  cat: '<path d="M9.500 21 9 7.500q0-1.500 1.400-.7L21 13zM38.500 21 39 7.500q0-1.500-1.400-.7L27 13z"/><path fill="#ffc2d4" stroke="#ffc2d4" stroke-width="1.500" d="M12 16.500l-.4-5 4.600 2.700zM36 16.500l.4-5-4.600 2.700z"/>', bunny: '<ellipse cx="16.500" cy="10" rx="3.600" ry="8.500" transform="rotate(-10 16.500 10)"/><ellipse cx="31.500" cy="10" rx="3.600" ry="8.500" transform="rotate(10 31.500 10)"/><path stroke="#ffc2d4" d="M16.200 5.500l1.200 8M31.800 5.500l-1.200 8" stroke-width="2.800"/>', bear: '<circle cx="12" cy="13" r="5"/><circle cx="36" cy="13" r="5"/><path stroke="#ffc2d4" d="M12 13h.01M36 13h.01" stroke-width="5"/>' };
/* what it can wear; the head ones stand at 0 on the top of the head */
export const WEAR = {
  none: null, glasses: ['face', '<g fill="#ffffff55" stroke="#23262f" stroke-width="1.500"><circle cx="16.800" cy="25.500" r="5.400"/><circle cx="31.200" cy="25.500" r="5.400"/><path d="M22.200 24.800q1.800-1.400 3.600 0" fill="none"/></g>'],
  bow: ['head', '<g fill="#ff5c8a"><path d="M33 2.500l-7-3.200q-1.600-.5-1.600 1.200v4q0 1.700 1.600 1.200zM33 2.500l7-3.200q1.600-.5 1.600 1.200v4q0 1.700-1.600 1.200z"/><circle cx="33" cy="2.500" r="2.200" fill="#ff86a8"/></g>'],
  helmet: ['head', '<path d="M12.500 4.500a11.500 10 0 0 1 23 0z" fill="#ffc531"/><path d="M21.500-5.200h5V4.500h-5z" fill="#ffdc7a"/><path d="M10 4.500h28" stroke="#f0a90e" stroke-width="3" stroke-linecap="round"/>'],
  cap: ['head', '<path d="M14 4.500a10 9.500 0 0 1 20 0z" fill="#3d63f2"/><path d="M31 4.500h9.500" stroke="#2c4ac0" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="-5" r="1.300" fill="#2c4ac0"/>'],
  crown: ['head', '<path d="M15 4.500 13.600-4.500l5.600 4L24-6l4.800 5.500 5.600-4L33 4.500z" fill="#ffcc33" stroke="#ffcc33" stroke-width="1.500" stroke-linejoin="round"/><circle cx="24" cy="1.500" r="1.400" fill="#ff5c8a"/><circle cx="18.500" cy="2" r="1" fill="#4fc3ff"/><circle cx="29.500" cy="2" r="1" fill="#4fc3ff"/>'],
  party: ['head', '<path d="M17.500 4.500 24-9l6.500 13.500z" fill="#8f6bff" stroke="#8f6bff" stroke-width="1.500" stroke-linejoin="round"/><path d="M20.500-.5l7 1M18.800 3l5 .8" stroke="#ffd84d" stroke-width="1.500" stroke-linecap="round"/><circle cx="24" cy="-9" r="2.200" fill="#ff7dac"/>'],
  beret: ['head', '<path d="M10.500 2.500C11-4 19-6.500 26-5s12 5 9.500 7.500-25 2.500-25 0z" fill="#e5484d"/><path d="M24.500-5l.8-2.600" stroke="#e5484d" stroke-width="2" stroke-linecap="round"/>'],
  phones: ['side', '<path d="M7.500 25C6.500 3 41.500 3 40.500 25" fill="none" stroke="#2b2f3a" stroke-width="2.600"/><rect x="3.500" y="21" width="6.500" height="10.500" rx="3.200" fill="#ff5c8a"/><rect x="38" y="21" width="6.500" height="10.500" rx="3.200" fill="#ff5c8a"/>'],
  tie: ['neck', '<path d="M24 38.500l-6-2.800q-1.300-.4-1.300 1v3.600q0 1.400 1.300 1zM24 38.500l6-2.800q1.300-.4 1.300 1v3.600q0 1.400-1.300 1z" fill="#ffcc33"/><circle cx="24" cy="38.500" r="1.700" fill="#ffe08a"/>'],
};
const JOBS = [[/^$/, 'block', 'blue', 'tie'], [/product|owner|analyst/, 'bunny', 'violet', 'none'], [/devops|infra|deploy/, 'round', 'navy', 'helmet'], [/architect|cto|lead/, 'hex', 'sky', 'helmet'], [/security|privacy/, 'shield', 'slate', 'cap'], [/mobile|ios|android/, 'cloud', 'pink', 'cap'], [/design|^ui|^ux/, 'cloud', 'coral', 'beret'], [/frontend|canvas/, 'flower', 'orange', 'beret'], [/review|audit|legal/, 'round', 'green', 'glasses'], [/(^|-)(qa|test|tests|testing|tester)(-|$)/, 'cat', 'yellow', 'none'], [/assistant/, 'bear', 'pink', 'bow'], [/(^|-)(ai|ml|model)(-|$)/, 'star', 'magenta', 'none'], [/database/, 'drop', 'mint', 'none'], [/(^|-)data(-|$)|report/, 'tall', 'lime', 'glasses'], [/queue|jobs/, 'ghost', 'violet', 'phones'], [/integration|payment/, 'bear', 'sand', 'tie'], [/performance|speed/, 'bunny', 'red', 'none'], [/docs|writer|content/, 'ghost', 'cream', 'glasses'], [/backend|database|data|api|engineer|developer/, 'wide', 'teal', 'phones']];
export const isColor = c => Object.hasOwn(COLORS, c) || /^#[0-9a-f]{6}$/.test(c || '');
let looks = {};
export const setLooks = l => { const same = JSON.stringify(l || {}) === JSON.stringify(looks); looks = l || {}; return !same; };
export function lookOf(name) {
  const own = Object.hasOwn(looks, name || '') && looks[name || '']; if (own && SHAPES[own.shape] && isColor(own.color)) return { wear: 'none', ...own };
  const j = JOBS.find(j => j[0].test(role(name))); if (j) return { shape: j[1], color: j[2], wear: j[3] };
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const pick = (o, n) => { const k = Object.keys(o); return k[(h >>> n) % k.length]; }; return { shape: pick(SHAPES, 0), color: pick(COLORS, 5), wear: pick(WEAR, 11) };
}
const svg = text => { const t = document.createElement('template'); t.innerHTML = text; return t.content.firstChild; };
/* the light on the bodies: one shared drawing for each colour, made when it is first needed */
const mix = (c, to, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
const shade = svg('<svg id="shine-def" width="0" height="0" aria-hidden="true"><defs></defs></svg>'), made = new Set(); document.body.append(shade);
function light(c) {
  const id = 'shine-' + c.slice(1); if (made.has(id)) return id; made.add(id);
  shade.firstChild.append(svg(`<svg><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="18" cy="13" r="35"><stop offset="0" stop-color="${mix(c, 255, .48)}"/><stop offset=".42" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, 0, .24)}"/></radialGradient></svg>`).firstChild); return id;
}
const drawn = new Map();   /* one drawing for each look; the others are copies */
const bright = c => [1, 3, 5].reduce((n, i, k) => n + parseInt(c.slice(i, i + 2), 16) * [.3, .59, .11][k], 0);
export function bot({ shape, color, wear = 'none' }) {
  const [d, edge, head, top, low] = SHAPES[shape], c = COLORS[color] || color, fill = `url(#${light(c)})`, dim = mix(c, 0, .2), ink = bright(c) < 78 ? '#fff' : '#23212e', gleam = ink === '#fff' ? c : '#fff', w = WEAR[wear], hat = w?.[0] === 'head', n = document.createElement('span'), key = [shape, color, wear].join(); n.className = 'seal';
  const plain = (hat || w?.[0] === 'side') && ['mast', 'leaf', 'twins'].includes(head), eye = x => `<ellipse cx="${x}" cy="25.500" rx="3.100" ry="4.100"/><circle cx="${x + 1.1}" cy="23.900" r="1.350" fill="${gleam}"/><circle cx="${x - 1.1}" cy="27.200" r=".700" fill="${gleam}"/>`;
  if (!drawn.has(key)) { if (drawn.size > 300) drawn.clear(); drawn.set(key, svg(`<svg class="bot" viewBox="0 0 48 48" aria-hidden="true"><g fill="${dim}"><ellipse cx="17.500" cy="43.200" rx="4.600" ry="2.900"/><ellipse cx="30.500" cy="43.200" rx="4.600" ry="2.900"/><g transform="translate(6.500 28.500) rotate(26)"><ellipse class="arm left" cy="3.200" rx="2.800" ry="4.300"/></g><g transform="translate(41.500 28.500) rotate(-26)"><ellipse class="arm right" cy="3.200" rx="2.800" ry="4.300"/></g></g><g fill="${c}" stroke="${c}" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round">${plain ? '' : HEAD[head]}</g><path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="${edge}" stroke-linejoin="round"/>${bright(c) > 232 && !edge ? `<path d="${d}" fill="none" stroke="${dim}" stroke-width=".8"/>` : ''}<ellipse cx="17" cy="${top + 6}" rx="4.600" ry="2.300" transform="rotate(-28 17 ${top + 6})" fill="#fff" opacity=".42"/>${w?.[0] === 'side' ? w[1] : ''}<g transform="translate(0 ${low})"><g class="look"><g fill="#ff5d8f" opacity=".42"><ellipse cx="12.300" cy="30.600" rx="2.900" ry="1.800"/><ellipse cx="35.700" cy="30.600" rx="2.900" ry="1.800"/></g><g class="eyes" fill="${ink}">${eye(17.300)}${eye(30.700)}</g><g class="joy" fill="none" stroke="${ink}" stroke-width="2.200" stroke-linecap="round"><path d="M14.200 27q3.100-5 6.200 0M27.600 27q3.100-5 6.200 0"/><path d="M21 29.500h6q-.4 4.200-3 4.200t-3-4.200z" fill="#ff6b8b" stroke-width="1.300" stroke-linejoin="round"/></g><path class="nap" opacity="0" d="M14.200 25.400q3.100 3 6.200 0M27.600 25.400q3.100 3 6.200 0" fill="none" stroke="${ink}" stroke-width="1.900" stroke-linecap="round"/><path class="mouth" d="M21.600 30.200q1.200 1.900 2.400 0 1.200 1.900 2.400 0" fill="none" stroke="${ink}" stroke-width="1.400" stroke-linecap="round" stroke-linejoin="round"/>${w?.[0] === 'face' ? w[1] : ''}</g></g>${hat ? `<g transform="translate(0 ${top})">${w[1]}</g>` : w?.[0] === 'neck' ? w[1] : ''}</svg>`)); }
  /* lists are drawn again often: every friend keeps moving from the same moment */
  n.append(drawn.get(key).cloneNode(true)); n.style.setProperty('--skin', dim); if (ink === '#fff') n.style.setProperty('--pen', ink);
  n.style.setProperty('--at', `-${Math.round(performance.now() % 12000)}ms`); return n;
}
export function face(name) {
  if (name !== 'you') return bot(lookOf(name)); const n = document.createElement('span'); n.className = 'seal you'; n.append(icon('person')); return n;
}

/* ---- life: they blink, and the ones that greet you look at the pointer ---- */
const less = matchMedia('(prefers-reduced-motion:reduce)'), calm = { get matches() { return less.matches || document.documentElement.dataset.motion === 'calm'; } };
/* A blink is two pictures, shut and open. Each picture makes the whole window work for a moment, so there are few of them: this was most of what an idle page used. */
setInterval(() => { if (document.hidden || calm.matches || 'away' in document.documentElement.dataset) return; const all = document.querySelectorAll('.bot'); for (let i = 0; i < Math.ceil(all.length / 6); i++) { const b = all[Math.floor(Math.random() * all.length)]; b.classList.add('blink'); setTimeout(() => b.classList.remove('blink'), 130); } }, 2800);
let spot = null; addEventListener('pointermove', e => {
  if (calm.matches || e.pointerType === 'touch') return; if (spot) { spot = e; return; } spot = e;
  requestAnimationFrame(() => { const { clientX: x, clientY: y } = spot; spot = null; const seen = [...document.querySelectorAll('.peek .seal,.hello>.seal,.looks>.seal,.crowd .seal,.big .seal,.seal[data-does=wait]')].map(n => [n, n.getBoundingClientRect()]);
    for (const [n, r] of seen) { const dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 90); n.style.setProperty('--ex', `${(dx / far * 3.4 * k).toFixed(2)}px`); n.style.setProperty('--ey', `${(dy / far * 2.2 * k).toFixed(2)}px`); } });
}, { passive: true });

/* finished work: a short burst from the place where it happened */
export function celebrate(node) {
  if (!node?.isConnected || calm.matches || document.hidden) return; const r = node.getBoundingClientRect(); if (!r.width) return; const box = document.createElement('div'), inks = Object.values(COLORS), z = document.body.currentCSSZoom || 1; box.className = 'burst'; box.style.left = `${(r.left + r.width / 2) / z}px`; box.style.top = `${(r.top + r.height / 2) / z}px`;
  for (let i = 0; i < 22; i++) { const s = document.createElement('i'), a = Math.PI * (1.08 + .84 * Math.random()), far = 70 + Math.random() * 110, x = Math.cos(a) * far, y = Math.sin(a) * far; s.style.background = inks[i % inks.length]; box.append(s); s.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: .45, easing: 'cubic-bezier(.4,0,.8,.6)' }, { transform: `translate(${x * 1.25}px,${y + 170}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }], { duration: 1000 + Math.random() * 500, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }); }
  document.body.append(box); setTimeout(() => box.remove(), 1600);
}
/* rows that change place glide there */
export function glide(rows, change) {
  if (calm.matches) return change(); const was = new Map(rows().map(n => [n, n.offsetTop])); change();
  for (const n of rows()) { const d = was.has(n) ? was.get(n) - n.offsetTop : 0; if (d) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
}
let ear; export function chime(kind) {
  try { ear ||= new AudioContext(); ear.resume(); const notes = kind === 'ask' ? [523, 659] : [523, 659, 784]; notes.forEach((f, i) => { const o = ear.createOscillator(), g = ear.createGain(), t = ear.currentTime + i * .11; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09, t + .015); g.gain.exponentialRampToValueAtTime(.0004, t + .42); o.connect(g).connect(ear.destination); o.start(t); o.stop(t + .45); }); } catch { /* no sound here */ }
}
