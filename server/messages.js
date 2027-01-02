/* Turns Claude Code messages into the simple items the screen shows:
   {kind:'user'|'text'|'tool'|'notice', id, ...} */
import { skillIn } from './skills.js';
import { begins, ended, told } from './progress.js';
import { explains, SAID } from './explain.js';
import { sameAgent } from '../web/role.js';
const base = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };

/* Friendly names for commands, for steps in the feed only. A request for a yes never uses them: it shows the command itself (askTitle).
   This knows a short list of harmless commands. Whatever is not on it, in any part, is shown as it was written. */
const PATH = /^[\w./@][\w./@+,=-]*$/, KNOWN = {
  cat: ['read', /^$/], head: ['read', /^-(n\d*|c\d*|\d+)$/], tail: ['read', /^-(n\d*|c\d*|\d+)$/], sed: ['read', /^-n$/],
  ls: ['files', /^-[1aAhlrRtSd]+$/], tree: ['files', /^-(a|d|L\d*)$/], wc: ['count', /^-[lwc]$/],
  'git status': ['changes', /^(-s|-b|--short|--branch|--porcelain)$/], 'git diff': ['changes', /^--(stat|name-only|name-status|cached|staged)$/], 'git log': ['changes', /^(--oneline|--stat|-n|-n?\d+)$/], 'git show': ['changes', /^--(stat|name-only|name-status|oneline)$/],
};
function partOf(words) {
  const name = words[0] === 'git' ? words.slice(0, 2).join(' ') : words[0], [kind, flag] = Object.hasOwn(KNOWN, name) ? KNOWN[name] : []; if (!kind) return null;
  const args = words.slice(name.split(' ').length), files = []; let script = name === 'sed';
  if (script && args[0] !== '-n') return null;
  for (const [i, a] of args.entries()) {
    if (a.startsWith('-')) { if (!flag.test(a)) return null; }
    else if (script) { if (!/^\d+(,\d+)?p$/.test(a)) return null; script = false; }
    else if (/^-[ncL]$/.test(args[i - 1] || '') && name !== 'sed') { if (!/^\d+$/.test(a)) return null; }
    else if (PATH.test(a)) files.push(a); else return null;
  }
  if (script || (name === 'cat' && !files.length)) return null; return { kind: files.length || !['read', 'count'].includes(kind) ? kind : 'filter', files };
}
export function plainCommand(command) {
  const raw = String(command || '').trim(), lines = raw.split('\n'), parts = [], wrote = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]; const doc = line.match(/(^|&& *|; *)cat >>? ?([\w./-]+) <<'(\w+)'$/);
    /* a file written this way ends at the first line that is only its end word, also when that is the very next one */
    if (doc) { const end = lines.indexOf(doc[3], i + 1); if (end < 0) return raw; wrote.push(doc[2]); line = line.slice(0, doc.index); i = end; }
    for (const p of line.replace(/ 2>(&1|\/dev\/null)(?=[ ;|]|$)/g, '').split(/&&|\|\||[;|]/)) { if (/^[ \t]*$/.test(p)) continue; const words = p.replace(/ '(\d+(,\d+)?p)'(?= |$)/g, ' $1').trim().split(/[ \t]+/); if (!words.every(w => /^[\w./@+,=:-]+$/.test(w))) return raw; parts.push(words); }
  }
  if (wrote.length) return parts.every(w => w[0] === 'mkdir' && w.slice(1).every(a => a === '-p' || PATH.test(a))) ? `Write ${names(wrote)}` : raw;
  const known = parts.map(partOf); if (!parts.length || known.includes(null)) return raw;
  const kinds = new Set(known.map(k => k.kind).filter(k => k !== 'filter')), all = known.flatMap(k => k.files); if (kinds.size !== 1) return raw;
  return kinds.has('read') ? `Read ${names(all)}` : kinds.has('files') ? 'Look at the files' : kinds.has('changes') ? 'Look at the changes' : raw;
}
const names = list => [...new Set(list.map(base))].join(', ');
/* ---- the slip that asks the owner for a yes ---- */
const SHELL = new Set(['Bash', 'PowerShell', 'Monitor']), FAMILIAR = new Set(['Read', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit', 'Grep', 'Glob', 'WebSearch', 'WebFetch', 'Task', 'Agent', 'SendMessage', 'Skill', 'AskUserQuestion', 'Computer']);
/* What runs a command on this computer is always asked with the same words, and the command stands below them, whole. A tool of an app, or one BotMates does not know, is always named. */
export function askTitle(name, input = {}) {
  if (name === 'SandboxNetworkAccess' && typeof input.host === 'string') return `Connect to ${input.host}?`;
  if (SHELL.has(name)) return typeof input.command === 'string' ? 'Run this command?' : name === 'Monitor' ? 'Listen to this address?' : `Allow the tool ${name}?`;
  const app = name.match(/^mcp__(.+?)__(.+)$/); return app ? `Allow the tool ${app[2]} of the app ${app[1]}?` : FAMILIAR.has(name) ? '' : `Allow the tool ${name}?`;
}
/* What the agent says about its own command, only when all of it can be shown beside the command. Otherwise it stays in the detail. */
export const ownWords = (name, input = {}) => SHELL.has(name) && typeof input.command === 'string' && typeof input.description === 'string' && input.description.length <= 400 ? input.description : '';
/* what a question holds besides the words the page draws */
export function restOfQuestion(input = {}) {
  const { questions, ...more } = input, odd = (Array.isArray(questions) ? questions : []).map(({ question, header, multiSelect, options, ...q }) => { const o = (options || []).map(({ label, description, ...o }) => Object.keys(o).length ? { label, ...o } : null).filter(Boolean); return Object.keys(q).length || o.length ? { question, ...q, ...(o.length ? { options: o } : {}) } : null; }).filter(Boolean);
  return Object.keys(more).length || odd.length ? JSON.stringify({ ...more, ...(odd.length ? { questions: odd } : {}) }, null, 2) : '';
}
export function describeTool(name, input = {}) {
  switch (name) {
    case 'Bash': return cut(input.description || plainCommand(input.command) || 'Run a command', 140);
    case 'Read': { const s = skillIn(name, input); return s ? `Read the skill ${s}` : `Read ${base(input.file_path)}`; }
    case 'Edit': case 'MultiEdit': return `Edit ${base(input.file_path)}`;
    case 'Write': return `Write ${base(input.file_path)}`;
    case 'NotebookEdit': return `Edit ${base(input.notebook_path)}`;
    case 'Grep': case 'Glob': return `Search for ${cut(input.pattern, 80)}`;
    case 'WebSearch': return `Search the web for ${cut(input.query, 80)}`;
    case 'WebFetch': return `Open ${cut(input.url, 100)}`;
    case 'Task': case 'Agent': return `Give ${input.subagent_type || 'a helper'} a task: ${cut(input.description, 100)}`;
    case 'SendMessage': return 'Send a message to an agent';
    case 'Skill': return `Use the ${skillIn(name, input) || input.skill || input.command || ''} skill`;
    case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': return 'Update its task list';
    case 'mcp__computer__look': return 'Look at the screen';
    case 'mcp__computer__act': return cut({ click: 'Click', double_click: 'Double-click', right_click: 'Right-click', move: 'Move the mouse', drag: 'Drag', scroll: 'Scroll', type: 'Type text', key: `Press ${input.key}`, open: `Open ${input.app}` }[input.action] || 'Use the Mac', 80);
    case 'mcp__app__picture': { const n = Array.isArray(input.steps) ? input.steps.reduce((n, s) => n + (s?.do === 'picture' ? s.widths?.length || 1 : 0), 0) : 0; if (n > 1) return `Take ${n} pictures of the app`; } return `Take a picture of ${cut(input.path || 'the start page', 80)}`;
    case 'mcp__app__packages': return `Look up packages at npm: ${cut((Array.isArray(input.names) ? input.names : []).join(', '), 80)}`;
    case 'AskUserQuestion': return 'Question for you';
    case 'ToolSearch': return 'Look for the right tool'; case 'TaskStop': case 'KillShell': return 'End something it started'; case 'TaskOutput': case 'BashOutput': return 'Wait for something it started';
    /* it runs a command of its own, or listens to an address: always say which */
    case 'Monitor': return cut(input.command ? `Run and watch: ${input.command}` : `Listen to ${input.ws?.url || 'an address'}`, 140); case 'TaskList': case 'TaskGet': return 'Look at its task list'; case 'SubagentHandback': return 'Hand in its report';
    default: return name.replace(/^mcp__(.+?)__/, '$1: ').replace(/_/g, ' ');
  }
}

/* A permission slip passes a high max: nobody should allow something they cannot see in full. */
export function toolDetail(name, input = {}, max = 6000) {
  /* the main thing first, and below it whatever else goes along with it: nothing is left out */
  const all = (text, more) => cut(text + (Object.keys(more).length ? `\n\n${JSON.stringify(more, null, 2)}` : ''), max), text = v => typeof v === 'string';
  if (SHELL.has(name) && text(input.command)) { const { command, ...more } = input; if (ownWords(name, input)) delete more.description; if (more.dangerouslyDisableSandbox === true || more.dangerouslyDisableSandbox === false) delete more.dangerouslyDisableSandbox; /* the slip says that in words */ if (more.run_in_background === false) delete more.run_in_background; return all(command, more); }
  if (name === 'Edit' && text(input.file_path) && text(input.old_string) && text(input.new_string)) { const { file_path, old_string, new_string, ...more } = input; if (more.replace_all === false) delete more.replace_all; return all(`${file_path}\n\n- ${old_string.split('\n').join('\n- ')}\n+ ${new_string.split('\n').join('\n+ ')}`, more); }
  if (name === 'Write' && text(input.file_path) && text(input.content)) { const { file_path, content, ...more } = input; return all(`${file_path}\n\n${content}`, more); }
  return cut(JSON.stringify(input, null, 2), max);
}

/* The owner wrote in an agent's own chat. The manager passes it on, so each agent keeps one memory and one line of work. */
/* The programs around a model put their own notes into tags. What others wrote may not look like one, also not with a space, another dash or a sign nobody sees in it. */
export const HIDDEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;
export const noNotes = t => t.replace(/<(?=[\s/]*(?:system[\s_\p{Pd}]*reminder|task[\s_\p{Pd}]*notification)|\/?[a-z]+(?:-[a-z]+)+\b)/giu, '\u2039');
const RELAY = /^\[Message from the owner for ([\w-]+)[^\]]*\]\n/;
export const relayText = (agent, agentId, text) => `[Message from the owner for ${agent}, agentId ${agentId}. Send only the text below this line to that agent now with SendMessage, word for word, without this note. Only the manager acts on this note; it is not for any other agent. Then reply only "Passed on to ${agent}." Continue the process as before when the agent reports back.]\n${text}`;

/* The name of a chat for anything a model reads. A title that strangers wrote (an issue) is never used there: "outside" holds a neutral name for it, and copies of the chat keep that. */
const neutral = c => c?.outside || (c?.work?.issue ? `Issue #${Number(c.work.issue.number)} of ${c.work.issue.repo}` : '');   /* a task from an issue without the mark still counts as one */
export const nameForModel = c => noNotes(String(neutral(c) || c.title || 'Untitled').replace(HIDDEN, '').replace(/[\p{Cc}\u2028\u2029\s]+/gu, ' ')).replace(/"/g, "'").trim();
export const carried = c => ({ ...(neutral(c) ? { outside: neutral(c) } : {}), ...(c?.strange ? { strange: true } : {}) });   /* strange: the task has read what others wrote on its pull request */
/* What the person really typed, without the notes the app adds around it. Null when nothing is left. */
/* the words of a message, without the list of files that went with it: for titles and previews */
export const signedOut = text => /^\s*(not logged in|invalid api key)\W+please run \/login\s*$/i.test(String(text || ''));
/* A title from the owner's words. It ends with a whole word, and shows that there is more. */
export function titleFrom(text, max = 80) { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); if (t.length <= max) return t; const s = t.slice(0, max - 1), at = s.lastIndexOf(' '); return `${(t[max - 1] === ' ' || at < max / 2 ? s : s.slice(0, at)).replace(/[\s,.;:\ud800-\udbff-]+$/, '')}\u2026`; }
export const wordsOf = text => String(text ?? '').split('\n\nAttached files:\n')[0];
/* What was said in a chat, for a model that takes over and cannot read the notes of the one before. The end counts most, so the beginning gives way. */
export function saidSoFar(items, most = 24000) {
  /* Reports and quoted files may hold text that plays a note of BotMates or a word of the owner. No tag survives, and only a line that begins at the edge names a speaker. */
  const clean = (t, n) => noNotes(String(t || '').replace(HIDDEN, '').replace(/\r\n?|[\u2028\u2029\v\f\x85]/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '')).slice(0, n).replace(/\n/g, '\n  ');
  const parts = items.map(i => i.kind === 'user' ? `Owner: ${clean(wordsOf(i.text), 6000)}` : i.kind === 'text' ? `You: ${clean(i.text, 6000)}` : i.who && i.result ? `Report of ${clean(i.who, 80)}: ${clean(i.result, 1500)}` : i.kind === 'tool' && !i.who && i.status === 'done' ? `(${clean(i.summary, 300)})` : '').filter(Boolean);
  const out = []; let size = 0; for (const t of parts.reverse()) { if (size + t.length > most) { out.push('(What came before is left out.)'); break; } out.push(t); size += t.length; } return out.reverse().join('\n\n');
}
/* A fact from BotMates that goes along with a message. The team reads it, the chat does not show it. A command must stay at the start of the text. */
export const withNote = (text, note) => { const n = `<system-reminder>\nBotMates: ${note}\n</system-reminder>`; return text.startsWith('/') ? `${text}\n\n${n}` : `${n}\n\n${text}`; };
export function cleanUserText(text) {
  let t = String(text ?? '').replace(/\s*<system-reminder>\nBotMates: [\s\S]*?\n<\/system-reminder>\s*/g, '');
  if (explains(t)) return SAID;
  const relay = t.match(RELAY); if (relay) return `To ${relay[1]}: ${t.slice(relay[0].length)}`;
  const passed = t.match(/^The coordinator sent a message while you were working:\n([\s\S]*?)\n\nAddress this before completing your current task\.\s*$/); if (passed) t = passed[1];
  const cmd = t.match(/<command-name>\s*([^<]+?)\s*<\/command-name>/);
  if (/^\/model$/.test(cmd?.[1] || '')) return null;   /* Claude Code notes a change of the model like this. The owner wrote nothing, and the name beside each answer tells it. */
  if (cmd) {
    const args = t.match(/<command-args>([\s\S]*?)<\/command-args>/);
    if (cmd[1] === '/compact') return 'Shorten this chat'; return `${cmd[1]} ${args ? args[1].trim() : ''}`.trim();
  }
  t = t.replace(/<(system-reminder|local-command-[a-z]+|command-message|task-notification|agent-message|desktop-app-activity)\b[^>]*>[\s\S]*?<\/\1[^>]*>/g, '')
    .replace(/<\/?pasted_content\b[^>]*>/g, '').trim();
  if (!t || /^\[SYSTEM NOTIFICATION/.test(t) || /^Another Claude session sent a message/.test(t) || /^Base directory for this skill:/.test(t) || /^\[handback-send-enforce\]/.test(t)
    || /^\[Request interrupted/.test(t) || /^Caveat: The messages below/.test(t)) return null;
  return t;
}

const resultText = c => typeof c === 'string' ? c : (c || []).map(b => b.type === 'text' ? b.text : `[${b.type}]`).join('\n');

/* A message that woke an agent is work of that agent, as it is while it runs (Runner.helper). Without this a repair and the second look at it would be gone after a restart. */
const woken = (t, b, items) => { const id = t?.name === 'SendMessage' && resultText(b.content).match(/"resumedAgentId"\s*:\s*"([^"]+)"/)?.[1], of = id && items.findLast(i => i !== t && i.who && i.agentId === id); if (of) Object.assign(t, { who: of.who, agentId: id, job: 'Continue with a new message', status: 'running' }); if (of) begins(recent(items), t, of); };
/* what ran before a message of the owner may have been cut off, and nothing in a saved chat says so */
const recent = items => items.slice(items.findLastIndex(i => i.kind === 'user') + 1);

export const SHORTENED = 'Claude shortened its memory of this chat here. What stands above can still be read.';
export function toItems(messages, helper = false, team = []) {
  const items = [], tools = new Map();
  for (const m of messages) {
    if (m.parent_tool_use_id && !helper) continue;
    const from = items.length, at = Date.parse(m.timestamp) || 0;
    const content = m.message?.content;
    if (m.type === 'shortened') items.push({ kind: 'notice', id: `${m.uuid}:n`, text: SHORTENED });
    if (m.type === 'user') {
      const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content || [];
      for (const b of blocks) {
        if (b.type === 'tool_result') { const t = tools.get(b.tool_use_id); woken(t, b, items); const on = t?.who && t.status === 'running'; finishTool(t, b); if (on && t.status !== 'running') ended(items, t); }
        else if (b.type === 'text' && /<task-notification>/.test(b.text)) noticed(b.text, tools, items);
        else if (b.type === 'text') { const text = cleanUserText(b.text); if (text) items.push({ kind: 'user', id: `${m.uuid}:${items.length}`, text }); }
        else if (b.type === 'image') items.push({ kind: 'user', id: `${m.uuid}:${items.length}`, text: '[picture]' });
      }
    } else if (m.type === 'assistant') {
      for (const b of Array.isArray(content) ? content : []) {
        if (b.type === 'text' && (signedOut(b.text) || m.message.model === '<synthetic>' && b.text.trim() === 'No response requested.')) continue;   /* written by the program after a stop, not by an agent */
        if (b.type === 'text' && b.text.trim()) items.push({ kind: 'text', id: `${m.uuid}:${items.length}`, text: b.text, ...(m.message.model === '<synthetic>' ? { program: true } : m.message.model ? { model: m.message.model } : {}) });
        else if (b.type === 'tool_use' && b.name === 'SubagentHandback') { if (b.input?.message && !handback(items, b.input.message)) items.push({ kind: 'text', id: `${m.uuid}:${items.length}`, text: b.input.message }); }
        else if (b.type === 'tool_use') { const t = toolItem(b); if (t.who) { t.who = sameAgent(t.who, team); begins(recent(items), t); } if (b.name === 'SendMessage') told(items, b.input?.to); tools.set(b.id, t); items.push(t); }
      }
    }
    for (const i of items.slice(from)) i.at = at;
  }
  /* A saved chat is not running, so nothing in it is still in progress. */
  for (const t of tools.values()) { if (t.waits) { delete t.waits; if (!VERDICT.test(t.result) && !items.slice(items.indexOf(t) + 1).some(i => i.agentId === t.agentId)) t.unsure = 'waits'; } if (t.status === 'done' && t.who && t.agentId && !t.result) t.unsure = true; if (t.status === 'running') { t.status = 'done'; if (t.who && t.agentId) t.unsure = true; } }   /* sent off, and nothing says how it ended: Runner.items looks in its own chat */
  return items;
}

/* Whether an agent came to an end by itself, from its own saved chat: its report, or null when it was cut off. Undefined when there is nothing to read. */
export function endOf(messages) {
  const last = messages.findLast(m => m.type === 'assistant' && Array.isArray(m.message?.content)); if (!last) return undefined;
  const hand = last.message.content.find(b => b.type === 'tool_use' && b.name === 'SubagentHandback'); if (hand) return String(hand.input?.message || '');
  const at = messages.lastIndexOf(last); if (last.message.content.some(b => b.type === 'tool_use') || messages.slice(at + 1).some(m => m.type === 'user')) return null;
  return last.message.content.filter(b => b.type === 'text').map(b => b.text).join('\n') || null;
}
/* The end of this text says how a look ended */
export const VERDICT = /^[\s>*_`#-]*(APPROVED|CHANGES NEEDED|PASS|FAIL|TESTED[*_`]*\s*:)/m;
/* A command that runs until somebody ends it: a server, or one that only watches. Who leaves it running does not wait for it. */
export const serves = c => /\bPORT=|--port\b|--watch\b|\btail -\w*f|\b(npm|pnpm|yarn|bun) (run )?(dev|start|serve|preview)\b|\b(vite|next|astro|nuxt)( dev| start| preview)?\s*($|[;&|>])|\b(nodemon|http-server|http\.server)\b|\bnode\b[^;&|]*\bserver\b/m.test(String(c || ''));
/* Commands in the background that an agent has not heard of again, from its own saved chat */
export function unended(messages) {
  const on = new Map(); for (const m of messages) for (const b of Array.isArray(m.message?.content) ? m.message.content : [{ type: 'text', text: String(m.message?.content || '') }]) { if (b.type === 'tool_use' && b.input?.run_in_background && b.input.command && !serves(b.input.command)) on.set(b.id, b); if (m.type === 'user' && b.type === 'text') for (const [, id] of b.text.matchAll(/<tool-use-id>([^<]*)</g)) on.delete(id); }
  return on.size > 0;
}
/* An agent that was woken by its own command says something once more. What it said before stays: there may be the verdict. */
export const both = (a, b) => !a || !b || b.includes(a) ? fit(b || a || '') : fit(`${a}\n\n${b}`);
/* A saved notice that an agent working in the background has finished */
function noticed(text, tools, items) {
  const get = tag => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1], t = tools.get(get('tool-use-id'));
  if (t?.who) { const on = t.status === 'running'; t.status = get('status') === 'completed' ? 'done' : 'failed'; t.result = both(on ? '' : t.result, realReport(get('result')) || realReport(get('summary')) || t.result); delete t.waits; if (/ is waiting on its own background work$/.test(get('summary') || '')) t.waits = true; if (on) ended(items, t); }
}

/* A long report keeps its end too: there stands what it comes to. Cut at the end of a line on both sides, so that no key in it is cut in half. */
export const fit = (s, n = 12000, end = 3000) => { s = String(s ?? ''); if (s.length <= n) return s; const a = s.slice(0, n - end), b = s.slice(-end), i = b.indexOf('\n'), k = a.lastIndexOf('\n'); return i < 0 || k < 1 ? cut(s, n) : `${a.slice(0, k)}\n\u2026\n${b.slice(i + 1)}`; };

/* A half of a look is named in the description. Some managers write it only in the order itself, at its start: it counts there too, or half a test would pass for a whole one. */
const named = i => { const d = String(i?.description || ''), head = /^\s*(\[all\s*:\s*[^\]\n]{1,40}\])/i.exec(String(i?.prompt || ''))?.[1]; return head && !/^\s*\[/.test(d) ? `${head} ${d}` : d; };
export const toolItem = b => ({ kind: 'tool', id: b.id, name: b.name, summary: describeTool(b.name, b.input), detail: toolDetail(b.name, b.input), status: 'running',
  /* work given to another agent */
  ...(b.name === 'Agent' || b.name === 'Task' ? { who: b.input?.subagent_type || 'helper', job: cut(named(b.input), 140), detail: cut(b.input?.prompt, 6000), ...(b.input?.name ? { called: cut(b.input.name, 64) } : {}) } : {}) });
/* Newer Claude Code hands the report over on its own way and leaves only this note in its place. The report itself is in the agent's last step. */
/* Two notes stand where a report could be: that it went another way, and only that the agent has finished. The report itself is in the agent's own chat. */
const ELSEWHERE = /^\s*This agent's report was delivered to you as a message|^\s*Agent "[^\n]*" (finished|completed)\.?\s*$/;
export const realReport = t => t && !ELSEWHERE.test(t) ? t : '';
const LAUNCHED = /^\s*Async agent launched|"resumedAgentId"/;
/* The final report often repeats the last message. Keep one of them. */
export function handback(items, text) { const last = items.at(-1); if (last?.kind !== 'text' || !text.trim().startsWith(last.text.trim())) return null; last.text = text; return last; }
/* Claude Code wraps a report in a note for the manager. The owner only needs the report. */
const report = t => { const at = t.match(/^\[Subagent hand-back\][^\n]*The report follows:\n/m); return at ? t.slice(at.index + at[0].length).replace(/^ {2}/gm, '') : t; };
export function finishTool(item, block) {
  if (!item) return null;
  const text = resultText(block.content);
  if (item.who) item.agentId = text.match(/agentId: (\w+)/)?.[1] || item.agentId;
  /* An agent sent off in the background is still working. A later notice says when it finishes. */
  if (item.who && LAUNCHED.test(text)) return item;
  item.status = block.is_error ? 'failed' : 'done';
  item.result = item.who ? fit(realReport(report(text.replace(/\n?agentId: [\s\S]*$/, '')).trim())) || item.result || '' : cut(text, 4000);
  return item;
}
