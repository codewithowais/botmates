/* BotMates on the phone: what the team does, its questions, a message to a task, a new task. Everything goes through one address, shut with the secret of this phone (locks.js). */
import { el, tr, own, language, setLanguage, LANGUAGES } from '/lang.js';
import { askedFor } from '/asks.js';
import { titled } from '/role.js';
import { fresh, mark, shut, text64, bytes64, unlock } from '/locks.js';
import { marked } from '/lib/marked.js';
import DOMPurify from '/lib/purify.js';

const $ = id => document.getElementById(id), KEY = 'botmates-phone', keep = { get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* then only until this page closes */ } } };
let me = keep.get(), timer = 0, drawn = '', here = { at: 'home' }, last = null, typing = '', going = false;
const say = words => { $('said').replaceChildren(el('span', {}, words)); clearTimeout(say.t); say.t = setTimeout(() => $('said').replaceChildren(), 3500); };
const page = (...kids) => $('page').replaceChildren(...kids.filter(Boolean)), line = words => { $('line').hidden = !words; $('line').textContent = tr(words || ''); };
/* a list of checks becomes a list in words; a chart or a drawing waits for the larger page */
const MARK = { pass: '\u2713', done: '\u2713', fail: '\u2717', failed: '\u2717' }, flat = t => String(t ?? '').replace(/\s+/g, ' ');
const worded = t => String(t || '').replace(/^```(ui-[\w-]+|svg)[^\n]*\n([\s\S]*?)(?:^```[ \t]*$|$(?![\s\S]))/gm, (all, name, text) => { try { const c = JSON.parse(text); if (Array.isArray(c.items) && c.items.every(i => i?.text || i?.title)) return `${c.title ? `**${flat(c.title)}**\n\n` : ''}${c.items.map(i => `- ${MARK[i.state] || ''} ${flat(i.text || i.title)}${i.note ? ` (${flat(i.note)})` : ''}`).join('\n')}\n`; } catch { /* not whole */ } return `*${tr('There is a picture or a chart here. Look at it on the computer.')}*\n`; });
const shown = t => { const n = el('div', { className: 'words', dir: 'auto' }); n.append(DOMPurify.sanitize(marked.parse(worded(t)), { RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ['img', 'style', 'form', 'input', 'button', 'video', 'audio'], FORBID_ATTR: ['style', 'class', 'id'] })); for (const a of n.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } return n; };

class Away extends Error {}
async function ask(what, more = {}, secret = me?.secret, again = false) {
  const key = bytes64(secret), words = shut(key, 'ask', me.id, { ...more, what, at: Date.now() + (me.off || 0) }); let r, j;
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000); try { r = await fetch('/phone', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: me.id, words }), signal: stop.signal }); j = await r.json(); } catch { throw new Away('The computer does not answer. Is it on, is BotMates open, and is this phone in the same network?'); } finally { clearTimeout(t); }
  if (j.gone) throw Object.assign(new Error('This phone is not connected any more. Make a new QR code on the computer and scan it.'), { gone: true });
  /* the clock of this phone goes wrong: from now on it counts with the time of the computer */
  if (j.clock) { const t = unlock(key, 'say', mark(words), j.clock)?.at; if (t && !again) { me.off = t - Date.now() + 1; keep.set(me); return ask(what, more, secret, true); } throw new Away('The answer could not be read. Trying again.'); }
  const a = j.words && unlock(key, 'say', mark(words), j.words); if (!a) throw new Away('The answer could not be read. Trying again.'); if (a.error) throw new Error(a.error); return a;
}

