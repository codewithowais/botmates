/* Several tasks at a glance: who has each one now, what happens there and how far it is. A press goes to it. One task alone needs no overview. */
import { deskOf, live, rank, says } from '/board.js';
import { deal } from '/motion.js';
import { glide } from '/people.js';
/* how much of the way is behind it, in hundredths. The desk at work counts half */
export const far = t => !live(t) && t.state !== 'interrupted' && t.state !== 'failed' ? 100 : Math.round(Math.max(3, (deskOf(t) + .5) / 6 * 100));
export function glance({ el, seal, label, go, before = () => '' }) {
  const all = new Map(); let home = null;
  return (box, list) => {
    if (home !== box) { all.clear(); home = box; } /* what still moves or waits comes first; finished ones only fill up */
    const some = list.filter(t => rank(t) < 5), on = some.filter(t => rank(t) < 4).slice(0, 12), show = some.length > 1 ? [...on, ...some.filter(t => rank(t) === 4).slice(0, Math.max(0, 6 - on.length))] : [], came = [];
    for (const [id, c] of all) if (!show.some(t => t.id === id)) { c.node.remove(); all.delete(id); }
    const want = show.map(t => {
      let c = all.get(t.id); if (!c) { const ring = el('span', { className: 'ring' }), name = el('b', { dir: 'auto' }), what = el('small', { dir: 'auto' }), node = el('button', { type: 'button', onclick: () => go(t.id) }, ring, el('span', {}, name, what)); all.set(t.id, c = { ring, name, what, node }); came.push(node); }
      const at = deskOf(t), who = live(t) ? t.now?.who ?? t.steps?.[at]?.who ?? null : null, key = [who, t.state].join(); c.name.textContent = before(t) + (t.title || 'BotMates'); c.what.replaceChildren(...el('i', {}, says(t, label)).childNodes); c.node.className = t.state === 'ready' || t.state === 'added' ? 'good1' : t.state; c.ring.style.setProperty('--p', far(t));
      if (c.key !== key) { c.key = key; c.ring.replaceChildren(seal(who, live(t) ? t.state : t.state === 'interrupted' || t.state === 'failed' ? 'failed' : 'done', t.now?.text)); } return c.node;
    });
    box.hidden = !show.length; if (want.some((n, i) => box.children[i] !== n)) glide(() => [...box.children], () => want.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); })); deal(came, 45);
  };
}
