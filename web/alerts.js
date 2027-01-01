/* Settings, Notifications, "Tell me elsewhere": the places outside this computer, what is told there, and who can read it. */
import { icon } from '/icons.js';
import { tr, language } from '/lang.js';

const KINDS = {
  ntfy: ['Phone, with the ntfy app', 'Free, for iPhone and Android, without an account.'],
  slack: ['Slack', 'Into one channel, with a webhook of your Slack.'],
  discord: ['Discord', 'Into one channel, with a webhook of your Discord server.'],
  other: ['Another address', 'For your own program or another service. Each message is signed.'],
};
const ASKS = {
  ntfy: ['Server', 'https://ntfy.sh', 'Leave it as it is, or write the address of your own ntfy server. BotMates makes a topic that nobody can guess. Who knows the topic can read the messages, so keep it to yourself.'],
  slack: ['Address of the webhook', 'https://hooks.slack.com/services/…', 'In Slack, make an app with an incoming webhook for the channel, and copy its address. Everybody in the channel can read the messages.'],
  discord: ['Address of the webhook', 'https://discord.com/api/webhooks/…', 'In Discord, open the settings of the channel, then Integrations, Webhooks, and copy the address. Everybody in the channel can read the messages.'],
  other: ['Address', 'https://example.com/botmates', 'BotMates sends a small JSON message there with POST. Who runs this address can read the messages. An address in your own network may begin with http.'],
};
/* The topic or the secret of a new place is shown once. It stays here until "Done", also when another page is opened in between. */
let once = null;

