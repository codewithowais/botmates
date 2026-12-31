/* How fast and how light is BotMates? `npm run bench` makes a small and a heavy office in a temporary folder, measures both and prints one table.
   No real Claude, no network, nothing of yours is read. The page is measured in a Chromium that is already on this computer (Playwright's, or CHROME=/path); without one those rows stay empty.
     npm run bench -- heavy                 only one size
     npm run bench -- --save before.json    keep the numbers;  --against before.json  shows them beside the new ones
     npm run bench -- heavy --keep          leaves the office open, and prints its link: for profiles */
import { outside } from './room.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync, fork, spawn } from 'node:child_process';
import { startBrowser } from './browser/chrome.mjs';
import { clearAfter } from '../server/platform.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const me = fileURLToPath(import.meta.url), root = path.resolve(path.dirname(me), '..'), wait = ms => new Promise(r => setTimeout(r, ms)), args = process.argv.slice(2), opt = n => { const i = args.indexOf(`--${n}`); return i < 0 ? null : args[i + 1] || true; };
const mid = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }, at95 = a => [...a].sort((x, y) => x - y)[Math.floor(a.length * .95)];
const SIZES = { small: { projects: 3, chats: 10, tasks: 3, items: 60, sessions: 20, helpers: 4, files: 200, state: 0 }, heavy: { projects: 60, chats: 400, tasks: 40, items: 3000, sessions: 5000, helpers: 400, files: 20000, state: 4e6 } };
const TEAM = ['product', 'architect', 'backend', 'frontend', 'database', 'reviewer', 'qa', 'docs-writer'], LOREM = 'The cart total is wrong when a coupon and a gift card are used together, so the rounding now happens once at the end. ';

if (process.env.NODE_TEST_CONTEXT) process.exit();   /* `node --test` starts every file in this folder */
if (args[0] === 'office') await office(args[1], Number(args[2])); else await main();

/* ---------- the office itself, in a process of its own ---------- */
async function office(base, port) {
  const { createApp } = await import('../server/index.js'), { Copies } = await import('../server/tasks.js');
  let done = 0, handled = 0;
  /* STREAM words, words at a time, pause in ms (0: as fast as it goes), words in one answer */
  const query = ({ prompt }) => { let stop = false; return Object.assign((async function* () {
    for await (const m of prompt) {
      yield { type: 'system', subtype: 'init', session_id: randomUUID() };
      const [, n, lump, pause, size] = (m.message.content.match(/STREAM (\d+) (\d+) (\d+) (\d+)/) || []).map(Number); let text = '';
      for (let i = 1; i <= n && !stop; i++) {
        const w = `word${i % 97} ${i % 60 === 0 ? '\n\n' : ''}`; text += w; handled++;
        yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: w } } };
        if (i % lump === 0) await (pause ? wait(pause) : new Promise(setImmediate));
        if (i % size === 0 || i === n) { yield { type: 'assistant', message: { content: [{ type: 'text', text }] } }; text = ''; if (i < n) { const id = randomUUID(); yield { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }] } }; yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok\n'.repeat(300) }] } }; } }
      }
      done++; yield { type: 'result', subtype: 'success' };
    } })(), { interrupt: async () => { stop = true; }, setPermissionMode: async () => {}, close() { stop = true; } }); };
  const o = createApp({ dataDir: `${base}/data`, runnerOptions: { query, elsewhere: () => null }, deskOptions: { awake: false }, limits: { get: async () => ({ available: false, plan: null }), stale() {} }, open: () => {} });
  const by = n => o.store.data.projects.find(p => path.basename(p.path) === n), jobs = {
    start: ({ text }) => o.desk.create(by('p1').id, text, 'auto').id,
    done: () => ({ done, handled }), again: () => { done = handled = 0; },
    use: () => { globalThis.gc?.(); const m = process.memoryUsage(), c = process.cpuUsage(); return { cpu: (c.user + c.system) / 1000, heap: m.heapUsed / 1048576, rss: m.rss / 1048576 }; },
    copy: async () => {
      const c = new Copies(`${base}/copies2`), p = by('big'), id = randomUUID(), out = {}, time = async f => { const t = performance.now(), r = await f(); return [performance.now() - t, r]; };
      let dir; [out.make, { dir }] = await time(() => c.make(p, id)); fs.appendFileSync(`${dir}/d1/f7.js`, '// changed\n'); fs.writeFileSync(`${dir}/new.js`, '// new\n');
      let f; [out.count, f] = await time(() => c.changes(dir)); if (f.length !== 2) throw new Error(`2 files changed, but ${f.length} were counted`); const more = []; for (let i = 0; i < 3; i++) more.push((await time(() => c.changes(dir)))[0]); out.again = mid(more); return out;
    } };
  process.on('message', async ({ id, job, ...more }) => { try { process.send({ id, answer: await jobs[job](more) }); } catch (e) { process.send({ id, error: e.stack }); } }); process.on('disconnect', () => process.exit());
  o.server.listen(port, '127.0.0.1', () => process.send({ ready: o.key, long: LONG(o), home: by('p0').id, other: by('p2').id }));
}
function LONG(o) { return o.store.data.chats.find(c => c.title === 'The long chat').id; }

