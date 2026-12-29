/* Screenshots for QA when Claude Code's sandbox stops a browser. BotMates takes the picture (server/camera.js), and the sandbox stays on.
   Nothing that agents wrote ever runs outside the sandbox for a picture, except the page itself inside the browser. Plain pages are shown from a copy. An app with a server of its own is never started here:
   the agent starts it inside its sandbox, where it may listen on a port, and names the port. It is shown only when this very task started the program behind it (server/listens.js).
   (Asking the owner for a yes to start it outside was tried and taken out: between the yes and the start, and after it, the agent can change what runs.)
   The agent asks for a path, a port, a size and what to do on the page (server/hands.js), nothing else. It names no address, no command, no file and no browser. */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { sdk, z } from './kit.js';
import { guess, pageIn, pages } from './preview.js';
import { copyFolder, placeOf } from './platform.js';
import { findBrowser, snap } from './camera.js';
import { DOES, MOST, stepsOf } from './hands.js';
import { listener } from './listens.js';

export const SIZE = { width: [320, 1920, 1280], height: [320, 3000, 800] };
/* The page inside the app. Anything that could be read as another address is refused, not repaired. */
export function pathOf(p, base = 'http://localhost:1') {
  p = p === undefined ? '/' : p; if (typeof p !== 'string' || p.length > 500 || !p.startsWith('/') || p.startsWith('//') || /[\\\x00-\x20\x7f]/.test(p)) throw new Error('Give the path of a page in this app, for example /students. No address, no spaces.');
  const u = new URL(p, base); if (u.origin !== base) throw new Error('That is not a page of this app.'); return u.pathname + u.search + u.hash;
}
export const sizeOf = (kind, n) => { const [min, max, usual] = SIZE[kind]; if (n === undefined) return usual; if (!Number.isInteger(n) || n < min || n > max) throw new Error(`The ${kind} must be between ${min} and ${max}.`); return n; };
export const portOf = n => { if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('The port must be a number between 1024 and 65535: the one your app listens on.'); return n; };
export const fromOf = n => { if (n === undefined) return 0; if (!Number.isInteger(n) || n < 0 || n > 30000) throw new Error('The place to begin must be between 0 and 30000.'); return n; };
/* The picture gets its name here, and lies in the proof folder of the project, nowhere else. */
export function keep(root, id, at, width, png) {
  const home = path.join(fs.realpathSync.native(root), id); fs.mkdirSync(home, { recursive: true }); if (fs.realpathSync.native(home) !== home) throw new Error('The proof folder leads somewhere else.');
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('The browser gave no picture.');
  const name = `${at.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'start'}-${width}-${randomBytes(4).toString('hex')}.png`, f = path.join(home, name); fs.writeFileSync(f, png, { flag: 'wx', mode: 0o600 }); return f;
}
/* The folder of the task must still be the folder that BotMates made, in its place, and no link to another one. Says which folder it is. */
const MOVED = 'The folder of this task is not in its place any more, so no picture is taken.';
export function itself(dir) { let s; try { s = fs.lstatSync(dir); } catch { /* gone */ } const up = placeOf(path.dirname(dir)); if (!s?.isDirectory() || path.dirname(placeOf(dir)) !== up) throw new Error(MOVED); return `${s.dev} ${s.ino}`; }
/* A folder without the right to write in it cannot be emptied, so it gets that first. Links are never followed. */
const open = d => { fs.chmodSync(d, 0o700); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) open(path.join(d, e.name)); };
const clear = d => { const go = () => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); try { go(); } catch { try { open(d); go(); } catch { /* tidied before the next picture */ } } };
const STOPPED = 'The work was stopped, so there is no picture.';

