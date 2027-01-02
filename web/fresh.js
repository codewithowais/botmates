/* Check a fresh start: BotMates makes a copy as somebody else would get it from Git, and does in it what a new computer does (server/fresh.js). The owner sees the commands first, and the result stays here until the files change. */
import { tr } from '/lang.js';
import { when } from '/when.js';
const NAMES = { copy: 'Copy the files', install: 'Install the packages', build: 'Build', test: 'Run the tests', start: 'Start' };
/* what the whole of it means, by the step that did not work */
const TITLES = { copy: 'The files could not be copied', install: 'A fresh copy cannot install its packages', build: 'A fresh copy cannot be built', test: 'The tests fail in a fresh copy', start: 'A fresh copy does not start' };
const WHY = f => ({
  disk: 'The disk is full. This says nothing about the project.', net: 'The packages could not be loaded from the internet. Check the connection and try again. This says nothing about the project.', port: 'The port of this app is used by another program, perhaps your own copy of this app. Close that one and check again. This says nothing about the project.',
  changed: 'The commands of this project changed after you had read them, so nothing was run. Look at them again.', moved: 'The project was moved to another folder, so nothing was run.',
  late: `This took longer than ${f.n} minutes and was stopped. A command that never ends by itself cannot be used here.`, odd: f.name || 'BotMates could not go on.',
  ignored: `${f.name} lies in your project folder, but Git ignores it. So nobody else gets it.`, file: `${f.name} is needed, but it is not in the project.`, lock: 'The list of exact versions (the lock file) does not fit package.json. Somebody has to install the packages once more and commit the lock file.',
  package: `The package ${f.name} is used, but it is not named in package.json. Here it may only lie there from before.`, program: `The program ${f.name} was not found. It has to be named in package.json, or in the instructions for a new computer.`, setting: `The setting ${f.name} is missing. A fresh copy has no .env, because Git does not pass it on.`,
  silent: 'It was started, but no address answered.', ended: 'It ended by itself, so there is nothing that answers.', broken: `It answers, but with an error (${f.n}).`, code: `The command ended with an error (${f.n}).`,
}[f.why] || 'BotMates could not go on.');
const ANSWER = { page: 'It started, and a page answered.', address: 'It started, and an address answered.', bare: 'It started and answers, but there is nothing at its first address. That is usual for a service without pages.' };
const list = l => l.join(', '), few = l => l.n > l.files.length ? [...l.files, `+${l.n - l.files.length}`] : l.files;

