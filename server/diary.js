/* What went wrong, kept on this computer, so that an error can still be read after a restart. Nothing is sent anywhere: the owner sees the text, and copies it if they want to ask for help. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { format } from 'node:util';
import { cleaner } from './report.js';

const MOST = 500000, LINES = 60;
const NAME = 'errors.log', BEFORE = 'errors.before.log';
/* the link of the page holds the word that opens BotMates */
/* Keys go before the text is cut and before it reaches the disk: half a key would not be recognised later, and a file is read by more than one program. */
const clean = cleaner([]), secret = t => t.replace(/([?&#]?\bkey=)[\w.-]+/gi, '$1…').replace(/\b[0-9a-f]{64}\b/gi, '…');

export class Diary {
  constructor(dataDir, { most = MOST } = {}) { this.file = path.join(dataDir, NAME); this.before = path.join(dataDir, BEFORE); this.most = most; }
  /* never throws: a full disk must not make one error into two */
  note(...words) {
    try {
      const text = `${new Date().toISOString()} ${clean(secret(format(...words))).slice(0, 8000)}\n`;
      if ((fs.statSync(this.file, { throwIfNoEntry: false })?.size || 0) + text.length > this.most) fs.renameSync(this.file, this.before);
      fs.appendFileSync(this.file, text, { mode: 0o600 });
    } catch { /* it still stands in the output of the program */ }
  }
  /* Everything the program reports as an error, and what ends it. The program itself goes on, or ends, exactly as it did before. */
  listen(version) {
    const say = console.error; console.error = (...a) => { this.note(...a); say(...a); };
    process.on('uncaughtExceptionMonitor', (e, from) => this.note(`BotMates ended (${from}):`, e));
    this.note(`BotMates ${version} begins`);
  }
  last(n = LINES) { const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }; return `${read(this.before)}${read(this.file)}`.trimEnd().split('\n').filter(Boolean).slice(-n); }
}

/* The page the owner can send to somebody: no names of projects, no words of chats, no paths and no keys. */
export function troubleText({ version, diary, projects = [], counts = {}, connections = [], claude = '' }) {
  return cleaner(projects)([`BotMates ${version}`, `System: ${process.platform} ${process.arch}, ${os.release()}`, `Node ${process.versions.node}, ${process.env.BOTMATES_PACKED ? 'downloaded app' : 'from the code'}`, `Claude Code: ${claude || 'not found'}`,
    `Models: ${connections.length ? connections.join(', ') : 'only Claude'}`, `Projects ${counts.projects || 0}, chats and tasks ${counts.chats || 0}`, `Memory: ${Math.round(process.memoryUsage().rss / 1e6)} MB, open for ${Math.round(process.uptime() / 60)} min`, '', 'Last errors and starts:', ...(diary.last().length ? diary.last() : ['none'])].join('\n'));
}
