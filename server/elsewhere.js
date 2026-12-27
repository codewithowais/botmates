/* Claude Code notes each running chat in ~/.claude/sessions/<pid>.json. Used so that one chat is never written from two places at once. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAC, WIN, goTo, quote, steps } from './platform.js';

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export function openElsewhere(sessionId, mine = false, dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions')) {
  let files = []; try { files = fs.readdirSync(dir).filter(f => /^\d+\.json$/.test(f)); } catch { return null; }
  for (const f of files) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    if (s.sessionId !== sessionId || !alive(s.pid) || (mine && /^sdk/.test(s.entrypoint || ''))) continue;
    return { busy: s.status !== 'idle', app: s.entrypoint === 'claude-desktop' ? 'the Claude app' : /^sdk/.test(s.entrypoint || '') ? 'another BotMates' : 'Claude Code' };
  }
  return null;
}
export const resumeCommand = (folder, chat, phone = false, win = WIN) => steps([goTo(folder, win), `${phone && MAC ? 'caffeinate -i ' : ''}claude${chat.agent ? ` --agent ${quote(chat.agent, win)}` : ''} --resume ${chat.sessionId}${phone ? ` --remote-control ${quote((chat.outside || chat.title || 'BotMates').slice(0, 60), win)}` : ''}`], win);
