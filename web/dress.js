/* Choosing a look. The bot turns when it gets a new colour, stretches into a new body and tries on what you give it. */
import { tr } from '/lang.js';
import { bot, SHAPES, COLORS, WEAR } from '/people.js';
import { calm, OUT, SPRING } from '/motion.js';

/* what somebody who looks like this could be good at: what it wears decides, then its body */
const BY = { glasses: ['Careful reader', 'reads every change and looks for mistakes'], helmet: ['Fixer', 'finds the cause of a bug and fixes it'], cap: ['Speed coach', 'measures what is slow and makes it faster'], crown: ['Release lead', 'checks that nothing is missing before a release'], party: ['Demo maker', 'prepares short demos of new features'], beret: ['Design eye', 'keeps colours, spacing and type consistent'], phones: ['Support friend', 'reads feedback from users and names the cause'], tie: ['Numbers expert', 'checks calculations, totals and rounding'], bow: ['Kind writer', 'writes friendly texts for the app'] };
const BODY = { cat: ['Curious tester', 'tries unusual ways to use the app'], bunny: ['Quick helper', 'does small changes fast'], shield: ['Guard', 'looks for weak spots in security'], cloud: ['Cloud keeper', 'looks after servers and deployments'], drop: ['Data friend', 'looks after the database and its queries'], star: ['Idea maker', 'suggests small improvements for users'], ghost: ['Cleaner', 'finds old code that nobody uses'], hex: ['Planner', 'plans larger changes in small steps'], flower: ['Page artist', 'builds and polishes pages'], bear: ['Teacher', 'explains the code in simple words'] };
export const ideaFor = ({ shape, wear }) => BY[wear] || BODY[shape] || ['All rounder', 'helps wherever it is needed'];

export function dressing(el, start) {
  const pick = { wear: 'none', ...start }, stage = el('div', { className: 'stage' }), tag = el('b', { className: 'nametag', dir: 'auto' }), show = el('div', { className: 'looks' });
  const draws = [], group = (title, all, key, draw) => { const g = el('div', { className: `swatches ${key}s`, role: 'group' }, ...all.map(v => { const b = el('button', { type: 'button', title: v, onclick: () => { if (pick[key] === v) return; pick[key] = v; paint(key); } }, draw(v)); b.dataset.v = v; b.setAttribute('aria-label', tr(v)); return b; })); g.setAttribute('aria-label', tr(title)); g.key = key; return g; };
  const colors = group('Colour', Object.keys(COLORS), 'color', v => { const i = el('i'); i.style.background = COLORS[v]; return i; }), shapes = group('Body', Object.keys(SHAPES), 'shape', v => bot({ shape: v, color: pick.color })), wears = group('Wears', Object.keys(WEAR), 'wear', v => bot({ shape: 'round', color: pick.color, wear: v }));
  const own = el('input', { type: 'color', title: 'Any colour', oninput: () => { pick.color = own.value; paint(); } }); own.setAttribute('aria-label', tr('Any colour')); colors.append(own);
  const any = o => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; }, luck = el('button', { type: 'button', className: 'quiet', onclick: () => { Object.assign(pick, { shape: any(SHAPES), color: any(COLORS), wear: any(WEAR) }); paint('all'); } }, 'Surprise me');
  show.append(stage, tag, luck); let moves = [], timer = 0;
  const move = (n, frames, duration, easing = OUT) => { if (n) moves.push(n.animate(frames, { duration, easing })); };
  const glad = () => { const s = stage.lastChild; s.dataset.does = 'glad'; clearTimeout(timer); timer = setTimeout(() => { if (s.dataset.does === 'glad') delete s.dataset.does; }, 900); };
  const wear = s => { const n = [...s.querySelectorAll('.bot > g')].at(-1), kind = WEAR[pick.wear]?.[0]; return !kind ? null : kind === 'face' ? s.querySelector('.look > g:last-child') : kind === 'side' ? null : n; };
  function paint(what) {
    const old = stage.lastChild, fresh = bot(pick); for (const m of moves) m.cancel(); moves = []; stage.replaceChildren(fresh);
    own.value = COLORS[pick.color] || pick.color; own.classList.toggle('on', !COLORS[pick.color]); for (const g of [colors, shapes, wears]) for (const b of g.children) if (b.dataset.v) b.setAttribute('aria-pressed', b.dataset.v === pick[g.key]);
    if (what !== 'shape' && what !== 'wear') { for (const b of shapes.children) b.replaceChildren(bot({ shape: b.dataset.v, color: pick.color })); for (const b of wears.children) b.replaceChildren(bot({ shape: 'round', color: pick.color, wear: b.dataset.v })); }
    for (const f of draws) f(pick); if (!what || calm()) return; const b = fresh.firstChild, on = wear(fresh);
    if (what === 'color' || what === 'all') {
      /* a full turn: the old one turns away, the new one comes round */
      if (old) { old.classList.add('leaving'); stage.append(old); const go = old.animate([{ transform: 'none' }, { transform: 'scaleX(.04)' }], { duration: 120, easing: 'ease-in', fill: 'forwards' }); moves.push(go); go.onfinish = go.oncancel = () => old.remove(); }
      moves.push(b.animate([{ transform: 'scaleX(.04)' }, { transform: 'scaleX(1.06)', offset: .7 }, { transform: 'none' }], { duration: 220, delay: old ? 120 : 0, easing: OUT, fill: 'backwards' }));
    } else if (what === 'shape') move(b, [{ transform: 'scale(1.18,.7) translateY(12%)' }, { transform: 'scale(.92,1.1) translateY(-6%)', offset: .45 }, { transform: 'none' }], 340);
    else if (on) { move(on, pick.wear === 'glasses' ? [{ opacity: 0, translate: '0 -9px' }, { opacity: 1, translate: '0 0' }] : [{ opacity: 0, translate: '0 -16px', rotate: '-14deg' }, { opacity: 1, translate: '0 0', rotate: '0deg' }], 300, SPRING); move(b, [{ transform: 'none' }, { transform: 'none', offset: .3 }, { transform: 'scale(1.05,.93) translateY(2%)', offset: .55 }, { transform: 'none' }], 340); }
    else move(b, [{ transform: 'rotate(-5deg)' }, { transform: 'rotate(4deg)', offset: .5 }, { transform: 'none' }], 300);
    if (pick.wear !== 'none' && what !== 'shape') glad();
  }
  paint();
  return { pick, paint: jump => paint(jump ? 'all' : ''), show, on: f => { draws.push(f); f(pick); }, called: name => { const was = tag.textContent; tag.textContent = name; if (name && !was && !calm()) { move(tag, [{ opacity: 0, transform: 'translate3d(0,-6px,0) scale(.9)' }, { opacity: 1, transform: 'none' }], 260); glad(); } }, parts: [show, el('b', {}, 'Colour'), colors, el('b', {}, 'Body'), shapes, el('b', {}, 'Wears'), wears] };
}
