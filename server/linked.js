/* Linked projects: several projects that make one system, for example a web page, its API and a shared library, each in its own folder and repository. One request can change all of them.
   For the rest of BotMates such a system is a project of its own (p.linked says which ones belong to it), with a folder that stays empty. So its tasks, budgets, schedules and chats are ordinary ones.
   A task has one copy for each project it needs, each with its own private Git folder beside it (server/tasks.js). The agents start in an empty folder and get only the copies as further folders:
   what lies around a copy stays out of their reach, and the hooks and rights in the settings of one project count for no other one. What a project forbids does count. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { sdk, z } from './kit.js';
import { UserError, namesIn, slug, textOf, unite } from './store.js';
import { WIN } from './platform.js';
import { mustTrust } from './access.js';
import { skillsFor } from './profile.js';
import { teamIn } from './borrow.js';
import { lightOptions, brief } from './light.js';
import { bashDir } from './plain.js';
import { looking } from './tasks.js';
import { usesOf } from './facts.js';
import { planAdd, planUndo, carryOut, backOut, readNote } from './together.js';

const MOST = 12, line = (s, n) => String(s || '').replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, n), inside = (a, b) => a === b || a.startsWith(b + path.sep), real = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const and = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
const FILES = /^(Read|Edit|Write|MultiEdit|NotebookEdit|Glob|Grep)\(([\s\S]*)\)$/;
/* A rule about files means the folder of its own project. Here it says which copy that is. */
export function ruleFor(rule, dir) {
  const m = FILES.exec(rule); if (!m || /^(\/\/|~\/)/.test(m[2])) return rule; const at = `/${bashDir(dir)}`, p = m[2];
  return `${m[1]}(${at}/${/^\.?\//.test(p) ? p.replace(/^\.?\//, '') : p.replace(/\/$/, '').includes('/') ? p : `**/${p}`})`;
}
const RULE = /^[\w*.:-]+(\([\s\S]+\))?$/;
/* The walls around commands. Only what can be said again word for word: switches in the position that forbids, and plain lists of places. What only allows something is left behind.
   Anything else, also what a later Claude Code may bring, is not translated: null, and nothing starts. */
