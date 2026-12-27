/* "Save a report": the owner sees the whole page first, chooses what goes in, and saves exactly that. */
import { inApp, onMac } from '/shell.js';
export function reports({ el, post, guard, toast, dialog }) {
  return async t => {
    let r = null, turn = 0; const make = o => post('/api/task/report', { id: t.id, ...o }), frame = el('iframe', { className: 'reportview', title: 'The report' }), left = el('div', { className: 'askbox', hidden: true }); frame.setAttribute('sandbox', '');
    const show = d => { r = d; frame.classList.remove('busy'); frame.srcdoc = d.html; left.hidden = !d.left.length; left.replaceChildren(el('b', {}, 'Left out on purpose'), el('p', {}, `${d.left.slice(0, 8).join(', ')}${d.left.length > 8 ? ` and ${d.left.length - 8} more` : ''}. This may hold keys or passwords, or it is too large.`)); };
    const parts = [['money', 'Tokens and cost'], ['lines', 'The changed lines'], ['pictures', 'Pictures'], ['lessons', 'Followed lessons']].map(([k, words]) => { const i = el('input', { type: 'checkbox', checked: true, onchange: guard(async () => { const mine = ++turn; r = null; frame.classList.add('busy'); const d = await make(Object.fromEntries(parts.map(([k, i]) => [k, i.checked]))); if (mine === turn) show(d); }) }); return [k, i, words]; }), first = await make({});
    dialog('Save a report', 'One page to send to somebody. This is exactly what they will see. Paths of this computer and keys BotMates recognises are taken out, but read it yourself before you send it.', [el('div', { className: 'reportparts' }, ...parts.map(([, i, words]) => el('label', {}, i, words))), left, frame], 'Save the report', async () => {
      if (!r) throw new Error('The report is being made. Wait a moment.'); if (inApp && onMac && !window.botmatesShell) { const { path } = await post('/api/task/report/keep', { word: r.word }); return toast(`Saved as ${path}.`); }
      const url = URL.createObjectURL(new Blob([r.html], { type: 'text/html' })), a = el('a', { href: url, download: r.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); toast('The report is saved.');
    }, true); show(first);
  };
}
