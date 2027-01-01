/* Settings, Phone: the switch, the square for a new phone, and the phones that are connected. */
import { tr, language } from '/lang.js';
export function phoneSettings({ el, api, post, guard, toast, dialog, row, box, button }) {
  return async function fill(b) {
    const draw = (r, made = null) => {
      const on = el('input', { type: 'checkbox', className: 'switch', checked: r.on && r.open, onchange: guard(async e => { const want = e.target.checked; try { draw(await post('/api/phone', { on: want })); } catch (x) { await fill(b); throw x; } }) }), parts = [box(row('Use BotMates on your phone', 'See what the team does, answer its questions, write to a task and begin a new one. The phone must be in the same Wi-Fi as this computer, and BotMates must be open here.', on))];
      if (r.trouble) parts.push(el('p', { className: 'err' }, r.trouble));
      if (r.on && r.open) {
        if (made) parts.push(square(made, r)); else parts.push(r.addresses.length ? el('p', {}, button('Connect a phone', () => make(r), true)) : el('p', { className: 'fine' }, 'This computer is in no home network right now. Connect it to the same Wi-Fi as the phone.'));
        if (r.phones.length) parts.push(el('h3', {}, 'Connected phones'), box(...r.phones.map(p => row(p.name, `${tr('Last seen')}: ${new Date(p.seen).toLocaleString(language() || undefined, { dateStyle: 'medium', timeStyle: 'short' })}`, button('Remove', () => dialog('Remove this phone?', 'It cannot see or send anything any more. You can connect it again with a new QR code.', [], 'Remove', async () => { draw(await post('/api/phone/remove', { id: p.id })); toast('The phone was removed.'); }))))));
        parts.push(el('p', { className: 'fine' }, 'The phone cannot add work to a project, change settings or see your files. What it sends and gets is encrypted, but the page itself comes without https. So use it only in a network you trust, such as at home, or over Tailscale, and not in a café or hotel.'), el('p', { className: 'fine' }, 'To use it away from home, install Tailscale on this computer and on the phone, sign in to both with the same account, and choose the Tailscale address here.'));
      }
      b.replaceChildren(...parts);
    };
    const make = async (r, ip) => { const made = await post('/api/phone/add', { ip, language: language() }); draw(await api('GET', '/api/phone'), made); wait(made); };
    const square = (m, r) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); svg.setAttribute('viewBox', `0 0 ${m.size} ${m.size}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', tr('The QR code for your phone')); svg.setAttribute('shape-rendering', 'crispEdges'); path.setAttribute('d', m.path); svg.append(path);
      const pick = r.addresses.length > 1 && el('select', { ariaLabel: 'Network', onchange: guard(e => make(r, e.target.value)) }, ...r.addresses.map(a => el('option', { value: a.ip, selected: m.address.includes(`//${a.ip}:`) }, a.far ? `Tailscale (${a.ip})` : `${a.name} (${a.ip})`)));
      return el('div', { className: 'square' }, svg, el('div', {}, el('b', {}, 'Scan this QR code with the camera of your phone'), el('p', {}, 'It works for one phone and for ten minutes. Then open the page it shows, and add it to the home screen of the phone so you find it again.'), pick, el('p', { className: 'fine', role: 'status' }, 'Nothing happens? The phone must be in the same Wi-Fi. A firewall on this computer may also ask whether BotMates may receive connections.')));
    };
    /* the page says by itself that the phone is there */
    const wait = m => { const t = setInterval(async () => { if (!b.isConnected || Date.now() > m.ends) { clearInterval(t); if (b.isConnected) await fill(b); return; } const r = await api('GET', '/api/phone').catch(() => null); if (r?.phones.some(p => p.id === m.id)) { clearInterval(t); if (b.isConnected) { draw(r); toast('The phone is connected.'); } } else if (b.isConnected && !b.querySelector('.square')) clearInterval(t); }, 2000); };
    draw(await api('GET', '/api/phone'));
  };
}
