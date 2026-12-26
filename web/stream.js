/* An answer while it is written. Finished parts stay as they are and only the last part is drawn again, so long answers cost no more than short ones.
   Words arrive in lumps; here they come out evenly, never more than a blink behind. */
export function writer(node, { lex, draw, grown = () => {}, calm = () => false }) {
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
    frame = 0; if (!node.isConnected) return; if (t - last < 30) { frame = requestAnimationFrame(step); return; } last = t;
    const left = goal.length - at; at = calm() ? goal.length : Math.min(goal.length, at + Math.max(3, Math.ceil(left * .24))); if (/[\ud800-\udbff]/.test(goal[at - 1])) at++;
    paint(); grown(); if (at < goal.length) frame = requestAnimationFrame(step);
  };
  return { node,
    write(text, atOnce) { text = text.replace(/\r\n?/g, '\n'); if (!text.startsWith(goal.slice(0, at))) reset(); goal = text; if (atOnce) { at = goal.length; paint(); } else if (at < goal.length) frame ||= requestAnimationFrame(step); },
    stop() { cancelAnimationFrame(frame); frame = 0; } };
}
