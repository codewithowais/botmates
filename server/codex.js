/* Runs OpenAI's Codex with the login it has on this computer, and tells BotMates about it in the same form as Claude Code does.
   Codex works alone, not as a team, and inside its own sandbox: it can change files only in the folder it is given. */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { cleanUserText } from './messages.js';
import { findProgram, guard } from './platform.js';

const JS = path.join('@openai', 'codex', 'bin', 'codex.js'), find = () => findProgram('codex', [JS]);
/* On Windows npm leaves a script instead of a program; Node runs it, and the Node inside the desktop app is told to be one */
const start = file => file.endsWith('.js') ? [process.execPath, [file], process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}] : [file, [], {}];
const ask = (file, args, done) => { const [cmd, first, env] = start(file); execFile(cmd, [...first, ...args], { timeout: 8000, windowsHide: true, env: { ...process.env, ...env } }, done); };
/* 'missing', 'broken', 'signedout' or 'ready' */
export const codexState = (file = find()) => new Promise(done => {
  if (!file) return done('missing');
  ask(file, ['--version'], e => e ? done('broken') : ask(file, ['login', 'status'], e2 => done(e2 ? 'signedout' : 'ready')));
});

/* Codex keeps its own memory of a chat. What was said is also kept here, so the chat can be read again. */
export class CodexChats {
  constructor(dataDir) { this.dir = path.join(dataDir, 'codex'); }
  file(id) { return path.join(this.dir, `${id}.jsonl`); }
  has(id) { return /^[0-9a-f-]{36}$/i.test(id || '') && fs.existsSync(this.file(id)); }
  read(id) { return fs.readFileSync(this.file(id), 'utf8').split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }); }
  keep(id, m) { fs.mkdirSync(this.dir, { recursive: true }); fs.appendFileSync(this.file(id), JSON.stringify({ uuid: randomUUID(), timestamp: new Date().toISOString(), ...m }) + '\n', { mode: 0o600 }); }
}

const TOOLS = { command_execution: i => ['Bash', { command: i.command }], file_change: i => ['Edit', { file_path: i.changes?.map(c => c.path).join(', ') || 'files', old_string: '', new_string: (i.changes || []).map(c => `${c.kind}: ${c.path}`).join('\n') }], mcp_tool_call: i => [`mcp__${i.server}__${i.tool}`, i.arguments || {}], web_search: i => ['WebSearch', { query: i.query }] };
/* what went wrong, in words that say what to do */
const trouble = (last, all) => /not logged in|log ?in again|codex login|please log ?in|unauthorized|\b401\b|(token|session)\b.{0,40}\b(expired|revoked|invalid)/i.test(all) ? 'Codex is signed out on this computer. Open Terminal, run "codex login", and send your message again.'
  : /stream disconnected|error sending request|dns error|failed to lookup|connection (refused|reset|failed)|network|timed out/i.test(all) ? 'Codex has no connection to its service. Check the internet, then send your message again.'
    : last ? `Codex stopped: ${last.slice(0, 400)}` : 'Codex stopped in the middle of this. What was done so far is saved. Send a message and it goes on.';
const said = i => i.aggregated_output || i.error?.message || (typeof i.result === 'string' ? i.result : i.result ? JSON.stringify(i.result) : i.status || 'done');

/* For somebody who only looks (server/opinion.js): no search on the web, no instructions from the files that are looked at, and nothing of the owner's own setup, where tools of other services may be. An older Codex stops at a flag it does not know, so its help is asked first. */
const alone1 = file => new Promise(done => ask(file, ['exec', '--help'], (e, out) => done(['-c', 'web_search="disabled"', '-c', 'project_doc_max_bytes=0', ...['--ignore-user-config', '--ephemeral'].filter(f => String(out || '').includes(f))])));
/* prompt: the owner's messages as they come. write: may it change files? alone: only a look, see above */
export function codexQuery({ prompt, chats, sessionId, thread, onThread = () => {}, dir, extra = [], write, alone, model, rules, env, used, file = find() }) {
  const id = sessionId || randomUUID(), total = { inputTokens: used?.input || 0, outputTokens: used?.output || 0 }; let child = null, last, stopped = false, off = false;
  async function* turn(text) {
    const own = m => { chats.keep(id, m); return m; }, fail = result => ({ type: 'result', subtype: 'error_during_execution', is_error: true, result });
    own({ type: 'user', message: { content: cleanUserText(text) || text } });
    if (!file) return yield fail('Codex is not installed on this computer.');
    const flags = ['--json', '--skip-git-repo-check', '--sandbox', write() ? 'workspace-write' : 'read-only', '-C', dir, ...extra.flatMap(d => ['--add-dir', d]), ...(model ? ['-m', model] : []), ...(alone ? await alone1(file) : [])]; if (alone && off) return;   /* stopped while its help was asked */
    const [cmd, first, more] = start(file); child = spawn(cmd, [...first, 'exec', ...flags, ...(thread ? ['resume', thread, '-'] : ['-'])], { cwd: dir, env: { ...env, ...more }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); last = child.pid; guard(child);
    let err = '', bad = '', ended = null; const over = new Promise(r => { child.on('error', e => { err ||= e.message; r(1); }); child.on('close', r); });
    child.stderr.on('data', d => { err = (err + d).slice(-2000); }); child.stdin.on('error', () => {}); child.stdin.end(thread ? text : `${rules}\n\nThe owner's request:\n${text}`);
    const begun = new Set();
    for await (const line of createInterface({ input: child.stdout })) {
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (e.type === 'thread.started' && e.thread_id) onThread(thread = e.thread_id);
      else if (e.type === 'turn.failed' || e.type === 'error') bad = e.error?.message || e.message || 'Codex stopped.';
      else if (e.type === 'turn.completed') { ended = e.usage || {}; bad = ''; }   /* it says each time that it connects again; when it came to the end, that is over */
      else if (/^item\./.test(e.type || '') && e.item) {
        const i = e.item;
        if (i.type === 'agent_message' && e.type === 'item.completed' && i.text) yield own({ type: 'assistant', message: { content: [{ type: 'text', text: i.text }] } });
        else if (TOOLS[i.type]) {
          const t = `${thread || id}-${child.pid}-${i.id}`, [name, input] = TOOLS[i.type](i);
          if (!begun.has(t)) { begun.add(t); yield own({ type: 'assistant', message: { content: [{ type: 'tool_use', id: t, name, input }] } }); }
          if (e.type === 'item.completed') yield own({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: t, is_error: i.status === 'failed' || (i.exit_code ?? 0) !== 0, content: String(said(i)).slice(0, 20000) }] } });
        }
      }
    }
    const code = await over; child = null;
    if (stopped) { stopped = false; return yield { type: 'result', subtype: 'success' }; }
    if (bad || code || !ended) return yield fail(trouble(bad || err.trim().split('\n').at(-1) || '', bad || err));
    total.inputTokens += ended.input_tokens || 0; total.outputTokens += ended.output_tokens || 0;
    yield { type: 'result', subtype: 'success', modelUsage: { codex: { ...total } } };
  }
  const run = (async function* () { let first = true; for await (const m of prompt) { if (first) { first = false; yield { type: 'system', subtype: 'init', session_id: id }; } yield* turn(String(m.message.content)); } })();
  const end = () => { if (child) { stopped = true; child.kill('SIGINT'); const c = child; setTimeout(() => { if (c.exitCode === null) c.kill('SIGKILL'); }, 3000).unref(); } };
  return Object.assign(run, { pid: () => last, interrupt: async () => end(), close: () => { off = true; end(); }, setPermissionMode: async () => {}, setModel: async m => { model = m; } });
}
