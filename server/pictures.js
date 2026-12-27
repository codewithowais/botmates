/* Screenshots for QA when Claude Code's sandbox stops a browser. BotMates starts the app of this task itself and takes the picture (server/camera.js); the sandbox stays on.
   The agent asks for a path and a size, nothing else. It names no address, no port, no command, no file and no browser.
   Plain pages are only read by BotMates' own small server. An app with a start command is a program the agents wrote, and here it runs outside the sandbox: so the owner sees that command and says yes first. */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { Previews, guess, pageIn } from './preview.js';
import { childEnv } from './shell.js';
import { findBrowser, snap } from './camera.js';
import { textOf } from './store.js';

export const SIZE = { width: [320, 1920, 1280], height: [320, 3000, 800] };
/* The page inside the app. Anything that could be read as another address is refused, not repaired. */
export function pathOf(p, base = 'http://localhost:1') {
  p = p === undefined ? '/' : p; if (typeof p !== 'string' || p.length > 500 || !p.startsWith('/') || p.startsWith('//') || /[\\\x00-\x20\x7f]/.test(p)) throw new Error('Give the path of a page in this app, for example /students. No address, no spaces.');
  const u = new URL(p, base); if (u.origin !== base) throw new Error('That is not a page of this app.'); return u.pathname + u.search + u.hash;
}
export const sizeOf = (kind, n) => { const [min, max, usual] = SIZE[kind]; if (n === undefined) return usual; if (!Number.isInteger(n) || n < min || n > max) throw new Error(`The ${kind} must be between ${min} and ${max}.`); return n; };
/* what a start command really runs, so the owner does not only read "npm run dev" */
export function runs(dir, command) { const m = /^(?:npm|pnpm|yarn|bun) (?:run )?([\w:.-]+)$/.exec(command); try { const s = m && JSON.parse(textOf(path.join(dir, 'package.json'))).scripts, all = s && ['pre' + m[1], m[1], 'post' + m[1]].map(n => s[n]).filter(x => typeof x === 'string'); return all?.length ? all.join('\n') : ''; } catch { return ''; } }
const CODE = /\.(m?[jt]sx?|cjs|html?|css|s[ac]ss|vue|svelte|astro|py|rb|php|go|rs|java|cs|ex|exs|erb|twig|ejs|hbs|pug)$|^package\.json$/i;
/* When the code was last changed: a picture must not show the app as it was before that. */
export function newest(dir) {
  let last = 0, left = 20000; const look = d => { let all; try { all = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of all) { if (left-- < 0) return; const f = path.join(d, e.name); if (e.isDirectory()) { if (!e.name.startsWith('.') && !['node_modules', 'venv', 'vendor', '__pycache__'].includes(e.name)) look(f); } else if (e.isFile() && CODE.test(e.name)) try { last = Math.max(last, fs.statSync(f).mtimeMs); } catch { /* just gone */ } } };
  look(dir); return last;
}
/* The picture gets its name here, and lies in the proof folder of the project, nowhere else. */
export function keep(root, id, at, width, png) {
  const home = path.join(fs.realpathSync.native(root), id); fs.mkdirSync(home, { recursive: true }); if (fs.realpathSync.native(home) !== home) throw new Error('The proof folder leads somewhere else.');
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('The browser gave no picture.');
  const name = `${at.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'start'}-${width}-${randomBytes(4).toString('hex')}.png`, f = path.join(home, name); fs.writeFileSync(f, png, { flag: 'wx', mode: 0o600 }); return f;
}

