/* Screenshots for QA when Claude Code's sandbox stops a browser. BotMates takes the picture (server/camera.js), and the sandbox stays on.
   Nothing that agents wrote ever runs outside the sandbox for a picture, except the page itself inside the browser. Plain pages are shown from a copy. An app with a server of its own is never started here:
   the agent starts it inside its sandbox, where it may listen on a port, and names the port. It is shown only when this very task started the program behind it (server/listens.js).
   (Asking the owner for a yes to start it outside was tried and taken out: between the yes and the start, and after it, the agent can change what runs.)
   The agent asks for a path, a port, a size and what to do on the page (server/hands.js), nothing else. It names no address, no command, no file and no browser. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { sdk, z } from './kit.js';
import { guess, pageIn, pages } from './preview.js';
import { clearAfter, copyFolder, identity, ownerless, placeOf } from './platform.js';
import { findBrowser, snap } from './camera.js';
import { DOES, MOST, PICTURES, fromOf, sizeOf, stepsOf } from './hands.js';
import { listener } from './listens.js';
import { packageTool } from './packages.js';

export { sizeOf };
/* The page inside the app. Anything that could be read as another address is refused, not repaired. */
export function pathOf(p, base = 'http://localhost:1') {
  p = p === undefined ? '/' : p; if (typeof p !== 'string' || p.length > 500 || !p.startsWith('/') || p.startsWith('//') || /[\\\x00-\x20\x7f]/.test(p)) throw new Error('Give the path of a page in this app, for example /students. No address, no spaces.');
  const u = new URL(p, base); if (u.origin !== base) throw new Error('That is not a page of this app.'); return u.pathname + u.search + u.hash;
}
export const portOf = n => { if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('The port must be a number between 1024 and 65535: the one your app listens on.'); return n; };
/* The picture gets its name here, and lies in the proof folder of the project, nowhere else. */
export function keep(root, id, at, width, png) {
  const home = path.join(fs.realpathSync.native(root), id); fs.mkdirSync(home, { recursive: true }); if (fs.realpathSync.native(home) !== home) throw new Error('The proof folder leads somewhere else.');
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('The browser gave no picture.');
  const name = `${at.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'start'}-${width}-${randomBytes(4).toString('hex')}.png`, f = path.join(home, name); fs.writeFileSync(f, png, { flag: 'wx', mode: 0o600 }); return f;
}
/* The folder of the task must still be the folder that BotMates made, in its place, and no link to another one. Says which folder it is. */
const MOVED = 'The folder of this task is not in its place any more, so no picture is taken.';
export function itself(dir) { let s; try { s = fs.lstatSync(dir); } catch { /* gone */ } const up = placeOf(path.dirname(dir)); if (!s?.isDirectory() || path.dirname(placeOf(dir)) !== up) throw new Error(MOVED); return `${s.dev} ${s.ino}`; }
/* The one file outside the project that an agent may see in a picture: the looks it made for this task to choose from. Its name comes from BotMates. Only a file of its own, never a link to another one, and nothing beside it is shown. */
export function looksIn(file) {
  let fd; try { if (!file || !fs.lstatSync(path.dirname(file)).isDirectory()) throw 0; if (!fs.lstatSync(file).isFile()) throw 0; fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));   /* a pipe put there would otherwise hold all of BotMates */ } catch { throw new Error('There is no file with looks for this task yet. Write it at the place your start words name.'); }
  try { const s = fs.fstatSync(fd); if (!s.isFile() || s.nlink > 1 || fs.lstatSync(file).isSymbolicLink()) throw new Error('The file with the looks is a link to another file, so it is not shown.'); if (s.size > 5e6) throw new Error('The file with the looks is larger than 5 MB.'); return fs.readFileSync(fd); } finally { fs.closeSync(fd); }
}
/* A folder without the right to write in it cannot be emptied, so it gets that first. Links are never followed. */
const open = d => { fs.chmodSync(d, 0o700); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) open(path.join(d, e.name)); };
const clear = d => { const go = () => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); try { go(); } catch { try { open(d); go(); } catch { /* tidied before the next picture */ } } };
const STOPPED = 'The work was stopped, so there is no picture.';

