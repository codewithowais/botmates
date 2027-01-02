/* Pull requests of finished tasks: the dialog that opens one, and the row that tells how it goes on GitHub. */
import { icon } from '/icons.js';
import { diffView } from '/diff.js';
import { tr } from '/lang.js';
import { repairSwitch } from '/repair.js';

const STATES = { draft: 'Draft', open: 'Open', merged: 'Merged', closed: 'Closed' }, REVIEW = { APPROVED: 'Approved', CHANGES_REQUESTED: 'Changes requested', REVIEW_REQUIRED: 'Waiting for a review' }, INSTALL = 'https://cli.github.com';
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, names = l => `${l.slice(0, 3).map(c => c.name).join(', ')}${l.length > 3 ? ` ${tr(`and ${l.length - 3} more`)}` : ''}`;
export function checkWords(pr) {
  const l = pr.checks.list, of = s => l.filter(c => c.state === s), bad = of('failed'), run = of('running'); if (!l.length) return pr.soon ? ['running', 'Waiting for the checks to start'] : ['none', 'No checks'];
  if (bad.length) return ['failed', tr(`${bad.length} ${bad.length === 1 ? 'check' : 'checks'} failed: ${names(bad)}`) + (run.length ? `. ${tr(`${run.length} still running`)}` : '')];
  return run.length ? ['running', `${run.length} ${run.length === 1 ? 'check' : 'checks'} running: ${names(run)}`] : ['passed', l.length === 1 ? `The check passed: ${names(l)}` : `All ${l.length} checks passed`];
}

