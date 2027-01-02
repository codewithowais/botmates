/* A saved chat with everything in it. When a chat grows too long Claude Code goes on from a summary, and from then on it only gives back
   what came after. The words before that are still in its file, so they are read there: nothing the owner has seen may be gone. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { kit } from './kit.js';

const SUMMARY = /^\s*This session is being continued from a previous conversation/, words = m => { const c = m.message?.content; return typeof c === 'string' ? c : (c || []).filter(b => b.type === 'text').map(b => b.text).join('\n'); };
const HOME = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
async function fileOf(id, root) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null; let best = null;
  for (const d of await fs.promises.readdir(root).catch(() => [])) { const f = path.join(root, d, `${id}.jsonl`), s = await fs.promises.stat(f).catch(() => null); if (s?.isFile() && !(best?.at >= s.mtimeMs)) best = { f, at: s.mtimeMs }; } return best?.f || null;
}
export async function wholeSession(id, { read = async id => (await kit()).getSessionMessages(id), root = HOME() } = {}) {
  const rest = await read(id), first = rest.findIndex(m => m.type === 'user' && SUMMARY.test(words(m))); if (first < 0) return rest;
  const file = await fileOf(id, root), text = file && await fs.promises.readFile(file, 'utf8').catch(() => ''); if (!text) return rest;
  const all = new Map(), order = []; for (const line of text.split('\n')) if (line) try { const m = JSON.parse(line); if (m.uuid && !all.has(m.uuid)) { all.set(m.uuid, m); order.push(m); } } catch { /* a line cut off in the middle */ }
  /* from the summary back to the first message; at each summary the way goes on with what was said before it */
  /* Claude Code sometimes names a message there that it never wrote down. Then it is the last one of this chat that stands before the summary in the file. */
  const lastBefore = cut => { const at = order.indexOf(cut); return order.findLast((m, k) => k < at && !m.isSidechain && (m.type === 'user' || m.type === 'assistant')); };
  const way = new Set(), marks = new Set(); for (let m = all.get(rest[first].uuid); m && !way.has(m.uuid);) { way.add(m.uuid); const cut = m.subtype === 'compact_boundary'; if (cut) marks.add(m.uuid); m = cut ? all.get(m.logicalParentUuid || m.parentUuid) || lastBefore(m) : all.get(m.parentUuid); }
  if (!marks.size) return rest;
  /* steps made side by side hang on the same answer, but only one of them lies on the way */
  const answers = new Set(order.filter(m => way.has(m.uuid) && m.type === 'assistant').map(m => m.message?.id).filter(Boolean)), used = new Set(); for (const m of order) if (m.type === 'assistant' && (way.has(m.uuid) || answers.has(m.message?.id))) { way.add(m.uuid); for (const b of Array.isArray(m.message.content) ? m.message.content : []) if (b.type === 'tool_use') used.add(b.id); }
  const later = new Set(rest.map(m => m.uuid)), before = order.filter(m => marks.has(m.uuid) || !later.has(m.uuid) && !m.isSidechain && !m.isMeta && !m.isCompactSummary && (m.type === 'user' || m.type === 'assistant') && (way.has(m.uuid) || Array.isArray(m.message?.content) && m.message.content.some(b => b.type === 'tool_result' && used.has(b.tool_use_id))));
  return [...before.map(m => marks.has(m.uuid) ? { type: 'shortened', uuid: m.uuid, timestamp: m.timestamp } : { type: m.type, uuid: m.uuid, message: m.message, timestamp: m.timestamp, parent_tool_use_id: null }), ...rest.filter(m => !(m.type === 'user' && SUMMARY.test(words(m))))];
}
