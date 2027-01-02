/* A task that begins from a branch or an open pull request, and the way its work goes back.
   Such a task never goes into the owner's open files: those stand at another commit, and a change made for one state can be wrong in the other without a clash that shows it. So its work goes back where it came from:
   one commit on a branch of the project, or a commit for the pull request (server/pulls.js). A branch is only ever moved forward, from exactly the commit that is known here, and never while it is open in a folder or when it has moved meanwhile. Then the work goes to a new branch.
   The names of branches come from strangers. Git gets them as whole names (refs/heads/...), which can never be read as an option. */
import fs from 'node:fs';
import path from 'node:path';
import { git as program } from './platform.js';
import { UserError } from './store.js';
import { commit, merge, git, rev, BASE, SHORT } from './tasks.js';
import { start, alone, QUIET, branchName, line } from './pulls.js';

const MOST = 1000, HEADS = 'refs/heads/', FAR = 'refs/remotes/', SHA = /^([0-9a-f]{40}|[0-9a-f]{64})$/, FORM = ['%(refname)', '%(objectname)', '%(symref)', '%(committerdate:unix)', '%(authorname)', '%(contents:subject)'];
const small = f => { try { const s = fs.lstatSync(f); return s.isFile() && s.size < 10000 ? fs.readFileSync(f, 'utf8').trim() : ''; } catch { return ''; } };
/* Git itself allows none of these in a name */
const whole = ref => (ref.startsWith(HEADS) || ref.startsWith(FAR)) && ref.length < 1000 && !/[\p{Cc} ~^:?*[\\]|\.\.|@\{|\/\/|\/$/u.test(ref), shortOf = ref => ref.startsWith(HEADS) ? ref.slice(HEADS.length) : ref.slice(FAR.length);

export class Branches {
  constructor(desk) { this.desk = desk; }
  async ask(project, args, o = {}) { return start(program(), ['-C', project.path, ...QUIET, ...args], { env: alone(o.env), input: o.input }); }
  async own(project, ...args) { const r = await this.ask(project, args); return r.code ? '' : r.out.replace(/\n$/, ''); }
  project(id) {
    const p = this.desk.store.project(id); if (p.linked || p.personal || p.studio) throw new UserError('A task can begin from a branch only in a project of its own.');
    if (!fs.lstatSync(path.join(p.path, '.git'), { throwIfNoEntry: false })?.isDirectory()) throw new UserError('A task can begin from a branch only when the project is the top folder of its own Git repository.'); return p;
  }
  tip(project, ref) { return whole(ref) ? this.own(project, 'rev-parse', '--verify', '-q', '--end-of-options', `${ref}^{commit}`) : ''; }

  /* ---- what there is to choose ---- */
  /* The newest first. What is on a remote is listed as the last fetch has left it: nothing is fetched here. */
  async list(projectId) {
    const p = this.project(projectId), read = (...f) => this.ask(p, ['for-each-ref', '--sort=-committerdate', `--format=${f.join('%00')}`, HEADS, FAR]); let r = await read(...FORM);
    if (r.code) r = await this.ask(p, ['for-each-ref', `--format=${FORM.slice(0, 3).join('%00')}`, HEADS, FAR]);   /* one of them points to a commit that is not here: then without the dates */
    if (r.code) throw new UserError('The branches of this project could not be read.');
    const all = r.out.split('\n').filter(Boolean).map(l => l.split('\0')).filter(([ref, , sym]) => !sym && whole(ref)), here = new Map(all.filter(([ref]) => ref.startsWith(HEADS)).map(([ref, id]) => [shortOf(ref), id]));
    /* the same branch at the same commit, here and on the remote, is one line */
    const rows = all.filter(([ref, id]) => ref.startsWith(HEADS) || here.get(shortOf(ref).replace(/^[^/]+\//, '')) !== id).map(([ref, , , at, who, said]) => ({ ref, name: line(shortOf(ref), 300), remote: ref.startsWith(FAR), at: 1000 * Number(at) || 0, who: line(who, 60), said: line(said, 200) }));
    return { rows: rows.slice(0, MOST), more: rows.length > MOST };
  }
  async pulls(projectId) {
    const { pulls } = this.desk, { repo } = await pulls.sure(this.project(projectId)); let got;
    try { got = JSON.parse(await pulls.gh(['pr', 'list', `--repo=github.com/${repo}`, '--state=open', '--limit=100', '--json', 'number,title,author,headRefName,baseRefName,isCrossRepository,updatedAt'])); } catch (e) { if (e.gh) return { gh: e.gh, error: e.message }; throw e; }
    const rows = (Array.isArray(got) ? got : []).filter(x => Number.isInteger(x?.number) && x.number > 0).map(x => ({ number: x.number, title: line(x.title, 250) || 'Without a title', who: line(x.author?.login, 60), name: line(x.headRefName, 300), base: line(x.baseRefName, 300), at: Date.parse(x.updatedAt) || 0, fork: x.isCrossRepository !== false }));
    return { gh: 'ready', repo, rows, more: rows.length === 100 };
  }

  /* ---- what was chosen ---- */
  async pick(projectId, { from, ref, number, ways }) {
    if (!from) return {}; const p = this.project(projectId); if (ways > 1) throw new UserError('A request that begins from a branch can be tried in one way only.');
    if (from === 'branch') { ref = String(ref || ''); const f = { kind: 'branch', ref, name: line(shortOf(ref), 300), ...(ref.startsWith(FAR) ? { remote: true } : {}) }; if (!whole(ref)) throw new UserError('Choose a branch.'); await this.ready(p, f); return { from: f }; }
    if (from !== 'pull') throw new UserError('Choose what the task begins from.');
    const { pulls } = this.desk, { repo } = await pulls.sure(p); number = Number(number); if (!Number.isInteger(number) || number < 1) throw new UserError('Choose a pull request.'); await pulls.reach(repo); const f = { kind: 'pull', repo, number }; await this.ready(p, f); return { from: f };
  }
  /* Is it still there? Asked when it is chosen, and again when the task begins, which may be hours later: then the newest state of the branch counts. */
  async ready(project, f) {
    if (f.kind === 'branch') { const tip = await this.tip(project, f.ref); if (tip) return tip; throw new UserError(await this.own(project, 'for-each-ref', '--format=%(objectname)', f.ref) ? SHORT : `The branch ${f.name} is not there any more. Start a new task from another one.`); }
    let d; try { d = JSON.parse(await this.desk.pulls.gh(['pr', 'view', String(f.number), `--repo=github.com/${f.repo}`, '--json', 'number,title,state,isDraft,headRefName,baseRefName,isCrossRepository'])); } catch (e) { if (/not resolve to a PullRequest|no pull requests? found/i.test(e.said || '')) throw new UserError(`Pull request #${f.number} was not found in ${f.repo}.`); throw e; }
    if (d.state !== 'OPEN') throw new UserError(`Pull request #${f.number} is not open any more.`); const branch = String(d.headRefName || '');
    if (d.isCrossRepository !== false) throw new UserError(`Pull request #${f.number} comes from a fork, and BotMates cannot send changes there. Fetch it into a branch of your project, for example with gh pr checkout ${f.number}, and start from that branch.`);
    if (!whole(HEADS + branch)) throw new UserError('GitHub gave a name for this branch that Git does not allow.');
    Object.assign(f, { branch, name: line(branch, 300), base: String(d.baseRefName || ''), title: line(d.title, 250), draft: !!d.isDraft }); return '';
  }
  /* The new copy gets the files of that commit. */
  async begin(c, dir, tip) {
    const f = c.work.from, { copies, pulls } = this.desk;
    /* What others wrote is in its files from the first moment, and an agent reads it: so every step is asked for, as after the comments of a pull request (server/walls.js). Also for a branch that lies in the project: "gh pr checkout" puts the work of a stranger there, and its name and its author prove nothing. */
    c.strange = true; this.desk.store.save(); if (f.kind === 'branch') { await copies.at(dir, tip); f.tip = tip; return; }
    const room = await pulls.room({ work: { dir } }); f.tip = await pulls.fetch(room, f.repo, f.branch); await copies.at(dir, f.tip, room.dir); f.tree = await rev(dir, `${f.tip}^{tree}`); c.work.pr = this.asPull(f);
  }
  /* What server/pulls.js knows of a pull request that was opened by somebody else: everything in it until now is theirs, and the task adds to it. */
  asPull(f) { return { repo: f.repo, base: f.base, branch: f.branch, on: f.tip, mine: f.tip, tree: f.tree, tip: f.tip, allowed: [], sent: [], number: f.number, url: `https://github.com/${f.repo}/pull/${f.number}`, title: f.title, state: f.draft ? 'draft' : 'open', changed: false }; }

  /* ---- giving the work back ---- */
  view(c) { const { from: f, given: g } = c.work || {}; return f ? { kind: f.kind, name: f.name || '', ...(f.number ? { number: f.number } : {}), ...(g?.branch ? { given: line(g.branch, 300) } : {}) } : null; }
  /* Is this branch open in the project or in another working folder of it, or in the middle of a rebase or a bisect? When Git does not say, it counts as open. */
  async open(p, name) {
    const ref = HEADS + name, l = (await this.own(p, 'worktree', 'list', '--porcelain')).split('\n'); if (l.length < 2 || l.includes(`branch ${ref}`)) return true;
    const g = path.join(p.path, '.git'), more = path.join(g, 'worktrees'); let dirs = []; try { dirs = fs.readdirSync(more).map(d => path.join(more, d)); } catch { /* it has only one folder */ }
    return [g, ...dirs].some(d => ['rebase-merge/head-name', 'rebase-apply/head-name', 'BISECT_START'].some(f => [ref, name].includes(small(path.join(d, f)))));
  }
  /* '' when the next commit can go on top of it. tip: where it has to stand. */
  async why(p, { name, tip }) { const now = await this.tip(p, HEADS + name); return !now ? 'gone' : await this.open(p, name) ? 'open' : now !== tip ? 'moved' : ''; }
  /* Two names that differ only in capitals are one file on a Mac and on Windows, and a new one could take the place of the other. And "a" and "a/b" cannot both be there. */
  async taken(p, name) { const r = await this.ask(p, ['for-each-ref', '--format=%(refname)', HEADS]); if (r.code) throw new UserError('The branches of this project could not be read.'); const n = name.toLowerCase(); return r.out.split('\n').filter(Boolean).map(x => shortOf(x).toLowerCase()).some(x => x === n || x.startsWith(`${n}/`) || n.startsWith(`${x}/`)) || await this.open(p, name); }
  async another(p, f) {
    let first; try { first = branchName((f.remote ? f.ref.slice(FAR.length).replace(/^[^/]+\//, '') : shortOf(f.ref)).replace(/[^\w./-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 90)); } catch { first = 'botmates-work'; }
    for (let n = 1; n < 100; n++) { const name = n > 1 ? `${first}-${n}` : first; if (!await this.taken(p, name)) return name; } return '';
  }
  last(c) { const { from: f, given: g } = c.work; return g ? { name: g.branch, tip: g.tip } : f.remote ? null : { name: shortOf(f.ref), tip: f.tip }; }
  /* What would happen, for the owner to read first. Nothing is made here. */
  async offer(c) {
    const p = this.desk.store.project(c.projectId), { from: f } = c.work; if (f.kind === 'pull') return this.view(c); const last = this.last(c), why = last ? await this.why(p, last) : 'remote', who = await this.desk.pulls.who(p).catch(() => null);
    return { ...this.view(c), was: last ? last.name : f.name, why, branch: why ? await this.another(p, f) : last.name, who };
  }
  /* seen: the state the owner has looked at. When it is another one by now, nothing is made ("moved"). */
  give(id, { seen, branch, title }) {
    const { desk } = this; return desk.alone(id, async () => {
      const c = desk.settled(id), { from: f, given: g, dir } = c.work, p = desk.store.project(c.projectId); if (f?.kind !== 'branch') throw new UserError('This task did not begin from a branch.'); if (!seen) throw new UserError('The files changed since you looked at them. Look at them again.');
      desk.solved(c); const said = line(title, 250); if (!said) throw new UserError('Write what changed.'); const name = String(branch || '').trim(), last = this.last(c);
      return desk.copies.lock(p.id, async () => {
        const now = await desk.copies.seen(dir); if (now.tree !== seen) return { moved: true }; if (!now.files.length) throw new UserError('This task changed no files.'); const on = last?.name === name;
        if (on) { const why = await this.why(p, last); if (why) throw new UserError(why === 'open' ? `The branch ${name} is open in your project right now, so nothing was written to it. Choose a new name.` : why === 'moved' ? `The branch ${name} has moved since. Nothing was written to it. Choose a new name.` : `The branch ${name} is not there any more. Choose a new name.`); if (g?.seen === now.tree) throw new UserError('The branch already has all changes of this task.'); }
        else { branchName(name); if (await this.taken(p, name)) throw new UserError(`There is already a branch ${name}, or one that stands in its way. Choose another name.`); }
        /* These lie here in another form than in the repository, and without the program for it BotMates would commit the wrong one. */
        const coded = await desk.copies.coded(dir, now.files.map(x => x.file)); if (coded.length) throw new UserError(`BotMates cannot save files that a Git filter of this project changes: ${coded.slice(0, 4).join(', ')}.`);
        const who = await desk.pulls.who(p), m = await merge(dir, BASE, f.tip, await commit(dir, now.tree)); if (m.conflicts.length) throw new UserError(`The changes do not fit the commit this task began with: ${m.conflicts.slice(0, 4).join(', ')}. Nothing was saved.`);
        const under = g?.tip || f.tip, env = { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email }, tip = (await git(dir, dir, ['commit-tree', m.tree, '-p', under, '-F', '-'], { input: said, env })).out.trim(); if (!SHA.test(tip)) throw new Error('No commit was made.');
        /* First only objects that nobody sees. Then the name, in one step that Git does only when the branch stands where it stood. */
        const put = await this.ask(p, ['unpack-objects', '-q'], { input: await desk.copies.pack(dir, tip, f.tip) }); if (put.code) throw new UserError(`Git could not take the new commit into the project, so no branch was changed: ${line(put.err, 300)}`);
        if (await this.open(p, name)) throw new UserError(`The branch ${name} is open in your project right now, so nothing was written to it. Choose a new name.`);
        const r = await this.ask(p, ['update-ref', '-m', 'BotMates: the work of a task', HEADS + name, tip, on ? last.tip : '0'.repeat(tip.length)]); if (r.code) throw new UserError(`Git did not change the branch ${name}, so it is as it was: ${line(r.err, 300)}`);
        desk.gave(c, { branch: name, tip, seen: now.tree, at: Date.now() }); return { branch: name, made: !on };
      });
    });
  }
  /* Is the work really outside the copy? Then the copy can go. What was sent to a pull request is on GitHub. */
  async holds(c) { const { from: f, given: g } = c.work; return !!g && (f.kind === 'pull' || !!await this.own(this.desk.store.project(c.projectId), 'for-each-ref', '--count=1', '--format=%(refname)', `--contains=${g.tip}`, HEADS, FAR)); }
}