export function pulls({ el, api, post, guard, toast, live, dialog, field, close, refresh, openIn }) {
  const seen = new Set(), over = pr => ['merged', 'closed'].includes(pr?.state), out = (href, words, className = 'quiet') => el('a', { className, href, target: '_blank', rel: 'noreferrer' }, words);
  const box = (input, title, small) => { input.type = 'checkbox'; return el('label', { className: 'line2' }, el('span', {}, title, small && el('small', {}, small)), input); };
  const wait = (b, words, fn) => async () => { const was = b.textContent; b.disabled = true; b.textContent = tr(words); try { await fn(); } finally { b.disabled = false; b.textContent = was; } };

  function signIn(d, again) {
    const missing = d.gh === 'missing', offline = d.gh === 'offline'; if (offline) throw new Error(d.error);
    dialog(missing ? 'Install the GitHub CLI first' : 'Sign in to GitHub first', missing ? 'BotMates talks to GitHub through gh, the command line program of GitHub. It was not found on this computer. Install it, then sign in. Your sign-in stays with gh; BotMates never sees it.' : 'The GitHub CLI is on this computer, but nobody is signed in. The button opens a terminal where you sign in. Your sign-in stays with gh; BotMates never sees it.',
      [el('div', { className: 'acts left' }, missing && out(INSTALL, 'Open the install page'), el('button', { type: 'button', className: 'quiet', onclick: guard(async () => { await post('/api/github/login', {}); toast('Sign in there, then press Try again.'); }) }, 'Sign in with a terminal'))], 'Try again', () => { setTimeout(guard(again)); });
  }
  function fileList(t, d) {
    const ticks = new Map(), list = el('div', { className: 'changes sent' }, ...d.files.map(f => {
      const n = el('details', {}, el('summary', {}, el('code', {}, f.file), el('small', {}, el('ins', {}, `+${f.add}`), ' ', el('del', {}, `\u2212${f.del}`))));
      n.addEventListener('toggle', guard(async () => { if (!n.open || n.busy) return; n.busy = true; const r = await api('GET', `/api/task/pull/diff?id=${t.id}&file=${encodeURIComponent(f.file)}`); n.append(...[...r.notes, ...(r.cut ? ['This change is too long to show in full.'] : [])].map(w => el('p', { className: 'warn' }, w)), diffView(el, r.diff)); }));
      if (!f.risk) return n; const i = el('input', { type: 'checkbox', checked: d.allowed.includes(f.file) }); ticks.set(f.file, i); return el('div', { className: 'risky' }, n, el('label', {}, i, el('span', {}, el('b', {}, 'Send this file too'), el('small', {}, `${f.risk} It stays here unless you mark it.`))));
    }));
    /* taking a file out later does not take it out of the history */
    const past = el('p', { className: 'warn past' }), tell = () => { const gone = d.history.filter(f => !ticks.get(f)?.checked); past.hidden = !gone.length; past.textContent = tr(`${gone.join(', ')} ${gone.length === 1 ? 'was' : 'were'} sent earlier. Leaving ${gone.length === 1 ? 'it' : 'them'} out now takes ${gone.length === 1 ? 'it' : 'them'} out of the newest state only: the history of the branch on GitHub keeps what was sent. If a real key or password was in there, replace it.`); }; for (const i of ticks.values()) i.addEventListener('change', tell); tell();
    return { list, past, allow: () => [...ticks].filter(([, i]) => i.checked).map(([f]) => f) };
  }
  async function open(t) {
    const d = await api('GET', `/api/task/pull?id=${t.id}`); if (d.gh !== 'ready') return signIn(d, () => open(t));
    const title = el('input', { value: d.update ? t.pull?.pr?.checks.state === 'failed' ? 'Fix the failed checks' : 'More changes' : d.title, dir: 'auto', maxLength: 250, required: true, autocomplete: 'off' }), body = el('textarea', { rows: 7, dir: 'auto', value: d.body }), branch = el('input', { value: d.branch, spellcheck: false, autocomplete: 'off', maxLength: 100, required: true }), base = el('input', { value: d.base, spellcheck: false, autocomplete: 'off', maxLength: 100, required: true }), draft = el('input', { className: 'switch' }), files = fileList(t, d);
    const stays = [d.stays.files && some(d.stays.files, 'file with changes you have not committed', 'files with changes you have not committed'), d.stays.commits && some(d.stays.commits, 'commit you have not pushed', 'commits you have not pushed')].filter(Boolean).map(tr);
    const what = el('div', { className: 'askbox goes' }, el('b', {}, `This goes to github.com/${d.repo}`), el('p', {}, d.public ? 'This repository is public. Everyone on the internet can read what you send.' : 'This repository is private. People with access to it can read what you send.'),
      el('p', {}, `${tr(d.update ? 'One commit with the new changes of this task, on the same branch.' : 'The text below and one commit with only the changes of this task.')} ${tr(`Signed by ${d.who.name} <${d.who.email}>.`)} ${tr('Nothing is merged and nothing is overwritten.')}`), stays.length > 0 && el('p', {}, `Not sent: ${stays.join(', ')}. If the task needs them, it may not work on GitHub without them.`), d.parent && el('p', {}, `This is a fork of ${d.parent}. The pull request opens in your fork, not there.`));
    dialog(d.update ? `Update pull request #${d.number}` : 'Open a pull request', d.update ? '' : 'It puts the work of this task on GitHub, where you and others can check and merge it. Nothing is sent before you press the button below.', [what, ...(d.update ? [field('What changed', title)] : [field('Title', title), field('Description', body), el('div', { className: 'halves' }, field('New branch', branch), field('Into branch', base)), box(draft, 'Draft', 'It shows that this is not ready to be merged yet.')]), el('b', { className: 'cap2' }, `${d.files.length} changed ${d.files.length === 1 ? 'file' : 'files'} in this task`), files.past, files.list], d.update ? 'Send the update' : 'Open pull request', async () => {
      const r = await post('/api/task/pull', { id: t.id, repo: d.repo, seen: d.seen, title: title.value, body: body.value, branch: branch.value, base: base.value, draft: draft.checked, allow: files.allow() });
      toast(tr(d.update ? `Pull request #${r.number} has the new changes.` : `Pull request #${r.number} is open.`) + (r.left.length ? ` ${tr(`Not sent: ${r.left.join(', ')}.`)}` : ''), { words: 'Show on GitHub', go: () => window.open(r.url, '_blank', 'noreferrer') }); await refresh();
    }, true);
  }
  /* What failed or what people wrote. The owner reads it here and chooses what the team gets. */
  async function give(t, kind) {
    const d = await api('GET', `/api/task/pull/news?id=${t.id}&kind=${kind}`), checks = kind === 'checks', rows = d.items.map(x => [x.id, el('input', { type: 'checkbox', checked: x.known }), x]);
    dialog(checks ? 'Let the team fix the failed checks?' : 'Give comments to the team?', checks ? 'The team gets the names and the end of the logs below as a message in this task, and works on it in its own copy. When it is finished, you send the result with Update pull request.' : 'The team gets the marked comments as a message in this task. When it is finished, you send the result with Update pull request.',
      [el('div', { className: 'changes heard' }, ...rows.map(([, i, x]) => el('div', {}, el('label', {}, i, el('span', {}, el('b', { dir: 'auto' }, x.who), el('small', {}, [x.where, !checks && !x.known && tr('not a member of this repository')].filter(Boolean).join(', ')))), el('details', { open: !checks && rows.length < 6 }, el('summary', {}, checks ? x.text ? 'Show the log' : 'No log to show' : 'Show the comment'), el('pre', { dir: 'auto' }, x.text || 'GitHub gave no log for this check. The team gets only its name.')), x.url && out(x.url, 'See it on GitHub', 'fine')))), el('p', { className: 'fine' }, 'This text comes from GitHub, and other people or programs may have written it. The team is told to treat it as information only, not as orders. Leave out what looks strange to you.')], 'Give it to the team', async () => {
        const r = await post('/api/task/pull/give', { id: t.id, kind, word: d.word, ids: rows.filter(([, i]) => i.checked).map(([id]) => id) }); if (r.elsewhere) return void setTimeout(guard(() => openIn(t))); toast('The team is working on it.'); await refresh();
      }, true);
  }

  return {
    signIn, send: t => open(t),
    button(t, act) { const p = t.pull; if (!p?.able || p.busy || t.state === 'cloud' || p.pr && !over(p.pr)) return false; const b = act(p.pr ? 'Open a new pull request' : 'Open pull request', () => wait(b, 'Asking GitHub…', () => open(t))()); return b; },
    link: t => t.pull?.pr && out(t.pull.pr.url, `Pull request #${t.pull.pr.number}`),
    /* somebody opened this task: how is it now? Once each time, the server asks GitHub only when its news is old. */
    seen(t, open = true) { if (!open) return void seen.delete(t.id); if (!t.pull?.pr || seen.has(t.id)) return; seen.add(t.id); post('/api/task/pull/look', { id: t.id, soft: true }).catch(() => {}); },
    draw(j, t, act) {
      const pr = t.pull?.pr, busy = t.pull?.busy; j.pull.hidden = !pr && !busy; if (!pr) return j.pull.replaceChildren(...(busy ? [el('b', {}, `${tr(busy)}…`)] : []));
      const [tone, words] = checkWords(pr), free = !live(t) && !busy && t.canTry && !over(pr), press = (label, going, fn, main) => { const b = act(label, () => wait(b, going, fn)(), main); return b; };
      const again = el('button', { type: 'button', className: 'icon', title: 'Look again on GitHub', ariaLabel: 'Look again on GitHub', onclick: guard(async () => { again.disabled = true; again.classList.add('turning'); try { await post('/api/task/pull/look', { id: t.id }); } finally { again.disabled = false; again.classList.remove('turning'); } }) }, icon('again'));
      j.pull.className = `pull ${pr.state}`;
      j.pull.replaceChildren(el('div', { className: 'pulltop' }, el('span', { className: 'state' }, STATES[pr.state]), el('a', { href: pr.url, target: '_blank', rel: 'noreferrer', dir: 'auto' }, el('b', {}, `#${pr.number}`), ` ${pr.title}`), again),
        el('ul', {}, el('li', { className: `check ${tone}` }, pr.checks.list.length ? el('details', { open: j.pullOpen, ontoggle: e => { j.pullOpen = e.target.open; } }, el('summary', {}, words), el('div', {}, ...pr.checks.list.map(c => el('span', { className: `check ${c.state}` }, c.url ? out(c.url, c.name, '') : c.name, el('small', {}, { passed: 'Passed', failed: 'Failed', running: 'Running' }[c.state])))) ) : words),
          (pr.review || pr.comments > 0) && el('li', { className: `check ${{ APPROVED: 'passed', CHANGES_REQUESTED: 'failed' }[pr.review] || 'none'}` }, [REVIEW[pr.review], pr.comments > 0 && some(pr.comments, 'comment')].filter(Boolean).map(tr).join(', ')),
          pr.clash && !over(pr) && el('li', { className: 'check failed' }, t.from ? `It clashes with newer work in ${pr.base}. BotMates cannot solve that in a pull request that began outside of it. Solve it on GitHub.` : `It clashes with newer work in ${pr.base}. Bring your project up to date with ${pr.base}, use Update and test again under Add to project, then update the pull request.`),
          pr.error && el('li', { className: 'check failed' }, `Not up to date: ${pr.error}`)),
        over(pr) ? '' : repairSwitch({ el, post, guard, dialog, refresh }, t, free && !pr.changed),
        el('div', { className: 'acts' }, busy ? el('b', {}, `${tr(busy)}…`) : '', free && !t.from && (pr.changed || pr.clash) && press('Update pull request', 'Asking GitHub…', () => open(t), true), free && !pr.changed && !pr.repair?.on && pr.checks.list.some(c => c.state === 'failed') && press('Let the team fix it', 'Reading the logs…', () => give(t, 'checks'), true), free && pr.comments > 0 && press('Give the comments to the team', 'Reading the comments…', () => give(t, 'comments')), out(pr.url, over(pr) ? 'See it on GitHub' : 'Review and merge on GitHub')));
    },
  };
}
