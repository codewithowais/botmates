/* Which steps of the walk run: all of them, one part of them, or one step with what it needs. Nothing here opens a browser. */
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { createInterface } from 'node:readline';

/* How long the longer steps take on a Mac, in seconds, so that the parts end at about the same time. A step that is missing here counts as 3. */
export const SECONDS = {
  'A second opinion': 11, 'A pull request that repairs its checks': 6, 'Messages, choices and edges': 5, 'A request for a yes': 7,
  'Which model, and how full': 4, 'Settings': 7, 'Computer use': 5, 'Every page': 7,
  'On a phone': 10, 'What was begun is not lost': 5, 'In another language': 16, 'Linked projects': 10,
  'The phone': 15, 'Outside this computer': 14, 'A whole product, step by step': 29, 'One request in two ways': 13,
  'Several tasks from one list': 6, 'Needs you: one list for all projects': 23, 'A new chat from a message': 6,
};
const USAGE = 'node test/browser/run.mjs [--part 1/3 | --parts 3 | --only "name of a step"] [--list]';

/* what was asked for; a word that is not understood ends the run, so that nobody takes a part for the whole */
export function wanted(words) {
  const want = { only: [] }; for (let i = 0; i < words.length; i++) {
    const w = words[i], v = words[i + 1], [, n, of] = /^(\d+)\/(\d+)$/.exec(v) || []; if (w === '--list') { want.list = true; continue; } i++;
    if (w === '--only' && v) want.only.push(v); else if (w === '--part' && n >= 1 && +n <= +of) want.part = [+n, +of]; else if (w === '--parts' && /^[1-9]$/.test(v)) want.parts = +v; else throw new Error(`Not understood: ${w} ${v ?? ''}\n${USAGE}`);
  }
  if ([want.only.length, want.part, want.parts].filter(Boolean).length > 1) throw new Error(`One of them at a time.\n${USAGE}`); return want;
}
/* steps: { name, needs } in their order. What is needed is another step, or something of the ground that is made quickly when it is not there. */
export function choose(steps, ground, { part, only = [] } = {}) {
  const at = new Map(steps.map((s, i) => [s.name, i])); if (at.size !== steps.length) throw new Error('Two steps have the same name.');
  const before = s => s.needs.filter(n => !ground.includes(n)).map(n => { if (!(at.get(n) < at.get(s.name))) throw new Error(`"${s.name}" needs "${n}", and no step before it has that name.`); return at.get(n); }), links = steps.map(before);
  if (only.length) { const in1 = new Set(), take = i => { in1.add(i); links[i].forEach(take); }; for (const n of only) { if (!at.has(n)) throw new Error(`There is no step "${n}". The steps are:\n${steps.map(s => `  ${s.name}`).join('\n')}`); take(at.get(n)); } return steps.filter((s, i) => in1.has(i)); }
  if (!part) return steps;
  /* steps that need each other stay together; the longest go first, each to the part that has the least to do */
  const first = steps.map((s, i) => i), root = i => first[i] === i ? i : root(first[i]); links.forEach((l, i) => l.forEach(j => { const [a, b] = [root(i), root(j)].sort((x, y) => x - y); first[b] = a; }));
  const groups = Map.groupBy(steps.keys(), root), long = l => l.reduce((n, i) => n + (SECONDS[steps[i].name] ?? 3), 0), parts = Array.from({ length: part[1] }, () => ({ long: 0, has: new Set() }));
  for (const l of [...groups.values()].sort((a, b) => long(b) - long(a) || a[0] - b[0])) { const p = parts.reduce((a, b) => b.long < a.long ? b : a); p.long += long(l); l.forEach(i => p.has.add(i)); }
  return steps.filter((s, i) => parts[part[0] - 1].has.has(i));
}
/* all parts at the same time, each one a program of its own with its own office, browser and folder. Says at the end what failed and where, and whether each step ran once. */
export async function together(program, n, all, pictures) {
  const began = Date.now(), kids = [], ended = await Promise.all(Array.from({ length: n }, (_, i) => new Promise(done => {
    const name = `${i + 1}/${n}`, folder = path.join(pictures, `part-${i + 1}`); fs.mkdirSync(folder, { recursive: true }); let told;
    const c = spawn(process.execPath, [program, '--part', name], { env: { ...process.env, BOTMATES_PICTURES: folder }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true }); kids.push(c); c.on('message', m => { told = m; }); c.on('error', () => {});
    for (const s of [c.stdout, c.stderr]) createInterface({ input: s }).on('line', l => console.log(l.startsWith('::') ? l : `${name} ${l}`));   /* GitHub reads its own marks only at the start of a line */
    c.once('close', (code, signal) => done({ name, code: code ?? signal, ran: [], failed: [], checks: 0, shots: 0, ...told, whole: !!told }));
  }))), sum = k => ended.reduce((a, e) => a + e[k], 0), ran = ended.flatMap(e => e.ran), wrong = [];
  for (const e of ended) { for (const f of e.failed) wrong.push(`part ${e.name}, ${f}`); if (!e.whole || e.code && !e.failed.length) wrong.push(`part ${e.name} ended too early (${e.code})`); }
  for (const s of all) { const times = ran.filter(r => r === s).length; if (times !== 1) wrong.push(`"${s}" ran ${times} times`); }
  console.log(`\n${ended.map(e => `part ${e.name}: ${e.ran.length} steps, ${e.seconds ?? '?'} s`).join('\n')}\n${wrong.map(w => `FAILED ${w}\n`).join('')}${wrong.length ? `${wrong.length} FAILED` : 'All good'}, ${ran.length} of ${all.length} steps, ${sum('checks')} checks, ${Math.round((Date.now() - began) / 1000)} s, ${sum('shots')} pictures in ${pictures}`); return wrong.length ? 1 : 0;
}
