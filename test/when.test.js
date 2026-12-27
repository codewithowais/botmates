import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

/* the page's own module, in a process of its own: the language and the time zone are fixed there */
const run = (zone, code) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
  import { registerHooks } from 'node:module'; import { pathToFileURL } from 'node:url';
  registerHooks({ resolve: (s, c, next) => s === '/lang.js' ? { url: 'data:text/javascript,export const tr = t => t', shortCircuit: true } : next(s, c) });
  const Old = Intl.DateTimeFormat; Intl.DateTimeFormat = function (l, o) { return new Old('en-GB', o); };
  const w = await import(${JSON.stringify(new URL('../web/when.js', import.meta.url).href)}), at = (...a) => new Date(...a).getTime(), now = at(2026, 11, 27, 20, 29); console.log(JSON.stringify(${code}));`], { encoding: 'utf8', env: { ...process.env, TZ: zone } }));

test('every date says the time, and the day when it is not today', () => {
  for (const zone of ['Asia/Karachi', 'America/Los_Angeles', 'UTC']) {
    assert.deepEqual(run(zone, `[at(2026, 11, 27, 0, 1), at(2026, 11, 26, 23, 59), at(2026, 11, 25, 9, 5), at(2026, 11, 20, 14, 0), at(2025, 11, 31, 8, 0), 0, NaN].map(t => w.when(t, now))`), ['0:01', 'Yesterday, 23:59', 'Fri, 9:05', '20 Dec, 14:00', '31 Dec 2025, 8:00', '', '']);
    assert.deepEqual(run(zone, `[w.since(now - 5000, now), w.since(now - 5 * 60000, now), w.since(now - 5 * 36e5, now), w.moment(now, now), w.moment(at(2025, 0, 2, 7, 4), now), w.day(now, now), w.day(now - 864e5, now), w.day(at(2026, 11, 1), now), w.moment(0), w.full(0)]`), ['just now', '5 min ago', '15:29', '27 December, 20:29', '2 January 2025, 7:04', 'Today', 'Yesterday', 'Tuesday 1 December', '', '']);
  }
  /* yesterday is yesterday also when the clock was changed in the night, and across the year */
  assert.deepEqual(run('Europe/Berlin', `[w.daysAgo(at(2026, 2, 28, 23, 0), at(2026, 2, 29, 23, 0)), w.daysAgo(at(2026, 9, 24, 1, 0), at(2026, 9, 25, 23, 0)), w.daysAgo(at(2025, 11, 31, 23, 59), at(2026, 0, 1, 0, 1)), w.when(at(2025, 11, 31, 23, 59), at(2026, 0, 1, 0, 1))]`), [1, 1, 1, 'Yesterday, 23:59']);
});
