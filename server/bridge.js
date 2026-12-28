/* Many services with free models speak OpenAI's language, and Claude Code speaks Anthropic's. This stands between them, on this computer only.
   Claude Code gets a password made for this start; the owner's key stays here and only ever goes to the address it was saved for. */
import http from 'node:http'; import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const text = c => typeof c === 'string' ? c : (Array.isArray(c) ? c : []).filter(b => b.type === 'text').map(b => b.text).join('\n'), short = n => n.length <= 64 ? n : `${n.slice(0, 55)}_${createHash('sha256').update(n).digest('hex').slice(0, 8)}`;
const shown = b => ({ type: 'image_url', image_url: { url: b.source?.type === 'base64' ? `data:${b.source.media_type};base64,${b.source.data}` : b.source?.url || '' } });
/* Many free models read only text, and their service refuses the whole message when a picture is in it, also one from an hour ago. They get this instead. It must not lead to "I looked at it". */
export const UNSEEN = '[A picture is here, but this model cannot see pictures. Do not describe it, and never say that you looked at it. Check what you can another way, for example with the steps of the picture tool, which also give the words on the page. Keep the picture for the owner, and say in your report that you could not look at it yourself.]';
const refused = (status, said) => [400, 404, 415, 422].includes(status) && /image|vision|multi-?modal|modalit/i.test(said);
/* The rules of a tool, in the words every service knows. Names of the fields themselves are never touched. */
const DROP = new Set(['$schema', '$id', '$comment', 'propertyNames', 'additionalProperties', 'unevaluatedProperties', 'exclusiveMinimum', 'exclusiveMaximum', 'patternProperties', 'contentEncoding', 'default', 'examples', 'format']);
export function plain(s) {
  if (Array.isArray(s)) return s.map(plain); if (!s || typeof s !== 'object') return s; const out = {};
  for (const [k, v] of Object.entries(s)) { if (DROP.has(k)) continue; if (k === 'const') out.enum = [v]; else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v || {}).map(([n, x]) => [n, plain(x)])); else if (k === 'enum' || k === 'required') out[k] = v; else out[k] = plain(v); } return out;
}
/* One request in the other language. kept: signs that Gemini wants to see again with each tool it has asked for */
export function ask(body, { kept = new Map(), gemini = false, most = 16000, blind = false } = {}) {
  const picture = b => blind ? { type: 'text', text: UNSEEN } : shown(b);
  const messages = [], put = (role, parts) => { if (!parts.length) return; const last = messages.at(-1); if (last?.role === role && role === 'user') last.content.push(...parts); else messages.push({ role, content: parts }); }, system = text(body.system); if (system) messages.push({ role: 'system', content: system });
  for (const m of body.messages || []) {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content || [];
    if (m.role === 'assistant') {
      const said = text(blocks), calls = blocks.filter(b => b.type === 'tool_use').map(b => { const sign = kept.get(b.id) || (gemini ? { google: { thought_signature: 'skip_thought_signature_validator' } } : null); return { id: b.id, type: 'function', function: { name: short(b.name), arguments: JSON.stringify(b.input || {}) }, ...(sign ? { extra_content: sign } : {}) }; });
      if (said || calls.length) messages.push({ role: 'assistant', content: said || null, ...(calls.length ? { tool_calls: calls } : {}) }); continue;
    }
    const parts = []; for (const b of blocks) {
      if (b.type === 'tool_result') { messages.push({ role: 'tool', tool_call_id: b.tool_use_id, content: `${b.is_error ? 'Error: ' : ''}${text(b.content)}` || 'Done.' }); if (Array.isArray(b.content)) parts.push(...b.content.filter(x => x.type === 'image').map(picture)); }
      else if (b.type === 'text' && b.text) parts.push({ type: 'text', text: m.role === 'system' ? `<system-reminder>\n${b.text}\n</system-reminder>` : b.text }); else if (b.type === 'image') parts.push(picture(b));
    } put('user', parts);
  }
  for (const m of messages) if (m.role === 'user' && m.content.every(p => p.type === 'text')) m.content = m.content.map(p => p.text).join('\n\n');
  const tools = (body.tools || []).filter(t => t.input_schema).map(t => ({ type: 'function', function: { name: short(t.name), description: t.description || '', parameters: plain(t.input_schema) } })), how = body.tool_choice, names = new Map((body.tools || []).map(t => [short(t.name), t.name]));
  return { names, body: { model: body.model, messages, max_tokens: Math.min(body.max_tokens || most, most), ...(body.temperature !== undefined ? { temperature: body.temperature } : {}), ...(body.stop_sequences?.length ? { stop: body.stop_sequences.slice(0, 4) } : {}), ...(tools.length ? { tools, ...(how ? { tool_choice: how.type === 'any' ? 'required' : how.type === 'tool' ? { type: 'function', function: { name: short(how.name) } } : how.type === 'none' ? 'none' : 'auto' } : {}) } : {}), ...(body.stream ? { stream: true, stream_options: { include_usage: true } } : {}) } };
}
const used = u => { const seen = u?.prompt_tokens_details?.cached_tokens || 0; return { input_tokens: Math.max(0, (u?.prompt_tokens || 0) - seen), output_tokens: u?.completion_tokens || 0, cache_read_input_tokens: seen, cache_creation_input_tokens: 0 }; };
/* a picture counts by its size on the screen, not by the letters of its file */
const guess = o => { let pictures = 0; const t = JSON.stringify(o ?? '', (k, v) => v?.type === 'image' && v.source ? (pictures++, 0) : v); return Math.ceil(t.length / 4) + pictures * 1500; }, ended = (why, calls) => calls ? 'tool_use' : why === 'length' ? 'max_tokens' : 'end_turn';
const call = (t, names, kept) => { const id = t.id || `toolu_${randomBytes(9).toString('hex')}`, sign = t.extra_content || t.function?.extra_content; if (sign) { kept.set(id, sign); if (kept.size > 4000) kept.delete(kept.keys().next().value); } let input = {}; try { input = JSON.parse(t.function?.arguments || '{}'); } catch { input = { broken_arguments: String(t.function?.arguments).slice(0, 2000) }; } if (!input || typeof input !== 'object' || Array.isArray(input)) input = {}; return { type: 'tool_use', id, name: names.get(t.function?.name) || t.function?.name || '', input }; };
export function answer(j, model, names, kept) {
  const m = j.choices?.[0]?.message || {}, content = [], calls = (m.tool_calls || []).map(t => call(t, names, kept)); if (m.content) content.push({ type: 'text', text: text(m.content) }); content.push(...calls);
  return { id: `msg_${randomBytes(9).toString('hex')}`, type: 'message', role: 'assistant', model, content, stop_reason: ended(j.choices?.[0]?.finish_reason, calls.length), stop_sequence: null, usage: used(j.usage) };
}
/* The answer as it comes, piece by piece. Words go on at once; a tool is passed on when all of it is there. */
export async function* pour(chunks, model, names, kept, about) {
  yield ['message_start', { message: { id: `msg_${randomBytes(9).toString('hex')}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: about, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }];
  let at = 0, open = false, why = null, usage = null, out = 0; const calls = [];
  for await (const j of chunks) {
    if (j.error) { yield ['error', { error: { type: 'api_error', message: String(j.error.message || j.error).slice(0, 400) } }]; return; } if (j.usage) usage = j.usage; const c = j.choices?.[0]; if (!c) continue; if (c.finish_reason) why = c.finish_reason; const d = c.delta || {};
    if (d.content) { const t = text(d.content); if (t) { if (!open) { open = true; yield ['content_block_start', { index: at, content_block: { type: 'text', text: '' } }]; } out += t.length; yield ['content_block_delta', { index: at, delta: { type: 'text_delta', text: t } }]; } }
    for (const t of d.tool_calls || []) { let i = t.index ?? (t.id ? calls.findIndex(x => x?.id === t.id) : calls.length - 1); if (i < 0) i = calls.length; if (t.index === undefined && t.id && !calls[i]) i = calls.length; const x = calls[i] ||= { id: '', function: { name: '', arguments: '' } }; if (t.id) x.id = t.id; if (t.function?.name) x.function.name = t.function.name; x.function.arguments += t.function?.arguments || ''; if (t.extra_content) x.extra_content = t.extra_content; }
  }
  if (open) { yield ['content_block_stop', { index: at }]; at++; } const all = calls.filter(Boolean);
  if (!why && !all.length && !open) { yield ['error', { error: { type: 'api_error', message: 'The service ended without an answer.' } }]; return; }
  for (const t of all) { const { input, ...b } = call(t, names, kept); yield ['content_block_start', { index: at, content_block: { ...b, input: {} } }]; yield ['content_block_delta', { index: at, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }]; yield ['content_block_stop', { index: at++ }]; }
  yield ['message_delta', { delta: { stop_reason: ended(why, all.length), stop_sequence: null }, usage: usage ? used(usage) : { output_tokens: Math.ceil(out / 4) } }]; yield ['message_stop', {}];
}
export async function* events(stream) {
  let rest = ''; const read = new TextDecoder(), lines = function* (all) { for (const l of all) { const t = l.trim(); if (t.startsWith('data:') && t.slice(5).trim() !== '[DONE]') try { yield JSON.parse(t.slice(5)); } catch { /* a line that is no piece of the answer */ } } };
  for await (const b of stream) { rest += read.decode(b, { stream: true }); const all = rest.split('\n'); rest = all.pop(); yield* lines(all); } yield* lines([rest]);
}
const TYPES = { 400: 'invalid_request_error', 401: 'authentication_error', 403: 'permission_error', 404: 'not_found_error', 413: 'request_too_large', 429: 'rate_limit_error', 529: 'overloaded_error' };
export const wrong = (status, said) => { said = String(said || `error ${status}`).slice(0, 500); const long = [400, 413].includes(status) && /context.{0,20}(length|window)|too (long|large|many tokens)|maximum.{0,30}tokens/i.test(said) && !/max_tokens|completion/i.test(said); return { type: 'error', error: { type: TYPES[status] || 'api_error', message: long ? `prompt is too long: ${said}` : said } }; };

export class Bridge {
  constructor(find, asking = fetch) { this.find = find; this.asking = asking; this.token = randomBytes(24).toString('hex'); this.kept = new Map(); this.blind = new Set(); this.port = 0; }
  /* listens only on this computer, and never keeps the program alive */
  open() { return this.ready ||= new Promise((ok, no) => { const s = this.server = http.createServer((q, r) => this.serve(q, r).catch(e => { if (!r.headersSent) r.writeHead(502, { 'content-type': 'application/json' }); if (!r.writableEnded) r.end(JSON.stringify(wrong(502, e.name === 'AbortError' ? 'Stopped.' : 'The service cannot be reached.'))); })); s.unref(); s.once('error', e => { this.ready = null; no(e); }); s.listen(0, '127.0.0.1', () => { this.port = s.address().port; ok(this.port); }); }); }
  close() { this.server?.closeAllConnections(); this.server?.close(); this.server = this.ready = null; this.port = 0; }
  send(c, body, signal) { return this.asking(`${c.base}/chat/completions`, { method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/json', ...(c.key ? { authorization: `Bearer ${c.key}` } : {}) }, body: JSON.stringify(body) }); }
  known(q) { const has = Buffer.from(String(q.headers.authorization || '').replace(/^Bearer /, '')), want = Buffer.from(this.token); return has.length === want.length && timingSafeEqual(has, want) && !q.headers.origin && /^127\.0\.0\.1(:\d+)?$/.test(q.headers.host || ''); }
  async serve(q, r) {
    const say = (status, o, more) => { r.writeHead(status, { 'content-type': 'application/json', ...more }); r.end(JSON.stringify(o)); }; if (!this.known(q)) return say(401, wrong(401, 'Not allowed.'));
    const [, id, rest] = new URL(q.url, 'http://x').pathname.match(/^\/([\w-]+)(\/v1\/messages(?:\/count_tokens)?)$/) || [], c = id && this.find(id); if (q.method !== 'POST' || !c) return say(404, wrong(404, 'Not found.'));
    const parts = []; let size = 0; for await (const b of q) { if ((size += b.length) > 40e6) return say(413, wrong(413, 'This message is too large.')); parts.push(b); } let body; try { body = JSON.parse(Buffer.concat(parts)); } catch { return say(400, wrong(400, 'Not readable.')); }
    const about = guess([body.system, body.messages, body.tools]); if (rest.endsWith('count_tokens')) return say(200, { input_tokens: about });
    const stop = new AbortController(), eyes = `${c.id} ${body.model}`; r.on('close', () => stop.abort());
    const go = async blind => { const q = ask(body, { kept: this.kept, gemini: c.kind === 'gemini', blind }), a = await this.send(c, q.body, stop.signal); return { names: q.names, a, t: a.ok ? '' : await a.text(), pictures: !blind && q.body.messages.some(m => Array.isArray(m.content)) }; };
    let { names, a, t, pictures } = await go(this.blind.has(eyes) || !!c.blind?.includes(body.model));
    /* the list of a service does not always say it: then its refusal does, and the same message goes again without them */
    if (pictures && refused(a.status, t)) { ({ names, a, t } = await go(true)); if (a.ok) this.blind.add(eyes); }
    if (!a.ok) { let j = null; try { j = JSON.parse(t); } catch { /* a web page */ } if (Array.isArray(j)) j = j[0]; const said = [j?.error?.message, j?.error, j?.message, j?.detail].find(x => typeof x === 'string'), wait = a.headers.get('retry-after'); return say(a.status, wrong(a.status, said || (/^\s*</.test(t) ? '' : t)), wait ? { 'retry-after': wait } : {}); }
    if (!body.stream) return say(200, answer(await a.json(), body.model, names, this.kept));
    r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); const tell = (type, o = {}) => { if (!r.writableEnded) r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`); }, alive = setInterval(() => tell('ping'), 10000);
    try { for await (const [type, o] of pour(events(a.body), body.model, names, this.kept, about)) tell(type, o); } catch (e) { tell('error', { error: { type: 'api_error', message: e.name === 'AbortError' ? 'Stopped.' : 'The connection to the service broke off.' } }); } finally { clearInterval(alive); r.end(); }
  }
}
