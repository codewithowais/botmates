/* The bots on this page are the app's own (people.js is copied by site/build.js). */
import { bot, face, SHAPES, COLORS, WEAR } from './people.js';
import { brand } from './brands.js';
import { act } from './life.js';
const $ = s => document.querySelector(s), wait = ms => new Promise(r => setTimeout(r, ms)), still = matchMedia('(prefers-reduced-motion:reduce)');
const CROWD = ['product', 'architect', 'frontend', '', 'backend', 'reviewer', 'qa', 'assistant'];
$('.crowd').append(...CROWD.map(face)); $('.wave').append(...['assistant', 'qa', 'frontend', '', 'product', 'reviewer', 'architect', 'security'].map(face));
for (const li of document.querySelectorAll('[data-bot]')) li.prepend(face(li.dataset.bot === 'manager' ? '' : li.dataset.bot));

/* ---- the small show ---- */
const STEPS = [['product', 'Plan', 'Writes down what “done” means', 'Write the plan'], ['architect', 'Design', 'Finds the files that change, and what uses them', 'Read the files'], ['frontend', 'Build', 'Changes only the lines it needs', 'Edit cart.js'], ['reviewer', 'Review', 'Reads every changed line', 'Review the changes'], ['qa', 'Test', 'Tries it in a real browser and takes screenshots', 'Take a screenshot'], ['product', 'Final check', 'Compares the proof with your request', 'Read the proof']];
const lane = $('.lane'), says = $('.says'), shots = $('.shots'), go = $('.ask button'); let run = 0;
lane.append(...STEPS.map(([who, name]) => { const li = document.createElement('li'); li.append(face(who), name); return li; }));
async function show() {
  const me = ++run, own = $('#req').value.trim(), pace = still.matches ? 500 : 1250; go.disabled = true; shots.hidden = true; says.className = 'says'; for (const li of lane.children) { li.className = ''; act(li.firstChild, ''); }
  for (const [i, li] of [...lane.children].entries()) { li.className = 'on'; act(li.firstChild, 'working', STEPS[i][3]); says.textContent = STEPS[i][2]; await wait(pace); if (me !== run) return; li.className = 'ok'; act(li.firstChild, 'done'); if (i === 4) shots.hidden = !/coupon/i.test(own); }
  says.textContent = 'Finished and tested. In the app you now press “Add to project”.'; says.className = 'says done'; go.disabled = false; $('.crowd').classList.add('happy'); setTimeout(() => $('.crowd').classList.remove('happy'), 1700);
}
$('.ask').onsubmit = e => { e.preventDefault(); show(); };
if (!still.matches) { const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); if (!run) show(); } }, { threshold: .9 }); seen.observe(lane); }

/* ---- make your own ---- */
const pick = { shape: 'bunny', color: 'pink', wear: 'crown' }, rows = { color: $('.colors'), shape: $('.shapes'), wear: $('.wears') };
for (const [key, all, draw] of [['color', COLORS, v => { const i = document.createElement('i'); i.style.background = COLORS[v]; return i; }], ['shape', SHAPES, v => bot({ shape: v, color: pick.color })], ['wear', WEAR, v => bot({ shape: 'round', color: pick.color, wear: v })]])
  rows[key].append(...Object.keys(all).map(v => { const b = document.createElement('button'); b.type = 'button'; b.title = v; b.setAttribute('aria-label', v); b.dataset.v = v; b.draw = () => b.replaceChildren(draw(v)); b.onclick = () => { pick[key] = v; paint(); }; return b; }));
function paint() {
  const b = bot(pick); $('.big').replaceChildren(b); $('.self').style.backgroundColor = `color-mix(in srgb,${COLORS[pick.color]} 24%,var(--page))`;
  if (!still.matches) b.animate([{ transform: 'scale(.8)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,1.8,.4,1)' });
  for (const [key, row] of Object.entries(rows)) for (const n of row.children) { n.setAttribute('aria-pressed', n.dataset.v === pick[key]); n.draw(); }
}
$('.luck').onclick = () => { for (const [k, o] of [['color', COLORS], ['shape', SHAPES], ['wear', WEAR]]) { const n = Object.keys(o); pick[k] = n[Math.floor(Math.random() * n.length)]; } paint(); }; paint();
$('.copy').onclick = async e => { try { await navigator.clipboard.writeText($('.code code').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select and copy'; } setTimeout(() => { e.target.textContent = 'Copy'; }, 1800); };

/* ---- signs, games and the right download ---- */
for (const n of document.querySelectorAll('[data-sign]')) n.append(brand(n.dataset.sign, n.parentNode.textContent.trim()));
const frame = $('.screen iframe'), picks = [...document.querySelectorAll('.picks button')], choose = b => { for (const x of picks) x.setAttribute('aria-pressed', x === b); if (!frame.src.endsWith(`/${b.dataset.app}.html`)) { frame.src = `apps/${b.dataset.app}.html`; frame.title = b.querySelector('b').textContent; } };
for (const b of picks) b.onclick = () => choose(b); choose(picks[0]);
const ua = navigator.userAgent, os = /Android|iPhone|iPad/.test(ua) ? '' : /Mac/.test(ua) ? 'mac' : /Win/.test(ua) ? 'win' : /Linux|X11/.test(ua) ? 'linux' : '', mine = os && $(`[data-os=${os}]`);
if (mine) { mine.classList.add('mine'); mine.parentNode.prepend(mine); $('.main-get').textContent = `Download for ${mine.querySelector('h3').textContent}`; }

/* ---- what they are doing ---- */
const MOODS = { read: ['working', 'Read the plan'], type: ['working', 'Edit cart.js'], test: ['working', 'Check each line'], phone: ['working', 'Take a screenshot'], think: ['working', ''], wait: ['waiting'], sad: ['failed'], glad: ['done'] };
for (const li of document.querySelectorAll('[data-mood]')) { const s = li.firstChild; act(s, ...MOODS[li.dataset.mood]); s.onclick = () => { s.classList.remove('tickled'); void s.offsetWidth; s.classList.add('tickled'); setTimeout(() => s.classList.remove('tickled'), 700); }; }
