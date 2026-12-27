/* Saving everything the owner made in one file, and putting it back. */
import { DEFAULTS, ACCENTS, FONTS, SIZES, SCENES, pref, setPref } from '/prefs.js';
import { inApp, onMac } from '/shell.js';
import { tr } from '/lang.js';

const NAMES = { projects: ['project', 'projects'], looks: ['look of an agent', 'looks of agents'], workflows: ['workflow', 'workflows'], schedules: ['schedule', 'schedules'], cards: ['dashboard card', 'dashboard cards'], settings: ['group of settings', 'groups of settings'], notes: ['note of your assistant', 'notes of your assistant'], lessons: ['lesson', 'lessons'], apps: ['App Studio app', 'App Studio apps'] };
const say = (k, n) => `${n} ${NAMES[k][n === 1 ? 0 : 1]}`;
/* A value from a file is only used when this page could have chosen it. */
const onOff = ['on', 'off'], CHOICES = { theme: ['', 'light', 'dark'], accent: Object.keys(ACCENTS), bubbles: ['soft', 'solid'], size: Object.keys(SIZES), font: Object.keys(FONTS), backdrop: Object.keys(SCENES).filter(s => s !== 'own'), motion: ['', 'calm'], sound: onOff, send: ['enter', 'cmd'], steps: onOff, start: ['', 'all', 'dashboard', 'studio'], lang: null, speak: onOff, voice: null, rate: ['0.8', '1', '1.25', '1.6'], 'note-ask': onOff, 'note-done': onOff, 'note-stop': onOff, 'note-chat': onOff, 'note-remind': onOff, dock: onOff, island: onOff, 'dock-edge': ['left', 'right'], 'dock-idle': onOff, 'dock-top': onOff };
export const pagePrefs = () => Object.fromEntries(Object.keys(DEFAULTS).filter(k => CHOICES[k]?.includes(pref(k))).map(k => [k, pref(k)]));
export function usePrefs(page) { for (const [k, v] of Object.entries(page || {})) if (Object.hasOwn(CHOICES, k) && CHOICES[k]?.includes(v)) setPref(k, v); }