const WALLS = {
  '': { on: ['enabled', 'failIfUnavailable'], off: ['allowUnsandboxedCommands', 'autoAllowBashIfSandboxed', 'enableWeakerNestedSandbox', 'enableWeakerNetworkIsolation', 'allowNestedUserNamespaces', 'allowNewRepositories', 'allowAppleEvents'], lists: [], gives: ['excludedCommands', 'ignoreViolations', 'ripgrep', 'bwrapPath', 'socatPath'] },
  filesystem: { on: [], off: [], lists: ['denyRead', 'denyWrite'], gives: ['allowRead', 'allowWrite', 'allow'] },
  network: { on: ['strictAllowlist'], off: ['allowAllUnixSockets', 'allowLocalBinding'], lists: ['deniedDomains'], gives: ['allowedDomains', 'allow', 'allowUnixSockets', 'allowLocalPorts', 'allowMachLookup'] },
};
export function wallsOf(box, dir) {
  const out = {}, object = v => !!v && typeof v === 'object' && !Array.isArray(v); if (!object(box)) return null;
  /* What a path begins with has meant different things, so both are closed */
  const places = l => l.flatMap(p => /^(\/\/|~)/.test(p) ? [p] : p.startsWith('/') ? [p, path.join(dir, p)] : [path.join(dir, p)]);
  for (const [part, w] of Object.entries(WALLS)) {
    const from = part ? box[part] : box, to = part ? {} : out; if (from === undefined) continue; if (!object(from)) return null;
    for (const [k, v] of Object.entries(from)) {
      if (w.gives.includes(k) || !part && ['filesystem', 'network'].includes(k)) continue;
      if (w.on.includes(k) || w.off.includes(k)) { if (typeof v !== 'boolean') return null; if (v === w.on.includes(k)) to[k] = v; }
      else if (w.lists.includes(k)) { if (!Array.isArray(v) || !v.every(x => typeof x === 'string' && x.trim())) return null; to[k] = part === 'filesystem' ? places(v) : v; }
      else return null;
    }
    if (part && Object.keys(to).length) out[part] = to;
  }
  /* a sandbox lets commands run without a question unless told otherwise: that right does not travel along */
  if (out.enabled) out.autoAllowBashIfSandboxed = false; return out;
}
/* What the settings of a project forbid, or want to be asked about. Its rights and hooks are left behind. A file that cannot be understood may forbid something, so nothing starts on it. */
/* from: where the settings are read. dir: the copy they count for */
export function forbids(from, name = 'A project', dir = from) {
  const out = { deny: [], ask: [], boxes: [], off: {}, top: {} };
  for (const f of ['.claude/settings.json', '.claude/settings.local.json']) {
    const at = path.join(from, f); if (!fs.lstatSync(at, { throwIfNoEntry: false })) continue; const raw = textOf(at); let s = null; try { s = raw?.trim() ? JSON.parse(raw) : raw === null ? null : {}; } catch { /* said below */ }
    if (!s || typeof s !== 'object') throw new UserError(`${f} of ${name} cannot be read, so it is not known what it forbids, and nothing was started. Repair the file first.`);
    for (const k of ['deny', 'ask']) { const l = s.permissions?.[k] ?? []; if (!Array.isArray(l) || !l.every(r => typeof r === 'string' && RULE.test(r))) throw new UserError(`${f} of ${name} has a rule under "${k}" that BotMates does not understand, so nothing was started. Repair the file first.`); for (const r of l) out[k].push(ruleFor(r, dir)); }
    for (const k of ['disableBypassPermissionsMode', 'disableAutoMode']) if (s.permissions?.[k] === 'disable' || s[k] === 'disable') out.off[k] = 'disable';
    if (s.disableSkillShellExecution === true) out.top.disableSkillShellExecution = true;
    if (s.sandbox !== undefined) { const b = wallsOf(s.sandbox, dir); if (!b) throw new UserError(`${f} of ${name} has settings for the sandbox that BotMates cannot carry over to linked projects for certain, so nothing was started. Give ${name} a task of its own instead.`); out.boxes.push(b); }
  }
  return out;
}
/* ---- what the manager is told, only in these tasks ---- */
export function linkedPrompt(name, map) {
  const some = map.some(m => m.dir), how = m => [m.start && `starts with "${m.start}"`, m.test && `is tested with "${m.test}"`, m.uses.length && `uses ${and(m.uses.map(u => `${u.key}${u.folder ? ' (straight from its folder)' : u.pack ? ` (as the package ${u.pack})` : ''}`))}`].filter(Boolean).join('; ');
  return `This task is for linked projects: ${name}. They belong together, and each has its own folder and its own repository. The owner writes one request, and it may change several of them.
${map.map(m => `- ${m.key}: ${m.about || m.what || 'not described'}${how(m) ? ` (${how(m)})` : ''}\n  ${m.dir ? `Copy: ${m.dir}` : m.gone ? 'It is not on this computer now, so it cannot be used.' : 'No copy yet.'}`).join('\n')}

Which projects:
- ${some ? 'If another project turns out to be needed' : 'You have no files yet. Decide from this list alone which projects the request needs: the ones that change, and the ones whose code must be read for it. Leave out the others. Then'}, call the tool mcp__projects__open with their names, tell the owner in one line which ones and why, and end your turn. BotMates makes the copies and goes on with you by itself. ${some ? '' : 'Do that before any plan and before you give work to anybody. '}Never read or change the projects themselves.

How the work goes across projects. This comes on top of the way of working above:
1. The contract first. When one project gives something that another one uses, write down exactly what passes between them before anybody builds: each address or function, the names and types of all fields, what may be empty, and each error. It belongs in the plan the owner sees, in plain words there, and word for word into the job of everyone who builds, reviews or tests.
2. The projects are released one by one. So what is there keeps working for a side that has not changed yet: add first, take away later. If that is not possible, tell the owner in which order to release.
3. Build the side that gives first: shared types or library, then the API, then the web and mobile side that uses it. One builder at a time, each from the team of that project where there is one.
4. The review gets all changed copies at once and holds both sides against the contract and against each other, field by field: names, types, empty values, errors.
5. QA runs the tests of each changed project in its own copy, and then tries them together: the giving side on a free port, the using side pointed at it, and the request once from one end to the other. If they cannot run together here, QA says so, and it stands in your last report as not checked.
- The SHORT WAY is only for a change inside one project that no other one can notice.
- Tell every agent the name of the project and the full path of its copy. An agent goes to that folder before it runs a command there, and reads the CLAUDE.md in it.
- A project that takes another one straight from its folder finds the copy of that one beside its own copy, under the usual name.
- "Try it" does not exist for this kind of task yet. In the last report say instead, in the details, how each project is started by hand after the owner has added the work.
- When you say what changed, say it for each project.`;
}

export class Linked {
  constructor(desk) { this.desk = desk; this.dir = path.join(desk.dataDir, 'adding'); this.write = undefined; desk.store.borrowed = p => this.all(p); }
  get store() { return this.desk.store; } get runner() { return this.desk.runner; } get copies() { return this.desk.copies; }

