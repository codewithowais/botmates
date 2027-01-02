/* "Repair failed checks by itself", for one pull request and only while its owner has switched it on.
   The same way as with the two buttons: what failed goes to the team as words from outside, and when its work is finished the fix goes to the same branch as one more commit. Never more than three times, and
   every doubt ends it: then the owner reads why and goes on by hand. Comments are left alone, and merging stays with the owner.
   Where it stands is kept with the pull request, so a restart goes on from there. Each try is counted before it begins, so it can never go round for ever. */
import { createHash } from 'node:crypto';
import { UserError } from './store.js';
import { saidNo, steers, unseen } from './journey.js';
import { explains } from './explain.js';

export const TRIES = 3;
const over = p => ['merged', 'closed'].includes(p.state), few = l => `${l.slice(0, 3).join(', ')}${l.length > 3 ? ` and ${l.length - 3} more` : ''}`;
/* the words of BotMates itself in this chat: forTeam in pulls.js, and Continue */
const GIVEN = /^The automatic checks of pull request #\d+ failed on GitHub\./, GOES = /First check what is already done, then go on from there\.$/;
/* What GitHub's computers or a package manager start by themselves, beside what steers agents. A list like this is never whole (a test is a program too), so it only keeps the plain ways shut: the team has read what others wrote, and nobody reads the fix before it runs there. */
const STARTS = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-(lock|workspace)\.yaml|bun\.lockb?|(GNU)?makefile|[^/]+\.mk|justfile|taskfile\.ya?ml|rakefile|gemfile(\.lock)?|(docker|container)file[^/]*|[^/]+\.dockerfile|(docker-)?compose[^/]*\.ya?ml|action\.ya?ml|setup\.(py|cfg)|pyproject\.toml|conftest\.py|tox\.ini|noxfile\.py|(requirements|constraints)[^/]*\.txt|pipfile(\.lock)?|(poetry|uv|cargo|composer)\.lock|cargo\.toml|build\.rs|go\.(mod|sum)|composer\.json|pom\.xml|gradlew|mvnw|[^/]+\.(gradle|kts|sh|bash|zsh|ps1|bat|cmd)|[^/]+\.config\.[cm]?[jt]s)$/i;
/* in a package.json only what names a program or a package counts */
const KEYS = ['scripts', 'dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies', 'overrides', 'resolutions', 'packageManager', 'workspaces', 'bin', 'pnpm', 'jest', 'husky', 'lint-staged', 'gypfile', 'engines', 'imports', 'exports', 'main', 'type'];
export const starts = (t, side) => { if (t === null) t = '{}'; try { const p = JSON.parse(t.replace(/^\uFEFF/, '')); return JSON.stringify(KEYS.map(k => p?.[k] ?? null)); } catch { return side; } };
/* The same failure looks a little different each time: how long it took, the time of day, a temporary folder, the number of a run. Other numbers stay, they may be what is wrong. */
export const sameness = text => createHash('sha256').update(String(text || '').replace(/\d{4}-\d\d-\d\d[T ][\d:.]+Z?|\b\d\d:\d\d:\d\d(\.\d+)?\b/g, 'T').replace(/\b\d+(\.\d+)?\s?(ms|s|secs?|seconds?|m|min|minutes?)\b/gi, 'T').replace(/\b(duration_ms)\s+[\d.]+/g, '$1').replace(/\/(tmp|var\/folders)\/\S+/g, 'P').replace(/\b[0-9a-f]{7,64}\b/g, 'H')).digest('hex');
const WHY = { stopped: 'You stopped the team.', budget: 'The limit in dollars was reached before the repair was finished.' };

export class Repairs {
  /* say: a notification. pause: the moment in which the reason of a stop is still written down */
  constructor({ desk, pulls, say = () => {}, pause = 500 }) { Object.assign(this, { desk, pulls, say, pause }); this.going = new Set(); this.again = new Set(); this.timers = new Map(); this.woken = new Set(); pulls.repairs = this; }
  of(c) { const w = c?.work, r = w?.pr?.repair; return r?.on && w.dir && w.state !== 'removed' ? r : null; }
  view(p) { const r = p.repair; return r ? { on: !!r.on, tries: r.tries || 0, team: r.step === 'team', why: r.why || '' } : null; }
  save(c) { this.desk.store.save(true); this.desk.changed(c.projectId); }

