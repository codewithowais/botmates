/* "Second opinion" on a finished task: the window that chooses who looks, and the card with what was found (server/opinion.js).
   Everything in the card that another model wrote stands there as plain text. */
import { icon } from '/icons.js';
import { tr, own, language } from '/lang.js';

export function opinions({ el, api, post, guard, once, toast, field, dialog, models, state, refresh, show, openIn, openModels }) {
  const ticks = new Map();   /* which findings are marked, for each card: the page draws it again and again */
  const whoOf = v => /^codex/.test(v) ? 'codex' : /^c:/.test(v) ? v.split(':')[1] : 'claude', service = v => state().connections?.find(c => c.id === whoOf(v));
  /* what happens to the changes, and what it uses: said before anything is sent */
  function means(v, d) {
    const c = service(v), name = c?.name || (whoOf(v) === 'codex' ? 'OpenAI' : 'Anthropic'), other = whoOf(v) !== d.by;
    return [v === d.did && 'This model did the work itself. Another one sees more.',
      c?.local ? 'This model runs on this computer, so the changes stay here.' : other ? `The request and the changes of this task go to ${name}, with the files it opens. That is not the service that did the work.` : `The request and the changes go to ${name}, the service that did the work.`,
      c?.local ? 'It costs nothing.' : c ? `It uses your account at ${name} and can cost money there.` : whoOf(v) === 'codex' ? 'It uses your ChatGPT plan.' : 'It uses your Claude plan.', d.notes[whoOf(v)]].filter(Boolean);
  }
  async function ask(t) {
    const d = await api('GET', `/api/task/opinion?id=${t.id}`), pick = el('select'), says = el('div', { className: 'goes2' }); says.setAttribute('role', 'status');
    /* only what can be used now: no model that is gone, and Codex when it is ready */
    models.fill(pick, d.propose, { add: false }); for (const o of [...pick.options]) if (!o.value || o.dataset.gone || o.value === 'codex' && !d.codex) o.remove(); for (const g of [...pick.querySelectorAll('optgroup')]) if (!g.children.length) g.remove(); if (pick.selectedIndex < 0) pick.selectedIndex = 0;
    const tell = () => { const w = means(pick.value, d); says.className = `goes2${whoOf(pick.value) !== d.by && !service(pick.value)?.local ? ' away' : ''}`; says.replaceChildren(...w.map(x => el('p', {}, x))); }; pick.addEventListener('change', tell); tell();
    dialog('Second opinion', 'Another AI model looks at the finished work with fresh eyes. It only reads: nothing is changed, and the review and the test of your team still count.', [field('Who looks', models.choice(pick, openModels)), says, t.opinion?.state === 'done' && el('p', { className: 'fine' }, 'The new opinion takes the place of the one you have.')].filter(Boolean), 'Ask for it', async () => { await post('/api/task/opinion', { id: t.id, model: pick.value, lang: language() }); await refresh(); show(t); });
  }
  const press = (t, what) => post(`/api/task/opinion/${what}`, { id: t.id }).then(refresh);

  function card(t, o, free) {
    const head = (words, x) => el('header', {}, icon('eye'), el('span', {}, el('b', {}, words), el('small', { dir: 'auto' }, tr(o.model))), x), away = el('button', { type: 'button', className: 'icon', title: 'Take this card away', ariaLabel: 'Take this card away', onclick: guard(() => press(t, 'close')) }, icon('close')), act = (words, fn, main) => el('button', { type: 'button', className: main ? 'main' : 'quiet', onclick: once(fn) }, words);
    if (o.state === 'looking') return [head('Another model looks at the changes', ''), el('p', { className: 'busy2' }, el('i', { ariaHidden: 'true' }), el('span', {}, 'This takes a few minutes. You can go on meanwhile.')), el('div', { className: 'acts' }, act('Stop', () => press(t, 'stop')))];
    if (o.state === 'failed') return [head('No second opinion', away), el('p', { className: 'warn' }, o.why), free && el('div', { className: 'acts' }, act('Try again', () => ask(t)))];
    const old = o.old && el('p', { className: 'warn' }, 'The work has changed since this opinion. Some of it may be solved already.'), more = free && act('Ask again', () => ask(t));
    /* not in the asked form: as it came, and nothing to mark */
    if (!o.findings) return [head('Second opinion', away), old, el('p', { className: 'fine' }, 'This answer did not come in the usual form, so it stands here as it was written.'), el('pre', { dir: 'auto' }, o.text), more && el('div', { className: 'acts' }, more)];
    const good = o.good && el('p', { className: 'good2', dir: 'auto' }, o.good); if (!o.findings.length) return [head('Second opinion', away), old, good, el('p', { className: 'none2' }, el('b', {}, 'Nothing found.'), ' ', el('span', {}, 'That is a good sign, but no proof.')), more && el('div', { className: 'acts' }, more)];
    const key = `${t.id} ${o.at}`, on = ticks.get(key) || ticks.set(key, new Set(o.findings.keys())).get(key), given = new Set(o.given); for (const n of given) if (!on.has(`was ${n}`)) { on.add(`was ${n}`); on.delete(n); }   /* what the team has is not sent twice by accident */
    const go = act('Give these to the team', async () => { const r = await post('/api/task/opinion/give', { id: t.id, at: o.at, picks: [...on].filter(Number.isInteger) }); if (r.elsewhere) return openIn(t); toast('The team looks at each of them.'); await refresh(); }, true), tell = () => { go.disabled = ![...on].some(Number.isInteger); };
    const rows = o.findings.map((f, n) => { const i = el('input', { type: 'checkbox', checked: on.has(n), disabled: !free, onchange: () => { if (i.checked) on.add(n); else on.delete(n); tell(); } }); return el('li', {}, el('label', {}, i, el('span', {}, el('b', { dir: 'auto' }, f.what), f.who && el('small', { dir: 'auto' }, f.who), (f.file || f.line > 0) && el('small', { className: 'at2' }, f.file && el('code', {}, f.file), f.line > 0 && el('span', {}, `line ${f.line}`)), given.has(n) && el('small', { className: 'given2' }, 'The team has it')))); }); tell();
    return [head('Second opinion', away), old, good, el('ol', {}, ...rows), el('p', { className: 'fine' }, 'The heaviest comes first. Another model wrote this, and it can be wrong: the team checks each point first.'), free && el('div', { className: 'acts' }, go, more)];
  }
  return {
    ask, can: t => t.files > 0 && !t.direct && !t.light && ['ready', 'added'].includes(t.state) && t.opinion?.state !== 'looking',
    /* on: is there a place for it now? */
    draw(j, t, on) {
      const o = on && t.opinion, free = !!t.opinion && !t.light && ['ready', 'added'].includes(t.state), sign = o ? JSON.stringify([o, free]) : ''; j.opinion.hidden = !o; if (j.opinion.is === sign) return; j.opinion.is = sign; const had = j.opinion.contains(document.activeElement);
      j.opinion.className = `second ${o ? o.state : ''}`; j.opinion.replaceChildren(...(o ? card(t, o, free).filter(Boolean) : [])); if (had && o) { j.opinion.tabIndex = -1; j.opinion.focus({ preventScroll: true }); }
    },
  };
}
