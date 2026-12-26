/* Every agent is a little robot. Its body and colour come from its job, or from what the owner chose.
   Its face shows what it is doing: awake, at work, asking, happy or asleep (see style.css). */
import { icon } from '/icons.js';
export const COLORS = { blue: '#6f80ff', sky: '#38a3f5', teal: '#1fbfcf', green: '#2cc98a', lime: '#93c83e', yellow: '#f7b733', orange: '#ff8a4c', red: '#fb6a5f', pink: '#f778b1', violet: '#ab7bfa', slate: '#8c99ab' };
const flower = (() => { let d = ''; for (let i = 0; i < 8; i++) { const p = a => `${(24 + 14.6 * Math.cos(a)).toFixed(1)} ${(26 + 14.6 * Math.sin(a)).toFixed(1)}`, a = i * Math.PI / 4 - Math.PI / 8; d += `${i ? '' : 'M' + p(a)}A6.4 6.4 0 0 1 ${p(a + Math.PI / 4)}`; } return d + 'Z'; })();
/* body, width of its round edge, and what is on the head */
export const SHAPES = {
  block: ['M18 9h12a11 11 0 0 1 11 11v11a11 11 0 0 1-11 11H18A11 11 0 0 1 7 31V20A11 11 0 0 1 18 9z', 0, 'mast'], round: ['M24 8.5a17.5 17.5 0 1 1 0 35 17.5 17.5 0 0 1 0-35z', 0, 'twins'],
  hex: ['M24 12.5 36 19.3v13.4L24 39.5 12 32.7V19.3z', 9, 'ears'], tall: ['M24 7a15 15 0 0 1 15 15v7a15 15 0 0 1-30 0v-7A15 15 0 0 1 24 7z', 0, 'leaf'],
  wide: ['M18 13h12a13 13 0 0 1 13 13v3a13 13 0 0 1-13 13H18A13 13 0 0 1 5 29v-3a13 13 0 0 1 13-13z', 0, 'mast'], shield: ['M24 10.5 37 15v12c0 7-5.5 11.300-13 13.500C16.500 38.300 11 34 11 27V15z', 7, ''],
  ghost: ['M8 40V24a16 16 0 0 1 32 0v16q-4 4-8 0t-8 0-8 0-8 0z', 2, ''], flower: [flower, 2, ''],
};
const HEAD = { mast: '<path d="M24 15V5.500"/><circle cx="24" cy="4" r="2.600"/>', twins: '<path d="M17 11l-3-5M31 11l3-5"/><circle cx="13.500" cy="5" r="2.300"/><circle cx="34.500" cy="5" r="2.300"/>', ears: '<path d="M6 21v10M42 21v10" stroke-width="5"/>', leaf: '<path d="M24 8c0-3 1-5 5-5.500 0 3.500-2 5-5 5.500zM24 8c0-2.500-1.500-4-4.500-4.300 0 2.800 1.500 4.200 4.500 4.300z"/>', '': '' };
const JOBS = [[/^$/, 'block', 'blue'], [/product|owner|analyst/, 'tall', 'violet'], [/architect|cto|lead|devops|infra/, 'hex', 'sky'], [/security|privacy/, 'shield', 'slate'], [/frontend|design|^ui|^ux|canvas|mobile/, 'flower', 'orange'], [/review|audit|legal/, 'round', 'green'], [/(^|-)(qa|test|tests|testing|tester)(-|$)/, 'ghost', 'yellow'], [/assistant/, 'round', 'pink'], [/backend|database|data|api|engineer|developer/, 'wide', 'teal']];
let looks = {};
export const setLooks = l => { const same = JSON.stringify(l || {}) === JSON.stringify(looks); looks = l || {}; return !same; };
export function lookOf(name) {
  const own = Object.hasOwn(looks, name || '') && looks[name || '']; if (own && SHAPES[own.shape] && COLORS[own.color]) return own;
  const j = JOBS.find(j => j[0].test(name || '')); if (j) return { shape: j[1], color: j[2] };
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const s = Object.keys(SHAPES), k = Object.keys(COLORS); return { shape: s[h % s.length], color: k[(h >>> 5) % k.length] };
}
const svg = text => { const t = document.createElement('template'); t.innerHTML = text; return t.content.firstChild; };
/* the light on the bodies: one shared drawing for each colour */
const mix = (c, to, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
document.body.append(svg(`<svg id="shine-def" width="0" height="0" aria-hidden="true"><defs>${Object.entries(COLORS).map(([k, c]) => `<radialGradient id="shine-${k}" gradientUnits="userSpaceOnUse" cx="17" cy="12" r="36"><stop offset="0" stop-color="${mix(c, 255, .5)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, 0, .34)}"/></radialGradient>`).join('')}</defs></svg>`));
export function bot({ shape, color }) {
  const [d, edge, head] = SHAPES[shape], c = COLORS[color], n = document.createElement('span'); n.className = 'seal';
  n.append(svg(`<svg class="bot" viewBox="0 0 48 48" aria-hidden="true"><g fill="${c}" stroke="${c}" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round">${HEAD[head]}</g><path class="body" d="${d}" fill="url(#shine-${color})" stroke="url(#shine-${color})" stroke-width="${edge}" stroke-linejoin="round"/><rect x="10.500" y="17.500" width="27" height="17" rx="8.500" fill="#14171c"/><g class="look"><g class="eyes" fill="#fff"><rect x="15.600" y="21.700" width="5" height="7.600" rx="2.500"/><rect x="27.400" y="21.700" width="5" height="7.600" rx="2.500"/></g><path class="joy" d="M14.800 27q3.200-5 6.400 0M26.800 27q3.200-5 6.400 0" fill="none" stroke="#fff" stroke-width="2.300" stroke-linecap="round"/><path class="mouth" d="M22 30.300q2 1.700 4 0" fill="none" stroke="#fff" stroke-width="1.400" stroke-linecap="round"/></g></svg>`));
  /* lists are drawn again often: every robot keeps moving from the same moment */
  n.style.setProperty('--at', `-${Math.round(performance.now() % 12000)}ms`); return n;
}
export function face(name) {
  if (name !== 'you') return bot(lookOf(name)); const n = document.createElement('span'); n.className = 'seal you'; n.append(icon('person')); return n;
}

/* ---- life: they blink, and the ones that greet you look at the pointer ---- */
const calm = matchMedia('(prefers-reduced-motion:reduce)');
setInterval(() => { if (document.hidden || calm.matches) return; const all = document.querySelectorAll('.bot'); for (let i = 0; i < Math.ceil(all.length / 9); i++) { const b = all[Math.floor(Math.random() * all.length)]; b.classList.add('blink'); setTimeout(() => b.classList.remove('blink'), 130); } }, 1100);
let spot = null; addEventListener('pointermove', e => {
  if (calm.matches || e.pointerType === 'touch') return; if (spot) { spot = e; return; } spot = e;
  requestAnimationFrame(() => { const { clientX: x, clientY: y } = spot; spot = null; const seen = [...document.querySelectorAll('.peek .seal,.hello>.seal,.looks>.seal')].map(n => [n, n.getBoundingClientRect()]);
    for (const [n, r] of seen) { const dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 90); n.style.setProperty('--ex', `${(dx / far * 3.4 * k).toFixed(2)}px`); n.style.setProperty('--ey', `${(dy / far * 2.2 * k).toFixed(2)}px`); } });
}, { passive: true });

/* finished work: a short burst from the place where it happened */
export function celebrate(node) {
  if (!node?.isConnected || calm.matches || document.hidden) return; const r = node.getBoundingClientRect(), box = document.createElement('div'), inks = Object.values(COLORS); box.className = 'burst'; box.style.left = `${r.left + r.width / 2}px`; box.style.top = `${r.top + r.height / 2}px`;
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
