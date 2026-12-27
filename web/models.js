/* Which model does the thinking: the choice under each message, and the Models page where services are added. */
import { icon } from '/icons.js';
import { tr, own } from '/lang.js';
import { choice } from '/choose.js';

export function modelPicker({ el, api, post, guard, toast, dialog, field, state }) {
  const group = (name, ...o) => { const g = el('optgroup', {}, ...o.map(([v, t]) => el('option', { value: v }, t))); g.label = tr(name); return g; }, CLAUDE = [['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']];
  const short = m => m.split('/').pop();
  const nameOf = v => !v ? 'Claude, usual model' : CLAUDE.find(c => c[0] === v)?.[1] || (/^codex/.test(v) ? 'Codex' : (([, id, m]) => { const c = state().connections?.find(c => c.id === id); return c ? `${short(m)}, ${c.name}` : 'Removed model'; })(v.match(/^c:([^:]+):(.+)$/) || []));
  /* fills a choice list; the last line leads to the Models page */
  function fill(select, value = '', { add = true, first } = {}) {
    const s = state(), all = [el('option', { value: '' }, first || (s.usual ? `Usual: ${own(nameOf(s.usual))}` : 'Usual model')), group('Claude plan', ...CLAUDE), ...(s.connections || []).map(c => group(c.name, ...c.models.map(m => [`c:${c.id}:${m}`, c.kind === 'anthropic' ? CLAUDE.find(x => x[0] === m)?.[1] || m : short(m)]))), group('ChatGPT plan', ['codex', 'Codex']), ...(add ? [el('option', { value: '+' }, 'Add a model…')] : [])];
    select.replaceChildren(...all); if (value && ![...select.options].some(o => o.value === value)) select.append(el('option', { value }, nameOf(value))); select.value = value; select.paint?.();
  }

  function connect(k, old) {
    const key = el('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: old?.hasKey ? 'Saved. Leave empty to keep it' : '' }), base = el('input', { value: old?.base || k.base, autocomplete: 'off', spellcheck: false, placeholder: 'https://example.com/anthropic' }), name = el('input', { value: old?.name || '', placeholder: k.name, maxLength: 40, autocomplete: 'off' });
    const picked = new Set(old?.models || (k.fixed ? k.models : k.models.slice(0, 1))), known = new Set([...picked, ...k.models]), list = el('div', { className: 'pickmodels' }), find = el('input', { ariaLabel: 'Search models', placeholder: 'Search, or type a model\u2019s exact name', autocomplete: 'off', spellcheck: false }), more = el('p', { className: 'fine' });
    const draw = () => {
      const q = find.value.trim().toLowerCase(), hits = [...known].filter(m => m.toLowerCase().includes(q)).sort((a, b) => picked.has(b) - picked.has(a));
      list.replaceChildren(...hits.slice(0, 40).map(m => { const b = el('input', { type: 'checkbox', checked: picked.has(m), onchange: () => { if (b.checked) picked.add(m); else picked.delete(m); } }); return el('label', {}, b, el('span', {}, k.fixed ? CLAUDE.find(x => x[0] === m)?.[1] || m : m)); }),
        ...(q && !k.fixed && !known.has(find.value.trim()) ? [el('button', { type: 'button', className: 'quiet', onclick: () => { const m = find.value.trim(); known.add(m); picked.add(m); find.value = ''; draw(); } }, `Use \u201c${find.value.trim()}\u201d`)] : []));
      more.textContent = tr(hits.length > 40 ? `${hits.length - 40} more. Search to find them.` : !known.size ? 'No models yet. Load the list, or type a name above.' : '');
    };
    find.oninput = draw; draw();
    const body = () => ({ id: old?.id, kind: k.id, name: name.value, base: base.value, key: key.value });
    const load = el('button', { type: 'button', className: 'quiet', onclick: guard(async () => { load.disabled = true; load.textContent = tr('Asking…'); try { for (const m of (await post('/api/connections/models', body())).models) known.add(m); draw(); if (!known.size) toast(`${k.name} has no models loaded yet.`); } finally { load.disabled = false; load.textContent = tr('Load the list'); } }) }, 'Load the list');
    const gone = old && el('button', { type: 'button', className: 'quiet gone1', onclick: () => dialog(`Remove ${old.name}?`, 'Its key is deleted from this computer. Chats that used it can still be read.', [], 'Remove', async () => { await post('/api/connections/remove', { id: old.id }); }) }, `Remove ${old.name}`);
    dialog(old ? `Change ${old.name}` : `Connect ${k.name}`, k.hint || k.about, [
      ...(k.free ? [el('div', { className: 'freebox' }, el('p', {}, k.free), k.note && el('p', { className: 'fine' }, k.note))] : []),
      ...(k.local ? [] : [field('API key', key), el('p', { className: 'fine' }, 'The key stays in a file only you can read, on this computer. It is sent to this service and nowhere else. ', k.site && el('a', { href: k.site, target: '_blank', rel: 'noreferrer' }, 'Get a key'))]),
      ...(k.fixed ? [] : [k.own || k.local ? field('Address', base) : el('details', { className: 'own' }, el('summary', {}, 'Address'), base)]), ...(k.own ? [field('Name', name)] : []),
      el('div', { className: 'modelhead' }, el('b', {}, 'Models'), ...(k.fixed ? [] : [load])), ...(k.fixed ? [] : [find]), list, more,
      ...(k.fixed ? [] : [el('p', { className: 'fine' }, 'Claude Code runs the team, but this model does the thinking. Anthropic does not support that, and smaller models can fail at long tasks. Try a small task first.')]), gone], old ? 'Save' : 'Connect', async () => {
      const r = await post('/api/connections', { ...body(), models: [...picked] }), first = [...picked][0];
      try { await post('/api/connections/test', { id: r.id, model: first }); toast(`${k.name} works. Choose it under any message.`); } catch (e) { toast(`Saved, but the test failed. ${e.message}`); }
    });
  }

  async function page(box) {
    const d = await api('GET', '/api/connections'), usual = el('select'), kind = id => d.kinds.find(k => k.id === id);
    fill(usual, d.usual, { add: false, first: 'Claude, usual model' }); usual.onchange = guard(async () => { await post('/api/usual', { model: usual.value }); toast('New chats and tasks now use this model.'); }); usual.setAttribute('aria-label', tr('Model for new work'));
    const card = (sign, name, about, right, state2 = '', more = null) => el('article', { className: state2 }, el('span', { className: 'sign' }, icon(sign)), el('div', { className: 'grow' }, el('b', {}, name), el('p', {}, about), more), right);
    const how = (...lines) => el('details', { className: 'runs' }, el('summary', {}, 'What to do'), el('p', {}, 'Open Terminal and run:'), el('pre', {}, lines.join('\n')));
    const codex = { ready: ['Ready. Uses your ChatGPT login on this computer. It works alone, without the team.', el('em', { className: 'ok' }, 'Ready')], signedout: ['Installed, but signed out.', el('em', {}, 'Signed out'), 'codex login'], broken: ['Installed, but it does not start.', el('em', {}, 'Needs repair'), 'npm install -g @openai/codex@latest'], missing: ['For your ChatGPT plan.', el('em', {}, 'Not installed'), 'npm install -g @openai/codex', 'codex login'] }[d.codex];
    box.replaceChildren(el('div', { className: 'askbox usual' }, el('div', { className: 'grow' }, el('b', {}, 'Model for new work'), el('p', {}, 'You can still choose another one for each chat and task.')), pickerFor(usual)),
      el('section', {}, el('h2', {}, 'Ready to use'), el('div', { className: 'plans' }, card('spark', 'Claude plan', 'Uses your Claude Code login on this computer. The whole team works with it.', el('em', { className: 'ok' }, 'Built in')), card('terminal', 'Codex', codex[0], codex[1], d.codex === 'ready' ? '' : 'off', codex.length > 2 && how(...codex.slice(2))),
        ...d.list.map(c => card(c.local ? 'laptop' : 'key', c.name, `${c.models.map(short).join(', ')}${c.local ? '. On this computer' : ''}`, el('div', { className: 'acts' }, ...[['Test', async e => { const b = e.currentTarget; b.disabled = true; b.textContent = tr('Testing…'); try { await post('/api/connections/test', { id: c.id, model: c.models[0] }); toast(`${c.name} works.`); } finally { b.disabled = false; b.textContent = tr('Test'); } }], ['Edit', () => connect(kind(c.kind), c)]].map(([t, f]) => el('button', { type: 'button', className: 'quiet', onclick: guard(f) }, t))))))),
      ...[['Free models', 'These cost nothing within their limits. You make your own key there; a small task needs about 20 to 60 requests.', d.kinds.filter(k => k.free || k.local)], ['Add more', '', d.kinds.filter(k => !k.free && !k.local)]].map(([title, about, kinds]) => el('section', {}, el('h2', {}, title), about && el('p', { className: 'fine' }, about), el('div', { className: 'kinds' }, ...kinds.map(k => el('button', { type: 'button', onclick: () => connect(k) }, icon(k.local ? 'laptop' : ['custom', 'openai'].includes(k.id) ? 'plus' : 'key'), el('span', {}, el('b', {}, k.name), el('small', {}, k.free || k.about))))))));
  }
  /* with nothing free connected yet, the window says that this is possible */
  const pickerFor = (select, more, foot) => choice(select, { foot: foot || (!(state().connections || []).some(c => /^(ollama|lmstudio|openrouter|gemini|zaiflash|nvidia|cloudflare|sambanova)$/.test(c.kind)) ? 'Free models work too: Gemini, OpenRouter, NVIDIA and others, or Ollama on this computer.' : ''), more });
  return { fill, page, nameOf, choice: pickerFor };
}
