/* What the friends do with their hands: think, type, read, test, ask you, sleep. Each one shows something that is really happening.
   Bodies bob on the graphics chip. Hands and eyes move in small steps, a few times a second, like a drawn film: that costs next to nothing. */
import { calm, OUT, SPRING } from './motion.js';

const HAND = 'fill="var(--skin,#777)"', hand = (n, x, y) => `<ellipse class="h${n}" cx="${x}" cy="${y}" rx="3.100" ry="2.700" ${HAND}/>`;
/* drawn on the same 48 by 48 sheet as the bodies; `face` ones move with the eyes of that body */
const HOLDS = {
  type: ['', `<path d="M13.500 45v-7.300q0-2.200 2.200-2.200h16.600q2.200 0 2.200 2.200V45z" fill="#454d61"/><circle cx="24" cy="40.300" r="1.500" fill="#9db0ff"/><path d="M11 45.700h26" stroke="#6b758c" stroke-width="2.600" stroke-linecap="round"/>${hand(1, 13, 43.600)}${hand(2, 35, 43.600)}`],
  read: ['', `<path d="M24 37.500c-3-2.200-7.200-2.600-11.500-1.700V45c4.300-.9 8.500-.5 11.500 1.700 3-2.200 7.200-2.600 11.500-1.700v-9.200c-4.300-.9-8.500-.5-11.500 1.700z" fill="#fff" stroke="#b9c1cf" stroke-width="1.100" stroke-linejoin="round"/><path d="M15 38.700q3.500-.4 6.500.7M15 41.500q3.500-.4 6.500.7M33 38.700q-3.500-.4-6.500.7M33 41.500q-3.500-.4-6.500.7" stroke="#aeb7c7" stroke-width="1" stroke-linecap="round" fill="none"/><path class="leaf" d="M24 37.500c3-2.200 7.200-2.600 11.500-1.700V45c-4.300-.9-8.500-.5-11.500 1.700z" fill="#eef2fa" stroke="#b9c1cf" stroke-width="1.100" stroke-linejoin="round"/>${hand(1, 12.200, 42.200)}${hand(2, 35.800, 42.200)}`],
  test: ['face', `<path d="M36 31l4.600 5" stroke="#b5773f" stroke-width="3.600" stroke-linecap="round"/><circle cx="30.700" cy="25.300" r="7.300" fill="#d9ecff" fill-opacity=".34" stroke="#454d61" stroke-width="2.200"/><path d="M26.600 23.200q1.200-2.700 3.900-3.200" stroke="#fff" stroke-width="1.500" stroke-linecap="round" fill="none"/>${hand(2, 41, 37)}`],
  phone: ['', `<g transform="rotate(7 33 39)"><rect x="27.800" y="31.600" width="10.400" height="15.600" rx="2.400" fill="#333949"/><rect x="29.200" y="33.200" width="7.600" height="11.400" rx="1" fill="#cfe5ff"/><rect class="lines" x="30.300" y="34.500" width="5.400" height="2.300" rx=".8" fill="#6f86ff"/><path class="tickd" d="M30.800 40.600l1.600 1.600 2.900-3.200" fill="none" stroke="#1fa66f" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round"/></g>${hand(1, 27.300, 43)}${hand(2, 38.600, 42.400)}`],
  think: ['', `<g class="cloud1"><circle cx="38" cy="8.500" r="1.500"/><circle cx="41.600" cy="4.800" r="2.100"/><circle cx="46" cy="0" r="2.900"/></g>${hand(2, 29.500, 37)}`],
  wait: ['', `<path d="M39.800 28.500 43.600 16" stroke="var(--skin,#777)" stroke-width="5.200" stroke-linecap="round"/><circle cx="44" cy="14.200" r="3.500" ${HAND}/>`],
  sad: ['face', '<path d="M13.700 19.700l5.200-2.500M34.300 19.700l-5.200-2.500M21.300 32.500q2.700-2.600 5.400 0" fill="none" stroke="var(--pen,#23212e)" stroke-width="1.600" stroke-linecap="round"/>'],
  /* nobody has work: a ball, a yawn. Looking around needs no prop */
  ball: ['', `<g class="ball"><circle cx="24" cy="39" r="4.400" fill="#fff" stroke="#454d61" stroke-width=".9"/><path d="M20.200 37.400q3.800 2.700 7.600 0M24 35v8" fill="none" stroke="#3f7cf0" stroke-width="1.500" stroke-linecap="round"/></g>${hand(1, 16.500, 43)}${hand(2, 31.500, 43)}`],
  yawn: ['face', `<ellipse class="gape" cx="24" cy="31.500" rx="2.700" ry="3.400" fill="var(--pen,#23212e)"/>${hand(2, 31, 35.500)}`],
};
const sheets = new Map();
function hold(does, low) { let t = sheets.get(does); if (!t) { t = document.createElement('template'); t.innerHTML = `<svg class="prop" viewBox="0 0 48 48" aria-hidden="true"><g>${HOLDS[does][1]}</g></svg>`; sheets.set(does, t); } const n = t.content.firstChild.cloneNode(true); if (HOLDS[does][0] && low) n.firstChild.setAttribute('transform', low); return n; }

