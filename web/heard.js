/* What a screen reader hears. Agents write all the time, so the chat itself is silent; only what matters is said here, one after the other:
   a task is finished, a question waits, something went wrong, a new page is open. */
import { el, bare } from '/lang.js';
const boxes = [el('div', { className: 'aloud', role: 'status', ariaLive: 'polite' }), el('div', { className: 'aloud', role: 'alert', ariaLive: 'assertive' })], GAP = 2500;
let waiting = [], timer = 0, at = 0, last = '', said = 0; document.body.append(...boxes);
function say() {
  /* while a dialog is open, everything outside of it is silent, so the words go into it */
  const home = document.querySelector('dialog[open]') || document.body; for (const b of boxes) if (b.parentNode !== home) home.append(b);
  timer = setTimeout(() => { timer = 0; at = performance.now(); const now = waiting.splice(0), hard = now.some(x => x.hard), words = [...new Set(now.map(x => x.text))].slice(-3).join('. '); boxes[hard ? 0 : 1].textContent = ''; boxes[hard ? 1 : 0].textContent = words; last = words; said = at; }, Math.max(120, waiting.some(x => x.hard) ? 0 : at + GAP - performance.now()));
}
/* hard: an error, which may interrupt what is being read */
export function hear(text, hard = false) {
  text = bare(text).trim(); if (!text || text === last && performance.now() - said < 6000) return;
  waiting.push({ text, hard }); if (hard) { clearTimeout(timer); timer = 0; } if (!timer) say();
}