/* ---------- what is in it ---------- */
function build(base, z) {
  const claude = `${base}/claude`, projects = [], chats = [], now = Date.now(), write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }, slug = d => d.replace(/[^A-Za-z0-9]/g, '-'), long = randomUUID();
  const line = (o, from, dir, session, i) => JSON.stringify({ parentUuid: from, isSidechain: false, userType: 'external', cwd: dir, sessionId: session, version: '2.1.0', gitBranch: 'main', uuid: o.uuid, timestamp: new Date(now - 9e7 + i * 1000).toISOString(), ...o }) + '\n';
  for (let i = 0; i < z.projects; i++) { const dir = `${base}/p${i}`; projects.push({ id: randomUUID(), name: `p${i}`, path: dir }); for (const a of TEAM) write(`${dir}/.claude/agents/${a}.md`, `---\nname: ${a}\ndescription: Does the ${a} work of this project\n---\n${LOREM.repeat(20)}\n`); write(`${dir}/index.js`, 'export const one = 1;\n'); }
  /* a Git project with many files */
  const big = `${base}/big`; for (let i = 0; i < z.files; i++) { if (i % 100 === 0) fs.mkdirSync(`${big}/d${i / 100}`, { recursive: true }); fs.writeFileSync(`${big}/d${Math.floor(i / 100)}/f${i}.js`, `// file ${i}\n${'export const x = 1;\n'.repeat(20 + i % 30)}`); }
  const git = (...a) => execFileSync('git', ['-C', big, '-c', 'user.name=x', '-c', 'user.email=x@localhost', '-c', 'commit.gpgsign=false', ...a]); git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'start'); projects.push({ id: randomUUID(), name: 'big', path: big });
  /* past chats of Claude Code */
  for (let i = 0; i < z.sessions; i++) { const p = projects[i % 3 ? i % z.projects : 0], id = randomUUID(), home = `${claude}/projects/${slug(p.path)}`; let from = null, t = ''; for (let k = 0; k < 8; k++) { const uuid = randomUUID(); t += line(k % 2 ? { type: 'assistant', uuid, message: { role: 'assistant', content: [{ type: 'text', text: LOREM.repeat(5) }] } } : { type: 'user', uuid, message: { role: 'user', content: `Request ${i}: ${LOREM}` } }, from, p.path, id, k); from = uuid; } write(`${home}/${id}.jsonl`, t); if (i < z.helpers) for (let k = 0; k < 3; k++) { write(`${home}/${id}/subagents/agent-a${i}x${k}.meta.json`, JSON.stringify({ agentType: TEAM[(i + k) % 8], description: `Look at part ${i}`, finished: true })); write(`${home}/${id}/subagents/agent-a${i}x${k}.jsonl`, t); } }
  { let from = null, t = ''; for (let k = 0; k < z.items; k++) { const uuid = randomUUID(), kind = k % 4; t += line(kind === 0 ? { type: 'user', uuid, message: { role: 'user', content: `Step ${k}: ${LOREM}` } } : { type: 'assistant', uuid, message: { role: 'assistant', content: [kind === 3 ? { type: 'text', text: `## Part ${k}\n\n${LOREM.repeat(3)}\n\n- one\n- **two**\n- \`three\`\n\n\`\`\`js\nconst total = applyCoupon(sum(items), code);\n\`\`\`\n` } : { type: 'tool_use', id: `t${k}`, name: 'Read', input: { file_path: `/x/file${k}.js` } }] } }, from, projects[0].path, long, k); from = uuid; } write(`${claude}/projects/${slug(projects[0].path)}/${long}.jsonl`, t); }
  /* the notes of BotMates */
  const add = (p, more) => chats.push({ id: randomUUID(), projectId: p.id, agent: null, sessionId: null, preview: LOREM.slice(0, 140), updatedAt: now - chats.length * 60000, ...more }), steps = TEAM.slice(0, 6).map((who, n) => ({ who, n: n % 2 + 1, state: 'done' })), current = {};
  for (let i = 0; i < z.tasks; i++) add(projects[0], { title: i ? `Task ${i}: ${LOREM.slice(0, 60)}` : 'The long chat', ...(i ? {} : { sessionId: long }), mode: 'auto', steps, proof: [], used: { cost: .4, input: 90000, output: 12000 }, work: { state: i % 3 ? 'added' : 'ready', files: i % 3 ? 0 : 3 } });
  while (chats.length < z.chats) { const i = chats.length, p = projects[i % z.projects], agent = [null, ...TEAM][Math.floor(i / z.projects) % 9]; add(p, { agent, title: `Chat ${i}`, ...(agent ? {} : { steps }) }); current[`${p.id}/${agent || ''}`] = chats.at(-1).id; }
  const data = { projects, chats, current }; for (let i = 0; JSON.stringify(data).length < z.state && i < 99; i++) for (const c of chats) (c.relays ||= []).push({ id: randomUUID(), agentId: 'a1', text: LOREM.repeat(8), at: now });
  write(`${base}/data/state.json`, JSON.stringify(data, null, 2)); write(`${base}/data/updates/state.json`, '{"off":true}');
  /* a Terminal set-up that takes half a second, as many do */
  write(`${base}/home/shell`, '#!/bin/sh\nsleep .5\nexec /bin/sh "$@"\n'); fs.chmodSync(`${base}/home/shell`, 0o755);
}

