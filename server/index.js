import http from 'node:http';
import { hindered, openAt } from './alone.js';
import { Diary, troubleText } from './diary.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { wholeSession } from './whole.js';
import { Phones, phoneDoes } from './phone.js';
import { Store, UserError, isFresh } from './store.js';
import { role, titled } from '../web/role.js';
import { cloudNote } from './cloud.js';
import { pastWork } from './pastwork.js';
import { pastChats } from './pastchats.js';
import { Runner, childEnv, findClaude } from './runner.js';
import { pathReady } from './shell.js';
import { kit } from './kit.js';
import { ClaudeModels, askClaude } from './claudemodels.js';
import { cleanUserText, toItems, nameForModel, carried } from './messages.js';
import { readProfile, saveProfile, skillsFor } from './profile.js';
import { Schedules, Workflows, setLook, keepFile, usage } from './extras.js';
import { OnThisComputer } from './usage.js';
import { KINDS } from './connections.js';
import { codexState } from './codex.js';
import { ensurePersonal } from './personal.js';
import { resumeCommand } from './elsewhere.js';
import { connectSteps } from './apps.js';
import { WIN, MAC, goTo, openTerminal, quote, reveal, script, scriptName, steps, git as gitProgram } from './platform.js';
import { Desk } from './desk.js';
import { Tries } from './tries.js';
import { FromHere, asText } from './fromhere.js';
import { Market } from './market.js';
import { Dashboard, Shelf, Studio, templates } from './home.js';
import { Limits, PlanWatch } from './limits.js';
import { CheckIn } from './checkin.js';
import { versionNow, updateCommand } from './update.js';
import { Updates } from './updater.js';
import { LEAVE, mark } from './swap.js';
import { accessKey, sameKey, hasKey, maySee, proves, Tickets, cookieName, mustTrust, ownPart, readCommands, versionOf } from './access.js';
import { execFile } from 'node:child_process';
import { Previews } from './preview.js'; import { Fresh } from './fresh.js';
import { Pulls } from './pulls.js';
import { Repairs } from './repair.js';
import { explain } from './explain.js';
import { Opinions } from './opinion.js';
import { Resume } from './resume.js';
import { crewFor, lacking } from './crew.js';
import { Journeys, scriptsIn } from './journey.js';
import { ROLES, instructionsFor } from './library.js';
import { Budget } from './budget.js';
import { findEditor } from './editor.js'; import { Backup } from './backup.js'; import { Daily } from './daily.js';
import { Space } from './space.js';
import { Line } from './line.js';
import { Issues } from './issues.js';
import { Report } from './report.js';
import { Finder } from './find.js';
import { Lessons } from './lessons.js';
import { Alerts } from './alerts.js';
import { flat, reader } from '../web/lang.js';
import { fields, address } from './shape.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nm = p => path.join(root, 'node_modules', p);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.json': 'application/json' };
const web = f => path.join(root, 'web', f);
/* one file for each language of the page: a new one only has to be put there */
const LANGUAGES = fs.readdirSync(web('lang')).filter(f => /^[\w-]+\.json$/.test(f)).sort().flatMap(f => { try { const l = JSON.parse(fs.readFileSync(web(`lang/${f}`), 'utf8')); return [{ code: f.slice(0, -5), file: web(`lang/${f}`), name: String(l.name), offer: String(l.offer || '') }]; } catch (e) { console.error(`The language file ${f} cannot be read: ${e.message}`); return []; } });
const FILES = {
  ...Object.fromEntries(LANGUAGES.map(l => [`/lang/${l.code}.json`, l.file])),
  '/': web('index.html'), '/dock': web('dock.html'),
  ...Object.fromEntries(['app', 'role', 'choose', 'glance', 'flow', 'when', 'net', 'cards', 'board', 'people', 'icons', 'more', 'models', 'motion', 'prefs', 'settings', 'market', 'home', 'moments', 'voice', 'dock', 'shell', 'brands', 'welcome', 'pull', 'repair', 'explain', 'opinion', 'updates', 'life', 'stream', 'points', 'budget', 'backup', 'space', 'diff', 'guide', 'dress', 'line', 'steps', 'moves', 'issues', 'report', 'find', 'lang', 'heard', 'keys', 'trial', 'joy', 'learn', 'asks', 'linked', 'tasklist', 'needs', 'wait', 'fold', 'about', 'art', 'journey', 'tries', 'alerts', 'fromhere', 'start', 'fresh'].map(n => [`/${n}.js`, web(`${n}.js`)])), '/early.js': web('early.js'), '/style.css': web('style.css'), '/pages.css': web('pages.css'), '/dock.css': web('dock.css'), '/life.css': web('life.css'), '/icon.svg': web('icon.svg'),
  ...Object.fromEntries(templates().filter(t => fs.existsSync(t.file.replace(/html$/, 'jpg'))).map(t => [`/ready/${t.name}.jpg`, t.file.replace(/html$/, 'jpg')])),
  ...Object.fromEntries(['phone.html', 'phone.js', 'phone.css', 'phones.js', 'locks.js'].map(n => [`/${n}`, web(n)])),
  '/lib/marked.js': nm('marked/lib/marked.esm.js'), '/lib/purify.js': nm('dompurify/dist/purify.es.mjs'),
  '/lib/font.woff2': nm('@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2'),
};
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store',
  /* Agents' replies are shown as rich text. They may not load anything from the internet or run scripts. */
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/* Agents can run commands, so only this computer's own BotMates page may talk to the server. */
export function allowed(req, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!hosts.includes(req.headers.host)) return false;
  const origin = req.headers.origin;
  if (origin && !hosts.some(h => origin === `http://${h}`)) return false;
  if (req.method !== 'GET') return !!origin && req.headers['x-botmates'] === '1';
  return !['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) || req.url === '/';
}

const body = (req, max = 2e6) => new Promise((resolve, reject) => {
  let s = ''; req.setEncoding('utf8');
  /* the rest is read and dropped, so the page still gets the answer */
  let over = false; req.on('data', d => { if (over) return; s += d; if (s.length > max) { over = true; s = ''; reject(new UserError('That message is too long.')); } });
  req.on('end', () => { let b; try { b = JSON.parse(s || '{}'); } catch { b = null; } try { resolve(fields(b)); } catch (e) { reject(e); } });
  req.on('error', reject);
});

