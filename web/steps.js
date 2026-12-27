/* A chat reads like a talk: the small steps between two words stand behind one line that opens, and each turn begins with the face of who speaks. The nodes of the chat stay where they are, only these lines are put between them. */
import { called } from '/models.js';
import { icon } from '/icons.js';
import { calm, OUT } from '/motion.js';
import { tr } from '/lang.js';
import { day, daysAgo, when, full } from '/when.js';

const READ = new Set(['Read']), CHANGE = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']), RUN = new Set(['Bash', 'PowerShell', 'Monitor']), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
/* what a row of steps did, in one line. A file that was changed three times is one file */
export function sums(items) {
  const files = set => new Set(items.filter(i => set.has(i.name)).map(i => i.summary)).size, of = set => items.filter(i => set.has(i.name)).length;
  const read = files(READ), changed = files(CHANGE), ran = of(RUN), rest = items.length - of(READ) - of(CHANGE) - ran, bad = items.filter(i => i.status === 'failed').length;
  const parts = [read && `read ${many(read, 'file', 'files')}`, changed && `changed ${many(changed, 'file', 'files')}`, ran && `ran ${many(ran, 'command', 'commands')}`].filter(Boolean); if (!parts.length) parts.push(many(items.length, 'step', 'steps')); else if (rest) parts.push(many(rest, 'more step', 'more steps'));
  const line = parts.join(', '); return { line: line[0].toUpperCase() + line.slice(1), bad: bad ? `${bad} did not work` : '' };
}

export function stepLines({ el, seal, name }) {
  const small = n => n.classList.contains('tool') && n.item?.name !== 'AskUserQuestion', ours = n => n.classList.contains('steps1') || n.classList.contains('by') || n.classList.contains('day1');
  function turn(head) {
    const last = head.run.at(-1), rest = []; for (let n = last.nextElementSibling; n && rest.length < 24; n = n.nextElementSibling) rest.push(n);
    const still = calm(), was = still ? [] : rest.map(n => n.getBoundingClientRect().top), z = document.body.currentCSSZoom || 1, open = head.open = !head.open; head.setAttribute('aria-expanded', open); for (const n of head.run) n.hidden = !open; if (still) return;
    rest.forEach((n, i) => { const t = n.getBoundingClientRect().top, d = (was[i] - t) / z; if (d && Math.min(was[i], t) < innerHeight) n.animate([{ transform: `translate3d(0,${d}px,0)` }, { transform: 'none' }], { duration: 280, easing: OUT }); });
    if (open) head.run.slice(0, 30).forEach((n, i) => n.animate([{ opacity: 0, transform: 'translate3d(0,-8px,0)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: Math.min(i * 12, 120), easing: OUT, fill: 'backwards' }));
  }
  const line = () => { const n = el('button', { type: 'button', className: 'steps1', onclick: () => turn(n) }, el('span', { className: 'dot' }), el('span', { className: 'say' }), el('span', { className: 'bad' }), icon('down1')); n.open = false; n.setAttribute('aria-expanded', 'false'); return n; };
  /* call it after nodes came or went; it changes only what is not right yet */
  return function tidy(box) {
    const all = [...box.children], kids = all.filter(n => !ours(n)), lines = all.filter(n => n.classList.contains('steps1')), faces = all.filter(n => n.classList.contains('by')), days = all.filter(n => n.classList.contains('day1')), used = new Set(); let run = [], begins = false;
    const put = (n, before) => { used.add(n); if (before.previousElementSibling !== n) before.before(n); };
    const close = () => {
      if (run.length > 1) {
        const ids = new Set(run.map(n => n.item.id)), n = lines.find(l => !used.has(l) && l.ids && [...l.ids].some(i => ids.has(i))) || line(), items = run.map(k => k.item), { line: say, bad } = Object.fromEntries(Object.entries(sums(items)).map(([k, v]) => [k, tr(v)])); n.ids = ids; n.run = run; for (const k of run) k.hidden = !n.open;
        if (n.children[1].textContent !== say) n.children[1].textContent = say; if (n.children[2].textContent !== bad) n.children[2].textContent = bad; n.classList.toggle('on', items.some(i => i.status === 'running')); put(n, run[0]);
      } else if (run.length) run[0].hidden = false;
      run = [];
    };
    const face = (before, i) => { const n = faces.find(f => !used.has(f) && f.to === before) || el('div', { className: 'by' }, seal(), el('b', {}, name()), el('small'), el('time')); n.to = before; const at = before.item?.at, t = n.lastChild, say = when(at), who = n.children[2]; let m = ''; for (let k = i; k < kids.length && !m && !kids[k].classList.contains('mine'); k++) m = kids[k].item?.model || ''; m = called(m); if (who.textContent !== m) who.textContent = m; if (t.textContent !== say) { t.textContent = say; t.title = full(at); } put(n, before); };
    /* a line where another day begins */
    let last = 0; const newDay = n => { const at = n.item?.at; if (!at || last && daysAgo(last, at) === 0) return; last = at; const say = day(at), d = days.find(x => !used.has(x) && x.textContent === say) || el('div', { className: 'day1' }, el('span', {}, say)); d.to = n; put(d, n); };
    kids.forEach((n, i) => {
      const mine = n.classList.contains('mine') || n.classList.contains('asked'), said = n.classList.contains('reply'), tool = small(n), next = kids[i + 1];
      if (!tool) close(); if (mine || !last) newDay(n); if (n.classList.contains('mine') && n.item?.at) { const say = when(n.item.at); if (n.dataset.at !== say) { n.dataset.at = say; n.title = full(n.item.at); } } if (begins && (said || tool || n.classList.contains('given'))) { begins = false; face(n, i); } if (mine) begins = true; if (tool) run.push(n);
      if (said) n.classList.toggle('mid', !!next && !next.classList.contains('mine') && !next.classList.contains('asked'));
    }); close();
    for (const n of [...lines, ...faces, ...days]) if (!used.has(n)) n.remove();
    /* the face stands above the line of steps, not between it and them */
    for (const f of box.querySelectorAll(':scope>.by')) { const p = f.previousElementSibling; if (p?.classList.contains('steps1') && p.run[0] === f.to) p.before(f); }
    for (const d of box.querySelectorAll(':scope>.day1')) for (let p = d.previousElementSibling; p && (p.classList.contains('by') || p.classList.contains('steps1') && p.run[0] === d.to); p = d.previousElementSibling) p.before(d);
  };
}
