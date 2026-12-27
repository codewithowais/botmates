/* The report of a finished task: one page the owner can send to somebody. Everything is inside it: no scripts, no addresses that are loaded, pictures as data.
   It goes to other people, so what they should not see is taken out: paths of this computer, keys, and files that may hold them. The owner looks at exactly this text before it is saved. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { UserError } from './store.js';
import { dayOf } from './extras.js';
import { wordsOf } from './messages.js';
import { proofOf, stageOf, STAGES } from './progress.js';
import { explain } from './tasks.js';
import { keysIn, riskIn } from './pulls.js';

const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }, PICTURE = 6e6, PICTURES = 16e6, DIFFS = 60, DIFF = 40000, FRESH = 1800000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), re = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const label = n => n ? n.split('-').filter(Boolean).map(w => /^(qa|ai|ui|ux|cto|seo|api)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(' ') : 'Manager';
/* invisible signs are shown, as in the list of changes on the page */
const visible = t => String(t ?? '').replace(/\r\n?/g, '\n').replace(/[\u202a-\u202e\u2066-\u2069\u200b\u2060\ufeff]|[^\P{Cc}\t\n]/gu, c => `\u2039U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}\u203a`);
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, short = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e3 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)} thousand` : String(Math.round(n));
const lasted = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'less than a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const when = (ms, o = { dateStyle: 'long', timeStyle: 'short' }) => new Date(ms).toLocaleString('en-GB', o);

const TAIL = /(^|[^A-Za-z0-9])(?:(?:gh[pousr]_|github_pat_|sk-|[sr]k_live_|A(?:KI|SI)A|AIza|xox[abeoprs]-)[\w-]*|[a-z][a-z0-9+]{2,20}:\/\/[^\s:/@"'<>]*:(?!\d{1,5}\u2026?\s*$)[^\s@/"'<>]+)(\u2026?\s*)$/i;
/* First clean, then cut: a key that lies across a cut would only be half known, and half of it would stay. */
const shorten = (t, max) => t.length > max ? `${t.slice(0, max)}\u2026` : t;
/* Takes the places of this computer and everything that looks like a key out of a text. */
export function cleaner(places, home = os.homedir()) {
  /* a path can stand there with either kind of slash, doubled in JSON, or as an address */
  const sep = '(?:\\\\\\\\|\\\\/|\\\\|/|%2F)', form = p => re(p).replace(/\\\\|\//g, sep).replaceAll(' ', '(?: |%20|\\\\ )'), real = p => { try { return [p, fs.realpathSync.native(p)]; } catch { return [p]; } }, root = p => p === path.parse(p).root, all = [...new Set(places.filter(Boolean).flatMap(real))].filter(p => !root(p)).sort((a, b) => b.length - a.length);
  const own = all.map(p => new RegExp(`(?:file:/{2,3})?${form(p)}(?:${sep}|(?![\\w-]))`, 'gi')), homes = [...new Set(real(home))].filter(h => !root(h)).map(h => new RegExp(`(?:file:/{2,3})?${form(h)}(?:${sep}[^\\s"'\`<>()\\[\\]|,;]*|(?![\\w-]))`, 'gi')), dashed = new RegExp(`${re(home.replace(/[^A-Za-z0-9]/g, '-'))}[\\w-]*`, 'gi'), user = path.basename(home);
  const others = [/(^|[\s"'`(=:])~[\\/][^\s"'`<>()[\]|,;]*/g];
  return text => {
    let t = String(text ?? ''); for (const r of own) t = t.replace(r, ''); for (const r of homes) t = t.replace(r, '[a folder on this computer]'); if (homes.length) t = t.replace(dashed, '[a folder on this computer]'); for (const r of others) t = t.replace(r, '$1[a folder on this computer]');
    if (user.length > 3) t = t.replace(new RegExp(`([\\\\/](?:Users|home)[\\\\/])${re(user)}(?![\\w-])`, 'gi'), '$1[name]');
    t = t.replace(/-----BEGIN [A-Z ]{0,40}PRIVATE KEY[\s\S]*?(?:-----END [A-Z ]{0,40}PRIVATE KEY-----|$)/g, '[a key was left out]'); for (const k of keysIn(t).keys()) t = t.replaceAll(k, '[a key was left out]');
    /* The text may have been cut before it came here (a title, a long report). Then its end can be the first half of a key, or of the way to the home folder. */
    t = t.replace(TAIL, '$1[a key was left out]$2'); const bare = t.trimEnd().replace(/\u2026$/, ''), end = t.slice(bare.length), rest = bare.toLowerCase(); for (const h of homes.length ? real(home) : []) for (let n = h.length - 1; n > path.dirname(h).length + 1; n--) if (rest.endsWith(h.slice(0, n).toLowerCase())) return `${t.slice(0, rest.length - n)}[a folder on this computer]${end}`; return t;
  };
}

/* The few forms of Markdown agents use. Everything is escaped first, so nothing in a text can become a part of the page. */
export function prose(text) {
  const inline = s => esc(s).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1'), out = []; let list = null, para = [], code = null;
  const shut = () => { if (para.length) out.push(`<p dir="auto">${para.join('<br>')}</p>`); if (list) out.push(`<${list.tag}>${list.rows.map(r => `<li dir="auto">${r}</li>`).join('')}</${list.tag}>`); para = []; list = null; };
  for (const l of visible(text).split('\n')) {
    if (code) { if (/^\s*```/.test(l)) { if (!code.card) out.push(`<pre dir="auto">${esc(code.rows.join('\n'))}</pre>`); code = null; } else code.rows.push(l); continue; }
    const f = l.match(/^\s*```\s*([\w-]*)/), h = l.match(/^\s*#{1,6}\s+(.+)/), b = l.match(/^\s*(?:[-*+]|(\d+)[.)])\s+(.+)/), row = /^\s*\|.*\|\s*$/.test(l);
    if (f) { shut(); code = { card: f[1].startsWith('ui-') || f[1] === 'svg', rows: [] }; } else if (h) { shut(); out.push(`<h4 dir="auto">${inline(h[1])}</h4>`); }
    else if (b) { const tag = b[1] ? 'ol' : 'ul'; if (list?.tag !== tag) shut(); (list ||= { tag, rows: [] }).rows.push(inline(b[2])); }
    else if (row) { if (/^[\s|:-]+$/.test(l)) continue; if (list) shut(); para.push(inline(l.trim().slice(1, -1).split('|').map(s => s.trim()).join('  \u00b7  '))); } else if (!l.trim()) shut(); else { if (list) shut(); para.push(inline(l)); }
  }
  if (code && !code.card) out.push(`<pre dir="auto">${esc(code.rows.join('\n'))}</pre>`); shut(); return out.join('\n');
}
/* The checks QA wrote down in a card */
export function checksIn(...texts) {
  const out = new Map(); for (const t of texts) for (const m of String(t || '').matchAll(/```ui-checks\s*\n([\s\S]*?)```/g)) try { for (const i of JSON.parse(m[1]).items || []) if (i?.text) out.set(String(i.text), { text: String(i.text), note: String(i.note || ''), state: ['pass', 'fail'].includes(i.state) ? i.state : 'other' }); } catch { /* not a card */ } return [...out.values()].slice(0, 60);
}
/* messages BotMates wrote by itself or with a button */
const BUTTON = /^(The owner stopped this work and now wants|Claude Code stopped in the middle of this\.|The limit in dollars was reached|The usage limit of the plan was reached|BotMates was closed while you were working|The project has changed since this task started|There are comments on pull request|The automatic checks of pull request|I looked at your changes\. Please solve these notes)/;

const CSS = `:root{color-scheme:light dark;--ink:light-dark(#1b1e22,#eceef0);--soft:light-dark(#5b626c,#a5acb5);--line:light-dark(#dfe2e6,#363a41);--back:light-dark(#fff,#1d1f23);--box:light-dark(#f6f7f8,#24272c);--good:light-dark(#1a7f5a,#5ccb9c);--bad:light-dark(#b3321f,#ff9280)}*{box-sizing:border-box}body{margin:0;background:var(--back);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:820px;margin:0 auto;padding:40px 22px 60px}h1{font-size:28px;line-height:1.25;margin:0 0 6px}h2{font-size:20px;margin:36px 0 10px}h4{margin:14px 0 4px}p{margin:0 0 10px}.soft,small{color:var(--soft)}h1,p,li,td,code,b,figcaption,summary{overflow-wrap:anywhere}.numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:22px 0 0}.numbers div{background:var(--box);border:1px solid var(--line);border-radius:12px;padding:12px 14px}.numbers b{display:block;font-size:18px}.quote{border-inline-start:3px solid var(--line);padding-inline-start:14px;margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}.steps{list-style:none;padding:0;margin:0}.steps>li,.files>*{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 8px}.steps .top{display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap}details summary{cursor:pointer}pre{background:var(--box);border:1px solid var(--line);border-radius:10px;padding:10px 12px;overflow-x:auto;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}code{font:.92em ui-monospace,Menlo,Consolas,monospace}.pics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}figure{margin:0}figure img{display:block;max-width:100%;border:1px solid var(--line);border-radius:12px}figcaption{color:var(--soft);font-size:14px;margin-top:5px}.files summary,.files .plain{display:flex;gap:12px;justify-content:space-between}.files .n{white-space:nowrap;margin-inline-start:auto}.files summary::before{content:"\\25B8"}.files [open]>summary::before{content:"\\25BE"}ins,.plus{color:var(--good);text-decoration:none}del,.minus{color:var(--bad);text-decoration:none}.checks{list-style:none;padding:0}.checks li{padding:4px 0}.pass b{color:var(--good)}.fail b{color:var(--bad)}footer{margin-top:44px;color:var(--soft);font-size:14px;border-top:1px solid var(--line);padding-top:14px}@media print{:root{color-scheme:light}main{padding:0;max-width:none}.steps>li,figure{break-inside:avoid}}`;

export class Report {
  /* within: gives back a file only when it belongs to this project (server/index.js) */
  constructor({ desk, within, dataDir }) { Object.assign(this, { desk, within, dataDir }); this.made = new Map(); }
  async make(id, { money = true, lines = true, pictures = true, lessons = true } = {}) {
    const c = this.desk.settled(id); this.desk.single(c); const p = this.desk.store.project(c.projectId), items = await this.desk.runner.items(c), left = []; if (!items.some(i => i.kind !== 'notice')) throw new UserError('The chat of this task cannot be read, so there is nothing to report.');
    const clean = cleaner([c.work.dir, path.dirname(c.work.dir), this.desk.runner.proofDir(p), this.desk.copies.root, this.dataDir, p.path]), words = (t, max) => shorten(visible(clean(t)), max), show = (t, max = 20000) => prose(shorten(clean(t), max));
    /* ---- the words ---- */
    const asks = items.filter(i => i.kind === 'user' && !BUTTON.test(i.text)), say = t => wordsOf(t).split('\n\nThis is a saved workflow.')[0].trim(), from = c.work.issue, asked = from ? [`Issue #${from.number}: ${from.title}`, ...asks.slice(1).map(i => say(i.text))] : asks.map(i => say(i.text)), helpers = items.filter(i => i.who), last = items.findLast(i => i.kind === 'text' && i.text.trim())?.text || '', qa = helpers.findLast(i => stageOf(i.who) === 4 && i.status === 'done')?.result || '', checks = checksIn(qa, last);
    const title = visible(clean(from ? from.title : c.title || asked[0] || 'Task')).replace(/\s+/g, ' ').trim().slice(0, 120);
    /* ---- time: from each message to the last thing that happened before the next one ---- */
    let sum = 0, begin = 0, end = 0; for (const i of items) { if (!i.at) continue; if (i.kind === 'user' && !/^To [\w-]+: /.test(i.text)) { if (begin) sum += end - begin; begin = i.at; end = i.at; } else if (begin) end = Math.max(end, i.at); } if (begin) sum += end - begin; const first = items.find(i => i.at)?.at || 0, finish = items.findLast(i => i.at)?.at || 0;
    /* ---- files ---- */
    const files = await this.files(c, lines, left, clean);
    /* ---- pictures ---- */
    const shots = []; let size = 0; if (pictures) for (const s of proofOf(items.filter(i => i.kind !== 'user' || !BUTTON.test(i.text)))) { const f = this.within(p, s.path), type = f && TYPES[path.extname(f).toLowerCase()]; if (!type) continue; const n = fs.statSync(f).size; if (n > PICTURE || size + n > PICTURES) { left.push('a picture that is too large'); continue; } size += n; shots.push({ alt: visible(clean(s.alt)), src: `data:${type};base64,${fs.readFileSync(f).toString('base64')}` }); }
    const used = c.used, cost = this.desk.budget?.spent(c) || used?.cost || 0, add = files.reduce((n, f) => n + f.add, 0), del = files.reduce((n, f) => n + f.del, 0), numbers = [first && ['Started', when(first)], finish && ['Last work', when(finish)], sum > 0 && ['Time', lasted(sum)], ['Changed', some(files.length, 'file')], ...(money && used ? [['Tokens', `${short(used.output)} written`], cost > 0 && ['Estimated cost', cost < .01 ? 'less than $0.01' : `about $${cost.toFixed(2)}`]] : [])].filter(Boolean);
    const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>
<header><h1 dir="auto">${esc(title)}</h1><p class="soft" dir="auto">${esc(visible(clean(p.name)))}</p><div class="numbers">${numbers.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div></header>
<section><h2>What was asked</h2>${asked.slice(0, 20).map(t => `<div class="quote" dir="auto">${esc(words(t, 6000))}</div>`).join('\n') || '<p>It is not written down.</p>'}</section>
${last ? `<section><h2>Result</h2>${show(last, 20000)}</section>` : ''}
${helpers.length ? `<section><h2>Steps</h2><ol class="steps">${helpers.slice(-60).map(i => `<li><div class="top"><b>${esc(label(i.who))}</b><small>${esc(`${i.who.startsWith('product') && helpers.indexOf(i) > 0 && helpers.slice(0, helpers.indexOf(i)).some(o => stageOf(o.who) === 4) ? STAGES[5] : STAGES[stageOf(i.who)]}, ${i.status === 'done' ? 'done' : 'did not finish'}${i.at ? `, ${when(i.at, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`)}</small></div><div dir="auto">${esc(visible(clean(i.job)))}</div>${i.result ? `<details><summary>What it reported</summary>${show(i.result)}</details>` : ''}</li>`).join('')}</ol></section>` : ''}
<section><h2>Tests</h2>${checks.length ? `<ul class="checks">${checks.map(k => `<li class="${k.state}" dir="auto"><b dir="ltr">${{ pass: 'Passed', fail: 'Failed', other: 'Not decided' }[k.state]}</b> ${esc(words(k.text, 300))}${k.note ? ` <small>${esc(words(k.note, 300))}</small>` : ''}</li>`).join('')}</ul>` : ''}${qa ? show(qa, 8000) : checks.length ? '' : '<p>No tester took part in this task, and no list of checks was written.</p>'}</section>
${lessons ? this.lessons(c, words) : ''}
<!--pictures-->
<section><h2>Changed files</h2>${files.length ? `<p class="soft">${some(files.length, 'file')}, <ins>+${add}</ins> <del>\u2212${del}</del> lines</p><div class="files">${files.map(f => { const n = `<code dir="ltr">${esc(f.name)}</code><small class="n"><ins>+${f.add}</ins> <del>\u2212${f.del}</del></small>`; return f.diff ? `<details><summary>${n}</summary>${f.notes.map(x => `<p class="soft">${esc(x)}</p>`).join('')}<pre dir="ltr">${f.diff}</pre></details>` : `<div class="plain">${n}</div>`; }).join('\n')}</div>` : '<p>No files were changed.</p>'}</section>
<footer>Made with BotMates on ${esc(when(Date.now()))}.${money && used ? ' The cost is an estimate at API prices. With a Claude plan each answer is not billed.' : ''}${sum > 0 ? ' The time includes waiting for answers.' : ''}</footer></main></body></html>`;
    /* a last look at the whole text, in case something slipped through between the parts */
    const text = cleaner([])(page), pics = shots.length ? `<section><h2>Pictures</h2><div class="pics">${shots.map(s => `<figure><img src="${s.src}" alt="${esc(s.alt)}">${s.alt ? `<figcaption dir="auto">${esc(s.alt)}</figcaption>` : ''}</figure>`).join('')}</div></section>` : '';
    const html = text.replace('<!--pictures-->', () => pics), word = randomBytes(16).toString('hex'), name = `Report ${title.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().slice(0, 60).trim() || 'of a task'} ${dayOf(Date.now())}`;
    for (const [k, v] of this.made) if (v.id === id || Date.now() - v.at > FRESH) this.made.delete(k); while (this.made.size > 3) this.made.delete(this.made.keys().next().value); this.made.set(word, { id, at: Date.now(), html, name }); setTimeout(() => this.made.delete(word), FRESH).unref(); return { word, name: `${name}.html`, html, left: [...new Set(left)] };
  }
  /* what the agents say they did for the owner's lessons */
  lessons(c, words) {
    const list = (this.desk.lessons?.view(c) || []).filter(x => x.said && x.said !== 'not needed'); if (!list.length) return '';
    return `<section><h2>Lessons from earlier work</h2><p class="soft">What the agents say they did.</p><ul class="checks">${list.map(x => `<li dir="auto">${esc(words(x.text, 300))} <small>${esc(`${label(x.who)}: ${x.said === 'followed' ? 'followed' : 'not followed'}${x.note ? `, ${words(x.note, 300)}` : ''}`)}</small></li>`).join('')}</ul></section>`;
  }
  /* The same comparison as for a pull request, so also what was already added to the project is in it. */
  async files(c, lines, left, clean) {
    const { pulls } = this.desk; return pulls.line(c.id, async () => {
      const room = await pulls.room(c), { all } = await pulls.spans(c), out = []; let n = 0;
      for (const f of await pulls.files(c, room, all)) {
        /* a deleted file has no new text, but its old text would be in the change */
        if (f.risk || riskIn(f.file)) { left.push(f.file); continue; } const x = { name: visible(clean(f.file)), add: f.add, del: f.del, diff: '', notes: [] }; out.push(x); if (!lines || ++n > DIFFS) continue;
        let got = ''; for (const s of all) got += await room.must(['diff', '--no-color', '--no-renames', '--no-ext-diff', '--no-textconv', s.from, s.to, '--', `:(top,literal)${f.file}`]).then(t => t && `${t}\n`);
        const d = explain(got, Infinity), whole = visible(clean(d.diff)); if (keysIn(got).size) { left.push(`the lines of ${f.file}`); continue; } x.notes = [...d.notes.map(clean), ...(whole.length > DIFF ? ['This change is too long to show in full.'] : [])];
        x.diff = whole.slice(0, DIFF).replace(/\n+$/, '').split('\n').map(l => l[0] === '+' ? `<span class="plus">${esc(l)}</span>` : l[0] === '-' ? `<span class="minus">${esc(l)}</span>` : esc(l)).join('\n');
      } if (n > DIFFS) left.push(`the lines of ${n - DIFFS} more files`); return out;
    });
  }
  /* The Mac app has no downloads of its own, so the file is written for it: exactly the page the owner has seen. */
  keep(word, dir = path.join(os.homedir(), 'Downloads')) {
    const m = this.made.get(String(word || '')); if (!m) throw new UserError('Open the report again before you save it.'); try { if (!fs.statSync(dir).isDirectory()) throw 0; } catch { dir = os.homedir(); }
    let f = path.join(dir, `${m.name}.html`); if (fs.existsSync(f)) f = path.join(dir, `${m.name} ${randomBytes(3).toString('hex')}.html`); fs.writeFileSync(f, m.html, { flag: 'wx', mode: 0o600 }); return { path: f };
  }
}
