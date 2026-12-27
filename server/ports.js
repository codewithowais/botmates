/* The app of a task gets a free port, but some take the port that is written in their command. While the owner's own copy runs, that port is taken.
   For the common tools this makes the same command with another port. It is only shown to the owner, who starts it or not; nothing here runs or stops anything. */
import path from 'node:path';
import { textOf } from './store.js';

/* [the start of the command, how this tool is told its port]. What is not certain is not here. */
const TOOLS = [
  [/^vite(?: (?:dev|serve|preview))?(?= -|$)/, '--port N'], [/^(?:astro|vitepress|storybook|nuxi?|nuxt|react-router|wrangler) dev\b/, '--port N'], [/^astro preview\b/, '--port N'], [/^remix vite:dev\b/, '--port N'], [/^next (?:dev|start)\b/, '-p N'],
  [/^(?:webpack|ng|vue-cli-service|gatsby|jekyll|bundle exec jekyll) serve\b/, '--port N'], [/^webpack-dev-server\b/, '--port N'], [/^gatsby develop\b/, '--port N'], [/^docusaurus start\b/, '--port N'], [/^hugo serve(?:r)?\b/, '--port N'],
  [/^http-server\b/, '-p N'], [/^serve(?= |$)/, '-l N'], [/^live-server\b/, '--port=N'], [/^(?:bundle exec |bin\/)?rails s(?:erver)?\b/, '-p N'],
  [/^flask (?:\S+ \S+ )?run\b/, '--port N'], [/^uvicorn\b/, '--port N'], [/^streamlit run\b/, '--server.port N'], [/^python3? manage\.py runserver$/, 'N'], [/^python3? -m http\.server$/, 'N'], [/^python3? -m flask run\b/, '--port N'],
];
/* a port that stands in the command already, in one of the ways the tools above read it */
const GIVEN = /((?:^|\s)(?:--port|-p|-l|--listen|--server\.port)(?:=|\s+)|\sphp\s+-S\s+\S*?:|^php\s+-S\s+\S*?:|\bmanage\.py\s+runserver\s+(?:\S*:)?|-m\s+http\.server\s+)(\d{2,5})(?=\s|$)/, SETTING = /^((?:\w+=\S*\s+|cross-env\s+)*PORT=)(\d{2,5})(?=\s)/;
const lead = /^(?:\w+=\S*\s+|cross-env\s+|npx\s+(?:-y\s+|--yes\s+|--no-install\s+)?|bunx\s+|pnpm\s+exec\s+|yarn\s+exec\s+)*/, OWN = /^(?:node|deno|bun|python3?|php|bundle|bin\/rails|flask|uvicorn|streamlit|hugo|npx|bunx|pnpm|yarn|npm)\b/;
/* one plain command: nothing joined to it, nothing hidden in it */
const plain = s => typeof s === 'string' && s.length < 400 && /^[\x20-\x7e]+$/.test(s) && !/[;|&<>`$(){}\\"'%^#!*?~\r\n]/.test(s);
const changed = (line, port) => { for (const r of [SETTING, GIVEN]) if (r.test(line)) return line.replace(r, (all, before) => before + port); return ''; };
const flagOf = line => { const l = line.replace(lead, ''); return TOOLS.find(([r]) => r.test(l))?.[1]; };

export function withPort(dir, command, port) {
  command = String(command || '').trim(); if (!plain(command)) return ''; const n = String(port), again = changed(command, n); if (again) return again;
  const run = command.match(/^(npm|pnpm|yarn|bun) (?:run )?([\w:.-]+)(?= |$)/);
  let script; if (run) try { script = JSON.parse(textOf(path.join(dir, 'package.json'))).scripts?.[run[2]]; } catch { /* cannot be read */ }
  if (typeof script !== 'string') { const f = run ? '' : flagOf(command); return f ? `${command} ${f.replace('N', n)}` : ''; }
  /* what is added at the end reaches only the last of several commands */
  script = script.trim(); const all = script.split('&&').map(s => s.trim()), last = all.at(-1); if (!all.every(plain)) return '';
  /* The script names a port itself: two ports in one command mean something else to each tool, so the script is written out with the new one. */
  const other = changed(last, n);
  if (other) { if (all.length > 1 || command !== run[0]) return ''; const set = /^(?:\w+=\S*\s+)*/.exec(other)[0], rest = other.slice(set.length); return set + (OWN.test(rest) ? '' : 'npx --no-install ') + rest; }
  const f = flagOf(last); return f ? `${command}${run[1] === 'npm' && !/ -- /.test(command) ? ' --' : ''} ${f.replace('N', n)}` : '';
}