/* The words of a step say what it is. The first word that fits decides: "Read test.js" is reading. */
const WAYS = { phone: /\b(phone|mobile|screen ?shots?|browser|simulator|viewport)\b/i, test: /\b(run|running|tests?|testing|check|checking|verify|verifying|lint|measure|measuring|review|reviewing|try|trying)\b/i, type: /\b(edit|editing|writ(e|es|ing)|creat(e|es|ing)|add|adding|fix|fixing|chang(e|es|ing)|updat(e|es|ing)|build|building|delete|rename)\b/i, read: /\b(reads?|reading|look|looking|list|listing|search|searching|find|finding|open|opening|explore|exploring|fetch|fetching|compare|comparing)\b/i };
export function wayOf(text) { let best = 'think', at = Infinity; for (const [k, r] of Object.entries(WAYS)) { const i = String(text || '').search(r); if (i >= 0 && i < at) { at = i; best = k; } } /* taking a screenshot is testing with a phone, whichever verb comes first */ return best !== 'phone' && /screen ?shot/i.test(text || '') ? 'phone' : best; }

const STATE = { waiting: 'wait', failed: 'sad', done: 'glad' };
/* seal: one friend. state: what its work says. text: what it is doing in words. */
export function act(seal, state, text) {
  if (!seal || typeof state !== 'string' || seal.classList.contains('you')) return seal;
  const want = state === 'working' || state === 'running' ? wayOf(text) : STATE[state] || '', now = performance.now();
  if (seal.want === want) return seal; seal.want = want; if (want) worked = now; if (seal.idles) rest(seal);   /* work comes first */
  /* quick changes between steps would flicker */
  const early = seal.isConnected && ['type', 'read', 'test', 'phone', 'think'].includes(want) && seal.dataset.does ? 900 - (now - (seal.since || 0)) : 0; clearTimeout(seal.later);
  if (early > 0) seal.later = setTimeout(() => put(seal, seal.want), early); else put(seal, want); return seal;
}
function put(seal, does) {
  const seen = seal.isConnected; seal.since = performance.now(); seal.querySelector('.prop')?.remove(); delete seal.dataset.beat;
  if (!does) { delete seal.dataset.does; return; } seal.dataset.does = does;
  if (HOLDS[does]) { const n = hold(does, seal.querySelector('.look')?.parentNode.getAttribute('transform')); if (seen) n.classList.add('new'); seal.append(n); }
  if (BEATS[does] || does === 'test') start();
}
/* one slow clock for all of them; it stands still when nobody works, when the window is hidden and in calm mode */
const BEATS = { type: b => b % 16 > 12 ? 'up' : b % 2, read: b => b % 30 > 27 ? 'turn' : Math.floor(b / 2) % 5, phone: b => b % 12 < 6 ? b % 2 : 'ok', think: b => Math.floor(b / 2) % 5, wait: b => b % 34 < 8 ? 'hey' : '' };
/* Bobbing moves four pixels in half a second: 25 pictures a second look the same as 120 and cost the graphics chip a fraction.
   So what goes on and on moves in steps of 40 ms, and all of it in the same moment, with quiet frames in between. */
