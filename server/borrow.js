/* Agents of one project in a task of linked projects (server/linked.js). Claude Code does not read their files there, so BotMates hands them over, with everything that limits them.
   Only what has one possible meaning is taken over. An agent whose file says anything else is left out, and the owner is told: a limit that is lost without a word would be a right that nobody gave. */
import path from 'node:path';
import { ownText, namesIn, parseAgent } from './store.js';
import { rights } from './access.js';
import { newText } from './library.js';
import { parseHead, value } from './profile.js';

const TOOL = /^(?:\*|[A-Za-z_][\w.:-]*(?:\*|\([^()\n]+\))?)$/, SKILL = /^[A-Za-z0-9][\w.:-]*$/, EFFORT = /^(low|medium|high|xhigh|max)$/;
class Unclear extends Error {}
const bare = s => { s = s.trim(); const m = /^(["'])(.*)\1$/s.exec(s); if (!m) { if (/^["']|["']$/.test(s)) throw new Unclear(); return s; } if (/["'\\]/.test(m[2])) throw new Unclear(); return m[2].trim(); };
/* at commas, but not inside brackets or quotes */
const split = s => { const out = ['']; let deep = 0, quote = ''; for (const c of s) { if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '(') deep++; else if (c === ')') deep--; if (deep < 0) throw new Unclear(); if (c === ',' && !deep && !quote) out.push(''); else out[out.length - 1] += c; } if (deep || quote) throw new Unclear(); return out; };
/* A list in the head of an agent file: one line with commas, [a, b], or a line with "- " for each. Not there: null. */
export function listed(head, key, shape = TOOL) {
  const all = head.fields.filter(f => f.key === key); if (!all.length) return null; if (all.length > 1) throw new Unclear();   /* the first or the last one? */
  const lines = all[0].lines.filter(l => l.trim()), first = lines[0].slice(key.length + 1).trim(), rest = lines.slice(1).map(l => l.trim()); let items;
  if (lines.some(l => /(^|\s)#/.test(l))) throw new Unclear();
  if (!first) { if (!rest.length || rest.some(l => !/^- /.test(l))) throw new Unclear(); items = rest.map(l => bare(l.slice(2))); }
  else {
    const text = [first, ...rest].join(' ');
    if (text[0] === '[') { if (text.at(-1) !== ']') throw new Unclear(); items = split(text.slice(1, -1)); if (items.some(i => i.includes(',') && !/^\s*["']/.test(i))) throw new Unclear(); /* here a comma ends an entry even inside brackets, so this is not what it looks like */ items = items.map(bare); }
    else items = split(bare(text)).map(i => i.trim());
  }
  if (!items.length || items.some(i => !shape.test(i))) throw new Unclear(); return items;
}
/* Gives back an agent, or { name, left: true } for one that stays out */
export function borrow(text, fallback) {
  const a = parseAgent(text, fallback), left = { name: a.name, left: true }; if (rights(text)) return left; const head = parseHead(text); if (/^\uFEFF?\s*---/.test(text) && !head.fields.length) return left;
  try {
    const once = (key, shape) => { const n = head.fields.filter(f => f.key === key); if (!n.length) return ''; const v = bare(n[0].lines.join(' ').slice(key.length + 1)); if (n.length > 1 || !shape.test(v)) throw new Unclear(); return v; };
    const tools = listed(head, 'tools'), not = [...(listed(head, 'disallowedTools') || []), ...(listed(head, 'disallowed-tools') || [])], turns = once('maxTurns', /^[1-9]\d{0,5}$/), effort = once('effort', EFFORT); once('name', /./); once('model', /^[\w.:\[\]/-]+$/);
    return { ...a, description: value(head, 'description') || a.description, tools: !tools || tools.includes('*') ? null : tools, not, skills: listed(head, 'skills', SKILL) || [], ...(turns ? { turns: Number(turns) } : {}), ...(effort ? { effort } : {}), file: text };
  } catch (e) { if (e instanceof Unclear) return left; throw e; }
}
/* An agent whose file says more than these few things stays exactly as Claude Code reads it. */
const SIMPLE = new Set(['name', 'description', 'model', 'tools', 'disallowedTools', 'skills', 'maxTurns', 'effort', 'color']);
export const simple = a => !a.left && parseHead(a.file).fields.every(f => SIMPLE.has(f.key));
/* A role that is still as BotMates once wrote it gets its words of today when it starts; all else in the file counts as it stands. The file is not written: it lies in the owner's Git, where a change that nobody made would be a surprise, and in a task it would look like the work of the team. */
const today = a => { const now = simple(a) && newText(a.instructions); return now ? { ...a, instructions: now, newer: true } : a; };
export const roleNow = (text, fallback) => today(borrow(text, fallback));
/* two files with one name: which one counts is for Claude Code to say */
const alone = all => all.map(a => a.newer && all.filter(x => x.name === a.name).length > 1 ? borrow(a.file, a.name) : a);
export const teamIn = dir => alone(namesIn(path.join(dir, '.claude', 'agents')).filter(f => f.endsWith('.md')).flatMap(f => { const text = ownText(dir, path.join(dir, '.claude', 'agents', f)); return [text === null ? { name: f.slice(0, -3), left: true } : roleNow(text, f.slice(0, -3))]; }));
