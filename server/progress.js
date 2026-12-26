/* Where a request is in the team's process, from the manager chat's own items. */
export const STAGES = ['Plan', 'Design', 'Build', 'Review', 'Test', 'Final check'];
export const stageOf = n => /^product/.test(n) ? 0 : /architect|cto|^ux/.test(n) ? 1 : /review|audit/.test(n) ? 3 : /(^|-)(qa|test|testing|tester)(-|$)/.test(n) ? 4 : 2;
export function progress(items) {
  let steps = [];
  for (const i of items) {
    /* a new request after a finished round starts a new line */
    if (i.kind === 'user' && !/^To [\w-]+: /.test(i.text) && steps[4] && steps.every(s => !s || s.state !== 'running')) steps = [];
    if (!i.who) continue;
    const at = stageOf(i.who) === 0 && steps[4] ? 5 : stageOf(i.who), s = steps[at] ||= { who: i.who, n: 0 };
    s.who = i.who; s.n++; s.state = i.status;
  }
  return Array.from({ length: 6 }, (_, n) => steps[n] || null);
}