/* A browser needs about 400 MB and one core while it works. */
export const browsers = (total = os.totalmem(), cores = os.cpus().length) => total < 12e9 || cores < 6 ? 1 : total < 24e9 ? 2 : 3;

export class Pictures {
  /* room: a folder of BotMates that agents cannot write to */
  constructor(room, { browser = findBrowser, shoot = snap, whose = listener, copy = (from, to) => copyFolder(from, to, false, true), many = browsers() } = {}) { Object.assign(this, { room, browser, shoot, copy, whose }); this.jobs = new Map(); this.lines = new Map(); this.free = many; this.waiting = []; }
  /* What a killed BotMates left behind: a copy of the app, and the browser's profile with its cookies. At each start and before each picture. Never what another BotMates is using right now. Folders without a number are from before 0.28. */
  tidy() { if (!identity(this.room)) return; /* a link leads elsewhere */ for (const d of ownerless(this.room, 'shot')) clear(d); let all = []; try { all = fs.readdirSync(this.room); } catch { /* no picture yet */ } for (const d of all) if (/^shot-\w{6}$/.test(d)) { const f = path.join(this.room, d); try { if (Date.now() - fs.lstatSync(f).mtimeMs > 864e5) clear(f); } catch { /* gone */ } } }
  /* job: { id, dir, root, project, command, pid: this task's Claude Code, env: the word of this start, off() -> the chat was stopped or closed }.
     One server of a task is only ever used by one call at a time, in the order they came, because each may count on what the one before it did. Calls for different servers, such as those of two testers, run side by side, as many as this computer carries. */
  take(job, want) {
    const cut = new AbortController(), mine = this.jobs.get(job.id) || new Set(); this.jobs.set(job.id, mine.add(cut)); const go = () => { if (cut.signal.aborted || job.off?.()) throw new Error(STOPPED); };
    const key = `${job.id} ${want?.port ?? ''}`, p = (this.lines.get(key) || Promise.resolve()).then(async () => { go(); if (this.free > 0) this.free--; else await new Promise(r => this.waiting.push(r)); try { return await this.one(job, want, cut.signal, go); } finally { const next = this.waiting.shift(); if (next) next(); else this.free++; } }), done = p.catch(() => {}); this.lines.set(key, done);
    return p.finally(() => { if (this.lines.get(key) === done) this.lines.delete(key); mine.delete(cut); if (!mine.size && this.jobs.get(job.id) === mine) this.jobs.delete(job.id); });
  }
  async one(job, { path: at, port, width, height, dark, from, steps, looks } = {}, signal, go) {
    if (looks === true) { if (port !== undefined) throw new Error('Either the file with the looks or an app with a port, not both.'); at = '/looks.html'; }
    at = pathOf(at); width = sizeOf('width', width); height = sizeOf('height', height); fromOf(from); steps = stepsOf(steps, { width, height, dark }); if (port !== undefined) portOf(port); go();
    const browser = this.browser(); if (!browser) throw new Error('No Chrome, Edge, Chromium or Brave was found on this computer, so no picture can be taken. Say so in your report.');
    fs.mkdirSync(this.room, { recursive: true, mode: 0o700 }); if (!identity(this.room)) throw new Error('The folder for pictures leads somewhere else.'); this.tidy();
    const own = fs.mkdtempSync(path.join(this.room, `shot-${process.pid}-`)), still = path.join(own, 'app'), cleared = clearAfter(own); let s;
    const shootAt = async (port, more) => { const base = `http://localhost:${port}`, home = path.join(own, 'browser'); fs.mkdirSync(home, { mode: 0o700 }); const shot = await this.shoot({ browser, home, port, url: base + pathOf(at, base), width, height, dark: dark === true, from: fromOf(from), steps, signal, ...more }); go(); return shot; };
    /* Several pictures get the name of the page that each one shows, without what follows a "?": it may be a key. */
    const kept = shot => { const many = steps.some(s => s.do === 'picture'), pictures = (shot.pictures || [{ ...shot, width, height }]).map(({ png, ...s }) => ({ file: keep(job.root, job.project, many ? s.at.replace(/\?[^#]*/, '') : at, s.width, png), ...s })); return { ...pictures.at(-1), refused: shot.refused, did: shot.did, said: shot.said || [], pictures }; };
    try {
      if (port !== undefined) {
        const mine = await this.first(port, job, go), still = async () => { if ((await this.whose(port, job.pid, job.env)).key !== mine.key) throw new Error('Meanwhile another program answers on this port, so the picture was thrown away. Try again.'); };
        go(); const shot = await shootAt(port, { host: mine.host, still }); await still(); go();
        return kept(shot);
      }
      if (looks === true) { fs.mkdirSync(still, { mode: 0o700 }); const page = looksIn(job.looks); for (const f of ['index.html', 'looks.html']) fs.writeFileSync(path.join(still, f), page, { mode: 0o600 }); s = await pages(still); go(); return kept(await shootAt(s.port, { first: s.url })); }
      /* The files as they are now, in a place the agent cannot change. In the live copy it could put a link to a private file in the way in the moment between the check of a file and its reading,
         and get a picture of something its own sandbox does not let it read. Links are copied as links, and lead nowhere outside. */
      const was = itself(job.dir); await this.copy(job.dir, still); go(); if (itself(job.dir) !== was || !fs.lstatSync(still).isDirectory()) throw new Error(MOVED);
      /* one page by its name, such as the page with the looks or the styles, needs no program */
      if (/\.html?$/i.test(at) && pageAt(still, at)) { if (!pageIn(still)) fs.writeFileSync(path.join(still, 'index.html'), '', { mode: 0o600, flag: 'wx' }); if (path.resolve(pageIn(still)) === path.resolve(still)) { s = await pages(still); go(); return kept(await shootAt(s.port, { first: s.url })); } }
      if (job.command || guess(still)) throw new Error('This app has a start command, so it needs a program of its own, and BotMates runs none for a picture. Start it yourself, inside your sandbox: Bash with run_in_background: true, PORT set to a free number, and test data only. Wait until it answers, then call this tool again with that number as "port".');
      if (!pageIn(still)) throw new Error('There is no index.html, so there is no page to show.');
      s = await pages(still); go(); return kept(await shootAt(s.port, { first: s.url }));
    } finally { s?.end(); clear(own); if (!fs.existsSync(own)) cleared(); else for (const s of [5, 20, 60]) setTimeout(() => { if (fs.existsSync(own)) clear(own); }, s * 1000).unref(); }   /* Windows holds the files of a browser that has just ended for a while */
  }
  /* A server that was started a moment ago may not listen yet. */
  async first(port, job, go) { for (const till = Date.now() + 3000; ; await new Promise(r => setTimeout(r, 200))) try { return await this.whose(port, job.pid, job.env); } catch (e) { if (!e.nobody || Date.now() > till) throw e; go(); } }
  /* also the ones that still wait in line */
  stop(id) { for (const c of this.jobs.get(id) || []) c.abort(); }
  closeAll() { for (const id of [...this.jobs.keys()]) this.stop(id); }
}

const pageAt = (dir, at) => { try { const f = path.join(dir, decodeURIComponent(at.split(/[?#]/)[0])); return path.relative(dir, f).split(path.sep).every(p => p !== '..' && p !== 'node_modules' && !p.startsWith('.')) && fs.lstatSync(f).isFile(); } catch { return false; } };

/* The tool the agents see. job() describes this task; it is asked each time, because the project's settings may have changed. */
/* projects: their names, when the task has a copy of several (server/linked.js) */
export function pictureServer(pictures, job, projects) {
  return sdk.createSdkMcpServer({ name: 'app', version: '1.0.0', alwaysLoad: true, tools: [
    sdk.tool('picture', 'Takes a screenshot of one page of the app in this task\'s copy, in a real browser, and saves it as proof, also when the sandbox stops your own browser. Plain pages (an index.html with its scripts and styles) need nothing else. An app with a server of its own: start it first with Bash and run_in_background: true, then give its port. Each call opens the page in an empty browser, nobody signed in, does your steps one after the other and then takes the picture, so one call holds a whole test: sign in, write, click, open another page, reload, wait for words to appear, read. A call costs seconds and a further picture in it almost nothing: with "picture" among the steps, each in one or more widths, take all pages, states and sizes in one call (then none is added at the end). You also get what became of each step, the errors of the page and its words at the end. Below a picture stands what was measured as wrong in its layout: repair each line before you report, or name it in your report with the reason. It does not find everything, so look at the picture with Read before you use it.',
      { ...(projects ? { project: z.enum(projects).describe('the project the page belongs to') } : {}), path: z.string().optional().describe('page in the app, such as /about.html; the start page if left out'), port: z.number().optional().describe('only for an app with a server of its own: the port of the one you started'), width: z.number().optional().describe('320 to 1920, usually 1280, or 390 for a phone'), height: z.number().optional().describe('320 to 3000, usually 800'), from: z.number().optional().describe('for a long page: how many pixels from the top the picture begins, usually 0'), dark: z.boolean().optional().describe('true shows the page as somebody with a dark screen sees it'), looks: z.boolean().optional().describe('true shows the file with the looks to choose from that you wrote for this task, instead of a page of the app'),
        steps: z.array(z.object({ do: z.enum(DOES).describe('offline takes the server away from this person\'s page, online gives it back: no need to stop the server'), on: z.string().optional().describe('for click, write and choose: the words on the thing (its text, label or placeholder), or a CSS selector; for wait: the words, or a CSS selector, that will appear within 10 seconds, or within "text" seconds'), text: z.string().optional().describe('what to write or to choose; for press the key or shortcut, such as Enter, ? or Ctrl+K; for open the path of the page; for wait a number of seconds up to 90'), ok: z.boolean().optional().describe('false answers a question box of the page with Cancel, otherwise OK'),
          widths: z.array(z.number()).optional().describe(`for picture: one picture in each width, such as [1280, 390]; up to ${PICTURES} pictures in a call`), height: z.number().optional().describe('for picture'), as: z.string().optional().describe('a second person at the same time, also for "somebody else changes it meanwhile", with no script or wait: any name. Each name gets a browser of its own, nobody signed in, that begins at "path"; steps without it are the first person'), from: z.number().optional().describe('for picture'), dark: z.boolean().optional().describe('for picture') })).optional().describe(`what to do on the page, like a person, up to ${MOST} steps`) },
      async a => {
        try {
          const r = await pictures.take(job(a.project), a), many = !!a.steps?.some(s => s.do === 'picture'), size = p => `${p.width} x ${p.height}${p.dark ? ', dark' : ''}${p.from ? `, from ${p.from}` : ''}${p.as ? `, as ${p.as}` : ''}`;
          /* The same fault on the next picture of a call is not told again. */
          const told = new Set(), faults = p => { const l = (p.faults || []).filter(f => !told.has(f)); if (told.size > 24) return ''; for (const f of l) told.add(f); return l.length ? `\nMeasured on it:\n${l.map(f => `- ${f}`).join('\n')}` : ''; };
          const saved = many ? r.pictures.map(p => `Saved: ${p.file}\n${p.at.slice(0, 200)}, ${size(p)}${p.status >= 400 ? `, answered with ${p.status}: this may be an error page` : ''}${faults(p)}`) : [`Saved: ${r.file}`, size({ ...r, dark: a.dark, from: a.from }) + faults(r)];
          const notes = [!many && r.status >= 400 && `The page answered with ${r.status}, so this may be an error page.`, !many && r.at !== pathOf(a.path) && `The page went on to ${r.at.slice(0, 200)}.`, r.refused.length && `Refused, because only this app may be opened: ${r.refused.slice(0, 5).join(', ')}.`, ...r.said].filter(Boolean);
          return { content: [{ type: 'text', text: [...saved, ...notes, ...(r.did ? ['', ...r.did.lines, ...(r.did.failed ? [`The steps after it were not done.${many ? ' The last picture shows where it stopped.' : ''}`] : []), ...(a.steps.at(-1).do === 'read' && !r.did.failed ? [] : ['', 'The words on the page now:', r.did.words])] : [])].join('\n') }] };
        } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
      }, { searchHint: 'screenshot of the app in a browser, proof picture for QA' }),
    packageTool(),
  ] });
}
