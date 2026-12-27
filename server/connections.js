/* Where the thinking happens. Claude Code can talk to any service that speaks Anthropic's API, so open models, API keys and models on
   this computer work with the same team. Codex is a program of its own (see codex.js). A choice is written as:
   ''  the Claude plan's usual model      'opus'  a model of the Claude plan      'c:<connection>:<model>'      'codex' or 'codex:<model>' */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { UserError } from './store.js';
import { MODELS } from './extras.js';

export const KINDS = {
  ollama: { name: 'Ollama', about: 'Open models on this computer. Free, and nothing leaves it.', base: 'http://localhost:11434', local: true, token: 'ollama', list: b => `${b}/api/tags`, models: [], hint: 'Start Ollama and load a model first. Coding needs a model that can use tools and a long context.' },
  lmstudio: { name: 'LM Studio', about: 'Open models on this computer, from the LM Studio app.', base: 'http://localhost:1234', local: true, token: 'lmstudio', list: b => `${b}/v1/models`, models: [], hint: 'Switch on the local server in LM Studio.' },
  openrouter: { name: 'OpenRouter', about: 'Hundreds of models with one API key.', base: 'https://openrouter.ai/api', list: b => `${b}/v1/models`, models: [], site: 'https://openrouter.ai/keys' },
  deepseek: { name: 'DeepSeek', about: 'DeepSeek\u2019s own service, with an API key.', base: 'https://api.deepseek.com/anthropic', list: () => 'https://api.deepseek.com/models', models: ['deepseek-v4-pro', 'deepseek-flash'], site: 'https://platform.deepseek.com/api_keys' },
  zai: { name: 'Z.ai GLM', about: 'GLM models, with an API key or coding plan.', base: 'https://api.z.ai/api/anthropic', models: ['glm-5.4', 'glm-5.3-flash'], site: 'https://z.ai' },
  kimi: { name: 'Kimi', about: 'Moonshot\u2019s Kimi models, with an API key.', base: 'https://api.moonshot.ai/anthropic', list: () => 'https://api.moonshot.ai/v1/models', models: ['kimi-k3'], site: 'https://platform.kimi.ai' },
  anthropic: { name: 'Anthropic API key', about: 'Claude, paid by use instead of a plan.', base: 'https://api.anthropic.com', fixed: true, models: ['opus', 'sonnet', 'haiku'], site: 'https://platform.claude.com' },
  custom: { name: 'Another service', about: 'Anything that speaks the Anthropic API.', base: '', models: [] },
};
const near = h => h === 'localhost' || h === '[::1]' || h.endsWith('.local') || /^(127|10)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h);
function address(text) {
  let u; try { u = new URL(String(text || '').trim()); } catch { throw new UserError('Write the full address, for example https://example.com/anthropic'); }
  if (u.username || u.password || u.search || u.hash) throw new UserError('Write only the address, without a key in it.');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && near(u.hostname))) throw new UserError('The address must start with https, so your key and code cannot be read on the way.');
  return u.href.replace(/\/+$/, '').replace(/\/v1$/, '');
}
/* the words of a service about what went wrong. A whole web page is not one of them. */
const why = (j, text, status) => { const said = [j?.error?.message, j?.error, j?.message, !j && !/^\s*</.test(text) && text].find(x => typeof x === 'string' && x.trim()); return String(said || `error ${status}`).trim().slice(0, 200); };
const NAME = /^[\w~@./:[\]+-]{1,120}$/;

