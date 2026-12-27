/* Which Claude models the owner's plan has. Claude Code itself knows, so the list is as new as the installed Claude Code: nobody has to write a new model into BotMates. Asking uses no tokens. */
import fs from 'node:fs';
import path from 'node:path';

/* until Claude Code has answered for the first time */
const FIRST = [['opus', 'Opus'], ['fable', 'Fable'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']].map(([id, name]) => ({ id, name, old: false }));
const ID = /^(opus|sonnet|haiku|fable|opusplan|claude-[a-z0-9][a-z0-9.-]{1,60}(\[1m\])?|(opus|sonnet|haiku|fable)\[1m\])$/, HOUR = 36e5;
export const isClaude = id => ID.test(String(id || ''));
/* claude-haiku-4-5-20251001 is read as Haiku 4.5 */
export function modelName(id) { const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/.exec(String(id || '')); return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : String(id || '').split('/').pop(); }
export function listFrom(rows) {
  const out = []; for (const r of Array.isArray(rows) ? rows : []) { const id = String(r?.value || ''); if (id === 'default' || !isClaude(id) || out.some(m => m.id === id)) continue; out.push({ id, name: String(r.displayName || modelName(id)).slice(0, 40), old: !!r.overflow || /^claude-/.test(id) }); }
  return out.slice(0, 40);
}
export class ClaudeModels {
  /* ask: gives the rows of Claude Code's own list */
  constructor(dataDir, ask, changed = () => {}) { this.file = path.join(dataDir, 'claude-models.json'); this.ask = ask; this.changed = changed; this.at = 0; this.list = FIRST; try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')), l = listFrom(j.rows); if (l.length) { this.list = l; this.at = Number(j.at) || 0; } } catch { /* not asked yet */ } }
  async refresh(force = false) {
    if (!force && Date.now() - this.at < 6 * HOUR) return this.list; if (this.job) return this.job;
    this.job = (async () => { const rows = await this.ask(), l = listFrom(rows); if (!l.length) throw new Error('Claude Code named no models.'); const news = JSON.stringify(l) !== JSON.stringify(this.list); this.list = l; this.at = Date.now(); try { fs.writeFileSync(this.file, JSON.stringify({ at: this.at, rows: rows.map(({ value, displayName, overflow }) => ({ value, displayName, overflow })) }), { mode: 0o600 }); } catch (e) { console.error('The list of models could not be saved:', e.message); } if (news) this.changed(); return l; })();
    try { return await this.job; } finally { this.job = null; }
  }
}
/* asks the Claude Code that is used for the work, and ends it at once */
export async function askClaude(query, options, ms = 25000) {
  let stop; const wait = new Promise(r => { stop = r; }), q = query({ prompt: (async function* () { await wait; })(), options: { ...options, settingSources: [], persistSession: false, strictMcpConfig: true } }); let timer;
  (async () => { for await (const _ of q); })().catch(() => {});
  try { return await Promise.race([q.supportedModels(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('Claude Code did not answer in time.')), ms); })]); } finally { clearTimeout(timer); stop(); try { q.close?.(); } catch { /* it has ended */ } }
}