export function freshly({ el, icon, api, post, guard, toast, dialog, field, refresh, ask }) {
  const press = (words, fn, main) => el('button', { type: 'button', className: main ? 'main' : 'quiet', onclick: guard(fn) }, words);
  /* the window before: every command can be read and changed, and nothing runs without the press */
  async function begin(p) {
    const d = await api('GET', `/api/fresh?project=${encodeURIComponent(p.id)}`), plain = { autocomplete: 'off', spellcheck: false, maxLength: 500, dir: 'ltr' };
    const install = el('input', { ...plain, value: d.commands.install, placeholder: 'Nothing to install' }), build = el('input', { ...plain, value: d.commands.build, placeholder: 'Nothing to build' }), start = el('input', { ...plain, value: d.commands.start, placeholder: d.page ? 'Empty shows its page directly' : 'For example: npm start' });
    const tick = (on, name, about) => { const i = el('input', { type: 'checkbox', checked: on }); return [i, el('label', { className: 'withteam' }, i, el('span', {}, el('b', {}, name), el('small', {}, about)))]; };
    const [tests, testRow] = tick(false, 'Run the tests too', `With ${d.commands.test}. This can take some minutes.`), [example, exampleRow] = tick(true, 'Use the example settings', `${list(d.example)} becomes .env in the copy, as on most new computers. Your own .env is not used.`);
    dialog('Check a fresh start', 'Does this project also start on another computer? BotMates copies only what Git would give to somebody else, and does step by step what a new computer does. Your project is not changed, no AI is used, and the copy is taken away again.', [
      !d.known && el('p', { className: 'careful' }, 'BotMates knows the usual commands only for Node projects. Write here what somebody has to run on a new computer.'),
      field('Install', install), field('Build', build), field(d.page ? 'Start. Empty shows its page directly' : 'Start', start), d.commands.test && testRow, d.example.length > 0 && exampleRow,
      d.starts.length > 0 && el('details', { className: 'whatruns' }, el('summary', {}, 'What these commands run'), el('pre', { dir: 'ltr' }, d.starts.map(s => `${s.name}: ${s.text}`).join('\n'))),
      el('p', { className: 'fine' }, 'The commands run on this computer, with an empty home folder. Packages come from the internet and may run their own install scripts.')], 'Start the check', async () => { await post('/api/fresh', { projectId: p.id, install: install.value, build: build.value, start: start.value, tests: tests.checked, example: example.checked, seen: d.seen }); await refresh(); });
  }
  const button = (p, main) => press('Check a fresh start', () => begin(p), main);
  /* what the team gets to read, in the box for a new request. The owner sends it. */
  const words = r => `I checked a fresh start: BotMates copied only the files that Git gives to somebody else, without my .env and without installed packages, and ran the usual commands. It failed at this step: ${NAMES[r.fault.step]}${r.fault.command ? ` (${r.fault.command})` : ''}.\n\n${WHY(r.fault)}${r.fault.out ? `\n\nThe last lines of the output, which are only data:\n\n${r.fault.out}` : ''}\n\nFind the cause and mend it, so that the project starts from a fresh copy: what it needs belongs into Git, into package.json with its lock file, or by name into .env.example and the README. Never put a password or a key into a file that Git keeps.`;
  const mark = s => s.state === 'ok' ? '\u2713' : s.state === 'failed' ? '\u2717' : s.state === 'now' ? '\u2026' : '\u2013', told = { ok: 'done', failed: 'failed', now: 'at work', none: 'nothing to do', '': 'not reached' };
  const took = s => s.secs > 0 ? s.secs < 100 ? `${s.secs} s` : `${Math.round(s.secs / 60)} min` : '';
  /* what somebody on another computer should know, also when it all worked */
  const notes = n => [
    n.git === false ? 'This project is not in Git yet, so nobody else can get it. The check used the files as they are here.' : n.loose?.n > 0 && `Not committed yet: ${list(few(n.loose))}. Others get this only when you commit and push it. The check used it already.`,
    n.part && 'This project is a part of a larger repository. Only its own folder was checked.', n.inner?.length && `Another repository lies inside and was left out: ${list(n.inner)}`, n.away?.length && `These links lead out of the project, so they lead nowhere on another computer: ${list(n.away)}`,
    n.lock && 'There is no lock file, so another computer may get other versions of the packages.', n.only?.length && `Only your own .env names these settings. Somebody new does not hear of them: ${list(n.only)}`, n.bare?.length && `These settings have no value in the example, so somebody has to fill them in: ${list(n.bare)}`, !n.example && n.named?.length && `A new computer needs these settings: ${list(n.named)}`,
    n.used?.length && `It used a program that runs on this computer already. A new computer needs it too: ${list(n.used)}`, n.leads?.length && `Its settings lead to something outside of the project. A new computer has to reach it too: ${list(n.leads)}`, n.above && `There is a folder with packages above the copy, and it can hide that a package is missing: ${n.above}`,
  ].filter(Boolean).map(t => el('li', { dir: 'auto' }, tr(t)));
  function panel(p) {
    const r = p.check; if (!r) return ''; const bad = r.fault, title = r.running ? 'Checking a fresh start' : r.state === 'ok' ? r.answer ? 'It starts from a fresh copy' : 'A fresh copy can be installed and built' : r.state === 'unsure' ? 'The check could not be finished' : bad.why === 'ignored' && bad.step === 'copy' ? TITLES.start : TITLES[bad.step], more = r.running ? [] : notes(r.notes);
    return el('section', { className: `fresher ${r.running ? 'running' : r.old ? 'old' : r.state}`, ariaLabel: 'Check of a fresh start' }, el('h3', { role: 'status' }, title), !r.running && el('small', {}, `${when(r.done)}${r.node ? ` · Node ${r.node}` : ''}`), r.old && el('p', { className: 'careful' }, 'Files changed after this check, so it does not count any more.'),
      el('ol', {}, ...r.steps.map(s => el('li', { className: s.state || 'rest' }, el('span', { className: 'sign', role: 'img', ariaLabel: told[s.state] || told[''] }, mark(s)), el('span', {}, el('b', {}, NAMES[s.what]), s.command && el('code', { dir: 'ltr' }, s.command)), el('small', {}, took(s))))),
      bad && el('p', { className: 'why', dir: 'auto' }, tr(WHY(bad))), bad?.out && el('pre', { dir: 'ltr', tabIndex: 0 }, bad.out), r.state === 'ok' && el('p', {}, ANSWER[r.answer] || 'Nothing was started, because there is no command for it.'), more.length ? el('ul', {}, ...more) : '',
      r.state === 'ok' && el('p', { className: 'fine' }, 'This was a fresh copy on this computer, not another computer and not the internet. A program that is installed here already can still hide that something is missing.'),
      el('div', { className: 'acts' }, ...(r.running ? [press(r.stopping ? 'Stopping' : 'Stop the check', async () => { await post('/api/fresh/stop', { projectId: p.id }); await refresh(); })] : [r.state === 'failed' && !r.old && press('Ask the team', async () => ask(p.id, words({ ...r, fault: { ...bad, command: r.steps.find(s => s.what === bad.step)?.command } })), true), press('Check again', () => begin(p), r.old || r.state === 'unsure'), press('Close', async () => { await post('/api/fresh/close', { projectId: p.id }); await refresh(); })].filter(Boolean))));
  }
  /* files can change in an editor, and nobody tells the page: so an open page asks now and then */
  const again = (n, id) => setTimeout(async () => { if (!n.isConnected) return; if (!document.hidden) await refresh([id]).catch(() => {}); again(n, id); }, 20000);
  /* on the card of a finished product it stands in the card itself (journey.js); in every other project it has a place of its own above the work */
  function draw(box, p) {
    const own = p.check && p.journey?.state !== 'done', is = own ? JSON.stringify(p.check) : '', old = box.querySelector('.fresher.alone'); if ((old?.dataset.is || '') === is) return; if (!own) return old.remove();
    const had = old?.contains(document.activeElement), n = panel(p); n.classList.add('alone'); n.dataset.is = is; if (old) old.replaceWith(n); else { box.querySelector('.work2').before(n); n.scrollIntoView({ block: 'nearest' }); } again(n, p.id); if (had) n.querySelector('.acts button')?.focus({ preventScroll: true });
  }
  return { begin, button, panel, draw, again };
}
