/* The app of a task once more, at an address of its own where the owner can point at a thing on the page. What is behind it is the real app: each request goes there and comes back as it is, only a page gets one small script at its end.
   The script lives in the page of an app that an agent wrote, so what it says is only a hint about a place, never a wish of the owner: it starts nothing, and the words for the team are written in BotMates. */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { pointing } from './pointing.js';

const HOPS = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']), OWN = '/__botmates/';
const line = (v, n) => String(v ?? '').replace(/[\p{Cc}\p{Cf}`]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n), number = v => Number.isFinite(v) ? Math.max(-99999, Math.min(99999, Math.round(v))) : 0;
/* only known fields, short and in one line */
export const placeOf = x => x && typeof x === 'object' && line(x.where, 300) ? { page: line(x.page, 200), where: line(x.where, 300), what: line(x.what, 40), text: line(x.text, 120), size: [number(x.width), number(x.height)], window: [number(x.across), number(x.down)] } : null;

/* An app with a strict policy lets no strange script in, and then the page would have no button, without a word. So the policy of a page also names this script and the place it writes to, and nothing else.
   Where the app counts on nonces the script has one too. Otherwise its address is named: a nonce would switch off the 'unsafe-inline' of the app. What only stands in "default-src" gets a line of its own. */
export function letIn(csp, nonce, place) {
  return csp.split(',').map(policy => {
    const all = policy.split(';').map(d => d.trim().split(/\s+/)).filter(d => d[0]), of = (...names) => names.map(n => all.find(d => d[0].toLowerCase() === n)).find(Boolean), add = (name, old, by) => { if (!old) return; let d = old; if (old[0].toLowerCase() === 'default-src') all.push(d = [name, ...old.slice(1)]); const rest = d.filter(s => s.toLowerCase() !== "'none'"); d.splice(0, d.length, ...rest, by(rest)); };
    add('script-src', of('script-src-elem', 'script-src', 'default-src'), l => l.some(s => /^'(nonce-|sha\d+-|strict-dynamic')/i.test(s)) ? `'nonce-${nonce}'` : place); add('connect-src', of('connect-src', 'default-src'), () => place); return all.map(d => d.join(' ')).join('; ');
  }).join(', ');
}

/* to: { port, secure, url }. heard: what the owner pointed at */
export async function pointer(to, heard = () => {}) {
  const talk = to.secure ? https : http, there = `localhost:${to.port}`, open = new Set(), nonce = randomBytes(18).toString('base64url'); let here = '';
  /* the app sees its own address, as always: some refuse a request that seems to come from another one */
  const back = v => typeof v === 'string' ? v.replace(`http://${here}`, `http${to.secure ? 's' : ''}://${there}`) : v, out = v => typeof v === 'string' ? v.replace(new RegExp(`^https?://(localhost|127\\.0\\.0\\.1):${to.port}(?=/|$)`), `http://${here}`) : v;
  const heads = req => { const h = { ...req.headers, host: there }; for (const k of ['origin', 'referer']) if (h[k]) h[k] = back(h[k]); return h; };
  const mine = req => req.headers.host === here;   /* a strange page that leads its name to this computer is no guest */
  const s = http.createServer((req, res) => {
    const no = c => { res.writeHead(c, { 'Content-Type': 'text/plain' }); res.end(c === 502 ? 'The app does not answer. It may have stopped.' : 'Not allowed'); }; if (!mine(req)) return no(403);
    if (req.url === `${OWN}point.js`) { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); return res.end(`(${pointing})();`); }
    if (req.url === `${OWN}point`) {
      if (req.method !== 'POST' || req.headers.origin !== `http://${here}` || !/^application\/json/.test(req.headers['content-type'] || '')) return no(403); let all = '';
      req.on('data', d => { all += d; if (all.length > 8000) req.destroy(); }); req.on('end', () => { let p = null; try { p = placeOf(JSON.parse(all)); } catch { /* not ours */ } if (!p) return no(403); heard(p); res.writeHead(204); res.end(); }); return;
    }
    const head = heads(req), page = req.method === 'GET' && (req.headers['sec-fetch-dest'] ? req.headers['sec-fetch-dest'] === 'document' : /text\/html/.test(req.headers.accept || '')); for (const k of HOPS) delete head[k]; if (page) head['accept-encoding'] = 'identity';
    const ask = talk.request({ host: 'localhost', port: to.port, method: req.method, path: req.url, headers: head, rejectUnauthorized: false /* the app of this computer, with a certificate it made itself */, autoSelectFamily: true }, r => {
      const h = { ...r.headers }; for (const k of HOPS) delete h[k]; if (h.location) h.location = out(h.location); const add = page && /^text\/html/i.test(h['content-type'] || '') && !h['content-encoding'] && ![204, 304].includes(r.statusCode); if (add) { delete h['content-length']; delete h.etag; const csp = h['content-security-policy']; if (csp) h['content-security-policy'] = letIn(csp, nonce, `http://${here}${OWN}`); }
      res.writeHead(r.statusCode, h); r.on('error', () => res.destroy()); r.pipe(res, { end: false }); r.on('end', () => res.end(add ? `<script src="${OWN}point.js" nonce="${nonce}"></script>` : undefined));
    });
    ask.on('error', () => res.headersSent ? res.destroy() : no(502)); res.on('close', () => ask.destroy()); req.pipe(ask);
  });
  /* what a page is told while the app is being changed comes over such a line */
  s.on('upgrade', (req, sock, first) => {
    sock.on('error', () => sock.destroy()); if (!mine(req)) return sock.destroy(); const on = (to.secure ? tls : net).connect({ host: 'localhost', port: to.port, autoSelectFamily: true, rejectUnauthorized: false });
    on.on('error', () => sock.destroy()); on.on('close', () => sock.destroy()); sock.on('close', () => on.destroy()); on.once(to.secure ? 'secureConnect' : 'connect', () => { const h = heads(req); on.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); if (first.length) on.write(first); on.pipe(sock); sock.pipe(on); });
  });
  s.on('connection', c => { open.add(c); c.on('close', () => open.delete(c)); });
  await new Promise((ok, no) => { s.on('error', no); s.listen(0, '127.0.0.1', ok); }); here = `localhost:${s.address().port}`; const u = new URL(to.url);
  return { url: `http://${here}${u.pathname}${u.search}`, end: () => { s.close(); for (const c of open) c.destroy(); } };
}
