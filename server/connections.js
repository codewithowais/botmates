/* Where the thinking happens. Claude Code can talk to any service that speaks Anthropic's API, so open models, API keys and models on
   this computer work with the same team. Codex is a program of its own (see codex.js). A choice is written as:
   ''  the Claude plan's usual model      'opus'  a model of the Claude plan      'c:<connection>:<model>'      'codex' or 'codex:<model>' */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { UserError } from './store.js';
import { isClaude } from './claudemodels.js';
import { Bridge, ask as other } from './bridge.js';

/* free: what a user without payment gets, as each service wrote on 27 December 2026. talk: it speaks OpenAI's language (see bridge.js). window: how much a model there can hold. */
const MAY_LEARN = 'What you send may be used to improve their products. Do not use it for private code.';
export const KINDS = {
  kilo: { name: 'Kilo', about: 'A dozen free models. It works without an account.', free: 'Free without a key, within an hourly limit. With a key from a free account the limit is your own.', note: MAY_LEARN, talk: 'openai', open: true, base: 'https://api.kilo.ai/api/gateway', list: b => `${b}/models`, models: ['kilo-auto/free'], site: 'https://app.kilo.ai' },
  commandcode: { name: 'Command Code', about: 'Open and closed models with one API key.', free: 'Free: models that end in \u201c:free\u201d, up to 1000 requests a day each, while the offer lasts.', note: 'The $1 Go plan has no API. Some free models may learn from what you send.', base: 'https://api.commandcode.ai/provider', list: b => `${b}/v1/models`, models: ['recursive/flint-v1.1:free'], site: 'https://commandcode.ai/studio' },
  gemini: { name: 'Google Gemini', about: 'Gemini Flash with a key from Google AI Studio.', free: 'Free within daily limits, for the Flash models.', note: MAY_LEARN, talk: 'openai', base: 'https://generativelanguage.googleapis.com/v1beta/openai', list: b => `${b}/models`, models: ['gemini-3.8-flash', 'gemini-3.6-flash'], site: 'https://aistudio.google.com/apikey', window: 1000000 },
  ollama: { name: 'Ollama', about: 'Open models on this computer. Free, and nothing leaves it.', base: 'http://localhost:11434', local: true, token: 'ollama', list: b => `${b}/api/tags`, models: [], hint: 'Start Ollama and load a model first. Coding needs a model that can use tools and a long context.' },
  lmstudio: { name: 'LM Studio', about: 'Open models on this computer, from the LM Studio app.', base: 'http://localhost:1234', local: true, token: 'lmstudio', list: b => `${b}/v1/models`, models: [], hint: 'Switch on the local server in LM Studio.' },
  openrouter: { name: 'OpenRouter', about: 'Hundreds of models with one API key.', free: 'Free: \u201copenrouter/free\u201d and models that end in \u201c:free\u201d. 50 requests a day, or 1000 after buying 10 credits once.', note: 'Some free models learn from what you send. OpenRouter shows it for each model.', base: 'https://openrouter.ai/api', list: b => `${b}/v1/models`, models: ['openrouter/free'], site: 'https://openrouter.ai/keys' },
  zaiflash: { name: 'Z.ai Flash', about: 'The small GLM Flash models.', free: 'Free. Z.ai does not say how much you can use.', talk: 'openai', base: 'https://api.z.ai/api/paas/v4', models: ['glm-4.7-flash', 'glm-4.5-flash'], site: 'https://z.ai/manage-apikey/apikey-list' },
  nvidia: { name: 'NVIDIA', about: 'Many open models on NVIDIA\u2019s computers.', free: 'Free with an NVIDIA developer account.', note: 'NVIDIA allows this for trying, research and testing, not for a product with real users.', talk: 'openai', base: 'https://integrate.api.nvidia.com/v1', list: b => `${b}/models`, models: ['openai/gpt-oss-120b'], site: 'https://build.nvidia.com' },
  cloudflare: { name: 'Cloudflare', about: 'Open models on Cloudflare\u2019s computers.', free: 'Free: 10,000 Neurons a day, enough for small tasks.', talk: 'openai', base: 'https://api.cloudflare.com/client/v4/accounts/YOUR-ACCOUNT-ID/ai/v1', own: true, models: ['@cf/openai/gpt-oss-120b'], site: 'https://dash.cloudflare.com', hint: 'Put your account ID into the address. The key needs the right to use Workers AI.' },
  sambanova: { name: 'SambaNova', about: 'A few open models, answered fast.', free: 'Free: 20 requests a day. That is one very small task.', talk: 'openai', base: 'https://api.sambanova.ai/v1', list: b => `${b}/models`, models: ['gpt-oss-120b', 'gemma-4-31B-it'], site: 'https://cloud.sambanova.ai' },
  opencode: { name: 'OpenCode', about: 'OpenCode\u2019s models, with credits or its Go plan.', note: 'Its free models may only be used inside the OpenCode program, so they are not listed here.', base: 'https://opencode.ai/inference/anthropic', list: () => 'https://opencode.ai/inference/v1/models', models: [], site: 'https://opencode.ai/auth' },
  deepseek: { name: 'DeepSeek', about: 'DeepSeek\u2019s own service, with an API key.', base: 'https://api.deepseek.com/anthropic', list: () => 'https://api.deepseek.com/models', models: ['deepseek-v4-pro', 'deepseek-flash'], site: 'https://platform.deepseek.com/api_keys' },
  zai: { name: 'Z.ai GLM', about: 'GLM models, with an API key or coding plan.', base: 'https://api.z.ai/api/anthropic', models: ['glm-5.4', 'glm-5.3-flash'], site: 'https://z.ai' },
  kimi: { name: 'Kimi', about: 'Moonshot\u2019s Kimi models, with an API key.', base: 'https://api.moonshot.ai/anthropic', list: () => 'https://api.moonshot.ai/v1/models', models: ['kimi-k3'], site: 'https://platform.kimi.ai' },
  groq: { name: 'Groq', about: 'Open models, answered very fast.', talk: 'openai', base: 'https://api.groq.com/openai/v1', list: b => `${b}/models`, models: [], site: 'https://console.groq.com/keys' },
  mistral: { name: 'Mistral', about: 'Mistral and Codestral models, with an API key.', talk: 'openai', base: 'https://api.mistral.ai/v1', list: b => `${b}/models`, models: [], site: 'https://console.mistral.ai/api-keys' },
  cerebras: { name: 'Cerebras', about: 'Open models on very fast chips.', talk: 'openai', base: 'https://api.cerebras.ai/v1', list: b => `${b}/models`, models: [], site: 'https://cloud.cerebras.ai' },
  xai: { name: 'xAI Grok', about: 'Grok models, with an API key.', talk: 'openai', base: 'https://api.x.ai/v1', list: b => `${b}/models`, models: [], site: 'https://console.x.ai' },
  huggingface: { name: 'Hugging Face', about: 'Open models from many providers with one key.', talk: 'openai', base: 'https://router.huggingface.co/v1', list: b => `${b}/models`, models: [], site: 'https://huggingface.co/settings/tokens' },
  together: { name: 'Together AI', about: 'Many open models with one API key.', talk: 'openai', base: 'https://api.together.xyz/v1', list: b => `${b}/models`, models: [], site: 'https://api.together.ai/settings/api-keys' },
  fireworks: { name: 'Fireworks AI', about: 'Many open models with one API key.', talk: 'openai', base: 'https://api.fireworks.ai/inference/v1', list: b => `${b}/models`, models: [], site: 'https://app.fireworks.ai/settings/users/api-keys' },
  anthropic: { name: 'Anthropic API key', about: 'Claude, paid by use instead of a plan.', base: 'https://api.anthropic.com', fixed: true, models: ['opus', 'fable', 'sonnet', 'haiku'], site: 'https://platform.claude.com' },
  custom: { name: 'Another service', about: 'Anything that speaks the Anthropic API.', base: '', own: true, models: [] },
  openai: { name: 'Another service, OpenAI format', about: 'Anything that speaks the OpenAI API.', talk: 'openai', base: '', own: true, list: b => `${b}/models`, models: [] },
};
const near = h => h === 'localhost' || h === '[::1]' || h.endsWith('.local') || /^(127|10)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h);
function address(text, whole) {
  if (/YOUR-ACCOUNT-ID/.test(text)) throw new UserError('Put your own account ID into the address.');
  let u; try { u = new URL(String(text || '').trim()); } catch { throw new UserError('Write the full address, for example https://example.com/anthropic'); }
  if (u.username || u.password || u.search || u.hash) throw new UserError('Write only the address, without a key in it.');
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && near(u.hostname))) throw new UserError('The address must start with https, so your key and code cannot be read on the way.');
  const clean = u.href.replace(/\/+$/, ''); return whole ? clean.replace(/\/chat\/completions$/, '') : clean.replace(/\/v1$/, '');
}
/* the words of a service about what went wrong. A whole web page is not one of them. */
const why = (j, text, status) => { const said = [j?.error?.message, j?.error, j?.message, !j && !/^\s*</.test(text) && text].find(x => typeof x === 'string' && x.trim()); return String(said || `error ${status}`).trim().slice(0, 200); };
/* How much a model can hold. Claude Code takes everything below 100,000 for 100,000 there, so the real size has a setting of its own. It keeps room free for one answer: with a small model that has to be a short one, or it would shorten the chat after each message. */
export const room = size => ({ CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(size), CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(Math.min(size, 200000)), ...(size < 100000 ? { CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(Math.max(3000, Math.floor(size / 8))) } : {}) });
const NAME = /^[\w~@./:[\]+-]{1,120}$/;