  /* ---- what the owner does ---- */
  async set(id, on) {
    const c = this.desk.task(id), p = c.work.pr; if (!p?.number) throw new UserError('This task has no pull request yet.'); if (!on) { if (p.repair) { p.repair = { on: false, tries: p.repair.tries || 0 }; this.save(c); } return {}; }
    if (p.repair?.on) return {}; if (over(p)) throw new UserError('This pull request is merged or closed, so there is nothing to repair any more.');
    /* everything that would stop it later is said now: no sign-in, no rights, work that was not sent */
    const d = await this.pulls.prepare(id); if (d.gh !== 'ready') throw new UserError(d.error); await this.pulls.stale(c);
    if (p.changed) throw new UserError('This task has changes that are not in the pull request yet. Send them with Update pull request first, then switch this on.'); if (c.work.pr !== p || over(p)) throw new UserError('This pull request is merged or closed, so there is nothing to repair any more.');
    /* left: files the owner kept back. They stay here, and nobody has to be asked about them again. */
    p.repair = { on: true, tries: 0, step: 'watch', looks: 0, was: {}, left: d.files.filter(f => f.risk && !d.allowed.includes(f.file)).map(f => f.file) }; this.woken.add(id); this.save(c);
    try { await this.pulls.look(id); } catch (e) { if (c.work.pr === p) { delete p.repair; this.save(c); } throw e; } this.pulls.watch(c, true); return {};
  }

  /* ---- what happens around it ---- */
  /* whether GitHub is asked again although nothing seems to run: right after a push not every check is listed yet, and an answer that did not come is asked for once more */
  looks(p) { return !!p.repair?.on && p.repair.step === 'watch' && (this.pulls.young(p) || !!p.error); }
  lost(c, e) { if (!this.of(c)) return false; if (e?.gh === 'offline') return false; this.off(c, e instanceof UserError ? e.message : 'The answer of GitHub could not be read.'); return true; }
  tired(c) { const p = c.work?.pr; if (this.of(c)?.step === 'watch' && (p.error || p.checks?.state === 'running')) this.off(c, c.work.pr.error ? 'GitHub could not be reached for more than two hours.' : 'The checks did not finish in more than two hours.'); }
  soon(c) { if (!this.of(c) || this.timers.has(c.id)) return; this.timers.set(c.id, setTimeout(() => { this.timers.delete(c.id); this.go(c); }, this.pause).unref()); }
  /* After a restart GitHub is asked once; then it goes on as before. */
  tick() {
    for (const c of this.desk.store.data.chats) {
      const r = this.of(c); if (!r) continue;
      if (r.step === 'watch' && !this.woken.has(c.id)) { this.woken.add(c.id); this.pulls.look(c.id).catch(e => this.lost(c, e) || this.pulls.watch(c)); continue; }
      if (this.pulls.waits(c.work.pr) && !this.pulls.watches.get(c.id)?.t) this.pulls.watch(c); this.soon(c);
    }
  }
  off(c, why) {
    const p = c.work?.pr; if (!p?.repair?.on || this.desk.closing) return; p.repair = { on: false, tries: p.repair.tries || 0, why }; this.tell(c, `BotMates does not repair failed checks by itself any more. ${why}`);
  }
  tell(c, text) { this.desk.tell(c, text); this.save(c); this.say(c, text); }