/* ---------- a page in Chromium, over its own debugging line ---------- */
function chromium() {
  if (process.env.CHROME) return process.env.CHROME; const home = os.homedir(), dirs = [path.join(home, 'Library/Caches/ms-playwright'), path.join(home, '.cache/ms-playwright'), path.join(process.env.LOCALAPPDATA || home, 'ms-playwright')];
  for (const d of dirs) if (fs.existsSync(d)) for (const v of fs.readdirSync(d).filter(n => /^chromium_headless_shell/.test(n)).sort().reverse()) for (const s of fs.readdirSync(path.join(d, v))) for (const n of ['chrome-headless-shell', 'chrome-headless-shell.exe', 'headless_shell']) if (fs.existsSync(path.join(d, v, s, n))) return path.join(d, v, s, n);
}
async function browser(base) {
  const file = chromium(); if (!file) return null;
  const p = startBrowser(file, `${base}/chrome`, ['--headless', '--no-first-run', '--window-size=1280,860', 'about:blank']);
  const url = await new Promise((ok, no) => { let s = ''; p.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); p.on('exit', () => no(new Error(`Chromium did not start: ${s.slice(-400)}`))); });
  const ws = new WebSocket(url), open = new Map(); let n = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); ws.onmessage = e => { const m = JSON.parse(e.data), w = open.get(m.id); if (!w) return; open.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => { open.set(++n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' }), { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true }), page = (m, a) => call(m, a, sessionId);
  const run = async code => { const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await page('Page.enable'); await page('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 2, mobile: false });
  await page('Page.addScriptToEvaluateOnNewDocument', { source: `window.bench = { long: 0 }; new PerformanceObserver(l => { for (const e of l.getEntries()) bench.long += e.duration; }).observe({ entryTypes: ['longtask'] }); { const t = setInterval(() => { if (document.querySelector('#railbody>*') && document.querySelector('#page>*')) { clearInterval(t); requestAnimationFrame(() => { bench.usable = performance.now(); }); } }, 4); }` });
  /* processor time of every process of this browser, in ms */
  const cpu = async () => (await call('SystemInfo.getProcessInfo')).processInfo.reduce((s, x) => s + x.cpuTime * 1000, 0);
  return { page, run, cpu, close() { ws.close(); p.kill(); } };
}

/* ---------- measuring ---------- */
async function measure(size, port) {
  const base = fs.mkdtempSync(path.join(fs.realpathSync(opt('keep') ? outside : os.tmpdir()), 'botmates-bench-')), out = {}, stops = [], cleared = opt('keep') ? () => {} : clearAfter(base); let clear = true;
  try {
    let t = performance.now(); build(base, SIZES[size]); console.error(`${size}: office made in ${Math.round(performance.now() - t)} ms`);
    const tool = (process.env.PATH || '').split(path.delimiter).find(d => fs.existsSync(path.join(d, 'git'))) || '/usr/bin', env = { PATH: `${tool}:/usr/bin:/bin:/usr/sbin:/sbin`, ...(process.platform === 'win32' ? process.env : {}), TMPDIR: os.tmpdir(), HOME: `${base}/home`, SHELL: `${base}/home/shell`, CLAUDE_CONFIG_DIR: `${base}/claude`, BOTMATES_DATA: `${base}/data`, BOTMATES_COPIES: `${base}/copies`, PORT: String(port) }, url = `http://127.0.0.1:${port}`;
    const starts = []; for (let i = 0; i < 3; i++) { t = performance.now(); const p = spawn(process.execPath, [`${root}/server/index.js`], { env, stdio: ['ignore', 'ignore', 'inherit'] }); for (;;) { try { await fetch(url); break; } catch { await wait(4); } } starts.push(performance.now() - t); const end = new Promise(r => p.on('exit', r)); p.kill(); await end; } out['Server start until it answers: first time, ms'] = starts[0]; out['Server start until it answers: next times, ms'] = Math.min(...starts.slice(1));

    const kid = fork(me, ['office', base, String(port)], { env, execArgv: ['--expose-gc', ...(opt('prof') ? ['--cpu-prof', `--cpu-prof-dir=${opt('prof')}`] : [])] }), asks = new Map(); let n = 0; stops.push(() => new Promise(r => { kid.on('exit', r); if (kid.connected) kid.disconnect(); else r(); }));
    const info = await new Promise((ok, no) => { kid.on('message', m => { if (m.ready) ok(m); else { const a = asks.get(m.id); if (m.error) a.no(new Error(m.error)); else a.ok(m.answer); } }); kid.on('exit', c => no(new Error(`The office ended with ${c}`))); }), ask = (job, more) => new Promise((ok, no) => { asks.set(++n, { ok, no }); kid.send({ id: n, job, ...more }); });
    if (opt('keep')) { console.log(`${url.replace('127.0.0.1', 'localhost')}/?key=${info.ready}`, info); clear = false; await new Promise(() => {}); }
    const headers = { 'x-botmates-key': info.ready }, get = async (u, times = 1) => { const all = []; let text; for (let i = 0; i < times; i++) { const t = performance.now(), r = await fetch(url + u, { headers }); text = await r.text(); if (!r.ok) throw new Error(`${u}: ${text}`); all.push(performance.now() - t); } return { ms: mid(all), first: all[0], kb: text.length / 1024, text }; };
    let r = await get('/api/state', 15); out['The state of everything, ms'] = r.ms; out['The state of everything, KB'] = r.kb;
    r = await get('/api/state?projects=' + info.home, 15); out['After a change in one project, ms'] = r.ms; out['After a change in one project, KB'] = r.kb;
    r = await get(`/api/history?project=${info.home}`, 4); out['Past chats of a project: first time, ms'] = r.first; out['Past chats of a project: next times, ms'] = r.ms;
    r = await get(`/api/work?project=${info.home}`, 4); out['What the agents did, asked every 6 s, ms'] = r.ms;
    const c = await ask('copy'); out['Copy of the Git project for a task, ms'] = c.make; out['Count its changes: first time, ms'] = c.count; out['Count its changes: next times, ms'] = c.again;

    /* three tasks write as fast as they can, and one page listens */
    let bytes = 0; const quit = new AbortController(); fetch(`${url}/api/events`, { headers, signal: quit.signal }).then(async r => { for await (const b of r.body) bytes += b.length; }).catch(() => {}); await wait(100);
    const flat = async text => { await ask('again'); bytes = 0; for (let i = 0; i < 3; i++) await ask('start', { text }); const t = performance.now(); while ((await ask('done')).done < 3) await wait(20); return (performance.now() - t); };
    const ms = await flat('STREAM 5000 5 0 5000'); out['Words a second from 3 tasks, flat out'] = 15000 / (ms / 1000); await wait(150); out['Sent to the page for it, MB'] = bytes / 1048576;
    const m0 = await ask('use'); await flat('STREAM 18000 60 0 600'); await wait(700); const m1 = await ask('use'); out['Memory after 10 minutes of 3 tasks, MB'] = m1.rss; out['  of that kept by the office itself, MB'] = m1.heap; out['  more than before, MB'] = m1.heap - m0.heap; quit.abort();

    const b = await browser(base); if (!b) { console.error('No Chromium was found, so the page is not measured.'); return out; } stops.push(() => b.close());
    const load = async to => { await b.page('Page.navigate', { url: to }); for (let i = 0; i < 2000; i++) { const u = await b.run('return window.bench?.usable || 0').catch(() => 0); if (u) return u; await wait(10); } throw new Error('The page did not open'); };
    out['Page until usable: first time, ms'] = await load(`${url}/?key=${info.ready}`); const loads = []; for (let i = 0; i < 3; i++) { await b.page('Page.navigate', { url: 'about:blank' }); loads.push(await load(url)); } out['Page until usable: next times, ms'] = mid(loads);
    const settle = 'const drawn = () => new Promise(r => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); })), until = async f => { while (!f()) await new Promise(r => setTimeout(r, 2)); };';
    const turns = []; for (const to of [info.home, 'all', info.other, 'settings', info.home, 'all']) { await wait(250); turns.push(await b.run(`${settle} const t = performance.now(); botmatesOpen({ page: '${to}' }); await until(() => document.querySelector('#page').childElementCount); await drawn(); return performance.now() - t;`)); } out['Another page: middle, ms'] = mid(turns); out['Another page: slowest, ms'] = Math.max(...turns);
    await b.run(`botmatesOpen({ page: '${info.home}' })`); await wait(1500); const c0 = await b.cpu(), s0 = await ask('use'), t0 = performance.now(); await wait(7000); const span = performance.now() - t0, c1 = await b.cpu(), s1 = await ask('use'); out['Page while nothing happens, % of a core'] = (c1 - c0) / span * 100; out['Server while nothing happens, % of a core'] = (s1.cpu - s0.cpu) / span * 100;
    const open = `const t = performance.now(); bench.long = 0;`; out['Open the long chat, ms'] = await b.run(`${settle} ${open} botmatesOpen({ id: '${info.long}', projectId: '${info.home}' }); await until(() => document.querySelectorAll('#thread>*').length > 5); await drawn(); return performance.now() - t;`); await wait(1800);
    if (await b.run(`return !!document.querySelector('#thread>.more')`)) { out['Show all of the long chat, ms'] = await b.run(`${settle} ${open} document.querySelector('#thread>.more').click(); await until(() => !document.querySelector('#thread>.more')); await drawn(); return performance.now() - t;`); await wait(300); out['  the page stood still for, ms'] = await b.run('return bench.long'); }
    /* typing, while this chat and two others are being written at 50 words a second each */
    await ask('again'); const ids = []; for (let i = 0; i < 3; i++) ids.push(await ask('start', { text: 'STREAM 600 1 20 300' })); await wait(700); await b.run(`await botmatesOpen({ id: '${ids[0]}', projectId: '${info.other}' }); await new Promise(r => setTimeout(r, 400)); window.typed = []; const box = document.querySelector('#text'); box.focus(); box.addEventListener('keydown', e => { const c = new MessageChannel(); c.port1.onmessage = () => typed.push(performance.now() - e.timeStamp); requestAnimationFrame(() => c.port2.postMessage(0)); });`);
    const p0 = await b.cpu(), q0 = await ask('use'), w0 = performance.now(); for (let i = 0; i < 60; i++) { const key = 'abcdefgh '[i % 9]; await b.page('Input.dispatchKeyEvent', { type: 'keyDown', text: key, key }); await b.page('Input.dispatchKeyEvent', { type: 'keyUp', key }); await wait(70); } const typed = await b.run('return typed'), w = performance.now() - w0, p1 = await b.cpu(), q1 = await ask('use'); if (typed.length < 50) throw new Error(`Only ${typed.length} of 60 letters arrived`);
    out['A letter while 3 tasks write: middle, ms'] = mid(typed); out['A letter while 3 tasks write: slowest 5%, ms'] = at95(typed); out['Page while 3 tasks write, % of a core'] = (p1 - p0) / w * 100; out['Server while 3 tasks write, % of a core'] = (q1.cpu - q0.cpu) / w * 100;
    if (opt('shot')) fs.writeFileSync(`${opt('shot')}-${size}.png`, Buffer.from((await b.page('Page.captureScreenshot')).data, 'base64'));
    return out;
  } finally { for (const s of stops.reverse()) await s(); if (clear) { fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); cleared(); } }
}
async function main() {
  const t = performance.now(), port = Number(process.env.PORT) || 4960, all = {}, sizes = Object.keys(SIZES).filter(s => !Object.keys(SIZES).some(x => args.includes(x)) || args.includes(s)), old = opt('against') ? JSON.parse(fs.readFileSync(opt('against'), 'utf8')) : null, show = v => v === undefined ? '' : v >= 100 ? String(Math.round(v)) : v.toFixed(v < 10 ? 2 : 1);
  for (const s of sizes) all[s] = await measure(s, port + sizes.indexOf(s));
  const names = [...new Set(sizes.flatMap(s => Object.keys(all[s])))], head = sizes.flatMap(s => old ? [`${s}, was`, s] : [s]), wide = Math.max(...names.map(n => n.length)); console.log([''.padEnd(wide), ...head.map(h => h.padStart(12))].join(' '));
  for (const n of names) console.log([n.padEnd(wide), ...sizes.flatMap(s => old ? [show(old[s]?.[n]), show(all[s][n])] : [show(all[s][n])]).map(x => x.padStart(12))].join(' '));
  console.log(`\nMeasured in ${Math.round((performance.now() - t) / 1000)} s on ${os.cpus()[0].model}, Node ${process.versions.node}.`); if (opt('save')) fs.writeFileSync(opt('save'), JSON.stringify(all, null, 1));
}
