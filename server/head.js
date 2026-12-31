/* The top part of an agent's or a skill's file. One reader for the whole office, or the team and the profile show the same words in two ways. */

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
/* quotes go only when they stand around the whole text, not in: "a" and "b" */
export const unquote = s => { s = s.trim(); if (/^"(?:[^"\\]|\\.)*"$/s.test(s)) try { return JSON.parse(s); } catch { return s.slice(1, -1); /* not a JSON string */ } return /^'(?:[^']|'')*'$/s.test(s) ? s.slice(1, -1).replace(/''/g, "'") : s; };
export function value(head, key) {
  const f = head.fields.find(f => f.key === key); if (!f) return '';
  const first = f.lines[0].slice(f.lines[0].indexOf(':') + 1).trim(), rest = f.lines.slice(1).filter(l => l[0] !== '#').map(l => l.trim()).filter(Boolean);   /* # at the very start of a line is a note, not a word of the field above */
  return /^[>|][+-]?$/.test(first) ? rest.join(' ') : unquote([first, ...rest].filter(Boolean).join(' '));
}