  /* ---- which projects belong together ---- */
  may(id) { const p = this.store.project(id); if (p.personal || p.studio || p.linked) throw new UserError('Only your own projects can be linked.'); return p; }
  propose(ids) { const list = ids.map(id => this.may(id)).filter(p => fs.existsSync(p.path)); return usesOf(list.map(p => ({ id: p.id, path: p.path }))).map(m => ({ id: m.id, about: m.what, uses: m.uses.map(u => u.id) })); }
  /* Files that belong to two projects would be written twice, and one yes would count for the other. */
  apart(list) { for (const a of list) for (const b of list) if (a !== b && inside(real(a.path), real(b.path))) throw new UserError(`The folder of ${a.name} lies inside the folder of ${b.name}. Choose only one of the two.`); }
  save({ id, name, members }) {
    name = line(name, 60); if (!name) throw new UserError('Give the linked projects a name.'); const seen = new Set(), list = (Array.isArray(members) ? members : []).filter(m => m?.id && !seen.has(m.id) && seen.add(m.id)).map(m => ({ id: String(m.id), about: line(m.about, 300) }));
    const old = id ? this.store.project(id) : null; if (old && !old.linked) throw new UserError('These are not linked projects.');
    if (list.length < 2) throw new UserError('Choose at least two projects.'); if (list.length > MOST) throw new UserError(`Up to ${MOST} projects can be linked.`);
    this.apart(list.filter(m => !old?.linked.some(o => o.id === m.id) || this.store.data.projects.some(p => p.id === m.id)).map(m => this.may(m.id)));
    if (old) { old.name = name; old.linked = list; this.store.save(true); this.runner.reload(old.id); return old; }
    const p = { id: randomUUID(), name, path: '', linked: list }; p.path = path.join(real(this.desk.dataDir), 'linked', p.id); fs.mkdirSync(p.path, { recursive: true }); this.store.data.projects.push(p); this.store.save(true); return p;
  }
  /* The projects with the short names that stand in the prompt and in the folders of the copies. Two of one name get a number. A task keeps the names it began with. */
  map(p, c) {
    const used = new Set(), had = new Map((c?.work?.copies || []).map(k => [k.id, k])), here = id => this.store.data.projects.find(p => p.id === id); for (const k of had.values()) used.add(k.key);
    const list = p.linked.map(m => { const o = here(m.id), k = had.get(m.id); let key = k?.key; if (!key) { const base = slug(o?.name) || slug(path.basename(o?.path || '')) || 'project'; key = base; for (let n = 2; used.has(key); n++) key = `${base}-${n}`; used.add(key); } return { id: m.id, about: m.about, name: o?.name || k?.name || key, path: o?.path || '', key, dir: k?.dir || '', gone: !o || !fs.existsSync(o.path) }; });
    const facts = new Map(usesOf(list.filter(m => !m.gone).map(m => ({ id: m.id, path: m.path }))).map(f => [f.id, f])), name = id => list.find(m => m.id === id).key;
    return list.map(m => { const f = facts.get(m.id); return { ...m, what: f?.what || '', start: f?.start || '', test: f?.test || '', uses: (f?.uses || []).map(u => ({ ...u, key: name(u.id) })) }; });
  }
  member(id, name = 'A project') { const p = this.store.data.projects.find(p => p.id === id); if (!p) throw new UserError(`${name} is not in BotMates any more, and this task needs it. Add its folder again, then go on.`); if (!fs.existsSync(p.path)) throw new UserError(`The folder of ${p.name} is gone. Move it back, or choose where it is now under its project options.`); return p; }
  /* Asked for each project, and what was true before is looked at again after each answer. */
  async check(p, model) {
    if (this.runner.connections.who(model || this.runner.usual()) === 'codex') throw new UserError('Tasks for linked projects need Claude Code for now. Choose another model.');
    const again = () => { const now = this.store.project(p.id), list = now.linked.map(m => this.member(m.id)); this.apart(list); return list; };
    for (const m of again()) { await mustTrust(m); again(); } for (const m of again()) forbids(m.path, m.name);   /* said now, not after the copies are made */
  }
  /* does this task work with that project? */
  uses(c, id) { return !!c.work?.copies && (c.work.copies.some(k => k.id === id) || !!c.work.wanted?.includes(id)); }
  one(c, id) { const k = c.work.copies.find(k => k.id === id || k.key === id); if (!k) throw new UserError('This task has no copy of that project.'); return k; }