const STEP = 40, soft = n => `linear(${Array.from({ length: n }, (_, i) => { const x = (i + 1) / n, y = +(x * x * (3 - 2 * x)).toFixed(3); return `${y} ${(i / n * 100).toFixed(2)}% ${((i + 1) / n * 100).toFixed(2)}%`; }).join(',')})`;
if (CSS.supports('transition-timing-function', 'linear(0,1)')) for (const n of [15, 24]) document.documentElement.style.setProperty(`--soft${n}`, soft(n));
const together = new WeakSet(); function align() { for (const a of document.getAnimations()) { if (together.has(a) || a.startTime === null || a.effect?.getTiming().iterations !== Infinity) continue; together.add(a); const at = a.startTime + a.effect.getTiming().delay; a.startTime += Math.round(at / STEP) * STEP - at; } }
let clock = 0, tick = 0;
function start() { clock ||= setInterval(beat, 170); }
function beat() {
  const all = document.hidden || calm() ? [] : document.querySelectorAll('.seal[data-does]:not([data-does=glad],[data-does=sad],[data-does=peep],[data-does=ball],[data-does=yawn])'); if (!all.length) { clearInterval(clock); clock = 0; return; } if (!(tick++ % 6)) align();
  for (const n of all) { const f = BEATS[n.dataset.does]; if (!f) continue; n.shift ??= Math.floor(Math.random() * 30); const v = String(f(tick + n.shift)); if (n.dataset.beat !== v) n.dataset.beat = v; }
}
/* Nobody has had work for a while and you are here: now and then one of them looks around, plays with a ball or yawns. It takes three seconds, then nothing moves again. */
const BORED = 60000, IDLE = { peep: 2200, ball: 2600, yawn: 2400 }; let worked = performance.now(), turn = 0;
const rest = seal => { clearTimeout(seal.idles); seal.idles = 0; if (seal.dataset.does in IDLE) put(seal, ''); };
export function idle(seal, does) { if (calm() || !seal?.isConnected || seal.dataset.does || seal.classList.contains('you')) return false; put(seal, does); seal.idles = setTimeout(rest, IDLE[does], seal); return true; }
export function bored(now = performance.now()) {
  if (calm() || 'away' in root.dataset || now - worked < BORED || document.querySelector('.seal[data-does]:not([data-does=glad],[data-does=sad]),dialog[open]')) return null;
  const all = [...document.querySelectorAll('.peek .seal,.crew .seal,.hello .seal,.trio .seal,.empty.with .seal,#edge .seal,.ear .seal')].filter(n => { const r = n.getBoundingClientRect(); return !n.dataset.does && !n.classList.contains('you') && r.width && r.top >= 0 && r.bottom <= innerHeight; }); if (!all.length) return null;
  const n = all[Math.floor(Math.random() * all.length)], way = Object.keys(IDLE)[turn++ % 3], does = way === 'ball' && n.closest('.peek') ? 'peep' : way;   /* over the edge of a box the ball would not be seen */ return idle(n, does) ? n : null;
}
const root = document.documentElement, shown = () => { root.toggleAttribute('data-hidden', document.hidden); if (!document.hidden) start(); }; document.addEventListener('visibilitychange', shown); shown(); addEventListener('botmates-pref', start);

/* nobody was here for a while: the ones without work fall asleep, and wake up when you come back */
const NAP = 180000; let last = performance.now();
export function wake() { last = performance.now(); if ('away' in root.dataset) delete root.dataset.away; }
export const nap = () => { root.dataset.away = ''; };
for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus']) addEventListener(t, wake, { passive: true, capture: true });
let beats = 0; setInterval(() => { if (document.hidden) return; if (performance.now() - last > NAP) nap(); else if (++beats % 2) bored(); }, 15000);

/* a press tickles */
addEventListener('pointerdown', e => { if (calm()) return; const s = e.target.closest?.('.seal') || e.target.closest?.('.mate,.mini,.peek button,.lane button')?.querySelector('.seal'); if (!s || s.classList.contains('you') || s.classList.contains('tickled')) return; s.classList.add('tickled'); setTimeout(() => s.classList.remove('tickled'), 620); }, { passive: true, capture: true });

/* the one you are about to choose is glad about every answer: in a window that shows a friend, a choice makes it hop */
addEventListener('change', e => { const s = !calm() && e.target.closest?.('dialog')?.querySelector('.looks>.seal'); if (!s || s.classList.contains('tickled')) return; s.classList.add('tickled'); setTimeout(() => s.classList.remove('tickled'), 620); }, { passive: true });

/* the work goes from one to the next: a sheet of paper flies over, and the next one catches it */
export function handOver(from, to) {
  if (calm() || !from?.isConnected || !to?.isConnected) return; const z = document.body.currentCSSZoom || 1, a = from.getBoundingClientRect(), b = to.getBoundingClientRect(); if (!a.width || !b.width || b.top > innerHeight || b.bottom < 0) return;
  const n = document.createElement('i'), x = (r, k) => (r.left + r.width * k) / z, y = r => (r.top + r.height * .55) / z, dx = x(b, .3) - x(a, .8), dy = y(b) - y(a); n.className = 'note1'; n.style.left = `${x(a, .8)}px`; n.style.top = `${y(a)}px`; document.body.append(n);
  const go = n.animate([{ transform: 'translate(-50%,-50%) scale(.3) rotate(-20deg)', opacity: 0 }, { transform: `translate(-50%,-50%) translate(${dx * .5}px,${dy * .5 - 20}px) scale(1.1) rotate(8deg)`, opacity: 1, offset: .5, easing: 'ease-in' }, { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.5) rotate(20deg)`, opacity: .2 }], { duration: 440, easing: OUT });
  go.onfinish = go.oncancel = () => { n.remove(); /* the whole friend hops, not its body: a second movement on the bobbing body would take the bobbing off the graphics chip for good */ to.animate([{ transform: 'none' }, { transform: 'scale(1.12,.86)', offset: .25 }, { transform: 'translateY(-14%) scale(.96,1.06)', offset: .6 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' }); };
}
