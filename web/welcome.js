/* The first page of somebody new: three steps, each with one button. */
import { LANGUAGES, wasAsked, setLanguage } from '/lang.js';
export function welcome({ el, api, post, guard, seal, icon, addProject, page, assistant, restart }) {
  const act = (text, go, quiet) => el('button', { type: 'button', className: quiet ? 'quiet' : 'main', onclick: guard(go) }, text), step = (sign, title, about, ...acts) => el('li', {}, el('span', { className: 'sign1' }, icon(sign)), el('div', {}, el('b', {}, title), el('p', {}, about)), el('div', { className: 'do1' }, ...acts));
  const first = el('li'), box = el('div', { className: 'welcome' }, el('div', { className: 'trio big' }, ...['designer', null, 'qa'].map(seal)), el('h2', {}, 'Meet your team'), el('p', { className: 'lead' }, 'Say what you need. The agents plan it, build it, test it and show you the proof. Nothing reaches your project before you say yes.'),
    el('ol', {}, first, step('folder', 'Choose a project', 'A folder with your code, or an empty one. Agents work on a copy.', act('Add project', addProject)), step('wand', 'Or play first', 'Open a finished app and change it by chatting, or ask your assistant something.', act('App Studio', () => page('studio'), true), act('Ask the assistant', assistant, true))));
  /* the language is offered once, in that language */
  if (!wasAsked() && LANGUAGES.length) { const ask = el('div', { className: 'tongue' }, ...LANGUAGES.map(([code, name, offer]) => el('span', { lang: code }, `${offer} `, el('button', { type: 'button', className: 'quiet', onclick: () => { setLanguage(code); restart(); } }, name))), el('button', { type: 'button', className: 'quiet', onclick: () => { setLanguage(''); ask.remove(); } }, 'Stay with English')); box.prepend(ask); }
  let timer = 0, tries = 0; const say = (done, title, about, ...acts) => { const n = step(done ? 'check' : 'key', title, about, ...acts); first.className = done ? 'done' : ''; first.replaceChildren(...n.childNodes); };
  const look = guard(async () => {
    clearTimeout(timer); const c = await api('GET', '/api/claude'); if (c.signed) return say(true, 'Claude is ready', 'BotMates works with the Claude account on this computer.');
    if (!c.there) return say(false, 'Install Claude Code', 'The agents are Claude Code. Install it, then come back. You can also use another model.', el('a', { className: 'main', href: 'https://code.claude.com/docs/en/setup', target: '_blank', rel: 'noreferrer' }, 'How to install'), act('Check again', look, true), act('Other models', () => page('models'), true));
    say(false, 'Sign in to Claude', 'A terminal opens and your browser asks for your Claude account. BotMates never sees your password.', act('Sign in', async () => { await post('/api/claude/login', {}); tries = 60; again(); }), act('Other models', () => page('models'), true));
  }), again = () => { clearTimeout(timer); if (tries-- > 0 && box.isConnected) timer = setTimeout(async () => { await look(); if (!first.classList.contains('done')) again(); }, 4000); };
  say(false, 'Looking for Claude Code', 'One moment.'); look(); return box;
}