  /* ---- the copies of a task ---- */
  home(c) { return path.join(this.copies.root, c.id); }
  begin(c) { const dir = path.join(this.home(c), '.desk'); fs.rmSync(this.home(c), { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); c.work.copies = []; c.work.wanted = []; return { dir }; }
  /* The manager says which projects it needs. The copies are made when it has ended its turn, because Claude Code gets its folders when it starts. */
  want(c, names) {
    const map = this.map(this.store.project(c.projectId), c), find = n => map.find(m => m.key === n) || map.find(m => m.name.toLowerCase() === String(n).toLowerCase()), list = (Array.isArray(names) ? names : []).map(String).slice(0, 40), strange = list.filter(n => !find(n)); if (strange.length || !list.length) throw new UserError(`${strange.length ? `Not one of these projects: ${strange.join(', ')}. ` : ''}Choose from: ${map.map(m => m.key).join(', ')}.`);
    const got = new Set(list.map(n => find(n).id)); for (const id of got) for (const u of map.find(m => m.id === id)?.uses || []) if (u.folder) got.add(u.id);   /* it does not run without that one */
    const need = map.filter(m => got.has(m.id) && !m.dir), gone = need.find(m => m.gone); if (gone) throw new UserError(`${gone.key} is not on this computer now, so there can be no copy of it. Tell the owner.`);
    if (!need.length) return `You have them already: ${map.filter(m => got.has(m.id)).map(m => `${m.key} in ${m.dir}`).join(', ')}.`;
    c.work.wanted = [...new Set([...(c.work.wanted || []), ...need.map(m => m.id)])]; this.store.save(true); return `BotMates makes copies of ${and(need.map(m => m.key))} as soon as you end your turn. End it now, with one line for the owner. You are called again when they are there.`;
  }
  still(c, id) { if (c.work.state === 'removed') throw new UserError('This task was taken back.'); if (!c.work.wanted.includes(id)) throw Object.assign(new UserError('You stopped this.'), { halted: true }); }
  /* Called before each message, while nobody works in this task. */
  async ready(c) {
    const w = c.work; if (!w.wanted?.length || this.runner.status(c.id) !== 'idle') return; const p = this.store.project(c.projectId), made = [];
    for (const id of [...w.wanted]) {
      /* taken out of the group since it was asked for: the owner's last word counts */
      if (!p.linked.some(m => m.id === id)) { w.wanted = w.wanted.filter(x => x !== id); this.store.save(true); this.desk.tell(c, `${this.store.data.projects.find(o => o.id === id)?.name || 'One project'} does not belong to these linked projects any more, so this task gets no copy of it.`); continue; }
      if (w.copies.some(k => k.id === id)) { w.wanted = w.wanted.filter(x => x !== id); continue; }
      const m = this.member(id); this.apart([m, ...w.copies.map(k => this.member(k.id, k.name))]); await mustTrust(m); this.still(c, id); const key = this.map(p, c).find(x => x.id === id)?.key; if (!key) throw new UserError(`${m.name} does not belong to these linked projects any more. Press Continue to go on without it.`); const at = path.join(this.home(c), key), off = () => fs.rmSync(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      const { dir } = await this.copies.make(this.member(id), path.join(c.id, key));
      try { this.still(c, id); await this.copies.point(dir, 'start', true); this.still(c, id); this.member(id); if (!p.linked.some(m => m.id === id)) throw new UserError(`${m.name} does not belong to these linked projects any more. Press Continue to go on without it.`); } catch (e) { off(); throw e; }
      w.copies.push({ id, key, name: m.name, dir }); w.wanted = w.wanted.filter(x => x !== id); this.store.save(true); made.push(key); if (!WIN) this.copies.changes(dir).catch(() => {});
    }
    if (!made.length) return; this.neighbours(c); this.runner.close(c.id);   /* it starts again and then knows the new folders */
    const out = w.copies.filter(k => made.includes(k.key)).flatMap(k => teamIn(k.dir).filter(a => a.left).map(a => `${a.name} (${k.key})`)); if (out.length) this.desk.tell(c, `These agents do not take part, because their files set rights or limits that BotMates cannot take over exactly: ${out.join(', ')}.`);
    this.desk.tell(c, `This task now has its own ${made.length === 1 ? 'copy' : 'copies'} of ${and(made)}.`);
  }
  /* Projects side by side may take each other from "../types". Around a copy, where no agent can write, that name leads to the copy of the other one, never to the project itself. */
  neighbours(c) {
    const all = c.work.copies.map(k => ({ ...k, path: this.member(k.id, k.name).path }));
    for (const a of all) for (const b of all) if (a !== b && path.dirname(a.path) === path.dirname(b.path)) { const at = path.join(path.dirname(a.dir), path.basename(b.path)); if (!fs.lstatSync(at, { throwIfNoEntry: false })) try { fs.symlinkSync(b.dir, at, WIN ? 'junction' : 'dir'); } catch (e) { console.error('Two copies could not be put beside each other:', e.message); } }
  }
  /* The turn has ended and copies are wanted: make them and go on. Says whether it does. */
  goes(c, why) { if (why || !c.work?.copies || !c.work.wanted?.length || this.desk.closing || c.work.state === 'removed') return false; this.goOn(c); return true; }
  async goOn(c) {
    const w = c.work, map = this.map(this.store.project(c.projectId), c), names = and(w.wanted.map(id => map.find(m => m.id === id)?.key).filter(Boolean)); w.state = 'copying'; this.desk.jobs.add(c.id); this.store.save(); this.desk.changed(c.projectId);
    try { const r = await this.runner.send(c, `The copies you asked for are ready: ${names}. Go on with the request.`, c.mode || 'default'); if (r?.elsewhere) throw new UserError(`This chat is open in ${r.elsewhere.app}. Close it there, then press Continue.`); }
    catch (e) {
      if (w.state !== 'removed' && !e.halted) { c.interrupted = e.budget ? 'budget' : 'error'; this.desk.tell(c, `The copies could not be made. ${e.message}${e.trust ? ' Press Continue to see them.' : ''}`); if (!(e instanceof UserError)) console.error(e); }
    }
    finally { this.desk.jobs.delete(c.id); if (w.state === 'removed') { await this.runner.stop(c.id); this.runner.close(c.id); this.desk.drop(c); } else w.state = 'ready'; this.store.save(true); this.desk.changed(c.projectId); this.desk.next(); }
  }
  /* Stop while the copies are made. What the task has done stays. */
  halt(c) { if (!c.work.copies || c.work.state !== 'copying' || !c.sessionId) return false; c.work.wanted = []; c.interrupted = 'stopped'; this.store.save(true); this.desk.changed(c.projectId); return true; }

  /* ---- how Claude Code starts ---- */
  async trust(c, there) { for (const k of c.work.copies) { const p = this.member(k.id, k.name); await mustTrust(p, k.dir, c.id); there(); this.member(k.id, k.name); if (!fs.existsSync(k.dir)) throw new UserError(`The copy of ${k.name} is gone.`); } this.apart(c.work.copies.map(k => this.member(k.id, k.name))); }
  all(p, c) { return unite(this.map(p, c).filter(m => !m.gone || m.dir).map(m => ({ key: m.key, agents: teamIn(m.dir || m.path).filter(a => !a.left) }))); }
  /* the ones that stay out, for the owner */
  left(p) { return this.map(p).filter(m => !m.gone).flatMap(m => teamIn(m.path).filter(a => a.left).map(a => ({ id: m.id, name: a.name }))); }
  team(c) { const p = this.store.project(c.projectId), have = new Set(c.work.copies.map(k => k.key)); return this.all(p, c).filter(a => a.from.some(k => have.has(k))).map(a => ({ ...a, from: a.from.filter(k => have.has(k)) })); }
  note(c) {
    if (!c.work.copies.length) return '';
    return `This task works on several projects. Each one has its own copy, and that is the only place to work in:
${c.work.copies.map(k => { const [changes, fresh] = looking(k.dir); return `- ${k.key}: ${k.dir}\n  What this task changed in it: ${changes}\n  New files are not in that; this lists them: ${fresh}`; }).join('\n')}
- Go into the folder of a copy before you run something there. The Git folders in these commands belong to BotMates: only look at them, with exactly these commands.
- Never read or change ${c.work.copies.map(k => this.member(k.id, k.name).path).join(' or ')}; other tasks may be running at the same time in their own copies.
- The folder you start in is empty and is emptied again. Keep nothing in it.
- A file that you may not read looks deleted or empty in these lists. It is not: do not report that as a change, and leave the file alone.
- If you start a server, use a free port instead of the usual one, and stop it when you are done.
- Do not commit, push or switch branches. The owner adds the finished work to all projects together with a button in BotMates.`;
  }
  /* The lessons an agent has from its own project, under the name it has there */
  lessons(c, name) { const a = this.team(c).find(a => a.name === name), l = this.runner.lessons; if (!l) return ''; return a ? a.from.map(k => this.store.data.projects.find(p => p.id === this.one(c, k).id)).filter(Boolean).map(p => l.give(c, p, a.was)).filter(Boolean).join('\n\n') : ''; }
  options(c, project, options, light, services = true) {
    const w = c.work, home = this.home(c), room = path.join(home, '.desk'), deny = [], ask = []; const boxes = [], modes = {}, top = {}; let off = null; if (w.dir !== room) throw new UserError('This task was changed from outside, so it was not started.');
    /* nothing an agent left there may count as settings of this start */
    fs.rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); fs.mkdirSync(room, { recursive: true });
    /* what the project itself forbids holds too, also when an agent has changed the settings in its copy */
    for (const k of w.copies) for (const from of [k.dir, this.member(k.id, k.name).path]) { const f = forbids(from, k.name, k.dir); deny.push(...f.deny); ask.push(...f.ask); boxes.push(...f.boxes); Object.assign(modes, f.off); Object.assign(top, f.top); }
    const box = boxes.length && Object.assign({}, ...boxes); for (const part of box ? ['filesystem', 'network'] : []) { const all = boxes.map(b => b[part] || {}), to = Object.assign({}, ...all); for (const k of WALLS[part].lists) if (to[k]) to[k] = [...new Set(all.flatMap(o => o[k] || []))]; if (Object.keys(to).length) box[part] = to; }
    /* what one of the projects says about the sandbox counts for all; only without that the usual walls of a task */
    const own = boxes.length ? null : options.settings?.sandbox, file = path.join(home, '.settings.json'), skills = [...new Set(w.copies.flatMap(k => skillsFor({ path: k.dir }).filter(s => s.where === 'project').map(s => s.name)))], more = {};
    if (light) for (const k of w.copies.length ? w.copies : [{ dir: room }]) { const o = lightOptions(k.dir, skills, file); more.skills = o.skills; const s = o.settings ? Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).enabledPlugins) : []; off = off ? off.filter(x => s.includes(x)) : s; }
    fs.rmSync(file, { force: true }); fs.writeFileSync(file, JSON.stringify({ permissions: { deny: [...new Set(deny)], ask: [...new Set(ask)], ...modes }, ...top, ...brief(), ...(services ? {} : { disableClaudeAiConnectors: true }), ...(box && Object.keys(box).length ? { sandbox: box } : own ? { sandbox: own } : {}), ...(off?.length ? { enabledPlugins: Object.fromEntries(off.map(p => [p, false])) } : {}) }), { mode: 0o600, flag: 'wx' });
    const server = sdk.createSdkMcpServer({ name: 'projects', version: '1.0.0', alwaysLoad: true, tools: [sdk.tool('open', 'Asks BotMates for copies of linked projects, so that this task can work in them. Give all names you need at once, then end your turn.', { projects: z.array(z.string()).describe('names from the list of linked projects') }, async a => { try { return { content: [{ type: 'text', text: this.want(c, a.projects) }] }; } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; } })] });
    return Object.assign(options, more, { cwd: room, settings: file, additionalDirectories: [...options.additionalDirectories, ...w.copies.map(k => k.dir)], env: { ...options.env, CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: '1' }, mcpServers: { ...options.mcpServers, projects: server }, allowedTools: [...options.allowedTools, 'mcp__projects__open'],
      agents: Object.fromEntries(this.team(c).map(a => [a.name, { description: a.description || a.title || a.name, prompt: `You belong to the team of ${and(a.from)}, one of several linked projects. ${a.from.map(k => `The copy of ${k} is ${this.one(c, k).dir}.`).join(' ')} Go there first; paths in these instructions mean that folder.\n\n${a.instructions}`, ...(a.tools ? { tools: a.tools } : {}), ...(a.not.length || light && !a.tools ? { disallowedTools: [...new Set([...a.not, ...(light && !a.tools ? ['Agent', 'Task'] : [])])] } : {}), ...(a.skills.length ? { skills: a.skills } : {}), ...(a.model ? { model: a.model } : {}), ...(a.turns ? { maxTurns: a.turns } : {}), ...(a.effort ? { effort: a.effort } : {}) }])) });
  }
  prompt(c) { const p = this.store.project(c.projectId); return linkedPrompt(line(p.name, 60), this.map(p, c)); }
  /* The copy a request is about: where the agent's shell stands, or where the command goes first */
  spot(c, cwd, input) { const at = [cwd, input?.file_path, input?.notebook_path, /^cd (?:'([^']+)'|"([^"$`\\]+)"|([^\s;&|'"$`\\]+)) && /.exec(input?.command || '')?.slice(1).find(Boolean)].filter(x => typeof x === 'string' && path.isAbsolute(x)); return c.work.copies.find(k => at.length && at.every(x => x === c.work.dir || inside(path.resolve(x), k.dir)) && at.some(x => x !== c.work.dir)) || null; }

  /* ---- what the task changed, for each project ---- */
  async changes(c) {
    const all = await Promise.all(c.work.copies.map(async k => { if (!fs.existsSync(k.dir)) throw new UserError(`The copy of ${k.name} is gone.`); return (await this.copies.changes(k.dir)).map(f => ({ ...f, in: k.id, name: k.key })); }));
    c.work.copies.forEach((k, i) => { k.files = all[i].length; }); return all.flat();
  }
  async look(c) { await this.mend(c); const all = await Promise.all(c.work.copies.map(async k => { if (!fs.existsSync(k.dir)) throw new UserError(`The copy of ${k.name} is gone.`); return this.copies.seen(k.dir); })), files = all.flatMap((x, i) => x.files.map(f => ({ ...f, in: c.work.copies[i].id, name: c.work.copies[i].key }))); c.work.copies.forEach((k, i) => { k.files = all[i].files.length; }); this.desk.tally(c, files); const moved = (await Promise.all(c.work.copies.map(async k => (await this.copies.moved(this.member(k.id, k.name), k.dir)).map(f => `${k.key}/${f}`)))).flat(); return { tree: all.map(x => x.tree).join('.'), files, moved, undo: !!c.work.undo, projects: c.work.copies.map(({ id, key, name }) => ({ id, key, name, path: this.member(id, name).path })) }; }
  /* where each copy goes. Nobody may be working directly in one of the projects. */
  whole(c, ids) { return c.work.copies.filter(k => !ids || ids.includes(k.id)).map(k => { const p = this.member(k.id, k.name); this.desk.free({ projectId: p.id }, p.name); return { id: k.id, path: p.path, dir: k.dir }; }); }
  key(c, id) { return c.work.copies.find(k => k.id === id)?.key || 'a project'; }
  /* All of these projects at one time. The places in all lines are taken in the same moment, so two such steps never wait for each other for ever. */
  locked(ids, job) { let open; const gate = new Promise(r => { open = r; }), there = [...new Set(ids)].map(id => new Promise(r => { this.copies.lock(id, () => { r(); return gate; }); })); return Promise.all(there).then(job).finally(open); }
  file(id) { return path.join(this.dir, `${id}.json`); }
  async step(c, kind, list, plan, more) {
    return this.locked(list.map(x => x.id), async () => {
      const got = await Promise.allSettled(list.map(plan)), plans = got.map(g => g.value).filter(Boolean);
      try {
        const bad = got.findIndex(g => g.reason); if (bad >= 0) throw Object.assign(new UserError(`Nothing was changed. ${this.key(c, list[bad].id)}: ${got[bad].reason.message}`), { cause: got[bad].reason });
        if (plans.some(p => p.moved)) return { conflicts: [], moved: true };
        const conflicts = plans.flatMap(p => p.conflicts.map(f => `${this.key(c, p.id)}/${f}`)); if (conflicts.length) return { conflicts }; if (!plans.length) throw new UserError('This task changed no files.');
        /* between the look and the writing nobody was asked and nothing was waited for except Git; whoever began to work directly meanwhile is still seen here */
        this.whole(c, list.map(x => x.id));
        const note = await carryOut(kind, plans, this.file(c.id), more, this.write); this.finish(c, note); return { conflicts: [] };
      } catch (e) {
        if (e.stuck) throw new UserError(`${e.at ? `${this.key(c, e.at)} could not be written: ` : ''}${e.message} ${e.stuck.length ? `${and(e.stuck.map(s => this.key(c, s.id)))} could not be put back yet: ${e.stuck[0].why} BotMates tries again before anything else happens with this task.` : `Nothing was ${kind === 'add' ? 'added' : 'taken out'}: all projects are as they were.${this.kept(c, e.left)}`}`); throw e;
      } finally { for (const p of plans) p.done(); }
    });
  }
  kept(c, left) { return left.length ? ` These files were changed by somebody else in the same moment and were left as they are: ${left.map(l => `${this.key(c, l.id)}/${l.file}`).join(', ')}. Look at them.` : ''; }
  finish(c, note) {
    const w = c.work, same = after => w.undo?.many[0]?.after === after; if (note.kind === 'add') { if (!same(note.moves[0]?.after)) w.undo = { many: note.moves.map(m => ({ id: m.id, before: m.before, after: m.after })), ...(w.undo ? { last: w.undo } : {}) }; w.state = 'added'; w.files = 0; for (const k of w.copies) k.files = 0; } else { if (!note.of || same(note.of)) { if (w.undo?.last) w.undo = w.undo.last; else delete w.undo; } w.state = 'ready'; }
    this.store.save(true); if (this.store.trouble) return;   /* the notes of BotMates are not on the disk yet: the note of this step stays, and says the same at the next start */ fs.rmSync(this.file(c.id), { force: true });
  }
  /* want: the state of every copy that was looked at (look). When one is different by now, nothing is added to any project. */
  async add(c, want) { await this.mend(c); if (c.work.state === 'added' && c.work.undo && !(await this.desk.count(c)).length) return { conflicts: [] }; const trees = want ? String(want).split('.') : [], list = this.whole(c); if (want && trees.length !== list.length) return { conflicts: [], moved: true }; this.desk.solved(c); const r = await this.step(c, 'add', list, (x, i) => planAdd(x, false, trees[i])); this.desk.changed(c.projectId); return r; }
  async undo(c) { await this.mend(c); const u = c.work.undo?.many; if (!u) throw new UserError('There is nothing to take back.'); const r = await this.step(c, 'undo', this.whole(c, u.map(x => x.id)), x => planUndo({ ...x, ...u.find(y => y.id === x.id) }), { of: u[0].after }); if (!r.conflicts.length) await this.desk.count(c); this.desk.changed(c.projectId); return r; }

  /* ---- a step that was cut off ---- */
  /* At the start, before anything else gets at these projects */
  recover() {
    for (const f of namesIn(this.dir).filter(f => /^[0-9a-f-]{36}\.json$/i.test(f))) {
      const id = f.slice(0, -5), c = this.store.find(id); let ids = []; try { ids = readNote(this.file(id)).moves.map(m => m.id); } catch { /* said again when the task is used */ }
      if (c?.work?.copies) this.mending = Promise.all([this.mending, this.locked(ids, () => this.repair(c)).catch(e => { this.desk.tell(c, e.message); this.store.save(true); console.error('A step that was cut off could not be put right:', e.message); })]);
    }
  }
  async mend(c) { if (!fs.existsSync(this.file(c.id))) return; const n = readNote(this.file(c.id)); await this.locked(n.moves.map(m => m.id), () => this.repair(c)); }
  async repair(c) {
    const note = readNote(this.file(c.id)); if (!note) return; if (note.phase === 'done') { this.finish(c, note); this.desk.changed(c.projectId); return; }
    /* a project that was moved since is put right where it is now */
    const { left, stuck } = await backOut(note, m => { const p = this.store.data.projects.find(p => p.id === m.id); return p && fs.existsSync(p.path) ? p.path : m.path; });
    if (stuck.length) throw new UserError(`BotMates was closed while it ${note.kind === 'add' ? 'added this task' : 'took this task out'}, and ${and(stuck.map(s => this.key(c, s.id)))} could not be put back yet: ${stuck[0].why} Nothing else happens with this task until that works.`);
    fs.rmSync(this.file(c.id), { force: true }); this.desk.tell(c, `BotMates was closed while it ${note.kind === 'add' ? 'added this task to the projects' : 'took this task out of the projects'}. All of them are as they were before that, and the task still has its work.${this.kept(c, left)}`); this.store.save(true); await this.desk.count(c); this.desk.changed(c.projectId);
  }

  /* the files of every copy as they are now. One that joins later has "start" instead. */
  async keep(c, n) { const name = `point/${n}`; await Promise.all(c.work.copies.map(async k => { await this.copies.point(k.dir, name); k.points = [...(k.points || []), name]; })); return c.work.copies.length > 0; }
  forget(w, name) { return Promise.all(w.copies.map(k => { if (k.points) k.points = k.points.filter(x => x !== name); return this.copies.forget(k.dir, name); })); }

  /* ---- going back, and the newest state of the projects ---- */
  at(c, k, name) { return k.points?.includes(name) || name === 'undo' ? name : 'start'; }
  async behind(c, name) { await this.mend(c); const all = await Promise.all(c.work.copies.map(async k => ({ k, ...await this.copies.behind(k.dir, this.at(c, k, name)) }))); return { tree: all.map(x => x.tree).join('.'), files: all.flatMap(x => x.files.map(f => ({ ...f, file: `${x.k.key}/${f.file}` }))) }; }
  /* Only the copies change here, never a project. When one of them fails, the ones before it go forward again. */
  async back(c, name, expect, undo) {
    await this.mend(c); const trees = String(expect || '').split('.'), all = c.work.copies, done = []; if (trees.length !== all.length) throw new UserError('The files changed since you opened this. Look at the list again.');
    for (const [i, k] of all.entries()) if ((await this.copies.behind(k.dir, this.at(c, k, name))).tree !== trees[i]) throw new UserError('The files changed since you opened this. Look at the list again.');
    try { for (const [i, k] of all.entries()) done.push([k, (await this.copies.back(k.dir, this.at(c, k, name), trees[i], undo)).tree]); }
    catch (e) { for (const [k, tree] of done.reverse()) await this.copies.back(k.dir, undo, tree, null); throw e; }
    return { tree: done.map(x => x[1]).join('.') };
  }
  async refresh(c) { await this.mend(c); const list = this.whole(c), conflicts = [], clash = [], name = (x, f) => `${this.key(c, x.id)}/${f}`;
    for (const x of list) { const r = await this.copies.refresh(this.member(x.id), x.dir), l = r.clash.map(k => ({ ...k, id: x.id, name: name(x, k.file) })); conflicts.push(...r.conflicts.map(f => name(x, f))); clash.push(...l); this.desk.clashed(c, l); } return { conflicts, clash }; }
}
