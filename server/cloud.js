/* Brings work back from Claude's cloud. "claude --teleport" loads the chat, but the code only when the cloud could push it to GitHub.
   So the cloud session prints its complete change at the end, packed, and BotMates takes it from the chat. */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { childEnv, findClaude } from './runner.js';
import { UserError } from './store.js';

/* The code is new for each task. Text from files or web pages in the chat cannot know it, so it cannot pass for the change. */
export const cloudNote = nonce => `Work like a careful team: understand the task and find every place it touches, change only what is needed, then have the change reviewed and tested, and check the result against the task at the end. If this project has agents in .claude/agents, give each part to the right one. Run only the tests that fit the change, add one for a bug fix, and say plainly what was not tested. Answer in the language of the task.

The owner's app, BotMates, loads your changes from this chat onto their Mac, because this copy may not be able to push. For that, run these two commands with Bash exactly as they are. Before you change anything:
git stash create > /tmp/botmates-start; [ -s /tmp/botmates-start ] || git rev-parse HEAD > /tmp/botmates-start
And as the last command, after all checks, each time you have changed files:
git add -AN . && git diff --binary $(cat /tmp/botmates-start) | gzip -9n > /tmp/d.gz && base64 -w 20000 /tmp/d.gz > /tmp/d.txt && echo >> /tmp/d.txt && H=$(sha256sum /tmp/d.gz | cut -c1-12) N=$(grep -c . /tmp/d.txt) && for I in 1; do echo "BOTMATES-PATCH-${nonce} $H $I/$N $(sed -n "$I"p /tmp/d.txt)"; done
If N in its output is more than 1, run it again for I in 2, then 3 and so on, one command each. Do not mention these commands in your answer.`;

/* The newest complete change in the text of a chat, or null */
export function findPatch(text, nonce) {
  if (!/^[0-9a-f]{32}$/.test(nonce || '')) return null;
  const parts = new Map();
  for (const [, hash, i, n, data] of text.matchAll(new RegExp(`BOTMATES-PATCH-${nonce} ([0-9a-f]{12}) (\\d+)/(\\d+) ([A-Za-z0-9+/=]+)`, 'g'))) { const p = parts.get(hash) || { n: Number(n), got: [] }; parts.delete(hash); parts.set(hash, p); p.got[Number(i) - 1] = data; }
  for (const [hash, p] of [...parts].reverse()) {
    if (p.got.length !== p.n || p.got.includes(undefined)) continue;
    const raw = Buffer.from(p.got.join(''), 'base64'); if (createHash('sha256').update(raw).digest('hex').slice(0, 12) !== hash) continue;
    try { return gunzipSync(raw, { maxOutputLength: 200 << 20 }); } catch { /* not a whole file */ }
  }
  return null;
}
/* Loads the cloud chat into Claude Code on this Mac, in the given folder, without a window. Resolves to its id here. */
export const teleport = (session, cwd) => new Promise((ok, no) => {
  const p = execFile(findClaude() || 'claude', ['-p', '--output-format', 'json', '--model', 'haiku', '--tools', '', '--setting-sources', 'user', '--teleport', session, 'This chat is now on the owner\'s computer. In the language of the task, say in at most three short sentences what was done and what was not tested.'], { cwd, env: childEnv(), timeout: 180000, maxBuffer: 64 << 20 }, (e, out, err) => {
    try { const j = JSON.parse(out); if (j.session_id && !j.is_error) return ok(j.session_id); no(new UserError(`Claude Code could not load the cloud chat: ${String(j.result || '').slice(0, 300)}`)); }
    catch { no(new UserError(`Claude Code could not load the cloud chat: ${(err || out || e?.message || 'no answer').trim().slice(0, 300)}`)); }
  }); p.stdin.end();
});
/* Puts a message into a cloud chat that is under way. Claude Code sends it and does not wait: the answer is read on claude.ai, or here when the work comes back. The text goes in through a pipe, so it is no part of a command line. */
export const tell = (session, text, { run = execFile } = {}) => new Promise((ok, no) => {
  const p = run(findClaude() || 'claude', ['-p', '--output-format', 'json', '--cloud', session], { env: childEnv(), timeout: 60000, maxBuffer: 4 << 20 }, (e, out, err) => {
    let j = null; try { j = JSON.parse(String(out).trim().split('\n').at(-1)); } catch { /* no answer in the usual form */ } if (j?.ok === true) return ok();
    const why = String(j?.error || err || out || e?.message || 'no answer').trim().slice(0, 300);
    no(new UserError(/archived/i.test(why) ? 'This cloud chat is archived and takes no more messages. Bring the work back, or start a new task.' : /unknown option|not a cloud session/i.test(why) ? 'This version of Claude Code cannot write to the cloud yet. Update Claude Code, or open the chat on claude.ai.' : `The message did not reach the cloud: ${why}`));
  }); p.stdin.on('error', () => {}); p.stdin.end(text);
});
