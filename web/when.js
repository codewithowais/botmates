/* Every date and time of the page comes from here, so the same moment is written the same way everywhere: always the time, and the day as soon as it is not today.
   The formats are made once: making them is what takes the time, and a list has thousands of dates. */
import { tr } from '/lang.js';
const f = o => new Intl.DateTimeFormat([], o), time = { hour: 'numeric', minute: '2-digit' };
const HOUR = f(time), WEEK = f({ weekday: 'short' }), NEAR = f({ day: 'numeric', month: 'short' }), FAR = f({ day: 'numeric', month: 'short', year: 'numeric' }), DATE = f({ day: 'numeric', month: 'long' }), LONG = f({ day: 'numeric', month: 'long', year: 'numeric' }), DAY = f({ weekday: 'long', day: 'numeric', month: 'long' }), FULL = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...time });
const start = ms => new Date(ms).setHours(0, 0, 0, 0), known = ms => Number.isFinite(ms) && ms > 0;
/* whole days between two moments; a day with a change of the clock has 23 or 25 hours */
export const daysAgo = (ms, now = Date.now()) => Math.round((start(now) - start(ms)) / 864e5);
const thisYear = (ms, now) => new Date(ms).getFullYear() === new Date(now).getFullYear();
export const hour = ms => known(ms) ? HOUR.format(ms) : '';
/* in lists: 20:29, Yesterday, 20:29, Fri, 20:29, 20 Dec, 20:29 */
export function when(ms, now = Date.now()) { if (!known(ms)) return ''; const d = daysAgo(ms, now); return d === 0 ? HOUR.format(ms) : `${d === 1 ? tr('Yesterday') : d > 1 && d < 7 ? WEEK.format(ms) : (thisYear(ms, now) ? NEAR : FAR).format(ms)}, ${HOUR.format(ms)}`; }
/* the same, and closer for what has just happened */
export function since(ms, now = Date.now()) { if (!known(ms)) return ''; const m = Math.floor((now - ms) / 60000); return m < 1 ? tr('just now') : m < 60 ? tr(`${m} min ago`) : when(ms, now); }
/* 27 December, 20:29 */
export const moment = (ms, now = Date.now()) => known(ms) ? `${(thisYear(ms, now) ? DATE : LONG).format(ms)}, ${HOUR.format(ms)}` : '';
export const date = ms => LONG.format(new Date(ms));
/* everything, for who holds the pointer over it */
export const full = ms => known(ms) ? FULL.format(ms) : '';
/* the line between two days of a chat */
export function day(ms, now = Date.now()) { const d = daysAgo(ms, now); return d === 0 ? tr('Today') : d === 1 ? tr('Yesterday') : (thisYear(ms, now) ? DAY : LONG).format(ms); }
