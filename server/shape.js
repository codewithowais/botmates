/* What a request may look like. Checked in one place, so the code behind it can trust what kind of thing it gets. */
import { UserError } from './store.js';

const LISTS = new Set(['ids', 'roles', 'steps', 'skills', 'models', 'topics', 'allow', 'parts', 'picks', 'names', 'members', 'texts']), GROUPS = new Set(['groups', 'knowledge', 'answers', 'page']);
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v), word = v => v === null || typeof v !== 'object';
const flat = (o, may = word) => Object.fromEntries(Object.entries(o).filter(([, v]) => may(v)));
const item = v => word(v) ? v : plain(v) ? flat(v) : null;
/* A path with a hidden end means one thing here and another for the computer. */
const path = (k, v) => { if ((k === 'path' || k === 'file') && String(v).includes('\0')) throw new UserError('That file name is not valid.'); };
/* A field of the wrong kind counts as missing: every route already says what it misses. */
export function fields(b) {
  if (!plain(b)) throw new UserError('The request could not be read.');
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === '__proto__') continue;
    if (LISTS.has(k)) { if (Array.isArray(v)) out[k] = v.map(item).filter(x => x !== null); }
    else if (GROUPS.has(k)) { if (plain(v)) out[k] = Object.fromEntries(Object.entries(v).map(([n, x]) => [n, Array.isArray(x) ? x.filter(word) : item(x)])); }
    else if (word(v)) { path(k, v); out[k] = v; }
  }
  return out;
}
export function address(text) {
  let u; try { u = new URL(text, 'http://localhost'); } catch { throw new UserError('That address could not be read.'); }
  for (const [k, v] of u.searchParams) path(k, v); return u;
}
