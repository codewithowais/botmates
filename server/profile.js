/* An agent's profile: what it is for, its skills, instructions and knowledge. Kept in the project's own files. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { UserError, textOf as read, ownText, namesIn } from './store.js';
import { teamIn } from './borrow.js';

const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const write = (f, text) => { const tmp = `${f}.botmates-tmp`; fs.writeFileSync(tmp, text); fs.renameSync(tmp, f); };

/* Splits the top part into fields but keeps the original lines, so fields BotMates does not know stay as they were. */
export function parseHead(source) {
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const fields = [];
  for (const line of m ? m[1].split(/\r?\n/) : []) {
    const f = line.match(/^([\w-]+):(.*)$/);
    if (f) fields.push({ key: f[1], lines: [line] }); else if (fields.length) fields.at(-1).lines.push(line); else fields.push({ key: '', lines: [line] });
  }
  return { fields, body: m ? m[2] : source };
}
const unquote = s => { s = s.trim(); if (/^".*"$/s.test(s)) try { return JSON.parse(s); } catch { /* not a JSON string */ } return s.replace(/^'(.*)'$/s, (_, x) => x.replace(/''/g, "'")); };
export function value(head, key) {
  const f = head.fields.find(f => f.key === key); if (!f) return '';
  const first = f.lines[0].slice(f.lines[0].indexOf(':') + 1).trim(), rest = f.lines.slice(1).map(l => l.trim()).filter(Boolean);
  return /^[>|][+-]?$/.test(first) ? rest.join(' ') : unquote([first, ...rest].filter(Boolean).join(' '));
}
export function listValue(head, key) {
  const f = head.fields.find(f => f.key === key); if (!f) return [];
  const items = f.lines.slice(1).map(l => l.match(/^\s*-\s+(.*)$/)?.[1]).filter(Boolean);
  return (items.length ? items : value(head, key).replace(/^\[|\]$/g, '').split(',')).map(unquote).filter(Boolean);
}
function set(head, key, text) {
  const i = head.fields.findIndex(f => f.key === key);
  if (!text) { if (i >= 0) head.fields.splice(i, 1); } else if (i >= 0) head.fields[i].lines = [`${key}: ${text}`]; else head.fields.push({ key, lines: [`${key}: ${text}`] });
}

function agentFile(project, name) {
  const dir = path.join(project.path, '.claude', 'agents');
  for (const f of namesIn(dir).filter(f => f.endsWith('.md'))) {
    const file = path.join(dir, f), text = ownText(project.path, file); if (text === null) continue; const head = parseHead(text);
    if ((value(head, 'name') || f.slice(0, -3)) === name) return file;
  }
  throw new UserError('That agent is not on this project any more.');
}
const knowledgeFiles = (project, name) => [
  { key: 'domain', label: 'What the whole team knows', file: path.join(project.path, 'docs/team/domain.md') },
  { key: 'lessons', label: 'Lessons in the project\u2019s own files', file: path.join(project.path, 'docs/team/lessons', name + '.md') },
  { key: 'memory', label: 'What it remembers about you', file: project.personal ? path.join(project.path, 'memory.md') : null },
].filter(k => k.file && ownText(project.path, k.file) !== null);

export function skillsFor(project, home = os.homedir()) {
  const out = new Map();
  for (const [where, dir] of [['project', path.join(project.path, '.claude/skills')], ['you', path.join(home, '.claude/skills')]]) {
    for (const d of namesIn(dir)) {
      const f = path.join(dir, d, 'SKILL.md'), text = where === 'project' ? ownText(project.path, f) : read(f);   /* the owner's own skills may lie anywhere */ if (!text || out.has(d)) continue;
      out.set(d, { name: d, where, about: value(parseHead(text), 'description').slice(0, 220) });
    }
  }
  return [...out.values()];
}

export function readProfile(project, name, home) {
  const source = fs.readFileSync(agentFile(project, name), 'utf8'), head = parseHead(source), skills = listValue(head, 'skills'), available = skillsFor(project, home);
  for (const s of skills) if (!available.some(a => a.name === s)) available.push({ name: s, where: 'other', about: 'From a plugin, or not installed here.' });
  const now = teamIn(project.path).find(a => a.name === name && a.newer), newer = !!now;   /* what the agent really works with; the file gets it when the owner saves */
  return { name, description: value(head, 'description'), newer, model: value(head, 'model'), tools: value(head, 'tools'), skills, instructions: newer ? now.instructions : head.body.trim(), version: hash(source), available,
    knowledge: knowledgeFiles(project, name).map(({ key, label, file }) => { const text = fs.readFileSync(file, 'utf8'); return { key, label, text, version: hash(text) }; }) };
}

export function saveProfile(project, name, next) {
  const file = agentFile(project, name), source = fs.readFileSync(file, 'utf8'), head = parseHead(source);
  const changed = 'This agent was changed somewhere else since you opened it. Close it and open it again.';
  if (hash(source) !== next.version) throw new UserError(changed);
  const description = String(next.description || '').replace(/\s+/g, ' ').trim(), instructions = String(next.instructions || '').trim();
  if (!description) throw new UserError('Say what this agent helps with.');
  if (!instructions) throw new UserError('Instructions cannot be empty.');
  const skills = [...new Set((next.skills || []).map(String))];
  if (skills.some(s => !/^[\w:.-]+$/.test(s))) throw new UserError('One of the skill names is not valid.');
  const notes = knowledgeFiles(project, name).filter(k => next.knowledge?.[k.key]).map(k => ({ file: k.file, text: next.knowledge[k.key].text, version: next.knowledge[k.key].version, old: fs.readFileSync(k.file, 'utf8') }));
  if (notes.some(k => hash(k.old) !== k.version)) throw new UserError(changed);

  if (!value(head, 'name')) set(head, 'name', name);
  if (description !== value(head, 'description')) set(head, 'description', JSON.stringify(description));
  if (skills.join() !== listValue(head, 'skills').join()) set(head, 'skills', skills.join(', '));
  const text = `---\n${head.fields.flatMap(f => f.lines).join('\n')}\n---\n${instructions}\n`;
  if (text !== source) write(file, text);
  for (const k of notes) if (typeof k.text === 'string' && k.text !== k.old) write(k.file, k.text.trimEnd() + '\n');
}