  /* ---- one step ---- */
  atWork(c) { const r = this.desk.runner; return r.status(c.id) !== 'idle' || !!r.onTheWay?.(c.id) || this.pulls.busy.has(c.id); }
  /* The team has finished. What goes on by itself, or waits for Continue, is only waited for. */
  rests(c) {
    const why = c.interrupted; if (this.atWork(c) || c.line?.length || c.goOnAt || why === true || why === 'limit') return false;
    if (why || c.circle) throw new UserError(WHY[why] || 'The team could not finish the repair.'); return true;
  }
  async go(c) {
    const r = this.of(c); if (!r || this.desk.closing) return; if (this.going.has(c.id)) return void this.again.add(c.id); this.going.add(c.id);
    try { if (over(c.work.pr)) this.off(c, 'The pull request is merged or closed.'); else await (r.step === 'team' ? this.send(c, r) : this.give(c, r)); }
    catch (e) { if (!(e instanceof UserError)) console.error('Failed checks could not be repaired:', e); if (this.of(c) !== r || this.atWork(c)) return; if (e.gh === 'offline' && r.step === 'watch') this.pulls.watch(c); else if (e.gh === 'offline' && (r.looks = (r.looks || 0) + 1) < 40) return; /* nothing was sent: the next tick tries again */ else this.off(c, e instanceof UserError ? e.message : 'Something went wrong in BotMates.'); }
    finally { this.going.delete(c.id); if (this.again.delete(c.id)) this.soon(c); }
  }
  /* only the team's own work, on a branch nobody else has touched */
  alone(p, head = p.head) { if (p.clash) throw new UserError('The pull request clashes with newer work on GitHub.'); if (head && head !== p.tip) throw new UserError('Somebody else changed this pull request on GitHub.'); }
  async give(c, r) {
    const p = c.work.pr, state = p.checks?.state; if (state === 'passed' && r.fixed && !this.pulls.waits(p)) { r.fixed = false; return this.tell(c, 'The failed checks are repaired. All checks of the pull request pass now.'); }
    if (state !== 'failed' || !this.rests(c)) return; this.alone(p); if (r.tries >= TRIES) throw new UserError(`The team has tried ${TRIES} times, and checks still fail.`);
    /* what the owner has not sent yet would go along with the fix */
    await this.pulls.stale(c); if (p.changed) throw new UserError('This task has changes that you have not sent yet.');
    let d; try { d = await this.pulls.news(c.id, 'checks'); } catch (e) { if (p.checks.state !== 'failed') return; throw e; } if (this.of(c) !== r || p.checks.state !== 'failed' || !this.rests(c)) return; this.alone(p);
    const now = Object.fromEntries(d.items.map(x => [x.who, sameness(x.text)])), same = d.items.find(x => Object.hasOwn(r.was || {}, x.who) && r.was[x.who] === now[x.who]); if (same) throw new UserError(`The check "${same.who}" failed again with the same result.`);
    Object.assign(r, { was: now, tries: r.tries + 1, step: 'team', given: Date.now(), looks: 0 }); this.save(c);
    const g = await this.pulls.give(c.id, 'checks', d.items.map(x => x.id), d.word); if (g.elsewhere) throw new UserError(`The chat of this task is open in ${g.elsewhere.app}.`);
  }
  async send(c, r) {
    const p = c.work.pr; if (!this.rests(c)) return; if ((p.pushedAt || 0) > r.given) { Object.assign(r, { step: 'watch', looks: 0, fixed: true }); this.save(c); return this.pulls.watch(c, true); }   /* the owner was faster */
    const items = await this.desk.runner.items(c), at = items.findLastIndex(i => i.kind === 'user' && GIVEN.test(i.text)); if (at < 0) throw new UserError('The chat of this task could not be read.');
    if (items.slice(at + 1).some(i => i.kind === 'user' && !explains(i.text) && !GOES.test(i.text))) throw new UserError('You wrote to the team during the repair, so you decide when the changes are sent.');
    if (saidNo(items.slice(at)).length) throw new UserError('The review or the test did not accept the repair.');
    /* nobody looks at it before it goes out, so a team that has somebody for it must have said yes. A light task has no team, and there the owner chose that. */
    if (!c.work.light && unseen(items.slice(at), this.desk.store.agents(this.desk.store.project(c.projectId)).map(a => a.name))) throw new UserError('Nobody in the team has said yes to the last change, in the review or in the test.');
    const d = await this.pulls.prepare(c.id); if (d.gh === 'offline' && (r.looks = (r.looks || 0) + 1) < 40) return;   /* the next tick tries again */ if (d.gh !== 'ready') throw new UserError(d.error); const keys = d.files.filter(f => f.risk && !d.allowed.includes(f.file) && !r.left?.includes(f.file)).map(f => f.file); if (keys.length) throw new UserError(`These files may hold keys or passwords: ${few(keys)}. Look at them before you send the repair.`);
    await this.pulls.stale(c); if (over(p)) throw new UserError('The pull request is merged or closed.');   /* noticed while this was prepared: then nobody has looked any more whether there is something to send */
    if (!p.changed) throw new UserError('The team changed nothing that could be sent.');
    await this.pulls.send(c.id, { ...d, title: 'Fix the failed checks', allow: d.allowed }, (...a) => this.may(c, r, ...a));
  }
  /* The last look before the push, at exactly what is new for GitHub */
  async may(c, r, room, head, tree) {
    const p = c.work.pr; if (this.of(c) !== r) throw new UserError('You switched this off.'); this.alone(p, head);
    const d = await this.pulls.delta(room, head, tree), packs = d.filter(x => /(^|\/)package\.json$/i.test(x.file)), t = await this.pulls.texts(room, packs.flatMap(x => [x.was.id, x.is.id])), text = x => /^0+$/.test(x.id) ? null : String(t.get(x.id) ?? '');
    const odd = [...new Set([...steers(d), ...d.filter(x => STARTS.test(x.file)).map(x => x.file), ...packs.filter(x => starts(text(x.was), 'a') !== starts(text(x.is), 'b')).map(x => x.file), ...d.filter(x => x.is.mode === '120000').map(x => x.file)])]; if (odd.length) throw new UserError(`The repair changes files that steer agents or run by themselves: ${few(odd)}. Look at them before you send the repair.`);
    if (this.of(c) !== r) throw new UserError('You switched this off.'); Object.assign(r, { step: 'watch', looks: 0, fixed: true });
  }
}
