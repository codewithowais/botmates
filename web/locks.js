/* The lock between a phone and this computer. In the home network the page comes without https, and there a browser gives a page no ready-made encryption. So it stands here, in the plainest known form:
   SHA-256, HMAC made of it, a stream of HMACs over a counter as the key for the words, and an HMAC over everything as the seal. The server uses the same file. test/phone.test.js compares it with Node's own. */
const K = new Uint32Array(64), H = new Uint32Array(8);
{ let n = 2, k = 0; const part = x => (x - Math.floor(x)) * 4294967296 >>> 0; while (k < 64) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) { if (k < 8) H[k] = part(Math.sqrt(n)); K[k++] = part(Math.cbrt(n)); } n++; } }
function block(h, b, at, w) {
  for (let i = 0; i < 16; i++) w[i] = b[at + i * 4] << 24 | b[at + i * 4 + 1] << 16 | b[at + i * 4 + 2] << 8 | b[at + i * 4 + 3];
  for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0; }
  let [a, c, d, e, f, g, i2, j] = h;
  for (let i = 0; i < 64; i++) { const t = j + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & i2) + K[i] + w[i] | 0, u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d) | 0; j = i2; i2 = g; g = f; f = e + t | 0; e = d; d = c; c = a; a = t + u | 0; }
  [a, c, d, e, f, g, i2, j].forEach((x, i) => { h[i] = h[i] + x | 0; });
}
/* from: the state after the first "done" bytes, so the two fixed halves of an HMAC are worked out only once */
function digest(bytes, from = H, done = 0) {
  const h = Uint32Array.from(from), n = bytes.length, all = new Uint8Array((n + 9 + 63 >> 6) << 6), w = new Int32Array(64), bits = (n + done) * 8; all.set(bytes); all[n] = 128;
  new DataView(all.buffer).setUint32(all.length - 8, Math.floor(bits / 4294967296)); new DataView(all.buffer).setUint32(all.length - 4, bits >>> 0);
  for (let at = 0; at < all.length; at += 64) block(h, all, at, w); const out = new Uint8Array(32); h.forEach((x, i) => new DataView(out.buffer).setUint32(i * 4, x)); return out;
}
export const sha256 = b => digest(b);
function keyed(key) {
  if (key.length > 64) key = sha256(key); const half = x => { const b = new Uint8Array(64).fill(x), h = Uint32Array.from(H); key.forEach((v, i) => { b[i] ^= v; }); block(h, b, 0, new Int32Array(64)); return h; }, a = half(0x36), b = half(0x5c);
  return m => digest(digest(m, a, 64), b, 64);
}
export const hmac = (key, m) => keyed(key)(m);

const utf = new TextEncoder(), join = (...p) => { const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { out.set(x, at); at += x.length; } return out; };
export const text64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); };
/* only the one way to write it: atob would also take blanks, and then a text that was heard could be sent again in other letters */
export const bytes64 = s => { if (!/^[\w-]*$/.test(s)) throw new Error('Not ours.'); return Uint8Array.from(atob(String(s).replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)); };
export const fresh = n => crypto.getRandomValues(new Uint8Array(n));
const keys = (secret, way) => [keyed(hmac(secret, utf.encode(`botmates phone words ${way}`))), keyed(hmac(secret, utf.encode(`botmates phone seal ${way}`)))];
function stream(key, n, b) { const out = new Uint8Array(b.length), c = new Uint8Array(20); c.set(n); for (let at = 0, k = 0; at < b.length; at += 32, k++) { new DataView(c.buffer).setUint32(16, k); const s = key(c); for (let i = 0; i < 32 && at + i < b.length; i++) out[at + i] = b[at + i] ^ s[i]; } return out; }
const about = (to, n, c) => join(utf.encode(`${to}\n`), n, c);
/* way: "ask" from the phone, "say" from the computer, each with keys of its own. to: what the words belong to (who asks, or the question that is answered), so they fit nowhere else. */
export function shut(secret, way, to, what) { const [words, seal] = keys(secret, way), n = fresh(16), c = stream(words, n, utf.encode(JSON.stringify(what))); return text64(join(n, seal(about(to, n, c)), c)); }
/* null when somebody else wrote it or a single letter was changed */
export function unlock(secret, way, to, shutText) {
  let b; try { b = bytes64(shutText); } catch { return null; } if (b.length < 48) return null; const [words, seal] = keys(secret, way), n = b.slice(0, 16), c = b.slice(48), s = seal(about(to, n, c)); let off = 0; for (let i = 0; i < 32; i++) off |= s[i] ^ b[16 + i]; if (off) return null;
  try { return JSON.parse(new TextDecoder().decode(stream(words, n, c))); } catch { return null; }
}
/* the part of a shut text that no other one has */
export const mark = shutText => String(shutText).slice(0, 21);
