/* The square a phone reads with its camera. One size is enough here: version 5 with the lowest correction holds 106 letters, and the link to a phone has about 90. */
const SIZE = 37, DATA = 108, CHECK = 26, EXP = [], LOG = [];
for (let x = 1, i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 285; }
const times = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function check(data) {
  let g = [1]; for (let i = 0; i < CHECK; i++) { const n = [...g, 0]; g.forEach((c, k) => { n[k + 1] ^= times(c, EXP[i]); }); g = n; }
  const r = [...data, ...Array(CHECK).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, k) => { r[i + k] ^= times(c, f); }); } return r.slice(data.length);
}
const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
export function qr(text) {
  const b = Buffer.from(text); if (b.length > 106) throw new Error('Too long for this QR code.');
  const bits = [0, 1, 0, 0], put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push(v >> i & 1); }; put(b.length, 8); for (const x of b) put(x, 8); for (let i = 0; i < 4 && bits.length < DATA * 8; i++) bits.push(0); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; data.length < DATA; i++) data.push(i % 2 ? 17 : 236);
  const all = [...data, ...check(data)].flatMap(x => [7, 6, 5, 4, 3, 2, 1, 0].map(i => x >> i & 1)), m = Array.from({ length: SIZE }, () => Array(SIZE).fill(null)), fixed = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < SIZE && c < SIZE) { m[r][c] = v ? 1 : 0; fixed[r][c] = true; } };
  for (const [r, c] of [[0, 0], [0, SIZE - 7], [SIZE - 7, 0]]) for (let i = -1; i < 8; i++) for (let k = -1; k < 8; k++) { const d = Math.max(Math.abs(i - 3), Math.abs(k - 3)); set(r + i, c + k, d !== 2 && d < 4); }
  for (let i = 8; i < SIZE - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } for (let i = -2; i < 3; i++) for (let k = -2; k < 3; k++) set(30 + i, 30 + k, Math.max(Math.abs(i), Math.abs(k)) !== 1);
  const form = (g, n, write) => { let v = 1 << 3 | n, r = v; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 1335; v = (v << 10 | r) ^ 21522; const bit = i => v >> i & 1, p = (r, c, i) => write(r, c, bit(i)); for (let i = 0; i < 6; i++) p(i, 8, i); p(7, 8, 6); p(8, 8, 7); p(8, 7, 8); for (let i = 9; i < 15; i++) p(8, 14 - i, i); for (let i = 0; i < 8; i++) p(8, SIZE - 1 - i, i); for (let i = 8; i < 15; i++) p(SIZE - 15 + i, 8, i); write(SIZE - 8, 8, 1); };
  form(m, 0, set); let at = 0; for (let c = SIZE - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < SIZE; i++) for (const k of [c, c - 1]) { const r = up ? SIZE - 1 - i : i; if (!fixed[r][k]) m[r][k] = all[at++] || 0; } }
  /* the pattern over it that leaves the fewest long lines and blocks of one colour */
  const made = MASKS.map((f, n) => { const g = m.map((row, r) => row.map((v, c) => fixed[r][c] ? v : v ^ (f(r, c) === 0 ? 1 : 0))); form(g, n, (r, c, v) => { g[r][c] = v; }); let bad = 0; for (const rows of [g, g.map((_, i) => g.map(r => r[i]))]) for (const row of rows) { for (const s of row.join('').match(/0{5,}|1{5,}/g) || []) bad += s.length - 2; bad += 40 * (row.join('').match(/(?=10111010000|00001011101)/g) || []).length; } for (let r = 1; r < SIZE; r++) for (let c = 1; c < SIZE; c++) if (g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) bad += 3; return { g, bad }; });
  return made.sort((a, b) => a.bad - b.bad)[0].g;
}
/* as one path, four fields of white around it */
export const drawn = text => { const g = qr(text); return { size: SIZE + 8, path: g.flatMap((row, r) => row.map((v, c) => v ? `M${c + 4} ${r + 4}h1v1h-1z` : '')).join('') }; };
