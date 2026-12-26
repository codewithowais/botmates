/* What each agent did, also when it was started from Claude Code itself. Claude Code keeps a small note beside every helper chat:
   ~/.claude/projects/<folder>/<chat>/subagents/agent-<id>.meta.json. Only read, never changed. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const list = d => { try { return fs.readdirSync(d); } catch { return []; } };
const notes = new Map();   /* a finished note does not change any more */
const QUIET = 3 * 60000;

export function pastWork(folders, { dir = root(), now = Date.now(), each = 12 } = {}) {
  const by = Object.create(null);
  for (const folder of new Set(folders)) {
    const home = path.join(dir, folder.replace(/[^A-Za-z0-9]/g, '-'));
    for (const session of list(home)) {
      if (!/^[0-9a-f-]{36}$/i.test(session)) continue; const at = path.join(home, session, 'subagents');
      for (const f of list(at)) {
        const id = f.match(/^agent-([A-Za-z0-9_-]+)\.meta\.json$/)?.[1]; if (!id) continue;
        try {
          const file = path.join(at, f); let n = notes.get(file); if (!n) { n = JSON.parse(fs.readFileSync(file, 'utf8')); if (n.finished) notes.set(file, n); }
          const changed = fs.statSync(path.join(at, `agent-${id}.jsonl`)).mtimeMs; if (!n.agentType) continue;
          (by[n.agentType] ||= []).push({ id, session, job: String(n.description || 'Work without a title').slice(0, 160), at: changed, state: n.finished ? 'done' : now - changed < QUIET ? 'running' : 'stopped' });
        } catch { /* being written, or gone */ }
      }
    }
  }
  for (const k of Object.keys(by)) by[k] = by[k].sort((a, b) => b.at - a.at).slice(0, each);
  return by;
}