/* ---- the first time: the square gave this phone a number and a secret, and the phone takes a secret of its own ---- */
const given = location.hash.match(/^#([0-9a-f]{8})\.([\w-]{43})\.([\w-]{0,10})$/);
if (given) {
  history.replaceState(null, '', '/'); me = { id: given[1], first: given[2], next: text64(fresh(32)) }; keep.set(me);
  if (given[3] !== language() && (!given[3] || LANGUAGES.some(l => l[0] === given[3]))) { setLanguage(given[3]); location.reload(); await new Promise(() => {}); }
}
async function join() { const r = await ask('join', { next: me.next }, me.first); me = { id: me.id, secret: me.next, name: r.name, off: me.off }; keep.set(me); say('This phone is connected.'); }

/* ---- the pages ---- */
const STATE = { queued: 'Waits for its turn', copying: 'Waits for its turn', working: 'The team is working', waiting: 'Needs your answer', ready: 'Finished', done: 'Finished', interrupted: 'Stopped', failed: 'Did not work' }, STAGE = ['Plan', 'Design', 'Build', 'Review', 'Test', 'Final check'];
const state = t => el('span', { className: `state ${t.state}` }, STATE[t.state] || t.state), nameOf = id => last?.projects.find(p => p.id === id)?.name || '';
const head = (title, back) => $('top').replaceChildren(...(back ? [el('button', { type: 'button', className: 'back', ariaLabel: 'Back', onclick: () => history.back() }, '\u2039')] : [el('img', { src: '/icon.svg', alt: '' })]), el('h1', { dir: 'auto' }, title));
const press = (b, fn) => async e => { e?.preventDefault(); if (b.disabled) return; b.disabled = true; try { await fn(); } catch (x) { say(x.message); } finally { b.disabled = false; } };
function home() {
  head('BotMates'); document.title = last.tasks.some(t => t.state === 'waiting') ? `(${last.tasks.filter(t => t.state === 'waiting').length}) BotMates` : 'BotMates';
  const card = t => el('button', { type: 'button', className: `card${t.state === 'waiting' ? ' asks' : ''}`, onclick: () => go({ at: 'task', id: t.id, title: t.title }) }, el('b', { dir: 'auto' }, t.title), el('small', { dir: 'auto' }, nameOf(t.projectId)), t.way && el('small', {}, `Way ${t.way[0]} of ${t.way[1]}`), state(t), t.state === 'working' && t.stage >= 0 && el('small', {}, STAGE[t.stage]));
  const part = (title, all) => all.length ? [el('h2', {}, title), ...all.map(card)] : [], of = (...s) => last.tasks.filter(t => s.includes(t.state));
  page(...(last.tasks.length ? [...part('Needs you', of('waiting')), ...part('At work', of('working')), ...part('Stopped', of('interrupted', 'failed')), ...part('Finished', of('ready', 'done')), ...part('Next', of('queued', 'copying'))] : [el('div', { className: 'empty' }, el('img', { src: '/icon.svg', alt: '' }), el('h2', {}, 'Nothing to do right now'), el('p', {}, 'Give your team a task. You can watch it from here.'))]));
  $('foot').replaceChildren(last.projects.length ? el('button', { type: 'button', className: 'main wide', onclick: () => go({ at: 'new' }) }, 'New task') : el('p', {}, 'Add a project on the computer first.'));
}
function slip(r, id) {
  const n = el('section', { className: 'slip' }), done = (decision, more) => async () => { await ask('answer', { id, request: r.id, decision, ...more?.() }); typing = ''; say('Sent.'); await look(true); };
  const act = (words, main, fn) => { const b = el('button', { type: 'button', className: main ? 'main' : '' }, words); b.onclick = press(b, fn); return b; };
  if (r.said) n.append(el('details', { open: true }, el('summary', {}, 'What the manager wrote'), shown(r.said))); if (r.report) n.append(el('details', { open: !r.question }, el('summary', {}, 'The report'), shown(r.report.text)));
  if (r.question) {
    const read = (r.questions || []).map((q, i) => { const other = el('input', { type: 'text', placeholder: 'Or write your own answer', ariaLabel: 'Your own answer' }), set = el('fieldset', {}, el('legend', { dir: 'auto' }, q.question), ...(q.options || []).map(o => el('label', {}, el('input', { type: q.multiSelect ? 'checkbox' : 'radio', name: `${r.id}-${i}`, value: o.label }), el('bdi', {}, o.label), o.description && el('small', { dir: 'auto' }, o.description))), other); n.append(set); return () => [q.question, (q.multiSelect || !other.value.trim() ? [...set.querySelectorAll(':checked')].map(c => c.value) : []).concat(other.value.trim() || []).join(', ')]; });
    const answers = () => ({ answers: Object.fromEntries(read.map(f => f())) }); n.append(el('div', { className: 'acts' }, act('Skip', false, done('deny', () => ({ message: 'The user skipped the question.' }))), act('Send answer', true, async () => { if (Object.values(answers().answers).some(a => !a)) return say('Answer each question first.'); await done('allow', answers)(); })));
    return n;
  }
  n.append(...[askedFor(el, r, r.helper || tr('The manager'))].flat()); if (r.cut) { n.append(el('p', {}, 'This is too long to read on the phone. Answer it on the computer.'), el('div', { className: 'acts' }, act('Deny', false, done('deny')))); return n; }
  n.append(el('div', { className: 'acts' }, act('Deny', false, done('deny')), act('Allow once', true, done('allow')))); return n;
}
function task(r) {
  const t = r.task, near = innerHeight + scrollY > document.documentElement.scrollHeight - 160, was = here.seen; head(t?.title || here.title || '', true); if (!t) { page(el('p', { className: 'empty' }, 'This task is not there any more.')); return $('foot').replaceChildren(); }
  const WORK = { running: 'is at work', done: 'is done', failed: 'was stopped' };
  page(el('div', { className: 'card' }, el('small', { dir: 'auto' }, nameOf(t.projectId)), t.way && el('small', {}, `Way ${t.way[0]} of ${t.way[1]}`), state(t), t.state === 'working' && t.now && el('small', { dir: 'auto' }, t.now), t.error && el('small', { dir: 'auto' }, t.error), ['ready', 'done'].includes(t.state) && t.files > 0 && el('small', {}, 'Look at the changes and add them to the project on the computer.')),
    el('div', { className: 'talk' }, ...r.items.map(i => i.me ? el('div', { className: 'me', dir: 'auto' }, i.text) : i.note ? el('p', { className: 'note' }, i.text) : i.who ? el('p', { className: 'step' }, el('b', { dir: 'auto' }, titled(i.who)), ' ', tr(WORK[i.status] || ''), i.job && el('span', { dir: 'auto' }, `: ${i.job}`)) : shown(i.text))), ...r.requests.map(q => slip(q.said && r.items.some(i => i.text === q.said) ? { ...q, said: '' } : q, t.id)));
  const box = el('textarea', { rows: 1, placeholder: 'Write to the team', ariaLabel: 'Write to the team', value: typing, oninput: e => { typing = e.target.value; } }), send = el('button', { className: 'main' }, 'Send'), stop = t.state === 'working' && el('button', { type: 'button' }, 'Stop');
  const form = el('form', {}, box, stop, send); form.onsubmit = press(send, async () => { if (!box.value.trim()) return; await ask('say', { id: t.id, text: box.value }); typing = ''; box.value = ''; await look(true); }); if (stop) stop.onclick = press(stop, async () => { if (!confirm(tr('Stop this task? Everything done so far is saved.'))) return; await ask('stop', { id: t.id }); await look(true); }); $('foot').replaceChildren(form);
  if (!was || near) scrollTo(0, document.documentElement.scrollHeight); here.seen = true;
}
function begin() {
  head('New task', true); const list = el('select', { ariaLabel: 'Project' }, ...last.projects.map(p => el('option', { value: p.id, dir: 'auto' }, p.name))), box = el('textarea', { rows: 5, placeholder: 'What should the team do?', ariaLabel: 'What should the team do?', value: typing, oninput: e => { typing = e.target.value; } }), send = el('button', { className: 'main wide', type: 'button' }, 'Start');
  const was = keep.get()?.project; if (last.projects.some(p => p.id === was)) list.value = was; page(el('label', { className: 'field' }, 'Project', list), el('label', { className: 'field' }, 'Task', box), el('p', { className: 'note' }, 'The team asks you before it begins larger work. The question appears here.'));
  send.onclick = press(send, async () => { if (!box.value.trim()) return say('Write what should be done.'); const r = await ask('begin', { projectId: list.value, text: box.value }); me.project = list.value; keep.set(me); typing = ''; here = { at: 'task', id: r.id }; drawn = ''; history.replaceState(here, ''); await look(true); }); $('foot').replaceChildren(send); box.focus();
}
function go(to) { history.pushState(to, ''); here = { ...to }; typing = ''; drawn = ''; scrollTo(0, 0); look(true); $('page').focus(); }
addEventListener('popstate', e => { here = e.state?.at ? { ...e.state, seen: false } : { at: 'home' }; typing = ''; drawn = ''; look(true); });

/* While somebody reads or writes here nothing is drawn anew without a reason: only when something else arrived. */
const busy = () => { const a = document.activeElement; return here.at === 'task' && ($('page').querySelector(':checked') || [...$('page').querySelectorAll('input[type=text]')].some(i => i.value)) || a?.tagName === 'SELECT'; };
async function look(now = false) {
  clearTimeout(timer); if (going && !now) return; going = true; const at = here; let soon = 4000;
  try {
    if (me?.first) await join(); if (!me?.secret) { head('BotMates'); page(el('div', { className: 'empty' }, el('img', { src: '/icon.svg', alt: '' }), el('h2', {}, 'Connect this phone'), el('p', {}, 'Open BotMates on the computer, go to Settings, Phone, and scan the QR code there with the camera.'))); $('foot').replaceChildren(); return; }
    const home1 = at.at !== 'task' || !last ? await ask('look') : null; if (home1) last = home1; const r = at.at === 'task' ? await ask('task', { id: at.id }) : home1; if (at !== here) return; line('');
    const is = JSON.stringify(r); if (at.at === 'new') { if (drawn !== 'new') { drawn = 'new'; begin(); } } else if (is !== drawn && (now || !busy() || at.at === 'task' && !r.requests.length)) { const typed = drawn && document.activeElement?.tagName === 'TEXTAREA', spot = typed && document.activeElement.selectionStart; drawn = is; at.at === 'task' ? task(r) : home(); if (typed) { const b = $('foot').querySelector('textarea'); b?.focus(); b?.setSelectionRange(spot, spot); } }
  } catch (e) { if (e.gone) { me = null; keep.set(null); drawn = ''; head('BotMates'); page(el('div', { className: 'empty' }, el('img', { src: '/icon.svg', alt: '' }), el('h2', {}, 'Connect this phone'), el('p', {}, e.message))); $('foot').replaceChildren(); line(''); return; } line(e.message); soon = 6000; }
  finally { going = false; if (me && !document.hidden) { clearTimeout(timer); timer = setTimeout(look, soon); } }
}
addEventListener('visibilitychange', () => { if (!document.hidden) look(true); else clearTimeout(timer); });
look(true);