export class Pictures {
  constructor({ env = childEnv, browser = findBrowser, shoot = snap, idle = 180000, patience = 60000, answerIn = 300000 } = {}) {
    Object.assign(this, { browser, shoot, idle, answerIn }); this.apps = new Map(); this.line = Promise.resolve();
    this.previews = new Previews({ env, patience });   /* its own, so an app that the owner opened with "Try it", perhaps with real data, is never in a picture */
  }
  /* job: { id, dir, root, project, command, allow(command, runs) -> true or the reason why not }. One picture at a time. */
  take(job, want) { const p = this.line.then(() => this.one(job, want)); this.line = p.catch(() => {}); return p; }
  async one(job, { path: at, width, height } = {}) {
    at = pathOf(at); width = sizeOf('width', width); height = sizeOf('height', height);
    const browser = this.browser(); if (!browser) throw new Error('No Chrome, Edge, Chromium or Brave was found on this computer, so no picture can be taken. Say so in your report.');
    const app = await this.app(job); clearTimeout(app.idle);
    try {
      const base = `http://localhost:${app.port}`, shot = await this.shoot({ browser, port: app.port, url: base + pathOf(at, base), first: app.first, width, height });
      return { file: keep(job.root, job.project, at, width, shot.png), status: shot.status, at: shot.at, refused: shot.refused, width, height };
    } finally { app.idle = setTimeout(() => this.stop(job.id), this.idle); app.idle.unref?.(); }
  }
  async app(job) {
    const command = String(job.command || guess(job.dir)).trim(), was = this.apps.get(job.id), code = newest(job.dir);
    if (was && was.command === command && was.code === code && this.previews.view(job.id)?.state === 'open') return was;
    if (was) await this.stop(job.id);
    if (!command && !pageIn(job.dir)) throw new Error('BotMates does not know how this app starts: there is no start script in package.json and no index.html.');
    if (command) {
      const said = runs(job.dir, command), yes = await this.asked(job, command); if (yes !== true) throw new Error(`The app was not started, so there is no picture: ${yes} Go on without it, and say so in your report.`);
      if (runs(job.dir, command) !== said) throw new Error('The start command was changed while the owner was asked. Nothing was started.');
    }
    await this.previews.start(job.id, job.dir, command, path.join(path.dirname(job.dir), '.shots'));
    let v; while ((v = this.previews.view(job.id))?.state === 'starting') await new Promise(r => setTimeout(r, 150));
    if (v?.state !== 'open') { await this.previews.stop(job.id); throw new Error(`The app did not start: ${v?.error || 'it was stopped.'}`); }
    /* Only the port that BotMates chose. What an app prints about itself could name any other program on this computer. */
    const u = new URL(v.url), port = this.previews.all.get(job.id)?.given; if (u.protocol !== 'http:' || Number(u.port) !== port) { await this.previews.stop(job.id); throw new Error(`The app did not use the port it was given in the PORT setting (${port}). No picture is taken of another port. Let the app read PORT from the environment.`); }
    const app = { command, code, port, first: u.search ? v.url : '' }; this.apps.set(job.id, app); return app;
  }
  /* In "Work without asking" nobody may be there. The work goes on without the picture then. */
  async asked(job, command) {
    const quit = new AbortController(); let t; const late = new Promise(ok => { if (job.alone) { t = setTimeout(() => { ok('the owner did not answer in time.'); quit.abort(); }, this.answerIn); } });
    try { return await Promise.race([job.allow(command, runs(job.dir, command), quit.signal), late]); } finally { clearTimeout(t); }
  }
  async stop(id) { const a = this.apps.get(id); clearTimeout(a?.idle); this.apps.delete(id); await this.previews.stop(id); }
  closeAll() { for (const a of this.apps.values()) clearTimeout(a.idle); this.apps.clear(); this.previews.closeAll(); }
}

/* The tool the agents see. job() describes this task; it is asked each time, because the project's settings may have changed. */
export function pictureServer(pictures, job) {
  return createSdkMcpServer({ name: 'app', version: '1.0.0', alwaysLoad: true, tools: [
    tool('picture', 'Takes a screenshot of one page of the app in this task\'s copy and saves it as proof. BotMates starts the app itself and uses a browser on the owner\'s computer, so it also works when the sandbox stops your own browser. It cannot click, type or sign in, and the app starts with empty data. Look at the picture with Read before you use it.',
      { path: z.string().optional().describe('page in the app, such as /students; the start page if left out'), width: z.number().optional().describe('320 to 1920, usually 1280, or 390 for a phone'), height: z.number().optional().describe('320 to 3000, usually 800') },
      async a => {
        try {
          const r = await pictures.take(job(), a), notes = [r.status >= 400 && `The app answered with ${r.status}, so this may be an error page.`, r.at !== pathOf(a.path) && `The app went on to ${r.at.slice(0, 200)}.`, r.refused.length && `Refused, because only this app may be opened: ${r.refused.slice(0, 5).join(', ')}.`].filter(Boolean);
          return { content: [{ type: 'text', text: [`Saved: ${r.file}`, `${r.width} x ${r.height}`, ...notes].join('\n') }] };
        } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
      }, { searchHint: 'screenshot of the app in a browser, proof picture for QA' }),
  ] });
}
