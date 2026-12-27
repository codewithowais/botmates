/* Updates: the section in Settings, the small note at the left, and what is new after a restart. The work is done by server/updater.js. */
import { tr } from '/lang.js';
import { moment, date, full } from '/when.js';
import { icon } from '/icons.js';
import { calm, SPRING, OUT } from '/motion.js';
const MB = n => Math.round(n / 1e6), PAGE = 'https://github.com/codewithowais/botmates/releases/latest';
/* in a template nothing is loaded, so a picture is gone before it could be asked for */
const written = (el, rich, text) => { const t = document.createElement('template'); t.innerHTML = rich(text); for (const i of t.content.querySelectorAll('img')) i.remove(); return el('div', { className: 'whatsnew', dir: 'auto' }, t.content); };

export function updatesPart({ el, api, post, guard, toast, dialog, mac, rich }) {
  const button = (words, fn, main) => el('button', { type: 'button', className: main ? 'main' : 'quiet', onclick: guard(async e => { const b = e.currentTarget; b.disabled = true; try { await fn(b); } finally { b.disabled = false; } }) }, words);
  const row = (title, about, control) => el(control.type === 'checkbox' ? 'label' : 'div', { className: 'set' }, el('span', { className: 'grow' }, el('b', {}, title), about && (about.nodeType ? about : el('small', {}, about))), control), fine = t => el('p', { className: 'fine' }, t), acts = (...a) => el('div', { className: 'acts' }, ...a);
  const page = words => el('a', { className: 'quiet', href: PAGE, target: '_blank', rel: 'noreferrer' }, words);
  return async function updates(b) {
    const v = await api('GET', '/api/version'); let u = await api('GET', '/api/update'), drawn = '', bar, words; const said = el('p', { className: 'fine', role: 'status' }), card = el('div', { className: 'update' }), more = el('div');
    const about = el('small'), facts = () => { about.textContent = [v.commit && tr(`Build ${v.commit}`), v.commit ? v.date && date(v.date) : u.released && tr(`Released ${date(u.released)}`), u.checkedAt && tr(`checked ${moment(u.checkedAt)}`)].filter(Boolean).join(', '); about.title = full(u.checkedAt); };
    /* the answer comes with a sign that draws itself */
    const tell = (words, good) => { said.replaceChildren(...(good ? [el('i', { className: 'tick1' }, icon('check'))] : []), tr(words)); if (words && !calm()) said.animate([{ opacity: 0, transform: 'translate3d(0,8px,0)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: OUT }); };
    const check = button('Check for updates', async () => { check.classList.add('turning'); tell('Checking\u2026'); more.replaceChildren(); try { const r = await post('/api/update/check'); draw(r); facts(); if (!calm()) about.animate([{ opacity: .2, transform: 'translate3d(0,5px,0)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: SPRING }); tell(u.newest ? '' : { same: 'You have the newest version.', newer: 'There are newer changes on GitHub.', unknown: 'GitHub could not be reached. Check the internet and try again.', none: 'This copy was not made with Git, so it cannot update by itself. Look at the project page on GitHub.' }[r.said] || '', !u.newest && r.said === 'same'); if (u.kind === 'code' && r.said === 'newer' && !u.newest) more.replaceChildren(acts(inTerminal())); } catch (e) { tell(''); throw e; } finally { check.classList.remove('turning'); } }); check.prepend(icon('again'));
    const inTerminal = () => button('Update in Terminal', () => dialog('Update BotMates?', 'Terminal opens, gets the newest version from GitHub, and builds the app again. If you changed BotMates\u2019s own code, Git stops and tells you. Afterwards quit BotMates and open it again.', [], 'Update', async () => { await post('/api/version/update'); }), true);
    const on = el('input', { type: 'checkbox', className: 'switch', checked: u.on, ariaLabel: 'Look for updates once a day', onchange: guard(async () => { try { await post('/api/update/on', { on: on.checked }); } catch (e) { on.checked = !on.checked; throw e; } }) });
    const does = what => async () => draw(await post(`/api/update/${what[0]}`, what[1]));
    /* what the owner can do now */
    function now() {
      if (u.kind === 'code') return [acts(inTerminal())];
      if (u.state === 'getting') { bar = el('i'); words = el('p', { className: 'fine' }); const t = el('div', { className: 'track', role: 'progressbar', ariaLabel: 'Download' }, bar); return [t, words, acts(button('Cancel', does(['cancel'])))]; }
      if (u.state === 'checking') return [fine('Checking the download\u2026'), acts(button('Cancel', does(['cancel'])))];
      if (u.state === 'ready' && u.kind === 'deb') return [fine('It is here and checked. Linux needs your password to install it, so Terminal does the last step. Then quit BotMates and open it again.'), el('pre', {}, u.command), acts(button('Install in Terminal', () => post('/api/update/file'), true), button('Show the file', () => post('/api/update/file', { show: true })), button('Not now', does(['cancel'])))];
      if (u.state === 'ready' && !mac.here) return [fine('It is here and checked. Open this page in the BotMates app itself to finish the update.')];
      if (u.state === 'ready') return [fine(u.busy ? 'It is here and checked. Agents are still working, so BotMates restarts only when they are done.' : tr('It is here and checked. BotMates closes and opens again by itself.') + (u.kind === 'mac' ? ` ${tr('macOS may ask again for the microphone or the screen, because this app is not signed with a paid certificate yet.')}` : '')), acts(button(u.busy ? 'Restart when they are done' : 'Restart to finish', does(['restart', { wait: !!u.busy }]), true), button('Not now', does(['cancel'])))];
      if (u.state === 'waiting') return [fine('BotMates restarts by itself as soon as no agent is working.'), acts(button('Do not restart yet', does(['cancel'])))];
      if (['starting', 'leaving'].includes(u.state)) return [fine('BotMates closes now and opens again by itself.')];
      if (u.cannot) return [fine(u.cannot), acts(page('Open the download page'))];
      return [fine(u.size), acts(button('Update now', does(['get']), true))];
    }
    function draw(next) {
      if (next) { u = next; facts(); } const n = u.newest; u.size = n?.size ? `The download is ${MB(n.size)} MB. Your projects, chats and settings stay as they are.` : 'Your projects, chats and settings stay as they are.';
      const key = JSON.stringify([n?.version, u.state, u.problem, u.busy, u.cannot, u.failed]);
      if (key !== drawn) {
        drawn = key; card.hidden = !n; const failed = u.failed && u.state === 'idle' && `The update to ${u.failed.version} did not finish, so BotMates stayed on ${u.version}. Your work was not touched. You can try again, or use the download page.`;
        if (n) card.replaceChildren(el('h3', {}, `BotMates ${n.version}`), ...[failed, u.problem].filter(Boolean).map(t => el('p', { className: 'err', role: 'alert' }, t)), ...now(), n.notes ? el('details', { open: u.state === 'idle' }, el('summary', {}, 'What is new'), written(el, rich, n.notes)) : '');
        check.hidden = u.state !== 'idle';
      }
      if (u.state === 'getting' && bar) { const part = u.all ? u.have / u.all : 0; bar.style.transform = `scaleX(${part})`; bar.parentNode.setAttribute('aria-valuenow', Math.round(part * 100)); words.textContent = tr(u.all ? `${MB(u.have)} of ${MB(u.all)} MB` : 'Starting\u2026'); }
    }
    const news = e => { if (b.isConnected) draw(e.detail); else removeEventListener('botmates-update', news); };
    b.replaceChildren(el('div', { className: 'setbox' }, row(`BotMates ${v.version}`, about, check),
      row('Look for updates once a day', 'BotMates asks GitHub for the newest version and sends nothing about you or your work. Like every website, GitHub sees your internet address. Nothing is installed without you.', on)), said, more, card);
    facts(); draw(); addEventListener('botmates-update', news);
  };
}

/* The quiet note below Settings, and the message after an update. */
export function updateNote({ el, api, post, dialog, toast, go, mac, rich, keep }) {
  const words = el('span', { className: 'name' }), note = el('button', { type: 'button', id: 'updnote', hidden: true, onclick: () => open() }, el('i'), words), open = () => { dispatchEvent(new CustomEvent('botmates-settings', { detail: 'updates' })); return go.page('settings'); };
  function on(u) {
    note.hidden = !u.newest; words.textContent = tr({ getting: tr('Getting the update') + (u.all ? `, ${Math.floor(u.have / u.all * 100)}%` : ''), checking: 'Checking the update', ready: u.kind === 'deb' ? 'Update ready to install' : 'Restart to finish the update', waiting: 'Restarts when agents are done', starting: 'Restarting', leaving: 'Restarting' }[u.state] || 'Update ready to get'); note.title = u.newest ? `BotMates ${u.newest.version}` : '';
    dispatchEvent(new CustomEvent('botmates-update', { detail: u })); if (u.state === 'leaving') { keep(); mac.tell({ leave: true }); }
  }
  async function load() {
    const u = await api('GET', '/api/update').catch(() => null); if (!u) return; on(u);
    if (u.news) { if (u.news.notes && !document.querySelector('dialog[open]')) dialog(`What is new in BotMates ${u.news.version}`, '', [written(el, rich, u.news.notes)], 'Done', async () => {}, true); else toast(`BotMates is now on version ${u.news.version}.`); }
    if (u.failed && !u.failed.told) toast(`The update to ${u.failed.version} did not finish. BotMates stayed on ${u.version}.`, { words: 'Look', go: open });
    if (u.news || (u.failed && !u.failed.told)) post('/api/update/seen').catch(() => {});
  }
  return { note, on, load };
}