/* Every script the page will ask for. Named in its first lines they all come at once, instead of one after the other as each is read. */
const needs = (files, first, all = []) => { all.push(first); for (const [, u] of String(files.get(first)).matchAll(/^import\s[^'"]*['"](\/[\w./-]+)['"]/gm)) if (files.has(u) && !all.includes(u)) needs(files, u, all); return all; };
/* The cloud has no BotMates, so the way of working goes along with the task. */
const askRemote = cwd => new Promise(r => execFile(findClaude() || 'claude', ['remote-control', '--continue'], { cwd, timeout: 8000, env: childEnv() }, (e, out, err) => r(`${out}${err}`)).stdin.end());
const released = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
export function createApp({ dataDir, remoteSays = askRemote, runnerOptions, sessions = pastChats(), downloads, deskOptions = {}, marketOptions = {}, limits: askLimits, open = openTerminal, pullOptions = {}, updateOptions = {}, findOptions = {}, opinionOptions = {}, linePause, phoneOptions = {}, journeyPatience, journeyPause, alertOptions = {}, freshOptions = {} } = {}) {
  /* Opens a terminal window with one command. */
  const terminal = (name, command) => {
    const f = path.join(dataDir, scriptName(name)), dirs = [path.dirname(findClaude() || process.execPath), ...(process.env.PATH || '').split(path.delimiter)];
    fs.writeFileSync(f, script(command, [...new Set(dirs)]), { mode: 0o700 }); if (open(f) === false) throw new UserError(`No terminal was found. Run this yourself: ${command}`);
  };
  const previews = new Previews({ env: childEnv, changed: id => { const c = store.data.chats.find(c => c.id === id); if (c) send({ type: 'tasks', projectId: c.projectId }); } });
  const store = new Store(dataDir, { later: 400 }), clients = new Set(), key = accessKey(dataDir), tickets = new Tickets(dataDir);
  /* A page that sleeps stops reading. What waits for it must not fill the memory: it is cut off, and gets everything fresh when it asks again. */
  const send = e => { if (!clients.size) return; const line = `data: ${JSON.stringify(e)}\n\n`; for (const c of clients) if (c.writableLength > 16e6) { clients.delete(c); c.destroy(); } else c.write(line); };
  let desk, checkin, journeys, cards, alerts; const emit = e => { send(e); if (e.type === 'status' || e.type === 'requests') alerts?.heard(e.chatId, e.status); if (e.type === 'status') cards?.(); if (e.type === 'status' && e.status === 'idle') checkin?.done(e.chatId); if (e.type === 'status') desk.status(e.chatId, e.status); if (e.type === 'item' && !e.agent) journeys?.saw(e.chatId, e.item); if (e.type === 'requests' || (e.type === 'item' && (e.agent || e.item.who))) desk.tick(e.chatId); };
  const runner = new Runner(store, emit, runnerOptions);
  desk = new Desk({ store, runner, dataDir, changed: projectId => { send({ type: 'tasks', projectId }); journeys?.poke(projectId); cards?.(); alerts?.heard(); }, news: (projectId, task) => send({ type: 'task', projectId, task }), ...deskOptions });
  const fresh = new Fresh({ store, desk, leftovers: runner.leftovers, watched: () => clients.size > 0, changed: projectId => send({ type: 'tasks', projectId }), ...freshOptions });
  desk.previews = previews; const pulls = desk.pulls = new Pulls({ desk, watched: () => clients.size > 0, ...pullOptions }); runner.before = (c, shown) => desk.before(c, shown); runner.linked = desk.linked; desk.said = (c, item) => send({ type: 'item', chatId: c.id, item });
  const claude = new ClaudeModels(dataDir, async () => (await kit(), askClaude)(runner.query, { cwd: dataDir, env: childEnv(), ...(runner.claude ? { pathToClaudeCodeExecutable: runner.claude } : {}) }), () => send({ type: 'connections' }));
  /* new models show up by themselves: at the start, and when somebody looks at the list. A press on the button asks at once. */
  let looked = 0; const newModels = async (now = false) => { const soon = !now && Date.now() - looked < 10 * 60000; if (!soon) looked = Date.now(); const [a, b] = await Promise.allSettled([claude.refresh(now), soon ? false : runner.connections.refresh()]); if (b.value) send({ type: 'connections' }); if (a.reason) console.error('The list of Claude models could not be read:', a.reason.message); return { claude: a.status === 'fulfilled' }; };
  /* another model that looks at finished work, beside the work itself */
  const opinions = desk.opinions = runner.opinions = new Opinions({ desk, models: () => claude.list, changed: projectId => send({ type: 'tasks', projectId }), say: (c, title) => send({ type: 'nudge', title, text: c.title || '', chatId: c.id, projectId: c.projectId, card: true }), ...opinionOptions });
  const budget = runner.budget = desk.budget = new Budget({ store, runner, changed: c => { if (c) { journeys?.poke(c.projectId); return send({ type: 'tasks', projectId: c.projectId }); } send({ type: 'budget' }); desk.next(); }, tell: (c, title) => send({ type: 'nudge', title, text: c.title || '', chatId: c.id, projectId: c.projectId }) });
  store.onTrouble = why => send({ type: 'trouble', why });
  const schedules = new Schedules(store, s => desk.create(s.projectId, s.text, s.mode), () => send({ type: 'schedules' }), (s, why) => send({ type: 'nudge', title: `A schedule could not start: ${why}`, text: s.text.replace(/\s+/g, ' ').slice(0, 80), page: 'schedules' }));
  const workflows = new Workflows(store, (w, text) => desk.create(w.projectId, text, w.mode), () => send({ type: 'workflows' }));
  const market = new Market(marketOptions), board = new Dashboard(store, () => send({ type: 'pins' }), id => { const c = store.data.chats.find(c => c.id === id); return !!c && ['queued', 'copying', 'working', 'waiting'].includes(desk.view(c).state); }), shelf = new Shelf(store, runner), studio = new Studio(store, dataDir);
  const limits = askLimits || new Limits({ query: runner.query, options: () => ({ env: childEnv(), ...(runner.claude ? { pathToClaudeCodeExecutable: runner.claude } : {}) }) });
  const works = () => store.data.chats.filter(c => runner.status(c.id) === 'working');
  new PlanWatch({ store, limits, busy: () => works().length > 0, say: text => { const all = works().filter(c => c.work && !c.agent), c = all[0]; for (const x of all) desk.tell(x, text); if (all.length) store.save(); send({ type: 'limits' }); send({ type: 'nudge', title: 'Your Claude plan', text, ...(c ? { chatId: c.id, projectId: c.projectId } : {}) }); } });
  cards = () => board.look(); runner.heard = (chat, text) => { if (chat.agent) return; const why = board.heard(chat, text), l = runner.live.get(chat.id); if (why && l) runner.say(l, why); shelf.heard(chat, text); }; runner.limited = () => { limits.stale(); send({ type: 'limits' }); };
  const resume = new Resume({ store, limits: () => limits.get(true), busy: c => runner.status(c.id) !== 'idle', changed: c => { send({ type: 'tasks', projectId: c.projectId }); journeys?.poke(c.projectId); }, go: c => api['POST /api/continue']({ chatId: c.id }), room: () => desk.busy() < desk.atOnce }); runner.full = (c, text) => resume.hit(c, text); runner.finished = c => resume.clear(c, true); runner.lost = c => resume.lost(c);
  /* messages that wait behind the work of a chat */
  const line = desk.line = new Line({ store, runner, closing: () => desk.closing, ...(linePause === undefined ? {} : { pause: linePause }), changed: c => { send({ type: 'line', chatId: c.id, line: line.view(c) }); if (c.work) { desk.tick(c.id); journeys?.poke(c.projectId); } },
    send: (c, text, take) => { if (c.dir && runner.status(c.id) === 'idle' && store.project(c.projectId).studio) studio.version(c); return runner.send(c, text, c.mode || 'default', false, take); } }); runner.over = (c, why) => { if (c.work && !c.agent) { if (why === 'circle') c.circle = true; else delete c.circle; } if (desk.linked.goes(c, why)) return; if (why === 'stopped' && !c.agent) desk.halted(c); line.over(c, why); if (!why) resume.settled(c); repairs.soon(c); };   /* Stop comes back before the last word of Claude: only now it has ended */
  const repairs = new Repairs({ desk, pulls, say: (c, title) => send({ type: 'nudge', title, text: c.title || '', chatId: c.id, projectId: c.projectId }) });
  const issues = new Issues({ pulls, store, flows: workflows, create: (projectId, text, mode, model) => { runner.connections.resolve(model); return desk.create(projectId, text, mode, model || ''); } });
  journeys = desk.journeys = new Journeys({ store, desk, runner, changed: projectId => { send({ type: 'tasks', projectId }); alerts?.heard(); }, resume: c => c.interrupted === 'budget' ? api['POST /api/budget/more']({ chatId: c.id, go: true }) : api['POST /api/continue']({ chatId: c.id }), ...(journeyPause === undefined ? {} : { delay: journeyPause }), ...(journeyPatience === undefined ? {} : { patience: journeyPatience }) }); runner.still = (...a) => journeys.still(...a); journeys.wake();
  /* a message to the owner's phone or to another service, in the language of the page */
  alerts = new Alerts({ dataDir, store, runner, desk, journeys, translate: code => { const l = LANGUAGES.find(l => l.code === code); return l ? l.look ||= reader(flat(JSON.parse(fs.readFileSync(l.file, 'utf8')))) : s => s; }, ...alertOptions }); alerts.look();
  const onComputer = new OnThisComputer(dataDir);
  const lessons = runner.lessons = desk.lessons = new Lessons({ store, runner });
  const tries = new Tries(desk), fromHere = new FromHere({ store, desk, runner });
  const report = new Report({ desk, dataDir, within: (p, f) => within(p, f) }), finder = new Finder({ rows: () => api['GET /api/chats'](), read: r => runner.codexChats.has(r.sessionId) ? runner.codexChats.read(r.sessionId) : null, ...findOptions });
  const space = new Space({ store, desk, dataDir, kit: process.env.BOTMATES_KIT || path.join(os.homedir(), '.botmates', 'kit') });
  const backup = new Backup({ store, studio, connections: runner.connections, dataDir, version: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, busy: c => runner.status(c.id) !== 'idle', changed: () => { for (const type of ['schedules', 'workflows', 'pins', 'connections', 'budget']) send({ type }); }, taught: list => lessons.saved(...list) });
  const daily = runner.daily = new Daily({ store, runner, backup, dataDir, label: n => n ? titled(n) : 'Manager' });
  const assistant = () => { const p = store.data.projects.find(p => p.personal && !p.studio), a = p && fs.existsSync(p.path) && store.agents(p)[0]; if (!a) throw new UserError('Your assistant is not there any more.'); return store.chatFor(p.id, a.name) || store.newChat(p.id, a.name); };
  checkin = new CheckIn({ store, say: n => send({ type: 'nudge', ...n }),
    send: async text => { const c = assistant(); if (runner.status(c.id) !== 'idle') throw new UserError('Your assistant was busy at that time.'); checkin.wait = c.id; let r; try { r = await runner.send(c, text, 'default'); } catch (e) { checkin.wait = null; throw e; /* or the next answer of the assistant would pass for the check-in */ } if (r?.elsewhere) { checkin.wait = null; throw new UserError(`The assistant\u2019s chat is open in ${r.elsewhere.app}.`); } },
    facts: () => {
      const by = new Map(store.data.projects.filter(p => !p.studio).map(p => [p.id, p.name])), out = { waiting: [], ready: [], stuck: [], last: '' }, used = store.data.chats.filter(c => by.has(c.projectId) && !store.project(c.projectId).personal).sort((a, b) => b.updatedAt - a.updatedAt); out.last = by.get(used[0]?.projectId) || '';
      for (const c of store.data.chats) { if (!by.has(c.projectId)) continue; const s = runner.status(c.id), x = { id: c.id, projectId: c.projectId, project: by.get(c.projectId), title: c.title || 'Untitled', said: nameForModel(c), since: c.updatedAt }; if (s === 'waiting') out.waiting.push(x); else if (s === 'idle' && c.work && !['removed', 'added', 'queued', 'copying', 'cloud'].includes(c.work.state)) { if (c.work.state === 'failed' || c.interrupted) out.stuck.push({ ...x, note: c.work.error || '' }); else if (c.work.files) out.ready.push({ ...x, note: `${c.work.files} changed files` }); } }
      return out;
    } });
  const updates = new Updates({ root, dataDir, send: v => send({ type: 'update', ...v }), busy: () => store.data.chats.filter(c => runner.status(c.id) !== 'idle').length + desk.jobs.size + opinions.jobs.size + fresh.jobs.size, leave: on => { desk.closing = on; if (!on) desk.next(); }, ...updateOptions });
  /* A page made by an agent is opened with a word that is only good for that one file, because the page can read its own address. */
  const papers = new Map(), paper = f => { for (const [id, p] of papers) if (p === f) return `/api/paper?id=${id}`; if (papers.size > 3000) papers.delete(papers.keys().next().value); const id = randomBytes(24).toString('hex'); papers.set(id, f); return `/api/paper?id=${id}`; };
  const mac = c => ({ ...c, ...(c.file && PAPERS[path.extname(c.file).toLowerCase()] ? { url: paper(c.file) } : {}) });
  /* The page is read once, at the start. An update on the disk can then never pair a new page with this older server. */
  const files = new Map(Object.entries(FILES).map(([url, f]) => [url, fs.readFileSync(f)]));
  const names = JSON.stringify(LANGUAGES.map(l => [l.code, l.name, l.offer])).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); for (const u of ['/', '/dock', '/phone.html']) files.set(u, Buffer.from(String(files.get(u)).replace('<html lang="en">', () => `<html lang="en" data-languages="${names}">`)));
  { const page = String(files.get('/')); files.set('/', Buffer.from(page.replace('<script src="/early.js">', needs(files, '/app.js').map(u => `<link rel="modulepreload" href="${u}">`).join('') + '$&'))); }
  const hash = createHash('sha256'); for (const b of files.values()) hash.update(b);
  const version = hash.digest('hex').slice(0, 16);

  runner.begins = c => desk.tick(c.id);
  const chatView = c => c && { id: c.id, full: c.full || null, projectId: c.projectId, agent: c.agent, title: c.title || '', preview: c.preview, updatedAt: c.updatedAt, mode: c.mode || null, model: c.model || '', saved: !!c.sessionId, task: c.work ? desk.view(c) : null, taskTitle: c.agent && managerOf(c)?.work ? managerOf(c).title : '', interrupted: runner.status(c.id) === 'idle' && (c.interrupted || false), goOnAt: c.goOnAt || 0, goOnWhy: c.goOnWhy || '', starting: runner.onTheWay(c.id), budget: c.interrupted === 'budget' ? budget.view(c) : null, status: runner.status(c.id), team: runner.team(c.id) };
  /* only: the projects that changed. The page asks for them alone, so one small step does not send everything again. */
  const state = only => ({
    trouble: store.trouble || '', repaired: store.repaired || null, looks: store.data.looks || {}, connections: runner.connections.list(), claude: claude.list, usual: store.data.usual || '',
    studio: studio.project ? { ...studio.project, tasks: [], agents: [{ name: null, title: 'Makes small apps', description: '', chat: null }] } : null,
    projects: store.data.projects.filter(p => !p.studio && (!only || only.has(p.id))).map(p => {
      const missing = !fs.existsSync(p.path);
      return { ...p, missing, fresh: !missing && !p.linked && isFresh(p.path), ...(l => ({ tasks: l, asking: desk.needs.asking(p.id, new Set(l.map(t => t.id))) }))(desk.list(p.id)), journey: journeys.view(p.id), check: fresh.view(p), ...(p.linked && !missing ? { left: desk.linked.left(p) } : {}),
        agents: [...(p.personal ? [] : [{ name: null, title: 'Runs the project and gives work to the others', description: '' }]), ...(missing ? [] : store.agents(p))].map(({ instructions, file, ...a }) => ({ ...a, chat: chatView(store.chatFor(p.id, a.name)) })) };
    }),
  });
  /* The same folder can be written in different ways, for example ~/projects and ~/Projects. */
  const real = new Map(), realPath = p => { if (!p) return ''; if (!real.has(p)) { try { real.set(p, fs.realpathSync.native(p)); } catch { return p; } } return real.get(p); };
  const own = realPath(path.resolve(dataDir)) + path.sep, temporary = p => desk.copies.inside(p) || p.startsWith(own) || /scratch-workspaces|\/\.claude\/|worktrees|^\/(private\/)?(tmp|var)\//.test(p.replaceAll('\\', '/'));
  const everySession = async () => (await sessions({ limit: 5000 })).map(s => ({ ...s, folder: realPath(s.cwd) }));
  const newFolders = async () => {
    const seen = new Map(), have = new Set(store.data.projects.map(p => p.path));
    for (const s of await everySession()) if (s.folder && !have.has(s.folder) && !temporary(s.folder) && s.folder !== realPath(os.homedir())) {
      const f = seen.get(s.folder) || { path: s.folder, chats: 0, last: 0 }; f.chats++; f.last = Math.max(f.last, s.lastModified); seen.set(s.folder, f);
    }
    return [...seen.values()].filter(f => fs.existsSync(f.path)).sort((a, b) => b.last - a.last);
  };
  const mine = () => new Map(store.data.chats.filter(c => c.sessionId).map(c => [c.sessionId, c]));
  /* what another model did in a chat before: that chat shows it, so it is no chat of its own */
  const earlier = () => new Set(store.data.chats.flatMap(c => (c.before || []).map(b => b.sessionId)));
  const row = (s, c) => ({ sessionId: s.sessionId, title: c?.title || sessionTitle(s), updatedAt: s.lastModified, chatId: c?.id || null, agent: c?.agent || null });
  const newest = (a, b) => b.updatedAt - a.updatedAt;
  const sessionTitle = s => (s.customTitle || cleanUserText(s.summary) || cleanUserText(s.firstPrompt) || 'Untitled chat').slice(0, 160);

  const managerOf = c => c.agent ? store.chatFor(c.projectId, null) : null;
  const target = async c => { const m = managerOf(c), run = await runner.runFor(m, c.agent, c.since); return run ? { chat: m, run } : { chat: c }; };

  /* where the agents are: linked projects only borrow them */
  const home = id => { const p = store.project(id); if (p.linked) throw new UserError('Linked projects have no agents of their own. Open the project the agent belongs to.'); return p; };
  const api = {
    'GET /api/state': q => state(q.get('projects') && new Set(q.get('projects').split(','))),
    'GET /api/folders': newFolders,
    'POST /api/projects/import': async () => { const f = await newFolders(); for (const x of f) store.addProject(x.path); return { added: f.length }; },
    'GET /api/history': async q => { const p = store.project(q.get('project')), own = mine(), was = earlier(); return (await everySession()).filter(s => !was.has(s.sessionId)).filter(s => s.folder === p.path || own.get(s.sessionId)?.projectId === p.id).map(s => row(s, own.get(s.sessionId))).concat(store.data.chats.filter(c => c.projectId === p.id && runner.codexChats.has(c.sessionId)).map(c => row({ sessionId: c.sessionId, lastModified: c.updatedAt }, c))).sort(newest); },
    'GET /api/chats': async () => {
      const own = mine(), by = new Map(store.data.projects.map(p => [p.path, p]));
      const home = s => by.get(s.folder) || store.data.projects.find(p => p.id === own.get(s.sessionId)?.projectId), was = earlier();
      return (await everySession()).filter(s => !was.has(s.sessionId)).map(s => ({ ...row(s, own.get(s.sessionId)), projectId: home(s)?.id || null, place: home(s)?.name || (s.folder ? path.basename(s.folder) : 'No folder'), folder: s.folder })).sort(newest);
    },
    'GET /api/session': async q => {
      const id = q.get('id'); if (!/^[0-9a-f-]{36}$/i.test(id || '')) throw new UserError('That chat was not found.');
      const all = toItems(await wholeSession(id)), n = q.get('all') ? all.length : 120;
      return { items: all.slice(-n), hidden: Math.max(0, all.length - n) };
    },
    'GET /api/work': q => { const p = store.project(q.get('project')); return pastWork([p.path, realPath(p.path), ...desk.dirs(p.id)]); },
    'GET /api/work/one': async q => {
      const session = q.get('session'), id = q.get('id'); if (!/^[0-9a-f-]{36}$/i.test(session || '') || !/^[A-Za-z0-9_-]{1,80}$/.test(id || '')) throw new UserError('That work was not found.');
      const all = toItems(await runner.readHelper(session, id), true).map(i => i.kind === 'user' ? { ...i, kind: 'task' } : i); return { items: all.slice(-60), hidden: Math.max(0, all.length - 60) };
    },
    'GET /api/agent': q => readProfile(home(q.get('project')), q.get('name')),
    'POST /api/agent/save': b => { const p = home(b.projectId); saveProfile(p, b.name, b); runner.reload(p.id); return {}; },
    'POST /api/agent/draft': b => { const p = home(b.projectId); return runner.draft(p, readProfile(p, b.name), b.request); },
    'GET /api/chat': async q => {
      const c = store.chat(q.get('id')); await runner.sync(c);
      let all = await runner.items(c), requests = runner.requests(c.id), via = false, mode = c.mode, model = c.model;
      const m = managerOf(c);
      if (m) {
        /* The agent's work for the manager belongs in its own chat too. */
        const work = ((await runner.work(m)).get(c.agent) || []).filter(i => i.at >= (c.since || 0));
        all = [...all, ...work].map((i, n) => [i, n]).sort((a, b) => (a[0].at || 0) - (b[0].at || 0) || a[1] - b[1]).map(x => x[0]);
        requests = [...requests, ...runner.requests(m.id).filter(r => r.helper === c.agent)];
        via = !!await runner.runFor(m, c.agent, c.since); if (via) { mode = m.mode; model = m.model; }
      }
      all = desk.marked(c, all); const n = q.get('all') ? all.length : 120;
      return { ...chatView(c), mode: mode || null, model: model || '', via, copyOf: !!c.copyOf, ...fromHere.view(c), items: all.slice(-n), hidden: Math.max(0, all.length - n), requests, line: line.view(c) };
    },
    'POST /api/projects': b => store.addProject(b.path, b.name, !!b.make),
    /* The owner has read what the project would run. The version makes sure it is still the same. */
    'POST /api/projects/trust': async b => {
      const p = store.project(b.projectId), c = b.chatId && store.chat(b.chatId); if (c && c.projectId !== p.id && !desk.linked.uses(c, p.id)) throw new UserError('That chat was not found.');
      const items = await readCommands(!c ? p.path : c.work?.copies ? desk.linked.one(c, p.id).dir : runner.dirOf(c)), v = versionOf(items); store.project(p.id); if (v !== b.version) throw new UserError('This changed since you opened it. Try again to see the new state.');
      const yes = [versionOf(ownPart(items)), v]; p.trust = [...(p.trust || []).filter(x => !yes.includes(x)), ...new Set(yes)].slice(-20); store.save(); return {};
    },
    'POST /api/projects/remove': b => {
      for (const c of store.data.chats) if ((c.projectId === b.id || desk.linked.uses(c, b.id)) && runner.status(c.id) !== 'idle') throw new UserError('An agent is still working on this project. Stop it first.');
      if (store.project(b.id).linked && store.data.chats.some(c => c.projectId === b.id && c.work?.copies)) throw new UserError('These linked projects still have tasks with copies. Remove those tasks first.');
      for (const c of store.data.chats) if (desk.linked.uses(c, b.id)) runner.close(c.id); for (const c of store.data.chats) if (c.projectId === b.id) { desk.cancel(c.id); opinions.gone(c); runner.close(c.id); }   /* what waits must not begin for a project that is gone */
      store.removeProject(b.id); fresh.stop(b.id).catch(e => console.error(e)); return {};
    },
    'POST /api/projects/edit': b => { store.editProject(b.id, b); return {}; },
    'POST /api/projects/move': b => { for (const c of store.data.chats) if (c.projectId === b.id || desk.linked.uses(c, b.id)) { if (runner.status(c.id) !== 'idle') throw new UserError('An agent is still working on this project. Stop it first.'); runner.close(c.id); } const r = store.moveProject(b.id, b.path); fresh.stop(b.id).catch(e => console.error(e)); return r; },
    'POST /api/linked': b => { const p = desk.linked.save(b); return { id: p.id }; },
    'GET /api/linked/propose': q => desk.linked.propose((q.get('ids') || '').split(',').filter(Boolean).slice(0, 12)),
    'POST /api/projects/groups': b => { for (const [id, group] of Object.entries(b.groups || {})) store.editProject(id, { group: String(group || '') }); return {}; },
    /* what a new agent can start from: the ready experts, and the skills this project can use or can get from BotMates */
    'GET /api/agents/start': q => { const p = home(q.get('project')), have = skillsFor(p).map(({ name, about, where }) => ({ name, about: String(about || '').slice(0, 160), where })); return { roles: ROLES.map(r => ({ group: r.group, name: r.name, title: r.title, how: instructionsFor(r) })), skills: [...have, ...market.list([p]).filter(s => !have.some(h => h.name === s.name)).map(s => ({ name: s.name, about: s.about, where: 'library' }))] }; },
    'POST /api/agents': b => {
      const p = home(b.projectId), have = new Set(skillsFor(p).map(s => s.name)), ready = new Set(market.list([p]).map(s => s.name)), skills = [...new Set((Array.isArray(b.skills) ? b.skills : []).map(String))]; if (skills.some(s => !have.has(s) && !ready.has(s))) throw new UserError('One of the skills was not found. Open this window again.');
      const name = store.createAgent(b.projectId, { name: b.name, title: b.title, instructions: b.instructions, model: b.model, tools: ROLES.find(r => r.name === b.role)?.tools, skills }); for (const s of skills) if (!have.has(s)) market.add(p, s); runner.reload(b.projectId); return { name }; },
    'GET /api/library': () => ROLES.map(({ group, name, title }) => ({ group, name, title })),
    'POST /api/team/suggest': b => runner.suggest(home(b.projectId), b.about),
    /* experts for something that has come into the project since its team was chosen */
    'GET /api/team/lacking': q => { const p = home(q.get('projectId')), no = p.noNeed || []; return p.personal ? [] : lacking(p.path, store.agents(p).map(a => a.name)).filter(n => !no.includes(n)).map(name => ({ name, title: ROLES.find(r => r.name === name).title })); },
    'POST /api/team/enough': b => { const p = home(b.projectId); p.noNeed = [...new Set([...(p.noNeed || []), ...(b.names || []).filter(n => ROLES.some(r => r.name === n))])]; store.save(); return {}; },
    /* the team that fits what is in the folder */
    'POST /api/team/usual': b => api['POST /api/team/add']({ projectId: b.projectId, roles: crewFor(home(b.projectId).path).map(name => ({ name })) }),
    'POST /api/team/add': b => {
      const p = home(b.projectId), have = new Set(store.agents(p).map(a => role(a.name))), roles = (b.roles || []).map(x => ({ ...ROLES.find(r => r.name === x.name), focus: x.focus })).filter(r => r.name && !have.has(r.name));
      if (!roles.length) throw new UserError('Choose at least one expert.');
      for (const r of roles) store.createAgent(p.id, { name: r.name, title: r.title, tools: r.tools, instructions: instructionsFor(r, { domain: b.domain, focus: r.focus }) });
      runner.reload(p.id); return { added: roles.map(r => r.name) };
    },
    'POST /api/open': b => chatView(store.chatFor(b.projectId, b.agent) || store.newChat(b.projectId, b.agent)),
    'POST /api/new': b => {
      const old = store.chatFor(b.projectId, b.agent || null), m = b.agent && store.chatFor(b.projectId, null);
      /* A new chat would hide work that is still going on. */
      if ((old && runner.status(old.id) !== 'idle') || (m && runner.team(m.id).includes(b.agent))) throw new UserError(`${b.agent || 'The manager'} is still working. Wait until it is finished, or stop it first.`);
      return chatView(store.newChat(b.projectId, b.agent, { since: Date.now() }));
    },
    'POST /api/history/open': b => {
      const p = store.project(b.projectId);
      if (b.chatId) { const c = store.chat(b.chatId); store.makeCurrent(c); return chatView(c); }
      if (!/^[0-9a-f-]{36}$/i.test(b.sessionId || '')) throw new UserError('That chat was not found.');
      /* The same chat goes on, so Claude Code sees what is added here. A copy leaves the original alone. */
      const title = String(b.title || '').slice(0, 160), c = !b.copy && mine().get(b.sessionId);
      if (c) { store.makeCurrent(c); return chatView(c); }
      return chatView(store.newChat(p.id, null, { ...(b.copy ? { copyOf: b.sessionId } : { sessionId: b.sessionId }), title, ...carried(mine().get(b.sessionId)) }));
    },
    'POST /api/send': async b => {
      const c = store.chat(b.chatId), { chat, run } = b.agent && !c.agent ? { chat: c, run: await runner.runFor(c, b.agent) } : await target(c);
      if (c.dir && store.project(c.projectId).studio && runner.status(c.id) === 'idle') studio.version(c);
      return (run ? await runner.relay(chat, run, b.text, b.mode, !!b.anyway) : await runner.send(chat, b.text, b.mode, !!b.anyway)) || {};
    },
    'POST /api/shorten': async b => { const { chat, run } = await target(store.chat(b.chatId)); if (run) throw new UserError('This agent works inside a task. Shorten the chat of the manager instead.'); return (await runner.shorten(chat, b.mode)) || {}; },
    'POST /api/line/add': b => ({ line: line.add(b.chatId, b.text) }),
    'POST /api/line/edit': b => { if (b.open !== undefined) { line.touch(b.chatId, b.id, !!b.open); return {}; } return { line: line.edit(b.chatId, b.id, b.text, b.n) }; },
    'POST /api/line/move': b => ({ line: line.move(b.chatId, b.ids) }),
    'POST /api/line/remove': b => ({ line: line.remove(b.chatId, b.id) }),
    'POST /api/line/now': async b => ({ line: await line.now(b.chatId, b.id) }),
    'POST /api/line/go': async b => ({ line: await line.go(b.chatId) }),
    'GET /api/issues/there': q => issues.there(q.get('project')),
    'GET /api/issues': q => issues.list(q.get('project')),
    'GET /api/issues/one': q => issues.one(q.get('project'), q.get('number')),
    'POST /api/issues/start': b => issues.start(b.projectId, b),
    /* The page shows the report first. In the Mac app the server writes the file, everywhere else the browser saves it. */
    'POST /api/task/report': b => report.make(b.id, { money: b.money !== false, lines: b.lines !== false, pictures: b.pictures !== false, lessons: b.lessons !== false }),
    'POST /api/task/report/keep': b => report.keep(b.word, downloads),
    /* What was missed becomes a lesson only here, with the owner's press. */
    'GET /api/lessons': q => lessons.list(q.get('project'), q.get('name')),
    'POST /api/lessons/propose': b => lessons.propose(b.projectId, b),
    'POST /api/lessons/keep': b => lessons.keep(b.projectId, b),
    'POST /api/lessons/edit': b => lessons.edit(b.id, b),
    'POST /api/lessons/remove': b => { lessons.remove(b.id); return {}; },
    'POST /api/lessons/fix': b => lessons.fix(b.projectId, b, { desk, line }),
    'GET /api/find': q => finder.find(q.get('q')),
    'POST /api/mode': async b => { await runner.setMode((await target(store.chat(b.chatId))).chat, b.mode); return {}; },
    /* a new chat that begins at a message of this one: first only what it would be, then the chat itself */
    'POST /api/fromhere/look': b => fromHere.look(b),
    'POST /api/fromhere': async b => { const c = await fromHere.make(b); return c.again ? c : chatView(c); },
    'GET /api/chat/text': async q => { const c = store.chat(q.get('id')), { items } = await api['GET /api/chat'](new URLSearchParams({ id: c.id, all: '1' })); return asText(items, { agent: c.agent, title: c.title }); },
    'POST /api/copy': b => { const c = store.chat(b.chatId); if (c.work || c.dir) throw new UserError('This chat works in a folder of its own, so it has no copy. Close it in the other place, then go on here.'); if (runner.connections.who(c.model) === 'codex') throw new UserError('A Codex chat cannot be copied. Start a new chat.'); return chatView(store.newChat(c.projectId, c.agent, { copyOf: c.sessionId, ...(c.before?.length ? { before: c.before, ...(c.handover ? { handover: true } : {}) } : {}), title: c.title, ...carried(c), mode: c.mode, since: c.since, ...(c.model ? { model: c.model } : {}) })); },
    /* Hands the chat back to Claude Code. The process here ends first, so only one side writes to it. */
    'POST /api/handover': async b => {
      const c = store.chat(b.chatId); if (c.work?.copies) desk.single(c); if (!c.sessionId) throw new UserError('Send a message first. An empty chat has nothing to continue.');
      if (runner.status(c.id) !== 'idle') throw new UserError('Wait until this is finished, or stop it first.');
      const who = runner.connections.who(c.model); if (who === 'codex' ? b.phone || !c.thread : who !== 'claude') throw new UserError(`This chat runs on ${runner.serviceName(c.model)}. It can only go on here.`);
      /* Claude Code opens an ordinary chat without a word when an organization has switched Remote Control off, so ask first. "--continue" starts nothing new. */
      if (b.phone) { const said = await remoteSays(runner.dirOf(c)); if (/disabled by your organization/i.test(said)) throw new UserError('Your organization has switched Remote Control off for this Claude account. Its admin can allow it. For work you can follow on your phone now, start a new task in Claude\u2019s cloud.'); }
      runner.close(c.id); const command = who === 'codex' ? steps([goTo(runner.dirOf(c)), `codex resume ${quote(c.thread)}`]) : resumeCommand(runner.dirOf(c), c, !!b.phone);
      if (b.open) { terminal('continue', command); }
      return { command };
    },
    'POST /api/answer': async b => {
      if (b.decision === 'auto') { const c = store.chat(b.chatId); if (!runner.requests(c.id).some(r => r.id === b.requestId)) throw new UserError('That request was already answered or has ended.'); await runner.setMode(c, 'auto'); b.decision = 'allow'; }
      runner.answer(b.chatId, b.requestId, b); return {};
    },
    'POST /api/tasks': async b => { runner.connections.resolve(b.model); return desk.order.many(b); },
    'POST /api/task/first': b => desk.order.first(b.id),
    'POST /api/task/urgent': b => { desk.order.urgent(b.id, b.on === true); return {}; },
    'POST /api/later': b => desk.needs.put(b),
    'POST /api/task/now': b => desk.order.now(b.id),
    'POST /api/task': async b => { runner.connections.resolve(b.model); const begins = await desk.branches.pick(b.projectId, b); return chatView(b.ways > 1 ? (await tries.create(b.projectId, b.text, b.mode, b.model || '', b.ways))[0] : await desk.create(b.projectId, b.text, b.mode, b.model || '', begins)); },
    /* what a new task can begin from besides the open files */
    'GET /api/start/branches': q => desk.branches.list(q.get('project')),
    'GET /api/start/pulls': q => desk.branches.pulls(q.get('project')),
    'POST /api/task/give': b => desk.branches.give(b.id, b),
    'GET /api/task/ways': q => tries.compare(q.get('id')),
    'POST /api/model': async b => { return runner.setModel((await target(store.chat(b.chatId))).chat, b.model || ''); },
    'POST /api/models/refresh': b => newModels(b.now === true),
    'POST /api/upload': b => { const p = store.project(b.projectId); return { path: keepFile(path.join(runner.proofDir(p), 'added'), b.name, b.data) }; },
    'GET /api/skills': q => skillsFor(store.project(q.get('project'))).map(({ name, about, where }) => ({ name, about: String(about || '').slice(0, 160), where })),
    'GET /api/fresh': q => fresh.plan(q.get('project')),
    'POST /api/fresh': async b => { await fresh.start({ ...b, commands: { install: b.install, build: b.build, start: b.start } }); return {}; },
    'POST /api/fresh/stop': async b => { await fresh.stop(b.projectId); return {}; },
    'POST /api/fresh/close': b => { fresh.close(b.projectId); return {}; },
    'GET /api/journey/scripts': q => ({ scripts: scriptsIn(store.project(q.get('project')).path) }),
    'POST /api/journey/start': b => { runner.connections.resolve(b.model); return journeys.start(b); },
    'POST /api/journey/agree': async b => { await journeys.agree(b.id, { auto: b.auto === true, most: b.most, seen: b.seen }); return {}; },
    'POST /api/journey/npm': async b => { await journeys.npm(b.id, b.on === true); return {}; },
    'POST /api/journey/limit': b => { journeys.limit(b.id, b.most); return {}; },
    'POST /api/journey/go': async b => { await journeys.go(b.id, b.seen); return {}; },
    'POST /api/journey/pause': b => { journeys.pause(b.id); return {}; },
    'POST /api/journey/order': async b => { await journeys.order(b.id, b.steps, c => resume.clear(c)); return {}; },
    'POST /api/journey/ready': async b => { await journeys.ready(b.id, b.title); return {}; },
    'POST /api/journey/end': b => { journeys.end(b.id); return {}; },
    'GET /api/workflows': () => workflows.list(),
    'POST /api/workflows': b => workflows.save(b),
    'POST /api/workflows/run': b => workflows.run(b.id, b.note),
    'POST /api/workflows/remove': b => { workflows.remove(b.id); return {}; },
    'GET /api/connections': async () => ({ kinds: Object.entries(KINDS).map(([id, k]) => ({ id, name: k.name, about: k.about, base: k.base, models: k.models, site: k.site || '', free: k.free || '', note: k.note || '', own: !!k.own, hint: k.hint || '', local: !!k.local, open: !!k.open, fixed: !!k.fixed })), list: runner.connections.list(), usual: store.data.usual || '', codex: await codexState() }),
    'POST /api/connections/models': b => runner.connections.models(b),
    'POST /api/connections': b => { const r = runner.connections.add(b); send({ type: 'connections' }); return r; },
    'POST /api/connections/test': b => runner.connections.test(b.id, b.model),
    'POST /api/connections/remove': b => { if (opinions.uses(b.id) || store.data.chats.some(c => runner.connections.who(c.model) === b.id && runner.status(c.id) !== 'idle')) throw new UserError('An agent is using this right now. Stop it first.'); runner.connections.remove(b.id); for (const c of store.data.chats) if (runner.connections.who(c.model) === b.id) runner.close(c.id);   /* no program goes on with a key that was taken away */ send({ type: 'connections' }); return {}; },
    'POST /api/usual': b => { runner.connections.resolve(b.model); if (b.model) store.data.usual = b.model; else delete store.data.usual; store.save(); send({ type: 'connections' }); return {}; },
    'POST /api/look': b => { setLook(store, b); return {}; },
    'GET /api/pins': () => board.list(),
    'POST /api/pins': b => board.put({ kind: b.kind, text: b.text, projectId: b.projectId || '', chatId: b.chatId || '' }),
    'POST /api/pins/edit': b => { board.edit(b.id, b.text); return {}; },
    'POST /api/pins/remove': b => { board.remove(b.id); return {}; },
    'POST /api/pins/sort': b => { board.sort((b.ids || []).map(String)); return {}; },
    /* An agent looks it up as a normal task and answers with a card, which goes to the dashboard by itself. */
    'POST /api/pins/ask': async b => { const text = String(b.text || '').trim(); if (!text) throw new UserError('Write what you want to see.'); board.room(); const c = await desk.create(b.projectId, Dashboard.request(text), 'plan'); c.title = text.slice(0, 80); c.forDashboard = text; store.save(); return chatView(c); },
    'POST /api/pins/refresh': async b => {
      const p = board.one(b.id); if (!p.projectId) throw new UserError('This note has no project to look in.'); let name = p.ask; try { name ||= JSON.parse(p.text).title; } catch { /* no title */ }
      const c = await desk.create(p.projectId, Dashboard.request(`Bring this dashboard card up to date with fresh, checked values: ${name || p.key}\n\nThe card now:\n${p.text}\n\nKeep its form and use "dashboard": "${p.key ||= `card-${p.id.slice(0, 8)}`}".`), 'plan'); c.title = `Dashboard: ${name || p.key}`.slice(0, 80); c.forDashboard = p.ask || ''; p.busy = c.id; store.save(); cards(); return chatView(c);
    },
    'GET /api/shelf': () => shelf.list(within).map(mac),
    'GET /api/studio': () => studio.list(id => runner.status(id)).map(mac),
    'POST /api/studio': async b => { runner.connections.resolve(b.model); const c = studio.make(b.text); if (b.model) { c.model = b.model; store.save(); } await runner.send(c, String(b.text), 'acceptEdits'); return chatView(c); },
    'GET /api/studio/ready': () => templates().map(mac),
    'POST /api/studio/use': b => chatView(studio.use(b.name)),
    'GET /api/studio/versions': q => studio.versions(studio.one(q.get('id'))).map(mac),
    'POST /api/studio/back': b => { if (runner.status(b.id) !== 'idle') throw new UserError('Wait until the agent has finished, or stop it first.'); return studio.back(b.id, b.at); },
    'POST /api/studio/kept': b => studio.kept(String(b.file)),
    'POST /api/studio/keep': b => { studio.keep(String(b.file), b.data); return {}; },
    'POST /api/studio/remove': async b => { if (runner.status(b.id) !== 'idle') await runner.stop(b.id); return studio.hide(b.id); },
    'POST /api/paper': b => { const f = within(store.project(b.projectId), b.path); if (!f || !PAPERS[path.extname(f).toLowerCase()]) throw new UserError('That file was not found, or it cannot be shown here.'); return { url: paper(f) }; },
    'GET /api/market': () => { const ps = store.data.projects.filter(p => !p.studio && !p.linked && fs.existsSync(p.path)); return { skills: market.list(ps), apps: market.apps(), roles: ROLES.map(({ group, name, title }) => ({ group, name, title, in: ps.filter(p => store.agents(p).some(a => a.name === name)).map(p => p.id) })) }; },
    'GET /api/market/skill': q => ({ text: market.text(q.get('name')) }),
    'POST /api/market/add': b => { const p = b.projectId ? home(b.projectId) : null, r = b.seen ? market.addSeen(p, b.seen) : market.add(p, String(b.name || '')); for (const x of store.data.projects) if (!p || x.id === p.id) runner.reload(x.id); return r; },
    'POST /api/market/look': b => market.look(b.link),
    'POST /api/market/app': b => { const a = market.app(b.id), command = steps(connectSteps(a, { quote, win: WIN })); terminal('app', command); return { command }; },
    'GET /api/limits': q => limits.get(q.get('now') === '1'),
    'GET /api/checkin': () => checkin.view(),
    'POST /api/checkin': b => checkin.save(b),
    'POST /api/checkin/now': async () => { const c = assistant(); await checkin.send(checkin.text()); return chatView(c); },
    'GET /api/version': async () => ({ ...await versionNow(root), page: version }),
    'GET /api/update': () => updates.view(),
    'GET /api/trouble': () => ({ text: troubleText({ version: released, diary: new Diary(dataDir), projects: [...store.data.projects.map(p => p.path), dataDir], counts: { projects: store.data.projects.length, chats: store.data.chats.length }, connections: [...new Set(runner.connections.list().map(c => c.kind))], claude: findClaude() ? 'installed' : runner.claude ? 'came with BotMates' : '' }) }),
    'POST /api/update/on': b => updates.turn(!!b.on),
    'POST /api/update/check': () => updates.check(),
    'POST /api/update/get': () => updates.start(),
    'POST /api/update/cancel': () => updates.cancel(),
    'POST /api/update/restart': b => updates.restart(!!b.wait),
    'POST /api/update/seen': () => updates.seen(),
    'POST /api/update/file': b => { if (!updates.command) throw new UserError('The download is not ready.'); if (b.show) reveal(updates.got.file); else terminal('update', updates.command); return {}; },
    'POST /api/version/update': () => { const command = updateCommand(root); terminal('update', command); return { command }; },
    'GET /api/phone': () => phones.view(),
    'POST /api/phone': b => phones.turn(b.on === true),
    'POST /api/phone/add': b => phones.add({ ip: String(b.ip || ''), language: String(b.language || '') }),
    'POST /api/phone/remove': b => phones.remove(String(b.id || '')),
    'GET /api/alerts': () => alerts.view(),
    'POST /api/alerts': b => alerts.set(b),
    'POST /api/alerts/add': b => alerts.add(b),
    'POST /api/alerts/test': b => alerts.test(b.id),
    'POST /api/alerts/remove': b => alerts.remove(b.id),
    'POST /api/signout': () => { tickets.clear(); papers.clear(); for (const c of clients) c.end(); clients.clear(); return {}; },
    'POST /api/backdrop': b => { const m = String(b.data || '').match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/); if (!m) throw new UserError('Choose a PNG, JPEG, WebP or GIF picture.'); const d = Buffer.from(m[2], 'base64'); if (d.length > 12e6) throw new UserError('That picture is larger than 12 MB.'); fs.writeFileSync(backdrop + '.new', JSON.stringify({ type: `image/${m[1]}`, data: m[2] }), { mode: 0o600 }); fs.renameSync(backdrop + '.new', backdrop); return { at: Date.now() }; },
    'GET /api/schedules': () => schedules.list(),
    'POST /api/schedules': b => schedules.save(b),
    'POST /api/schedules/turn': b => { schedules.turn(b.id, b.on); return {}; },
    'POST /api/schedules/run': async b => { const r = await schedules.run(schedules.one(b.id)); if (r.error) throw new UserError(r.error); return r; },
    'POST /api/schedules/remove': b => { schedules.remove(b.id); return {}; },
    'GET /api/usage': () => usage(store),
    'GET /api/usage/computer': () => onComputer.get(),
    /* only whether somebody is signed in, never who */
    'GET /api/claude': () => { const f = findClaude(); return f ? new Promise(r => execFile(f, ['auth', 'status', '--json'], { timeout: 15000, env: childEnv() }, (e, out) => { let signed = null; try { signed = !!JSON.parse(out).loggedIn; } catch {} r({ there: true, signed }); }).stdin.end()) : { there: false, signed: false }; },
    'POST /api/claude/login': () => { if (!findClaude()) throw new UserError('Claude Code was not found on this computer. Install it first.'); terminal('sign-in', 'claude auth login'); return {}; },
    'POST /api/select': b => { const p = store.project(b.projectId); let c = b.chatId ? store.chat(b.chatId) : store.data.chats.findLast(c => c.projectId === p.id && !c.agent && !c.work); if (c) store.makeCurrent(c); else c = store.newChat(p.id, null); return chatView(c); },
    'GET /api/peek': q => desk.peek(q.get('id')),
    /* Only shows where a file is. It is never opened or run. */
    'POST /api/reveal': b => { const f = within(store.project(b.projectId), b.path); if (!f) throw new UserError('That file was not found in this project.'); reveal(f); return {}; },
    'GET /api/task': q => desk.look(q.get('id')),
    'GET /api/task/try': q => desk.trying(q.get('id')),
    'POST /api/task/try': async b => { await desk.try(b.id, b.command, b.own !== false); return {}; },
    /* Pull requests on GitHub: looking never sends anything, only the button in the dialog does, or the switch for failed checks (server/repair.js). */
    'GET /api/task/pull': q => pulls.prepare(q.get('id')),
    'GET /api/task/pull/diff': q => pulls.diff(q.get('id'), q.get('file')),
    'POST /api/task/pull': b => pulls.send(b.id, b),
    'POST /api/task/pull/look': async b => { await pulls.look(b.id, { soft: !!b.soft }); if (!b.soft) pulls.watch(desk.task(b.id), true); return {}; },
    'GET /api/task/pull/news': q => pulls.news(q.get('id'), q.get('kind') === 'comments' ? 'comments' : 'checks'),
    'POST /api/task/pull/give': b => pulls.give(b.id, b.kind === 'comments' ? 'comments' : 'checks', b.ids, b.word),
    'POST /api/task/pull/repair': b => repairs.set(b.id, b.on === true),
    'POST /api/task/explain': b => explain(desk, b.id, LANGUAGES.find(l => l.code === b.lang)?.name),
    'GET /api/task/opinion': q => opinions.offer(q.get('id')),
    'POST /api/task/opinion': b => opinions.start(b.id, b.model, LANGUAGES.find(l => l.code === b.lang)?.name),
    'POST /api/task/opinion/stop': b => opinions.stop(b.id),
    'POST /api/task/opinion/close': b => opinions.close(b.id),
    'POST /api/task/opinion/give': b => opinions.give(b.id, b.at, b.picks),
    'POST /api/github/login': () => { terminal('github', 'gh auth login'); return {}; },
    'POST /api/task/try/stop': async b => { await previews.stop(b.id); return {}; },
    'POST /api/task/retry': async b => { await desk.retry(b.id); return {}; },
    'GET /api/task/point': q => desk.behind(q.get('id'), q.get('n')),
    /* What the owner does with the work ends the waiting: nothing goes on by itself behind their back. */
    'POST /api/task/back': b => { resume.clear(store.chat(b.id)); return b.undo ? desk.ahead(b.id) : desk.back(b.id, b.n, b.tree); },
    'GET /api/budget': () => budget.read(),
    'POST /api/budget': b => { budget.save(b); return budget.read(); },
    'POST /api/budget/more': async b => { const c = store.chat(b.chatId), on = c.interrupted === 'budget'; budget.allow(c); return b.go && on ? await api['POST /api/continue']({ chatId: c.id }) : {}; },
    'POST /api/budget/leave': b => { budget.leave(store.chat(b.chatId)); return {}; },
    'POST /api/backup': b => { const r = backup.make(b.page); return b.keep ? { path: backup.keep(r.file, downloads), left: r.left } : r; },
    'GET /api/space': () => space.view(),
    'POST /api/space/free': b => space.free({ tasks: b.ids, pictures: b.pictures }),
    'GET /api/backup/last': () => ({ ...(backup.last() || {}), daily: daily.view() }),
    'POST /api/backup/daily': async b => { const v = daily.folder(b.folder); if (v.folder) { await daily.job; await daily.run(); } return daily.view(); },
    'POST /api/backup/look': b => backup.look(b.text),
    'POST /api/backup/restore': b => backup.restore(b.text, b.parts, b.ids),
    'POST /api/backup/undo': () => backup.undo(),
    'GET /api/goon': () => ({ on: resume.on, light: store.data.light !== false }),
    'POST /api/light': b => { store.data.light = !!b.on; store.save(); return {}; },
    'POST /api/goon': b => { if (b.chatId) resume.clear(store.chat(b.chatId)); else resume.turn(b.on); return {}; },
    'GET /api/task/diff': q => desk.diff(q.get('id'), q.get('file'), q.get('project'), q.get('since')),
    'GET /api/editor': () => ({ name: findEditor()?.name || '' }),
    'POST /api/task/edit': b => desk.edit(b.id, b.file, b.project),
    'POST /api/task/add': b => { resume.clear(store.chat(b.id)); if (!b.seen) throw new UserError('The files changed since you looked at them. Look at them again.'); return desk.add(b.id, String(b.seen)); },
    'POST /api/task/undo': async b => { resume.clear(store.chat(b.id)); const r = await desk.undo(b.id); if (!r?.conflicts?.length) journeys.undone(b.id); return r; },
    'POST /api/task/refresh': b => desk.refresh(b.id),
    'POST /api/task/remove': async b => { await desk.remove(b.id); line.drop(store.chat(b.id)); return {}; },
    'POST /api/continue/all': async () => ({ going: await resume.all() }),
    'POST /api/continue': async b => { const c = store.chat(b.chatId), r = await runner.send(c, `${c.interrupted === 'stopped' ? 'The owner stopped this work and now wants it to go on.' : c.interrupted === 'crashed' ? 'Claude Code stopped in the middle of this.' : c.interrupted === 'error' ? 'The last step ended with an error.' : c.interrupted === 'budget' ? 'The limit in dollars was reached in the middle of this. The owner has now allowed more.' : c.interrupted === 'limit' ? 'The usage limit of the plan was reached in the middle of this. It is free again now.' : 'BotMates was closed while you were working on this.'} First check what is already done, then go on from there.`, c.mode || 'default') || {};
      const app = r.elsewhere?.app, two = app === 'another BotMates'; /* why: the same for when nobody pressed anything (server/resume.js) */ if (app) throw Object.assign(new UserError(two ? 'The earlier run of this chat is still closing. Press Continue again in about 20 seconds.' : `This chat is open in ${app}. Close it there, then press Continue.`), { why: two ? 'The earlier run of this chat is still closing.' : `This chat is open in ${app}.` }); line.free(c); return r; },
    /* Claude Code itself starts the cloud session in Terminal, so its own login, checks and questions apply. What it prints is kept, because the link to the session is in it. */
    'POST /api/cloud': async b => {
      const p = store.project(b.projectId), text = String(b.text || '').trim(); if (!text) throw new UserError('Write what should be done.'); if (p.linked) throw new UserError('This does not work for linked projects yet.'); await mustTrust(p); store.project(p.id);
      if (WIN) throw new UserError('Tasks in Claude\u2019s cloud can be started from a Mac or Linux only, for now. Here, start the task on this computer.');
      if (text.length > 8000) throw new UserError('That is too long for the cloud. Shorten it to 8,000 characters.');
      const git = (...a) => new Promise(r => execFile(gitProgram(), ['-C', p.path, ...a], (e, out) => r(e ? null : out)));
      if (await git('rev-parse', 'HEAD') === null) throw new UserError('The cloud needs a Git project with at least one commit. This folder has none yet.');
      const size = Number((await git('count-objects', '-v'))?.match(/size-pack: (\d+)/)?.[1] || 0) / 1024, c = desk.cloud(p.id, text);
      /* send the project as it is here, not the older state on GitHub; Claude Code allows up to 100 MB */
      const command = (claude => `${goTo(p.path)} && ${size < 90 ? 'CCR_FORCE_BUNDLE=1 ' : ''}${MAC ? '' : 'SHELL=/bin/sh '}script -q ${MAC ? `${quote(desk.cloudLog(c.id))} ${claude}` : `-c ${quote(claude)} ${quote(desk.cloudLog(c.id))}`}`)(`claude --cloud ${quote(`${text}\n\n${cloudNote(c.work.nonce)}`)}`); terminal('cloud', command);
      return { id: c.id, command, noTeam: store.agents(p).length > 0 && !(await git('ls-files', '.claude/agents'))?.trim() };
    },
    'POST /api/cloud/say': b => desk.say(b.id, b.text),
    'POST /api/cloud/back': async b => {
      if (!b.terminal) return desk.fetch(b.id);
      const c = desk.task(b.id), link = desk.view(c).link; if (!link) throw new UserError('This task has no cloud session yet.');
      const command = steps([goTo(store.project(c.projectId).path), `claude --teleport ${quote(link.split('/').pop())}`]); terminal('cloud', command); return { command };
    },
    'GET /api/mac': async () => runner.device.available() ? { available: true, ...await runner.device.access() } : { available: false },
    'POST /api/mac': async b => runner.device.available() ? { available: true, ...await runner.device.allow(b.what) } : { available: false },
    'POST /api/mac/try': async () => { if (runner.atMac && runner.status(runner.atMac.chat.id) !== 'idle') throw new UserError('An agent is using the computer right now.'); return runner.device.practice(); },
    'POST /api/stop': async b => { resume.clear(store.chat(b.chatId)); if (desk.cancel(b.chatId)) { const c = store.chat(b.chatId); if (c.work.state === 'removed') line.drop(c); else { line.hold(c, 'stopped'); await runner.stop(c.id); } } else { const c = store.chat(b.chatId), busy = runner.status(c.id) !== 'idle'; line.hold(c, 'stopped'); await runner.stop(c.id); if (busy && !c.agent) desk.halted(c); } return {}; },
  };

  /* A file an agent shows: only inside the project, its tasks' copies or its proof folder. */
  const within = (p, name) => {
    const wanted = path.resolve(p.path, String(name || ''));
    /* a task that was added and removed: the same file is in the project now */
    let f; try { f = fs.realpathSync.native(fs.existsSync(wanted) ? wanted : desk.home(p, wanted)); } catch { return null; }
    return [p.path, runner.proofDir(p), ...desk.dirs(p.id)].some(d => { try { return f.startsWith(fs.realpathSync.native(d) + path.sep); } catch { return false; } }) && fs.statSync(f).isFile() ? f : null;
  };
  const backdrop = path.join(dataDir, 'backdrop.json'), PICTURES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
  const deliver = (f, res) => fs.createReadStream(f).on('error', e => { console.error('A file could not be shown:', e.message); res.destroy(); }).pipe(res);   /* a file nobody may read must not end the server */
  const PAPERS = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8' };
  const shownFile = (q, types) => { const f = within(store.project(q.get('project')), q.get('path')), type = f && types[path.extname(f).toLowerCase()]; return type ? { f, type } : null; };

  /* the phone gets a page of its own and nothing else of these files */
  const phonePage = Object.fromEntries(['/phone.html', '/phone.js', '/phone.css', '/locks.js', '/lang.js', '/asks.js', '/role.js', '/icon.svg', '/lib/marked.js', '/lib/purify.js', '/lib/font.woff2', ...LANGUAGES.map(l => `/lang/${l.code}.json`)].map(u => [u === '/phone.html' ? '/' : u, { name: FILES[u], body: files.get(u) }]));
  const phones = new Phones({ dataDir, files: phonePage, headers: HEADERS, types: TYPES, ...phoneOptions, does: phoneDoes({ store, runner, desk, chat: id => api['GET /api/chat'](new URLSearchParams({ id })), send: (chatId, text) => api['POST /api/send']({ chatId, text }), create: async (projectId, text) => (await api['POST /api/task']({ projectId, text, mode: 'default' })).id, stop: chatId => api['POST /api/stop']({ chatId }) }) });

  const server = http.createServer(async (req, res) => {
    const send = (code, data) => { res.writeHead(code, { ...HEADERS, 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    try {
      if (!allowed(req, server.address().port)) return send(403, { error: 'BotMates only answers its own page on this computer.' });
      const url = address(req.url), port = server.address().port;
      /* The link with the key signs this browser in once; after that the page has a cookie no script can read. */
      if (req.method === 'GET' && url.pathname === '/' && url.searchParams.has('key')) {
        if (!sameKey(url.searchParams.get('key'), key)) return send(403, { error: 'This link is not valid any more.' });
        /* the part after # is never sent to a server; the page keeps it and takes it out of the address */
        const t = tickets.make();
        res.writeHead(303, { ...HEADERS, Location: `/#${t.page}.${t.view}`, 'Set-Cookie': `${cookieName(port)}=${t.ticket}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000` }); return res.end();
      }
      if (req.method === 'GET' && Object.hasOwn(FILES, url.pathname)) {
        const f = FILES[url.pathname];
        /* kept by the browser, but asked about each time: the answer is a word when nothing changed, and the browser also keeps the scripts ready to run */
        const kept = { ...HEADERS, 'Cache-Control': 'no-cache', ETag: `"${version}"` }; if (req.headers['if-none-match'] === kept.ETag) { res.writeHead(304, kept); return res.end(); }
        res.writeHead(200, { ...kept, 'Content-Type': TYPES[path.extname(f)] || TYPES['.js'] });
        return res.end(files.get(url.pathname));
      }
      if (req.method === 'GET' && url.pathname === '/api/hello') { const n = url.searchParams.get('nonce') || ''; return /^[0-9a-f]{32,128}$/.test(n) ? send(200, { proof: proves(key, n, port) }) : send(400, { error: 'Not found.' }); }
      const shows = req.method === 'GET' && ['/api/image', '/api/paper', '/api/backdrop'].includes(url.pathname);
      if (!(url.pathname === '/api/paper' && papers.has(url.searchParams.get('id'))) && !(shows ? maySee(req, url.searchParams.get('v'), key, port, tickets) : hasKey(req, key, port, tickets))) return send(401, { error: 'Open BotMates from its app, or with the link that npm start shows.' });
      if (shows && url.pathname === '/api/backdrop') { let p; try { p = JSON.parse(fs.readFileSync(backdrop, 'utf8')); } catch { return send(404, { error: 'No picture was chosen.' }); } res.writeHead(200, { ...HEADERS, 'Content-Type': p.type }); return res.end(Buffer.from(p.data, 'base64')); }
      if (req.method === 'GET' && url.pathname === '/api/image') {
        const i = shownFile(url.searchParams, PICTURES); if (!i) return send(404, { error: 'That picture was not found.' });
        res.writeHead(200, { ...HEADERS, 'Content-Type': i.type }); return deliver(i.f, res);
      }
      /* Pages made by agents run shut in: no internet, no saved data, no way to reach BotMates itself. */
      if (req.method === 'GET' && url.pathname === '/api/paper') {
        const own = papers.get(url.searchParams.get('id')), i = own ? fs.existsSync(own) && { f: own, type: PAPERS[path.extname(own).toLowerCase()] } : shownFile(url.searchParams, PAPERS); if (!i) return send(404, { error: 'That file was not found, or it cannot be shown here.' });
        res.writeHead(200, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Content-Type': i.type, 'Content-Security-Policy': "sandbox allow-scripts allow-modals allow-forms; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; worker-src blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'" });
        return deliver(i.f, res);
      }
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
        res.write(`retry: 1500\ndata: ${JSON.stringify({ type: 'hello', version })}\n\n`); clients.add(res); pulls.back(); req.on('close', () => clients.delete(res)); return;
      }
      const run = api[`${req.method} ${url.pathname}`]; if (updates.leaving && req.method === 'POST') throw new UserError('BotMates is restarting with its new version. Try again in a moment.');
      if (!run) return send(404, { error: 'Not found.' });
      send(200, await run(req.method === 'GET' ? url.searchParams : await body(req, url.pathname === '/api/upload' ? 21e6 : url.pathname === '/api/backdrop' ? 17e6 : /^\/api\/backup\/(look|restore)$/.test(url.pathname) ? 130e6 : undefined)) ?? {});
    } catch (e) {
      if (!(e instanceof UserError)) console.error(e);
      if (!res.headersSent) send(e instanceof UserError ? 400 : 500, { error: e instanceof UserError ? e.message : `Something went wrong: ${e.message}`, ...(e.trust ? { trust: e.trust } : {}), ...(e.budget ? { budget: e.budget } : {}), ...(e.missing ? { missing: true } : {}) });
    }
  });
  return { server, store, runner, desk, schedules, checkin, studio, board, key, resume, previews, fresh, pulls, repairs, opinions, updates, budget, backup, daily, line, newModels, issues, report, finder, lessons, phones, alerts };
}

/* The servers and browsers that agents left running end with BotMates: nobody knows when it is opened again. Claude Code needs about a second to end. The windows wait three seconds for this program, so what takes longer waits for the next start. */
export function endWell({ runner, desk, previews, fresh, updates }) {
  const pause = ms => new Promise(r => setTimeout(r, ms)); let going = false;
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { if (going) return; going = true; desk.closing = true; const over = runner.closeAll(); previews.closeAll(); fresh?.closeAll(); await Promise.all([pause(300), Promise.race([over, pause(2500)])]).catch(e => console.error(e)); process.exit(updates.leaving ? LEAVE : 0); });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4747, dataDir = process.env.BOTMATES_DATA || path.join(root, 'data');
  await pathReady(path.join(dataDir, 'path'));
  const why = await hindered(dataDir, port); if (why) { if (process.env.BOTMATES_PACKED) console.log(`botmates-problem: ${why}`); else console.error(why); process.exit(1); }
  const diary = new Diary(dataDir); diary.listen(released);
  const { server, store, runner, desk, schedules, checkin, key, resume, previews, fresh, updates, line, newModels, repairs, daily, phones } = createApp({ dataDir });
  ensurePersonal(store, dataDir);
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} was taken by another program at this moment. Start BotMates again.` : e); process.exit(1); });
  await runner.connections.across(); const begun = Date.now(); setTimeout(() => { try { runner.pictures.tidy(); } catch (e) { console.error(e); } runner.leftovers.tidy(begun).catch(e => console.error(e)); }, 1000).unref();   /* after a BotMates that was killed */
  /* The first start of a new version proves that all of it can be read, before it says "open": else the helper of the update brings the old one back. */
  if (process.env.BOTMATES_PACKED && !mark.proven) await kit();
  server.listen(port, '127.0.0.1', () => { openAt(dataDir, server.address().port); console.log(`BotMates is open at http://localhost:${port}/?key=${key}\nThis link is only for you. Do not share it.`); desk.next(); phones.start(); if (process.env.BOTMATES_PACKED) mark('open'); setTimeout(newModels, 4000).unref(); setInterval(newModels, 6 * 36e5).unref(); const safe = f => async () => { try { await f(); } catch (e) { console.error(e); } }, jobs = [() => schedules.tick(), () => checkin.tick(), () => resume.tick(), () => line.tick(), () => repairs.tick(), () => daily.tick(), () => desk.next()].map(safe), tick = () => { try { updates.tick(); } catch (e) { console.error(e); } if (updates.leaving) return; for (const j of jobs) j(); };   /* a new day may let waiting tasks begin */ tick(); setInterval(tick, 20000).unref(); });
  endWell({ runner, desk, previews, fresh, updates });
}