export class Connections {
  constructor(dataDir, ask = fetch) { this.file = path.join(dataDir, 'connections.json'); this.ask = ask; try { this.all = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.all = []; } this.bridge = new Bridge(id => this.all.find(c => c.id === id && KINDS[c.kind]?.talk), (...a) => this.ask(...a)); this.across(); }
  across() { if (this.all.some(c => KINDS[c.kind]?.talk)) return this.bridge.open().catch(e => console.error('The way to OpenAI-style services could not be opened:', e.message)); }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const t = this.file + '.new'; fs.writeFileSync(t, JSON.stringify(this.all, null, 1), { mode: 0o600 }); fs.renameSync(t, this.file); }
  /* The page never gets a key back. */
  list() { return this.all.map(({ key, ...c }) => ({ ...c, hasKey: !!key, local: !!KINDS[c.kind].local })); }
  one(id) { const c = this.all.find(c => c.id === id); if (!c) throw new UserError('That connection was removed. Choose another model.'); return c; }
  draft(b) {
    const old = b.id ? this.one(b.id) : null, kind = old?.kind || b.kind, k = Object.hasOwn(KINDS, kind) && KINDS[kind]; if (!k) throw new UserError('Choose one of the services.');
    const base = k.fixed ? k.base : address(b.base || old?.base || k.base, !!k.talk); let key = String(b.key || '').trim();
    /* a saved key only ever goes to the address it was saved for */
    if (!key && old) { if (old.key && base !== old.base) throw new UserError('The address changed. Enter the key again.'); key = old.key; }
    if (/\s/.test(key) || key.length > 400) throw new UserError('That does not look like a key.'); if (!key && !k.local && !k.open && !['custom', 'openai'].includes(kind)) throw new UserError('Enter your API key.');
    return { id: old?.id || randomUUID().slice(0, 8), kind, name: String(b.name || old?.name || k.name).trim().slice(0, 40), base, key, models: old?.models || [] };
  }
  add(b) {
    const c = this.draft(b), names = [...new Set((Array.isArray(b.models) ? b.models : []).map(m => String(m).trim()).filter(Boolean))].slice(0, 20); if (!names.length) throw new UserError('Choose at least one model.');
    if (names.some(m => !NAME.test(m))) throw new UserError('One of the model names is not valid.'); if (c.kind === 'anthropic' && names.some(m => !isClaude(m))) throw new UserError('Choose one of the models.');
    c.models = names; this.measure(c); const i = this.all.findIndex(x => x.id === c.id); if (i < 0) this.all.push(c); else this.all[i] = c; this.save(); this.across(); return { id: c.id };
  }
  remove(id) { this.one(id); this.all = this.all.filter(c => c.id !== id); this.save(); }
  headers(c) { return { 'anthropic-version': '2023-06-01', ...(c.kind === 'anthropic' ? { 'x-api-key': c.key } : !c.key && KINDS[c.kind].open ? {} : { Authorization: `Bearer ${c.key || KINDS[c.kind].token || 'none'}` }) }; }
  async call(c, url, o = {}, ms = 15000) {
    let r, text; try { r = await this.ask(url, { ...o, headers: { ...this.headers(c), ...o.headers }, redirect: 'error', signal: AbortSignal.timeout(ms) }); text = await r.text(); }
    catch (e) { throw new UserError(e.name === 'TimeoutError' ? `${c.name} did not answer in time.` : this.away(c)); }
    let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (r.status === 401 || r.status === 403) throw new UserError(`${c.name} did not accept the key.`);
    if (!r.ok) throw new UserError(`${c.name} answered: ${why(j, text, r.status)}`); return j;
  }
  /* What can be chosen there. The names we know are the answer when the service has no list. */
  async models(b) {
    const c = this.draft(b), k = KINDS[c.kind]; if (!this.asks(c)) return { models: k.models };
    const names = await this.names(c), sizes = Object.fromEntries(names.flatMap(m => { const n = this.sizes.get(`${c.base} ${m}`); return n ? [[m, n]] : []; })); return { sizes, blind: names.filter(m => this.eyes.get(`${c.base} ${m}`) === false), models: [...new Set([...k.models.filter(m => names.includes(m)), ...names])].slice(0, 600) };
  }
  /* Two services keep their list at a fixed address. Somebody who uses another address for them must not have the key sent there. */
  asks(c) { const k = KINDS[c.kind]; if (!k?.list) return false; try { return new URL(k.list(c.base)).origin === new URL(c.base).origin; } catch { return false; } }
  /* every model of a service that can hold a talk, as it says now */
  async names(c) {
    const j = await this.call(c, KINDS[c.kind].list(c.base)), all = Array.isArray(j) ? j : j?.models || j?.data || [];
    /* how much each model can hold, where the service says so */
    const sizes = this.sizes ||= new Map(); for (const m of all) { const n = Number(m.context_length || m.context_window || m.max_context_length || m.limit?.context || m.top_provider?.context_length); if (n >= 1000 && n < 1e8) sizes.set(`${c.base} ${String(m.id || m.name || m.model || '').replace(/^models\//, '')}`, n); }
    /* and whether it can see pictures; only what a service really says counts */
    const eyes = this.eyes ||= new Map(); for (const m of all) { const of = m.architecture?.input_modalities || m.input_modalities, sees = Array.isArray(of) ? of.includes('image') : typeof m.capabilities?.vision === 'boolean' ? m.capabilities.vision : null; if (sees !== null) eyes.set(`${c.base} ${String(m.id || m.name || m.model || '').replace(/^models\//, '')}`, sees); }
    return [...new Set(all.filter(m => !m.supported_parameters || m.supported_parameters.includes('tools')).map(m => String(m.id || m.name || m.model || '').replace(/^models\//, '')).filter(m => NAME.test(m)).filter(m => !/embed|whisper|tts|moderation|rerank|transcri|ocr|stable-diffusion|flux|imagine|image-gen|guard/i.test(m)).filter(m => c.kind !== 'opencode' || !/free|big-pickle/.test(m)).filter(m => c.kind !== 'gemini' || /^gemini/.test(m) && !/embed|image|tts|audio|live|robotics|veo|transcribe/.test(m)).sort((a, b) => /:free$/.test(b) - /:free$/.test(a)))];
  }
  measure(c) { const has = Object.fromEntries(c.models.flatMap(m => { const n = this.sizes?.get(`${c.base} ${m}`) || c.sizes?.[m]; return n ? [[m, n]] : []; })); if (Object.keys(has).length) c.sizes = has; else delete c.sizes;
    const blind = c.models.filter(m => this.eyes?.has(`${c.base} ${m}`) ? !this.eyes.get(`${c.base} ${m}`) : c.blind?.includes(m)); if (blind.length) c.blind = blind; else delete c.blind; }
  /* Looks again at what every service has. The owner's choice always stays, and what is not there now is marked: nothing may quietly move to another service. On this computer everything that is loaded can be chosen as well. Says whether something is different. */
  async refresh() {
    let news = false; await Promise.all(this.all.map(async c => {
      if (!this.asks(c)) return; let names; try { names = await this.names(c); } catch { return; }   /* it is away: what is known stays */
      if (!names.length || !this.all.includes(c)) return; const was = JSON.stringify([c.models, c.gone, c.sizes, c.blind]); if (KINDS[c.kind].local) c.models = [...new Set([...c.models, ...names.filter(m => NAME.test(m))])].slice(0, 60); const gone = c.models.filter(m => !names.includes(m)); if (gone.length) c.gone = gone; else delete c.gone; this.measure(c);
      if (was !== JSON.stringify([c.models, c.gone, c.sizes, c.blind])) news = true;
    })); if (news) this.save(); return news;
  }
  /* One tiny question, to see that key and model work */
  async test(id, model) {
    const c = this.one(id); if (c.kind === 'anthropic') { await this.call(c, `${c.base}/v1/models`); return { ok: true }; }
    if (!c.models.includes(model)) throw new UserError('Choose one of its models.');
    if (KINDS[c.kind].talk) { const q = other({ model, max_tokens: 200, messages: [{ role: 'user', content: 'Reply with ok' }] }).body, r = await this.call(c, `${c.base}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) }, 120000); if (!Array.isArray(r?.choices)) throw new UserError(`${c.name} answered, but not in the form it should.`); return { ok: true }; }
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
  valid(choice) { try { this.resolve(choice, true); return true; } catch { return false; } }
  /* Who answers: 'claude', 'codex' or the id of a connection */
  /* true when it is known that this model reads only text: from the list of its service, or because it refused a picture before */
  blind(choice = '') { const [, id, ...rest] = String(choice || '').split(':'), c = /^c:/.test(choice || '') && this.all.find(x => x.id === id), m = rest.join(':'); return !!c && (!!c.blind?.includes(m) || this.bridge.blind.has(`${id} ${m}`)); }
  who(choice = '') { return /^codex(:|$)/.test(choice || '') ? 'codex' : /^c:/.test(choice || '') ? choice.split(':')[1] : 'claude'; }
  /* asking: only whether it can be chosen, also while the way there is still being opened */
  resolve(choice, asking) {
    choice = String(choice || ''); if (!choice || isClaude(choice)) return { model: choice, env: {}, claude: true };
    if (this.who(choice) === 'codex') { const model = choice.slice(6); if (model && !NAME.test(model)) throw new UserError('Choose one of the models.'); return { codex: true, model, env: {} }; }
    const [, id, model] = choice.match(/^c:([\w-]+):(.+)$/) || []; if (!id) throw new UserError('Choose one of the models.');
    const c = this.one(id); if (!c.models.includes(model)) throw new UserError('That model is not on this connection any more. Choose another one.');
    if (c.kind === 'anthropic') return { model, env: { ANTHROPIC_BASE_URL: c.base, ANTHROPIC_AUTH_TOKEN: '', ANTHROPIC_API_KEY: c.key }, claude: true };
    const talk = KINDS[c.kind].talk; if (talk && !this.bridge.port && !asking) { this.across(); throw new UserError('This service is being connected. Try again in a moment.'); }
    /* An agent file may ask for opus, sonnet or haiku; here they all mean the chosen model. The Claude login is never sent along. */
    const env = { ANTHROPIC_BASE_URL: talk ? `http://127.0.0.1:${this.bridge.port}/${c.id}` : c.base, ANTHROPIC_AUTH_TOKEN: talk ? this.bridge.token : c.key || KINDS[c.kind].token || 'none', ANTHROPIC_API_KEY: '', CLAUDE_CODE_SUBAGENT_MODEL: model, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_ATTRIBUTION_HEADER: '0', ...room(c.sizes?.[model] || KINDS[c.kind].window || 128000) };
    for (const f of ['OPUS', 'SONNET', 'HAIKU', 'FABLE']) env[`ANTHROPIC_DEFAULT_${f}_MODEL`] = model;
    return { model, env, name: c.name };
  }
}
