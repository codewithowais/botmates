/* Turns Claude Code messages into the simple items the screen shows:
   {kind:'user'|'text'|'tool'|'notice', id, ...} */
const base = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };

/* Agents often work with long commands and say nothing about them. The owner reads what one is for, not its first line.
   Plain words are used only when every part of the command is known to do no more than they say. Anything else is shown as it is. */
export function plainCommand(command) {
  const c = String(command || '').trim().replace(/^(?:cd\s+(?:"[^"$`]*"|'[^']*'|[^\s"'$`;&|<>()]+)\s*(?:&&|;|\n)\s*)+/, ''), files = list => { const n = [...new Set(list.map(base))]; return n.slice(0, 3).join(', ') + (n.length > 3 ? ` and ${n.length - 3} more` : ''); };
  /* the text of a file that is written this way is no command */
  const wrote = [], rest = c.replace(/(^|\n|&&\s*|;\s*)cat\s*>>?\s*([\w./-]+)\s*<<'(\w+)'\n[\s\S]*?\n\3(?=\n|$)/g, (_, before, f) => { wrote.push(f); return before; });
  if (/[`$<(){}\\]/.test(rest)) return c;
  const parts = rest.replace(/\s2>(&1|\s?\/dev\/null)(?=\s|;|$)/g, '').split(/&&|\|\||[;|\n]/).map(x => x.trim()).filter(Boolean); if (parts.some(x => /[>&]/.test(x))) return c;
  const is = r => parts.length > 0 && parts.every(x => r.test(x) || /^(head|tail|wc|echo|pwd)\b/.test(x));
  if (wrote.length) return parts.every(x => /^mkdir\s/.test(x)) ? `Write ${files(wrote)}` : c;
  if (/^(npm (run )?test|(pnpm|yarn|bun) (run )?test|node (--\S+ )*--test)\b/.test(parts[0] || '') && is(/^(npm|pnpm|yarn|bun|node)\b/) && parts.filter(x => /^(npm|pnpm|yarn|bun|node)\b/.test(x)).length === 1) return `Run the tests: ${parts[0]}`;
  if (is(/^(cat|sed -n ['"]?[\d,$]+p['"]?)\s/)) { const f = parts.flatMap(x => /^(cat|head|tail|sed)\b/.test(x) ? x.split(/\s+/).slice(1) : []).filter(x => /^[\w./-]*[./][\w./-]*$/.test(x) && !/^[-\d]/.test(x)); if (f.length) return `Read ${files(f)}`; }
  if (is(/^(ls|tree|git status)\b/)) return 'Look at the files'; if (is(/^(ls|git (status|diff|log|show))\b(?!.*--(output|ext-diff))/)) return 'Look at the changes';
  return c;
}
export function describeTool(name, input = {}) {
  switch (name) {
    case 'Bash': return cut(input.description || plainCommand(input.command) || 'Run a command', 140);
    case 'Read': return `Read ${base(input.file_path)}`;
    case 'Edit': case 'MultiEdit': return `Edit ${base(input.file_path)}`;
    case 'Write': return `Write ${base(input.file_path)}`;
    case 'NotebookEdit': return `Edit ${base(input.notebook_path)}`;
    case 'Grep': case 'Glob': return `Search for ${cut(input.pattern, 80)}`;
    case 'WebSearch': return `Search the web for ${cut(input.query, 80)}`;
    case 'WebFetch': return `Open ${cut(input.url, 100)}`;
    case 'Task': case 'Agent': return `Give ${input.subagent_type || 'a helper'} a task: ${cut(input.description, 100)}`;
    case 'SendMessage': return 'Send a message to an agent';
    case 'Skill': return `Use the ${input.skill || input.command || ''} skill`;
    case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': return 'Update its task list';
    case 'mcp__computer__look': return 'Look at the screen';
    case 'mcp__computer__act': return cut({ click: 'Click', double_click: 'Double-click', right_click: 'Right-click', move: 'Move the mouse', drag: 'Drag', scroll: 'Scroll', type: 'Type text', key: `Press ${input.key}`, open: `Open ${input.app}` }[input.action] || 'Use the Mac', 80);
    case 'AskUserQuestion': return 'Question for you';
    case 'ToolSearch': return 'Look for the right tool'; case 'TaskStop': case 'KillShell': return 'End something it started'; case 'TaskOutput': case 'BashOutput': return 'Wait for something it started';
    /* it runs a command of its own, or listens to an address: always say which */
    case 'Monitor': return cut(input.command ? `Run and watch: ${input.command}` : `Listen to ${input.ws?.url || 'an address'}`, 140); case 'TaskList': case 'TaskGet': return 'Look at its task list'; case 'SubagentHandback': return 'Hand in its report';
    default: return name.replace(/^mcp__(.+?)__/, '$1: ').replace(/_/g, ' ');
  }
}

/* A permission slip passes a high max: nobody should allow something they cannot see in full. */
export function toolDetail(name, input = {}, max = 6000) {
  if (name === 'Bash') return cut(input.command, max);
  if (name === 'Monitor' && input.command) return cut(input.ws ? `${input.command}\n\n${JSON.stringify(input.ws, null, 2)}` : input.command, max);
  if (name === 'Edit') return cut(`${input.file_path}\n\n- ${String(input.old_string ?? '').split('\n').join('\n- ')}\n+ ${String(input.new_string ?? '').split('\n').join('\n+ ')}`, max);
  if (name === 'Write') return cut(`${input.file_path}\n\n${input.content ?? ''}`, max);
  return cut(JSON.stringify(input, null, 2), max);
}

/* The owner wrote in an agent's own chat. The manager passes it on, so each agent keeps one memory and one line of work. */
const RELAY = /^\[Message from the owner for ([\w-]+)[^\]]*\]\n/;
export const relayText = (agent, agentId, text) => `[Message from the owner for ${agent}, agentId ${agentId}. Send only the text below this line to that agent now with SendMessage, word for word, without this note. Only the manager acts on this note; it is not for any other agent. Then reply only "Passed on to ${agent}." Continue the process as before when the agent reports back.]\n${text}`;

/* What the person really typed, without the notes the app adds around it. Null when nothing is left. */
/* the words of a message, without the list of files that went with it: for titles and previews */
export const signedOut = text => /^\s*(not logged in|invalid api key)\W+please run \/login\s*$/i.test(String(text || ''));
export const wordsOf = text => String(text ?? '').split('\n\nAttached files:\n')[0];
/* A fact from BotMates that goes along with a message. The team reads it, the chat does not show it. A command must stay at the start of the text. */
export const withNote = (text, note) => { const n = `<system-reminder>\nBotMates: ${note}\n</system-reminder>`; return text.startsWith('/') ? `${text}\n\n${n}` : `${n}\n\n${text}`; };
export function cleanUserText(text) {
  let t = String(text ?? '').replace(/\s*<system-reminder>\nBotMates: [\s\S]*?\n<\/system-reminder>\s*/g, '');
  const relay = t.match(RELAY); if (relay) return `To ${relay[1]}: ${t.slice(relay[0].length)}`;
  const passed = t.match(/^The coordinator sent a message while you were working:\n([\s\S]*?)\n\nAddress this before completing your current task\.\s*$/); if (passed) t = passed[1];
  const cmd = t.match(/<command-name>\s*([^<]+?)\s*<\/command-name>/);
  if (cmd) {
    const args = t.match(/<command-args>([\s\S]*?)<\/command-args>/);
    return `${cmd[1]} ${args ? args[1].trim() : ''}`.trim();
  }
  t = t.replace(/<(system-reminder|local-command-[a-z]+|command-message|task-notification|agent-message|desktop-app-activity)\b[^>]*>[\s\S]*?<\/\1[^>]*>/g, '')
    .replace(/<\/?pasted_content\b[^>]*>/g, '').trim();
  if (!t || /^\[SYSTEM NOTIFICATION/.test(t) || /^Another Claude session sent a message/.test(t) || /^Base directory for this skill:/.test(t) || /^\[handback-send-enforce\]/.test(t)
    || /^\[Request interrupted/.test(t) || /^Caveat: The messages below/.test(t)) return null;
  return t;
}

const resultText = c => typeof c === 'string' ? c : (c || []).map(b => b.type === 'text' ? b.text : `[${b.type}]`).join('\n');

export function toItems(messages, helper = false) {
  const items = [], tools = new Map();
  for (const m of messages) {
    if (m.parent_tool_use_id && !helper) continue;
    const from = items.length, at = Date.parse(m.timestamp) || 0;
    const content = m.message?.content;
    if (m.type === 'user') {
      const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content || [];
      for (const b of blocks) {
        if (b.type === 'tool_result') finishTool(tools.get(b.tool_use_id), b);
        else if (b.type === 'text' && /<task-notification>/.test(b.text)) noticed(b.text, tools);
        else if (b.type === 'text') { const text = cleanUserText(b.text); if (text) items.push({ kind: 'user', id: `${m.uuid}:${items.length}`, text }); }
        else if (b.type === 'image') items.push({ kind: 'user', id: `${m.uuid}:${items.length}`, text: '[picture]' });
      }
    } else if (m.type === 'assistant') {
      for (const b of Array.isArray(content) ? content : []) {
        if (b.type === 'text' && signedOut(b.text)) continue;
        if (b.type === 'text' && b.text.trim()) items.push({ kind: 'text', id: `${m.uuid}:${items.length}`, text: b.text });
        else if (b.type === 'tool_use' && b.name === 'SubagentHandback') { if (b.input?.message && !handback(items, b.input.message)) items.push({ kind: 'text', id: `${m.uuid}:${items.length}`, text: b.input.message }); }
        else if (b.type === 'tool_use') { const t = toolItem(b); tools.set(b.id, t); items.push(t); }
      }
    }
    for (const i of items.slice(from)) i.at = at;
  }
  /* A saved chat is not running, so nothing in it is still in progress. */
  for (const t of tools.values()) if (t.status === 'running') t.status = 'done';
  return items;
}

/* A saved notice that an agent working in the background has finished */
function noticed(text, tools) {
  const get = tag => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1], t = tools.get(get('tool-use-id'));
  if (t?.who) { t.status = get('status') === 'completed' ? 'done' : 'failed'; t.result = cut(get('result') || get('summary'), 12000); }
}

export const toolItem = b => ({ kind: 'tool', id: b.id, name: b.name, summary: describeTool(b.name, b.input), detail: toolDetail(b.name, b.input), status: 'running',
  /* work given to another agent */
  ...(b.name === 'Agent' || b.name === 'Task' ? { who: b.input?.subagent_type || 'helper', job: cut(b.input?.description, 140), detail: cut(b.input?.prompt, 6000) } : {}) });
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
  item.result = item.who ? cut(report(text.replace(/\n?agentId: [\s\S]*$/, '')).trim(), 12000) : cut(text, 4000);
  return item;
}
