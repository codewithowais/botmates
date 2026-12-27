/* What the owner's Terminal knows and an app started from the Dock does not: where the programs are. Needed before anything from npm is loaded, so it uses nothing from there. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MAC, WIN } from './platform.js';

export function childEnv(env = process.env) {
  const out = { ...env };
  /* Settings of a Claude session that may have started this server must not leak into the agents. */
  for (const k of Object.keys(out)) if ((/^CLAUDE/.test(k) && k !== 'CLAUDE_CONFIG_DIR') || k === 'ELECTRON_RUN_AS_NODE') delete out[k];
  if (out.BOTMATES_USE_API_KEY !== '1') { delete out.ANTHROPIC_API_KEY; delete out.ANTHROPIC_AUTH_TOKEN; }
  return out;
}
/* Agents need the same tools as in Terminal, and those are often set up only for interactive shells. Windows has one PATH for everything. */
export function terminalPath(now = process.env.PATH || '', shell = process.env.SHELL || (MAC ? '/bin/zsh' : '/bin/bash')) {
  if (WIN) return Promise.resolve(now);
  return new Promise(done => { const p = execFile(shell, ['-ilc', 'printf "\\n@@%s@@\\n" "$PATH"'], { timeout: 6000, encoding: 'utf8', env: childEnv() }, (e, out) => { const more = out?.match(/@@(.+?)@@/)?.[1].split(':') || []; done([...new Set([...more, ...now.split(':')])].filter(d => path.isAbsolute(d)).join(':')); }); p.stdin.end(); });
}
/* Asking that shell takes as long as opening a Terminal window: often most of a second, and many seconds on a busy computer. The answer of the last start is used at once,
   and put right when the new one comes. The promise that is given back waits for the new one; only the very first start has to. */
let asked = null;
export function knownPath(file, ask = terminalPath) {
  if (WIN) return Promise.resolve(); if (asked?.file === file) return asked.job;
  const now = process.env.PATH || '', split = p => p.split(path.delimiter); let known = ''; try { known = fs.readFileSync(file, 'utf8').trim(); } catch { /* the first start */ }
  const job = ask(now).then(p => {
    if (known && p === now) return;   /* the shell said nothing new, or did not answer in time */
    process.env.PATH = p; if (p !== known) try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, p, { mode: 0o600 }); } catch { /* it is asked again next time */ }
  });
  if (known) process.env.PATH = [...new Set([...split(known), ...split(now)])].join(path.delimiter);
  asked = { file, job, known: !!known }; return job;
}
export const pathReady = file => { const job = knownPath(file); return asked?.known ? Promise.resolve() : job; };
