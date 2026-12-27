/* Short moments of the friends that answer what just happened: a question comes up, your answer arrives, a step is finished, a lesson is learned.
   Each one stays on the friend itself and is over within a second, so it hides no words and takes no press. The whole friend moves, not its body: that one is bobbing on the graphics chip already. */
import { calm } from '/motion.js';

const PAPER = '<path d="M2 5.500q0-2 2-2h16q2 0 2 2v13q0 2-2 2H4q-2 0-2-2z" fill="#fff" stroke="#aab6cb" stroke-width="1.500"/>';
const GIFTS = {
  ask: '<path d="M12 1.500c6.100 0 10.500 3.900 10.500 9s-4.400 9-10.500 9q-1.500 0-2.900-.3L4 22.500l.8-5.100C2.700 15.800 1.500 13.300 1.500 10.500c0-5.100 4.400-9 10.500-9z" fill="#f2a43a"/><path d="M9.200 8.400q.3-2.700 2.900-2.700 2.700 0 2.700 2.400 0 1.500-1.500 2.300-1.300.7-1.300 2" fill="none" stroke="#fff" stroke-width="2.100" stroke-linecap="round"/><circle cx="12" cy="15.700" r="1.350" fill="#fff"/>',
  answer: `${PAPER}<path d="M3 5.500l9 7.500 9-7.500" fill="none" stroke="#aab6cb" stroke-width="1.700" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.100" fill="#e8604c"/>`,
  ok: '<circle cx="12" cy="12" r="10.500" fill="#1fa66f"/><path d="M7.200 12.300l3.300 3.300 6.300-6.800" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>',
  lesson: '<path d="M12 1.500c4.500 0 7.800 3.200 7.800 7.400 0 2.700-1.300 4.400-2.700 5.900-.8.9-1.200 1.700-1.300 2.700H8.200c-.1-1-.5-1.800-1.300-2.700-1.400-1.500-2.700-3.200-2.700-5.900 0-4.200 3.300-7.400 7.800-7.400z" fill="#ffcf4a" stroke="#d99a1c" stroke-width="1.200"/><path d="M8.800 20h6.400M10 22.500h4" stroke="#7d879b" stroke-width="1.900" stroke-linecap="round"/>',
};
/* what the small thing does, and what the friend does with it; both share one time */
const above = 'translate(0,-55%)', WAYS = {
  ask: [900, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: .2 }, { transform: 'none', opacity: 1, offset: .34 }, { transform: 'none', opacity: 1, offset: .8 }, { transform: 'scale(.7)', opacity: 0 }], [{ transform: 'none' }, { transform: 'scale(1.08,.9)', offset: .1 }, { transform: 'translateY(-11%) scale(.97,1.05)', offset: .24 }, { transform: 'none', offset: .4 }, { transform: 'none' }]],
  answer: [620, [{ transform: `${above} scale(.6)`, opacity: 0 }, { transform: `${above} rotate(-9deg)`, opacity: 1, offset: .3, easing: 'ease-in' }, { transform: 'translate(-45%,95%) scale(.55) rotate(6deg)', opacity: 1, offset: .7 }, { transform: 'translate(-45%,95%) scale(.2)', opacity: 0 }], [{ transform: 'none' }, { transform: 'none', offset: .58 }, { transform: 'scale(1.1,.87)', offset: .7 }, { transform: 'translateY(-9%) scale(.97,1.05)', offset: .86 }, { transform: 'none' }]],
  ok: [820, [{ transform: 'scale(0) rotate(-50deg)', opacity: 0 }, { transform: 'scale(1.22)', opacity: 1, offset: .24 }, { transform: 'none', opacity: 1, offset: .38 }, { transform: 'none', opacity: 1, offset: .78 }, { transform: 'scale(.6)', opacity: 0 }], [{ transform: 'none' }, { transform: 'scale(1.09,.88)', offset: .14 }, { transform: 'scale(.97,1.04)', offset: .32 }, { transform: 'none', offset: .46 }, { transform: 'none' }]],
  lesson: [900, [{ transform: 'translate(0,-20%) scale(.4)', opacity: 0 }, { transform: 'translate(0,-20%) scale(1.15)', opacity: 1, offset: .24 }, { transform: 'translate(0,-20%)', opacity: 1, offset: .46, easing: 'ease-in' }, { transform: 'translate(-60%,45%) scale(.4)', opacity: .9, offset: .66 }, { transform: 'translate(-60%,45%) scale(.2)', opacity: 0 }], [{ transform: 'none' }, { transform: 'none', offset: .56 }, { transform: 'scale(1.1,.86)', offset: .68 }, { transform: 'translateY(-13%) scale(.96,1.06)', offset: .84 }, { transform: 'none' }]],
};
/* seal: one friend. Says whether it happened; what is not on the screen does not need it. */
export function moment(seal, kind, delay = 0) {
  if (calm() || !seal?.isConnected || seal.classList.contains('you')) return false; const r = seal.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) return false;
  seal.gift?.cancel(); const [duration, thing, friend] = WAYS[kind], n = document.createElement('i'), time = { duration, delay, easing: 'ease-out', fill: 'backwards' }; n.className = 'gift'; n.setAttribute('aria-hidden', 'true'); n.innerHTML = `<svg viewBox="0 0 24 24">${GIFTS[kind]}</svg>`; seal.append(n);
  const go = seal.gift = n.animate(thing, time), moves = seal.animate(friend, time); go.onfinish = () => { n.remove(); if (seal.gift === go) seal.gift = null; }; go.oncancel = () => { n.remove(); moves.cancel(); if (seal.gift === go) seal.gift = null; }; return true;
}
/* What changed on one place of a task, from the state it had to the one it has. Quick work can be done before the page has seen it begin. */
export const between = (was, now) => was === now ? '' : now === 'waiting' ? 'ask' : was === 'waiting' && ['running', 'done'].includes(now) ? 'answer' : ['running', 'todo'].includes(was) && now === 'done' ? 'ok' : '';
/* a few friends one after the other */
export const each = (seals, kind) => [...new Set(seals)].filter(Boolean).slice(0, 8).filter((s, i) => moment(s, kind, i * 80)).length;