export function alertSettings({ el, api, post, guard, toast, dialog, row, box, button, show }) {
  /* the list as it stands on the page now; nothing when another page is open */
  let list = null; const draw = r => list?.box.isConnected && (list.draw(r), true);
  const head = () => box(row('Tell me elsewhere', 'On your phone, in Slack, in Discord or at another address, when a team needs you or is done. It also comes when no page is open. BotMates must be running and this computer awake.', button('Add a place', add)));
  function add() {
    const field = el('input', { type: 'text', spellcheck: false, autocomplete: 'off', dir: 'ltr' }), name = el('span'), hint = el('p', { className: 'fine' }); let kind = 'ntfy';
    const choose = k => { kind = k; const [label, example, about] = ASKS[k]; name.textContent = tr(label); hint.textContent = tr(about); field.placeholder = example; field.value = k === 'ntfy' ? example : ''; };
    const kinds = el('div', { className: 'places', role: 'radiogroup', ariaLabel: 'Where' }, ...Object.entries(KINDS).map(([k, [title, about]]) => el('label', { className: 'withteam' }, el('input', { type: 'radio', name: 'place', value: k, checked: k === kind, onchange: () => choose(k) }), el('span', {}, el('b', {}, title), el('small', {}, about))))); choose(kind);
    dialog('Add a place', 'The service you choose carries the messages and can read them.', [kinds, el('label', {}, name, field), hint], 'Add', async () => { const r = await post('/api/alerts/add', { kind, address: field.value, language: language() }); once = r.once; if (!draw(r)) show(); });
  }
  const copy = (words, said) => button('Copy', async () => { await navigator.clipboard.writeText(words); toast(said); });
  const test = id => async e => { const b = e.currentTarget; b.disabled = true; try { const r = await post('/api/alerts/test', { id }); toast(r.why || 'The test was sent. It should be there in a moment.'); draw(r); } finally { b.disabled = false; } };
  /* what only this moment can show */
  const fresh = o => el('div', { className: 'once', role: 'status' }, ...(o.topic ? [el('b', {}, 'Now connect your phone'), el('ol', {}, el('li', {}, 'Install the app ntfy from the App Store, Google Play or F-Droid.'), el('li', {}, 'In the app, add a subscription and type this topic:'), ...(o.server !== 'https://ntfy.sh' ? [el('li', {}, 'Choose "Use another server" there and write:', el('code', { dir: 'ltr' }, o.server))] : [])), el('code', { dir: 'ltr', className: 'big' }, o.topic), el('p', { className: 'fine' }, 'Write it down or type it now: it is shown only this once. Who knows the topic can read the messages and send some to it.')]
    : o.secret ? [el('b', {}, 'The secret of this address'), el('code', { dir: 'ltr', className: 'big' }, o.secret), el('p', { className: 'fine' }, 'Copy it now: it is shown only this once. Your program can check with it that a message is from BotMates.'), el('p', { className: 'fine' }, 'The header X-BotMates-Signature holds "sha256=" and the HMAC-SHA-256 of the time in X-BotMates-Time, a dot, and the body.')] : [el('b', {}, 'The place was added'), el('p', { className: 'fine' }, 'Send a test to see that it works.')]),
    el('div', { className: 'two' }, (o.topic || o.secret) && copy(o.topic || o.secret, o.topic ? 'The topic was copied.' : 'The secret was copied.'), button('Send a test', test(o.id), true), button('Done', () => { once = null; draw(); })));
  const place = p => {
    const n = row(KINDS[p.kind][0], '', el('span', { className: 'pair' }, button('Send a test', test(p.id)), button('Remove', () => dialog('Remove this place?', 'BotMates sends nothing there any more. To use it again you add it anew.', [], 'Remove', async () => { const r = await post('/api/alerts/remove', { id: p.id }); if (once?.id === p.id) once = null; draw(r); toast('The place was removed.'); }))));
    n.classList.add('place'); const at = ms => new Date(ms).toLocaleString(language() || undefined, { dateStyle: 'medium', timeStyle: 'short' });
    n.querySelector('.grow').append(el('small', { dir: 'ltr', className: 'where' }, `${p.host} …${p.end}`), p.failing ? el('small', { className: 'fails' }, icon('flag'), el('span', {}, `${tr('The last message did not arrive.')} ${tr(p.failing.why)}`)) : el('small', {}, p.last ? `${tr('Last message')}: ${at(p.last)}` : 'Nothing was sent yet.')); return n;
  };
  async function fill(b) {
    let now = await api('GET', '/api/alerts'), is = '';
    const turn = (title, about, on, more) => row(title, about, el('input', { type: 'checkbox', className: 'switch', checked: on, onchange: guard(async e => { const want = e.target.checked; try { now = await post('/api/alerts', { ...more, ...(more.what ? { on: want } : { title: want }) }); is = JSON.stringify(now); if (more.title) mine(); } catch (x) { e.target.checked = !want; throw x; } }) }));
    const mine = (r = now) => {
      const { why, once: o, ...rest } = r; now = rest; is = JSON.stringify(now); if (once && !now.places.some(p => p.id === once.id)) once = null;
      b.replaceChildren(...(once ? [fresh(once)] : []), ...(now.places.length ? [box(...now.places.map(place)), el('h3', {}, 'What is told there'),
        box(turn('A team needs you', 'A question, or a request for your yes, that still waits after about 20 seconds.', now.what.ask, { what: 'ask' }), turn('A task is finished', 'And you have not added it to its project yet.', now.what.done, { what: 'done' }), turn('A task stopped or failed', 'Not when you stopped it yourself, and not when it goes on by itself.', now.what.stop, { what: 'stop' }), turn('A whole product', 'When it is finished, or when it waits for you.', now.what.product, { what: 'product' })),
        box(turn('With the title of the task', 'The title is often the beginning of your request. The service can read it too.', now.title, { title: true }))] : []),
      el('p', { className: 'fine' }, now.title ? 'The service that carries a message can read it. A message names what happened, the project and the title of the task, and nothing else. What stands in the title goes along too.' : 'The service that carries a message can read it. So a message names only what happened and the project, for example "A team in shop has a question". The question itself, code, paths and names of files are never sent.'));
    };
    list = { box: b, draw: mine }; mine();
    /* a message takes the language of this page */
    if (now.places.length && now.language !== language()) now = await post('/api/alerts', { language: language() });
    /* a place that stops working shows it by itself, but never under a finger that is just pressing */
    const look = setInterval(async () => { if (!b.isConnected || list?.draw !== mine) return clearInterval(look); if (document.hidden) return; const r = await api('GET', '/api/alerts').catch(() => null); if (r && list?.draw === mine && b.isConnected && JSON.stringify(r) !== is && !b.contains(document.activeElement)) mine(r); }, 5000);
  }
  return { head, fill };
}