export function backupSettings({ el, api, post, guard, toast, dialog, row, box, button, refresh, label }) {
  return async function fill(b) {
    const last = await api('GET', '/api/backup/last'), file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: guard(async () => { const f = file.files[0]; file.value = ''; if (f) await open(f); }) });
    const save = () => dialog('Save a backup', 'You get one file with your projects list, looks, workflows, schedules, dashboard cards, settings, the notes of your assistant, the lessons of your agents and your App Studio apps.', [
      el('div', { className: 'askbox' }, el('b', {}, 'It holds private text'), el('p', {}, 'Anyone who has the file can read what you wrote. Keep it where only you can open it.')),
      el('p', { className: 'fine' }, 'Not in the file: API keys, sign-ins, chats, tasks, your own background picture, older versions of apps, and the files of your projects.')], 'Save the file', async () => {
      const mine = inApp && onMac && !window.botmatesShell, r = await post('/api/backup', { page: pagePrefs(), keep: mine }), left = r.left.length ? ` ${tr(`Too large and left out: ${r.left.join(', ')}.`)}` : '';
      if (mine) return toast(tr(`Saved as ${r.path}.`) + left);
      const url = URL.createObjectURL(new Blob([JSON.stringify(r.file)], { type: 'application/json' })), a = el('a', { href: url, download: `BotMates backup ${new Date().toLocaleDateString('sv')}.json` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); toast(tr('The backup is saved.') + left);
    });
    async function open(f) {
      if (f.size > 60e6) throw new Error('This file is too large for a backup.'); const text = await f.text(), d = await post('/api/backup/look', { text }), kinds = Object.keys(NAMES).filter(k => k !== 'lessons' && d.counts[k]), lost = Object.values(d.skipped).reduce((a, n) => a + n, 0);
      if (!kinds.length && !d.lessons.length) throw new Error('This backup is empty.'); /* a lesson is read by agents, so each one stands here in full and has its own switch */
      const read = d.lessons.map(l => [l.id, el('input', { type: 'checkbox', checked: !l.rights })]), boxes = kinds.map(k => [k, el('input', { type: 'checkbox', checked: true })]), about = { projects: 'Only the list. The folders themselves are not in a backup', schedules: 'Switched off until you switch them on', workflows: 'With the permission "Ask me first"', settings: 'Also how this page looks', notes: 'Your assistant reads these. New lines are added to its memory', looks: '', cards: '', apps: 'An app that is here already is replaced. The one from now goes to its older versions' };
      dialog('What is in this backup', [d.at && `Made on ${new Date(d.at).toLocaleString([], { dateStyle: 'long', timeStyle: 'short' })}`, d.version && `with BotMates ${d.version}`].filter(Boolean).map(tr).join(' ') || 'It does not say when it was made.', [
        boxes.length && el('div', { className: 'tidy inside' }, ...boxes.map(([k, i]) => el('label', {}, i, el('span', { className: 'grow' }, el('b', {}, say(k, d.counts[k])), about[k] && el('small', {}, about[k]))))),
        ...(d.lessons.length ? [el('h3', { className: 'readme' }, say('lessons', d.lessons.length)), el('p', { className: 'fine' }, 'Your agents get these before they start. Read them, and switch off what you do not want. A lesson never allows them anything.'),
          el('div', { className: 'lessons' }, ...d.lessons.map((l, i) => el('label', { className: 'lesson line2' }, read[i][1], el('span', {}, el('span', { dir: 'auto' }, l.text), l.rights && el('small', { className: 'odd' }, 'This sounds like a permission, so it is switched off. It would only be a reminder.'), el('small', {}, el('span', {}, l.names.map(label).join(', ')), el('span', { ...(l.project ? { dir: 'auto' } : {}) }, l.all ? 'In all projects' : l.project || 'Its project is not here'))))))] : []),
        ...(d.missing.length ? [el('div', { className: 'askbox' }, el('b', {}, `${d.missing.length} ${d.missing.length === 1 ? 'folder is' : 'folders are'} not on this computer`), el('p', {}, 'They are added and marked. Open such a project to choose where its folder is now.'), el('ul', { className: 'backlist' }, ...d.missing.slice(0, 50).map(m => el('li', {}, el('span', {}, m.name), el('code', { dir: 'ltr' }, m.path)))))] : []),
        ...(lost ? [el('p', { className: 'warn' }, `${lost} ${lost === 1 ? 'entry' : 'entries'} could not be read safely and will be left out.`)] : []),
        el('p', { className: 'fine' }, 'Nothing that is here now is deleted. The same thing in both places gets the version from the backup. You can undo it afterwards.')].filter(Boolean), 'Restore', async () => {
        const parts = boxes.filter(([, i]) => i.checked).map(([k]) => k), taught = read.filter(([, i]) => i.checked).map(([id]) => id); if (taught.length) parts.push('lessons'); if (!parts.length) throw new Error('Choose at least one part.');
        const r = await post('/api/backup/restore', { text, parts, lessons: taught }); usePrefs(r.page); const left = Object.entries(r.left).map(([k, n]) => tr(say(k, n))); toast(tr('Restored.') + (left.length ? ` ${tr(`Left out, because they do not fit here: ${left.join(', ')}.`)}` : '')); await refresh(); if (b.isConnected) await fill(b);
      }, true);
    }
    b.replaceChildren(box(row('Save a backup', 'One file with what you made in BotMates. Without keys and sign-ins.', button('Save a backup', save)), row('Restore', 'Shows what is inside first. You choose the parts.', el('span', {}, button('Choose a file', () => file.click()), file)),
      ...(last.at ? [row('Undo the last restore', `From ${new Date(last.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. What you made since then stays.`, button('Undo', () => dialog('Undo the last restore?', 'What came from the backup is taken out again, and what it replaced comes back.', [], 'Undo the restore', async () => { const r = await post('/api/backup/undo'); toast(r.kept.length ? `Undone. These projects stay, because they have chats: ${r.kept.join(', ')}.` : 'The restore was undone.'); await refresh(); if (b.isConnected) await fill(b); })))] : [])));
  };
}
