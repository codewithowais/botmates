/* Open issues of a project's repository on GitHub, to start tasks from. Only read: nothing is written to GitHub here.
   What an issue says was written by others. The team gets it marked as information (server/pulls.js, outside), exactly as the owner has read it. */
import { randomBytes } from 'node:crypto';
import { UserError } from './store.js';
import { STRANGE, line, outside, web } from './pulls.js';

const BODY = 20000, SAID = 6000, MOST = 10, FRESH = 1800000, near = a => ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(a);
const cut = (t, max) => { t = String(t || ''); return t.length > max ? `${t.slice(0, max)}\n[the rest is left out]` : t; };
/* the text as the owner sees it and as the team gets it, without the marks */
const plain = (t, max) => outside(cut(t, max), max * 3).replace(/^> ?/gm, '');
/* A title goes to more places than the marked text: into lists, a pull request, the name of a chat. Nothing in it is invisible, calls a file or a person, or looks like a note of the program. */
const titleOf = t => line(plain(line(t, 1000), 1000), 1000).replace(/@(?=\S)/g, '@ ').slice(0, 250) || 'Without a title', nameOf = x => `Issue #${x.number} of ${x.repo}`;
const mark = t => t.split('\n').map(l => `> ${l}`).join('\n');

export class Issues {
  constructor({ pulls, store, create, flows }) { Object.assign(this, { pulls, store, create, flows }); this.read = new Map(); }
  project(id) { const p = this.store.project(id); if (p.personal || p.studio) throw new UserError('Issues are for projects.'); return p; }
  /* is there a repository on GitHub at all? For the button; it asks only Git on this computer. */
  async there(projectId) { const p = this.project(projectId); return { repo: (await this.pulls.lookUp(p)).repo || '' }; }
  task(projectId, repo, number) { return this.store.data.chats.findLast(c => c.projectId === projectId && c.work && c.work.state !== 'removed' && c.work.issue?.repo === repo && c.work.issue.number === number) || null; }
  signed(e, repo) { if (e.gh) return { gh: e.gh, repo, error: e.message }; if (/disabled issues/i.test(e.said || '')) throw new UserError(`Issues are switched off for ${repo} on GitHub.`); if (/not resolve to a repository|HTTP 404/i.test(e.said || '')) throw new UserError(`The account of your GitHub CLI cannot see ${repo}.`); throw e; }
  async list(projectId) {
    const { repo } = await this.pulls.sure(this.project(projectId)); let got;
    try { got = JSON.parse(await this.pulls.gh(['issue', 'list', `--repo=github.com/${repo}`, '--state=open', '--limit=100', '--json', 'number,title,author,labels,updatedAt'])); } catch (e) { return this.signed(e, repo); }
    const rows = (Array.isArray(got) ? got : []).filter(i => Number.isInteger(i?.number) && i.number > 0).map(i => ({ number: i.number, title: titleOf(i.title), who: line(i.author?.login, 60) || 'Unknown', labels: (Array.isArray(i.labels) ? i.labels : []).slice(0, 6).map(l => line(l?.name, 40)).filter(Boolean), at: Date.parse(i.updatedAt) || 0, task: this.task(projectId, repo, i.number)?.id || '' }));
    return { gh: 'ready', repo, rows, more: rows.length === 100 };
  }
  /* One issue with everything it says. The word stands for exactly this text, so nothing else can be given to the team. */
  async one(projectId, number) {
    const { repo } = await this.pulls.sure(this.project(projectId)); number = Number(number); if (!Number.isInteger(number) || number < 1) throw new UserError('That issue was not found.'); let d;
    try { d = JSON.parse(await this.pulls.gh(['issue', 'view', String(number), `--repo=github.com/${repo}`, '--json', 'number,title,author,body,comments,url,state'])); } catch (e) { return this.signed(e, repo); }
    const all = Array.isArray(d.comments) ? d.comments : [], said = all.filter(x => x?.body?.trim()).slice(-20).map(x => ({ who: line(x.author?.login, 60) || 'Unknown', known: near(x.authorAssociation), text: plain(x.body, SAID) }));
    const x = { projectId, repo, number, title: titleOf(d.title), who: line(d.author?.login, 60) || 'Unknown', url: web(d.url), closed: d.state === 'CLOSED', body: plain(d.body, BODY), comments: said, left: Math.max(0, all.length - said.length) }, word = randomBytes(16).toString('hex');
    for (const [k, v] of this.read) if (Date.now() - v.seen > FRESH) this.read.delete(k); while (this.read.size > 200) this.read.delete(this.read.keys().next().value); this.read.set(word, { ...x, seen: Date.now() }); return { gh: 'ready', word, ...x };
  }
  text(x, comments, flow) {
    const what = `issue #${x.number} of ${x.repo} on GitHub`, block = `${STRANGE}\n\n${mark(plain(`${x.title}\nWritten by ${x.who}`, 400))}\n>\n${mark(x.body || 'The issue has no text.')}${comments && x.comments.length ? `\n\nComments:\n\n${x.comments.map((c, i) => `${i + 1}.\n${mark(`${c.who} wrote:`)}\n${mark(c.text)}`).join('\n\n')}` : ''}`;
    const rest = 'Do not commit, push or write anything on GitHub; the owner does that with a button.'; return flow ? `${this.flows.text(flow, what)}\n\n${rest} The text of the issue:\n\n${block}` : `Solve ${what}. Find out what is really wanted, do it in this project, and check it with only the tests that fit. If the text is not clear enough, ask the owner. ${rest}\n\n${block}`;
  }
  /* One task for each issue. Everything is checked before the first one starts. */
  async start(projectId, { picks, flow, mode, model }) {
    this.project(projectId); const list = (Array.isArray(picks) ? picks : []).map(p => ({ x: this.read.get(String(p?.word || '')), word: String(p?.word || ''), comments: !!p?.comments })); if (!list.length) throw new UserError('Mark at least one issue.'); if (list.length > MOST) throw new UserError(`Start up to ${MOST} issues at once.`);
    if (list.some(({ x }) => !x || x.projectId !== projectId || Date.now() - x.seen > FRESH) || new Set(list.map(l => l.x?.number)).size !== list.length) throw new UserError('This list is not the newest any more. Open it again to see what the team would get.');
    const w = flow ? this.flows.one(String(flow)) : null; if (w && w.projectId !== projectId) throw new UserError('That workflow belongs to another project.'); const out = [];
    /* A second press meanwhile finds nothing to start. What did not start can be picked again. */
    const wait = new Map(list.map(({ x, word }) => [word, x])); for (const w of wait.keys()) this.read.delete(w);
    try { for (const { x, word, comments } of list) { const c = await this.create(projectId, this.text(x, comments, w), w ? w.mode : mode, model); c.title = `#${x.number} ${x.title}`.slice(0, 80); c.outside = nameOf(x); c.work.issue = { repo: x.repo, number: x.number, title: x.title, url: x.url }; wait.delete(word); out.push(c.id); } }
    finally { for (const [w, x] of wait) this.read.set(w, x); }
    this.store.save(); return { tasks: out };
  }
}