export class Pictures {
  /* room: a folder of BotMates that agents cannot write to */
  constructor(room, { browser = findBrowser, shoot = snap, whose = listener, copy = (from, to) => copyFolder(from, to, false, true) } = {}) { Object.assign(this, { room, browser, shoot, copy, whose }); this.jobs = new Map(); this.line = Promise.resolve(); }
  /* job: { id, dir, root, project, command, pid: this task's Claude Code, off() -> the chat was stopped or closed }. One picture at a time. */
  take(job, want) {
    const cut = new AbortController(), mine = this.jobs.get(job.id) || new Set(); this.jobs.set(job.id, mine.add(cut)); const go = () => { if (cut.signal.aborted || job.off?.()) throw new Error(STOPPED); };
    const p = this.line.then(() => this.one(job, want, cut.signal, go)); this.line = p.catch(() => {});
    return p.finally(() => { mine.delete(cut); if (!mine.size && this.jobs.get(job.id) === mine) this.jobs.delete(job.id); });
  }
  async one(job, { path: at, port, width, height, dark, from, steps } = {}, signal, go) {
    at = pathOf(at); width = sizeOf('width', width); height = sizeOf('height', height); fromOf(from); steps = stepsOf(steps); if (port !== undefined) portOf(port); go();
    const browser = this.browser(); if (!browser) throw new Error('No Chrome, Edge, Chromium or Brave was found on this computer, so no picture can be taken. Say so in your report.');
    fs.mkdirSync(this.room, { recursive: true, mode: 0o700 }); for (const d of fs.readdirSync(this.room)) if (d.startsWith('shot-')) clear(path.join(this.room, d));   /* left behind by a crash */
    const own = fs.mkdtempSync(path.join(this.room, 'shot-')), still = path.join(own, 'app'); let s;
    const shootAt = async (port, more) => { const base = `http://localhost:${port}`, home = path.join(own, 'browser'); fs.mkdirSync(home, { mode: 0o700 }); const shot = await this.shoot({ browser, home, port, url: base + pathOf(at, base), width, height, dark: dark === true, from: fromOf(from), steps, signal, ...more }); go(); return shot; };
    const kept = shot => ({ file: keep(job.root, job.project, at, width, shot.png), status: shot.status, at: shot.at, refused: shot.refused, did: shot.did, said: shot.said || [], width, height });
    try {
      if (port !== undefined) {
        const mine = await this.whose(port, job.pid); go(); const shot = await shootAt(port, { host: mine.host }), now = await this.whose(port, job.pid); if (now.key !== mine.key) throw new Error('Meanwhile another program answers on this port, so the picture was thrown away. Try again.');
        return kept(shot);
      }
      /* The files as they are now, in a place the agent cannot change. In the live copy it could put a link to a private file in the way in the moment between the check of a file and its reading,
         and get a picture of something its own sandbox does not let it read. Links are copied as links, and lead nowhere outside. */
      const was = itself(job.dir); await this.copy(job.dir, still); go(); if (itself(job.dir) !== was || !fs.lstatSync(still).isDirectory()) throw new Error(MOVED);
      if (job.command || guess(still)) throw new Error('This app has a start command, so it needs a program of its own, and BotMates runs none for a picture. Start it yourself, inside your sandbox: Bash with run_in_background: true, PORT set to a free number, and test data only. Wait until it answers, then call this tool again with that number as "port".');
      if (!pageIn(still)) throw new Error('There is no index.html, so there is no page to show.');
      s = await pages(still); go(); return kept(await shootAt(s.port, { first: s.url }));
    } finally { s?.end(); clear(own); }
  }
  /* also the ones that still wait in line */
  stop(id) { for (const c of this.jobs.get(id) || []) c.abort(); }
  closeAll() { for (const id of [...this.jobs.keys()]) this.stop(id); }
}

/* The tool the agents see. job() describes this task; it is asked each time, because the project's settings may have changed. */
/* projects: their names, when the task has a copy of several (server/linked.js) */
export function pictureServer(pictures, job, projects) {
  return sdk.createSdkMcpServer({ name: 'app', version: '1.0.0', alwaysLoad: true, tools: [
    sdk.tool('picture', 'Takes a screenshot of one page of the app in this task\'s copy, in a real browser, and saves it as proof, also when the sandbox stops your own browser. Plain pages (an index.html with its scripts and styles) need nothing else. An app with a server of its own: start it first with Bash and run_in_background: true, then give its port. Each call opens the page in an empty browser, nobody signed in, does your steps one after the other and then takes the picture, so one call holds a whole test: sign in, write, click, open another page, reload, read. You also get what became of each step, the errors of the page and its words at the end. Look at the picture with Read before you use it.',
      { ...(projects ? { project: z.enum(projects).describe('the project the page belongs to') } : {}), path: z.string().optional().describe('page in the app, such as /about.html; the start page if left out'), port: z.number().optional().describe('only for an app with a server of its own: the port of the one you started'), width: z.number().optional().describe('320 to 1920, usually 1280, or 390 for a phone'), height: z.number().optional().describe('320 to 3000, usually 800'), from: z.number().optional().describe('for a long page: how many pixels from the top the picture begins, usually 0'), dark: z.boolean().optional().describe('true shows the page as somebody with a dark screen sees it'),
        steps: z.array(z.object({ do: z.enum(DOES), on: z.string().optional().describe('for click, write and choose: the words on the thing (its text, label or placeholder), or a CSS selector'), text: z.string().optional().describe('what to write or to choose; for press the key, such as Enter; for open the path of the page'), ok: z.boolean().optional().describe('false answers a question box of the page with Cancel, otherwise OK') })).max(MOST).optional().describe('what to do on the page before the picture, like a person') },
      async a => {
        try {
          const r = await pictures.take(job(a.project), a), notes = [r.status >= 400 && `The page answered with ${r.status}, so this may be an error page.`, r.at !== pathOf(a.path) && `The page went on to ${r.at.slice(0, 200)}.`, r.refused.length && `Refused, because only this app may be opened: ${r.refused.slice(0, 5).join(', ')}.`, ...r.said].filter(Boolean);
          return { content: [{ type: 'text', text: [`Saved: ${r.file}`, `${r.width} x ${r.height}${a.dark ? ', dark' : ''}${a.from ? `, from ${a.from}` : ''}`, ...notes, ...(r.did ? ['', ...r.did.lines, ...(r.did.failed ? ['The steps after it were not done.'] : []), ...(a.steps.at(-1).do === 'read' && !r.did.failed ? [] : ['', 'The words on the page now:', r.did.words])] : [])].join('\n') }] };
        } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
      }, { searchHint: 'screenshot of the app in a browser, proof picture for QA' }),
  ] });
}
