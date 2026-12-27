/* The first task of somebody new, in three small steps on the page itself: write, start, watch. One of the bots points at the place.
   It takes the place of the ideas under the question, so nothing is pushed away, and it never comes back. */
import { saved } from '/prefs.js';
import { tr } from '/lang.js';
import { face } from '/people.js';
import { calm, OUT } from '/motion.js';

const STEPS = [['Write here what you want', 'Use your own words. Or take one of these to try it out:'], ['Now press Start', 'The team works on a copy, so nothing in your project changes yet.'], ['This is your team at work', 'The sheet of paper goes from desk to desk. When a bot raises its hand, it needs an answer from you.']];
let step = -1;
export const guiding = () => step === 0 || step === 1;
/* only for the first project, and only before the first task */
export function begin(state) { if (step >= 0 || saved.get('guide')) return; const own = state.projects.filter(p => !p.personal); if (own.some(p => p.tasks.length) || own.length > 1) return void saved.set('guide', 'done'); if (own.length === 1) step = 0; }
export function guide(el, { ideas = [], end }) {
  const seal = face(null), title = el('b'), text = el('p'), more = el('div', { className: 'starters' }, ...ideas), ok = el('button', { type: 'button', className: 'main', onclick: () => stop() }, 'Got it'), skip = el('button', { type: 'button', className: 'quiet skip', onclick: () => stop() }, 'Skip this'), at = el('small', {});
  const arm = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); arm.setAttribute('viewBox', '0 0 48 48'); arm.setAttribute('class', 'prop pointing'); arm.setAttribute('aria-hidden', 'true'); arm.innerHTML = '<path d="M40 29 43 12" stroke="var(--skin,#777)" stroke-width="5" stroke-linecap="round"/><path d="M43 11 43.600 4.500" stroke="var(--skin,#777)" stroke-width="2.800" stroke-linecap="round"/><circle cx="43" cy="12" r="3.400" fill="var(--skin,#777)"/>'; seal.append(arm);
  const box = el('section', { className: 'coach', role: 'region', ariaLabel: 'First steps' }, seal, el('div', { className: 'bubble' }, title, text, more, el('div', { className: 'foot' }, at, skip, ok)));
  const draw = from => {
    title.textContent = tr(STEPS[step][0]); text.textContent = tr(STEPS[step][1]); at.textContent = tr(`Step ${step + 1} of 3`); more.hidden = step !== 0; ok.hidden = step !== 2; skip.hidden = step === 2;
    box.dataset.step = step; if (calm() || !from?.width) return; const b = seal.getBoundingClientRect(), z = document.body.currentCSSZoom || 1;
    seal.animate([{ transform: `translate3d(${(from.left - b.left) / z}px,${(from.top - b.top) / z}px,0)` }, { transform: 'none' }], { duration: 340, easing: OUT });
    title.parentNode.animate([{ opacity: 0, transform: 'translate3d(0,6px,0)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: OUT });
  };
  function stop() { step = -1; saved.set('guide', 'done'); end?.(box); }
  /* `move` puts the box somewhere else; the bot walks there from where it stood */
  step = 0; draw(); box.go = (n, move) => { if (step < 0 || step === 2 || n === step) return; const from = seal.getBoundingClientRect(); step = n; if (n === 2) saved.set('guide', 'done'); move?.(box); draw(from); }; return box;
}
