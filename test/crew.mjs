/* A stand-in team for whole products, with the real server and the real copies of the project: for journey.test.js and steps.test.js. */
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { again } from '../server/journey.js';
import { office } from './browser/office.mjs';

export const TEAM = ['product', 'architect', 'frontend', 'reviewer', 'qa'], until = async (what, f, ms = 60000) => { const end = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error(`not seen: ${what}`); await new Promise(r => setTimeout(r, 15)); } };
export const PLAN = (...titles) => JSON.stringify({ name: 'Clinic', about: 'Bookings', phases: titles.map(t => ({ title: t, goal: `${t} works`, checks: [`${t} is seen`] })) });
/* does: what the team does with a message, (text, folder, times) => { say, build, review, test }. looks: { began(), ended() }, resolve when the state at the start, or at the end, of every review so far is taken. A fixed wait is no proof of that: with a slow Git a change came before it and was no change. */
export function crew(does, looks) {
  const heard = [], answers = [], waits = [];
  return { heard, answers, waits, query: ({ prompt, options }) => {
    let stop, stopped; const again = () => { stopped = new Promise(r => { stop = r; }); }, says = content => ({ type: 'assistant', message: { model: 'claude-opus-5-6', content } }); again(); const own = options.resume || crypto.randomUUID();
    async function* run() { for await (const m of prompt) {
      again(); const text = String(m.message.content), id = crypto.randomUUID().slice(0, 8); heard.push(text); yield { type: 'system', subtype: 'init', session_id: own }; const d = does(text, options.cwd, heard.length) || {}; if (d.ask) for (let n = d.times || 1; n; n--) { const from = Date.now(), r = await options.canUseTool(...d.ask, { signal: new AbortController().signal, suggestions: [], toolUseID: `${id}-ask`, matchedAskRule: { source: 'userSettings', toolName: d.ask[0] } }); answers.push(r); waits.push(Date.now() - from); } if (d.hold) { await stopped; yield { type: 'result', subtype: 'success' }; continue; }
      for (const who of [d.build && 'frontend', d.review && 'reviewer', d.test && 'qa'].filter(Boolean)) { const a = `${id}-${who}`; yield says([{ type: 'tool_use', id: a, name: 'Agent', input: { subagent_type: who, description: who, prompt: 'Do it' } }]); yield { type: 'system', subtype: 'task_started', task_id: `${a}k`, tool_use_id: a }; if (who === 'reviewer') await d.first?.(options); if (who === 'reviewer' && d.during) { await looks.began(); d.during(); } yield { type: 'system', subtype: 'task_notification', task_id: `${a}k`, tool_use_id: a, status: 'completed', summary: who === 'qa' ? `Fine.\nPASS\nTESTED: ${d.test}` : who === 'reviewer' ? d.verdict ?? 'APPROVED' : 'Fine.' }; }
      /* several at once: [[who, what they do, what they report], ...] in groups that follow each other */
      for (const g of d.groups || []) { const n = crypto.randomUUID().slice(0, 8); for (const [i, [who]] of g.entries()) { yield says([{ type: 'tool_use', id: `${n}${i}`, name: 'Agent', input: { subagent_type: who, description: who, prompt: 'x' } }]); yield { type: 'system', subtype: 'task_started', task_id: `${n}${i}k`, tool_use_id: `${n}${i}` }; } await looks.began(); for (const [i, [who, act, report]] of g.entries()) { act?.(); yield { type: 'system', subtype: 'task_notification', task_id: `${n}${i}k`, tool_use_id: `${n}${i}`, status: 'completed', summary: report || (who === 'qa' ? 'PASS\nTESTED: yes' : who === 'reviewer' ? 'APPROVED' : 'Fine.') }; await looks.ended(); } }
      if (d.late) { await looks.ended(); await d.late(); }
      yield says([{ type: 'text', text: d.say || 'Done.' }]); yield { type: 'result', subtype: 'success' };
    } }
    return Object.assign(run(), { interrupt: async () => stop(), setPermissionMode: async () => {}, setModel: async () => {}, supportedModels: async () => [], getContextUsage: async () => ({ totalTokens: 1, maxTokens: 200000, categories: [] }) });
  } };
}
export const put = (dir, f, t) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }, plans = t => /^Plan a whole product/.test(t), phase = t => Number(t.match(/^This is phase (\d+)/m)?.[1] || 0), GOOD = { build: true, review: true, test: 'yes', say: 'It works.\nPHASE: complete' };
/* No look at the plan runs or is on its way. A fixed wait is no proof of that: on a slow computer one was still running, and it saw what the test changed afterwards. */
export const quiet = async o => { const J = o.desk.journeys; for (let still = 0; still < 10;) { await Promise.all(J.locks.values()); await new Promise(r => setTimeout(r, 30)); still = J.timers.size ? 0 : still + 1; } };
export async function place(does, more = {}) {
  /* the messages before are handled when the team is asked for the next one, so every review that began or ended has its mark by now */
  const marks = async what => { const all = [...o.desk.journeys.marks.values()]; await Promise.all(all.map(m => m[what])); return all; };
  const team = crew(does, { began: () => marks('from'), ended: () => marks('end') }), o = await office({ journeyPause: 30, ...more, runnerOptions: { query: team.query } }), post = async (url, b) => { if (url === 'journey/go' && !('seen' in b)) b = { ...b, seen: j().seen }; const r = await fetch(`http://localhost:${o.server.address().port}/api/${url}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://localhost:${o.server.address().port}`, 'x-botmates': '1', 'x-botmates-key': o.key }, body: JSON.stringify(b) }), a = await r.json(); if (!r.ok) throw new Error(a.error || r.status); return a; };
  more.shop?.(o); await post('projects', { path: o.shop }); const p = o.known(), j = () => o.desk.journeys.view(p.id), wait = (what, f) => until(`${what}`, () => f(j())).catch(e => { throw new Error(`${e.message}; it is ${JSON.stringify(j())}`); });
  return { ...o, team, post, p, j, wait, begin: (more = {}) => post('journey/start', { projectId: p.id, text: 'Bookings for clinics', ...more }) };
}
export const DONE = 'PHASE: complete', building = (dir, f) => ['frontend', () => put(dir, f, crypto.randomUUID())];
