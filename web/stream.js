/* An answer while it is written. Finished parts stay as they are and only the last part is drawn again, so long answers cost no more than short ones.
   Words arrive in lumps; here they come out evenly, never more than a blink behind. */
/* One tempo for everything that moves while somebody writes: about 30 pictures a second, and all changes in the same one. To ask for the next picture only to find that it is too early would keep the whole page drawing 60 or 120 times a second. */
const due = new Set(); let waiting = 0, drew = 0;
export function together(fn) {
  due.add(fn); waiting ||= setTimeout(() => requestAnimationFrame(t => { drew = t; const now = [...due]; due.clear(); waiting = 0; for (const f of now) try { f(t); } catch (e) { console.error(e); } }), Math.max(0, 24 - (performance.now() - drew)));
  return fn;
}
export const without = fn => { due.delete(fn); };
export function writer(node, { lex, draw, grown = () => {}, calm = () => false, soon = f => requestAnimationFrame(f), drop = f => cancelAnimationFrame(f) }) {
  let goal = '', at = 0, done = 0, tail = [], frame = 0, last = 0;
  const reset = () => { node.replaceChildren(); done = 0; at = 0; tail = []; }, put = raw => { const made = draw(raw); node.append(...made); return made; };
  function paint() {
    const text = goal.slice(done, at), parts = lex(text); let end = parts.findLastIndex(t => t.type !== 'space'); if (end < 0) return;
    for (const n of tail) n.remove(); tail = [];
    /* every part before the last one is complete */
    let i = 0; for (; i < end; i++) { const raw = parts[i].raw; if (!goal.startsWith(raw, done)) break; if (parts[i].type !== 'space') put(raw); done += raw.length; }
    tail = put(goal.slice(done, at));
  }
  const step = t => {
    frame = 0; if (!node.isConnected) return; if (t - last < 20) { frame = soon(step); return; } last = t;
    const left = goal.length - at; at = calm() ? goal.length : Math.min(goal.length, at + Math.max(3, Math.ceil(left * .24))); if (/[\ud800-\udbff]/.test(goal[at - 1])) at++;
    paint(); grown(); if (at < goal.length) frame = soon(step);
  };
  return { node,
    write(text, atOnce) { text = text.replace(/\r\n?/g, '\n'); if (!text.startsWith(goal.slice(0, at))) reset(); goal = text; if (atOnce) { at = goal.length; paint(); } else if (at < goal.length) frame ||= soon(step); },
    stop() { drop(frame); frame = 0; } };
}
/* keeps the end of a chat in view while it grows, without jumps from line to line, in the same pictures in which new words appear */
export function chaser(box, on) {
  let last = 0;
  function step(t) { const gap = box.scrollHeight - box.clientHeight - box.scrollTop; if (!on() || gap < 1) { last = 0; return; } const k = 1 - Math.exp(-Math.min(50, last ? t - last : 16) / 70); last = t; box.scrollTop += Math.max(1, gap * k); together(step); }
  return () => { together(step); };
}