export class Connections {
  constructor(dataDir, ask = fetch) { this.file = path.join(dataDir, 'connections.json'); this.ask = ask; try { this.all = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.all = []; } }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const t = this.file + '.new'; fs.writeFileSync(t, JSON.stringify(this.all, null, 1), { mode: 0o600 }); fs.renameSync(t, this.file); }
  /* The page never gets a key back. */
  list() { return this.all.map(({ key, ...c }) => ({ ...c, hasKey: !!key, local: !!KINDS[c.kind].local })); }
  one(id) { const c = this.all.find(c => c.id === id); if (!c) throw new UserError('That connection was removed. Choose another model.'); return c; }
  draft(b) {
    const old = b.id ? this.one(b.id) : null, kind = old?.kind || b.kind, k = Object.hasOwn(KINDS, kind) && KINDS[kind]; if (!k) throw new UserError('Choose one of the services.');
    const base = k.fixed ? k.base : address(b.base || old?.base || k.base); let key = String(b.key || '').trim();
    /* a saved key only ever goes to the address it was saved for */
    if (!key && old) { if (old.key && base !== old.base) throw new UserError('The address changed. Enter the key again.'); key = old.key; }
    if (/\s/.test(key) || key.length > 400) throw new UserError('That does not look like a key.'); if (!key && !k.local && kind !== 'custom') throw new UserError('Enter your API key.');
    return { id: old?.id || randomUUID().slice(0, 8), kind, name: String(b.name || old?.name || k.name).trim().slice(0, 40), base, key, models: old?.models || [] };
  }
  add(b) {
    const c = this.draft(b), names = [...new Set((Array.isArray(b.models) ? b.models : []).map(m => String(m).trim()).filter(Boolean))].slice(0, 20); if (!names.length) throw new UserError('Choose at least one model.');
    if (names.some(m => !NAME.test(m))) throw new UserError('One of the model names is not valid.'); if (c.kind === 'anthropic' && names.some(m => !MODELS.has(m))) throw new UserError('Choose Opus, Sonnet or Haiku.');
    c.models = names; const i = this.all.findIndex(x => x.id === c.id); if (i < 0) this.all.push(c); else this.all[i] = c; this.save(); return { id: c.id };
  }
  remove(id) { this.one(id); this.all = this.all.filter(c => c.id !== id); this.save(); }
  headers(c) { return { 'anthropic-version': '2023-06-01', ...(c.kind === 'anthropic' ? { 'x-api-key': c.key } : { Authorization: `Bearer ${c.key || KINDS[c.kind].token || 'none'}` }) }; }
  async call(c, url, o = {}, ms = 15000) {
    let r, text; try { r = await this.ask(url, { ...o, headers: { ...this.headers(c), ...o.headers }, redirect: 'error', signal: AbortSignal.timeout(ms) }); text = await r.text(); }
    catch (e) { throw new UserError(e.name === 'TimeoutError' ? `${c.name} did not answer in time.` : this.away(c)); }
    let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (r.status === 401 || r.status === 403) throw new UserError(`${c.name} did not accept the key.`);
    if (!r.ok) throw new UserError(`${c.name} answered: ${why(j, text, r.status)}`); return j;
  }
  /* What can be chosen there. The names we know are the answer when the service has no list. */
  async models(b) {
    const c = this.draft(b), k = KINDS[c.kind]; if (!k.list) return { models: k.models };
    const j = await this.call(c, k.list(c.base)), all = (j?.models || j?.data || []).filter(m => !m.supported_parameters || m.supported_parameters.includes('tools')).map(m => m.id || m.name || m.model).filter(m => NAME.test(m || ''));
    return { models: [...new Set([...k.models.filter(m => all.includes(m)), ...all])].slice(0, 600) };
  }
  /* One tiny question, to see that key and model work */
  async test(id, model) {
    const c = this.one(id); if (c.kind === 'anthropic') { await this.call(c, `${c.base}/v1/models`); return { ok: true }; }
    if (!c.models.includes(model)) throw new UserError('Choose one of its models.');
    const j = await this.call(c, `${c.base}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with ok' }] }) }, 120000);
    if (!Array.isArray(j?.content)) throw new UserError(`${c.name} answered, but not in the form Claude Code needs.`); return { ok: true };
  }

  /* Claude Code speaks of its own login and its own models. For another service the owner needs its name, and what to do. */
  explain(choice, said, status) {
    const c = this.all.find(c => c.id === this.who(choice)), model = String(choice).split(':').slice(2).join(':'); said = String(said || '').trim(); if (!c) return said;
    if ([401, 403].includes(status) || /\/login|invalid api key|failed to authenticate/i.test(said)) return `${c.name} did not accept the key. Open Models, press Edit next to it and enter the key again.`;
    if (status === 404 || /issue with the selected model/i.test(said)) return `${c.name} does not have the model ${model} any more, or it is not loaded. Choose another model under the message box.`;
    if (!status && /connection error|unable to connect|econnrefused|enotfound|fetch failed|socket|timed out/i.test(said)) return this.away(c);
    return said ? `${c.name} answered: ${said.replace(/^API Error:\s*(\d{3}\s+)?/i, '').replace(/^<[\s\S]*/, `error ${status || ''}`).trim().slice(0, 400)}` : `${c.name} did not finish this.`;
  }
  away(c) { return KINDS[c.kind].local ? `${c.name} is not running at ${c.base}.` : `${c.name} cannot be reached. Check the address and the internet.`; }
  valid(choice) { try { this.resolve(choice); return true; } catch { return false; } }
  /* Who answers: 'claude', 'codex' or the id of a connection */
  who(choice = '') { return /^codex(:|$)/.test(choice || '') ? 'codex' : /^c:/.test(choice || '') ? choice.split(':')[1] : 'claude'; }
  resolve(choice) {
    choice = String(choice || ''); if (!choice || MODELS.has(choice)) return { model: choice, env: {}, claude: true };
    if (this.who(choice) === 'codex') { const model = choice.slice(6); if (model && !NAME.test(model)) throw new UserError('Choose one of the models.'); return { codex: true, model, env: {} }; }
    const [, id, model] = choice.match(/^c:([\w-]+):(.+)$/) || []; if (!id) throw new UserError('Choose one of the models.');
    const c = this.one(id); if (!c.models.includes(model)) throw new UserError('That model is not on this connection any more. Choose another one.');
    if (c.kind === 'anthropic') return { model, env: { ANTHROPIC_BASE_URL: c.base, ANTHROPIC_AUTH_TOKEN: '', ANTHROPIC_API_KEY: c.key }, claude: true };
    /* An agent file may ask for opus, sonnet or haiku; here they all mean the chosen model. The Claude login is never sent along. */
    const env = { ANTHROPIC_BASE_URL: c.base, ANTHROPIC_AUTH_TOKEN: c.key || KINDS[c.kind].token || 'none', ANTHROPIC_API_KEY: '', CLAUDE_CODE_SUBAGENT_MODEL: model, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_ATTRIBUTION_HEADER: '0' };
    for (const f of ['OPUS', 'SONNET', 'HAIKU', 'FABLE']) env[`ANTHROPIC_DEFAULT_${f}_MODEL`] = model;
    return { model, env, name: c.name };
  }
}
