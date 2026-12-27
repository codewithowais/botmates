/* Quiet pictures behind a page that is still empty: they show what will stand here. Drawn with lines and tones of the page, in parts that come one after another, once. */
import { el } from '/lang.js';

const card = (x, y, w, h, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" class="card"/>${more}`, bar = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="6" rx="3" class="bar"/>`, dot = (x, y, r = 6, c = 'tone') => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}"/>`, way = d => `<path d="${d}" class="way" pathLength="1"/>`;
/* 720 by 240; the middle stays free for the friend and the words */
const PICTURES = {
  dashboard: [card(20, 26, 150, 92, bar(38, 46, 54) + `<path d="M38 96l26-18 22 10 30-26 36 12" class="ink" pathLength="1"/>`), card(550, 20, 150, 84, dot(584, 62, 20, 'arc') + bar(618, 48, 58) + bar(618, 66, 40)), card(44, 142, 132, 74, bar(62, 162, 70) + bar(62, 180, 48)), card(562, 128, 126, 88, [18, 34, 26, 44].map((h, i) => `<rect x="${582 + i * 24}" y="${200 - h}" width="14" height="${h}" rx="4" class="tone"/>`).join(''))],
  schedules: [card(24, 34, 164, 150, [0, 1, 2].flatMap(r => [0, 1, 2, 3, 4].map(c => `<rect x="${42 + c * 27}" y="${76 + r * 32}" width="18" height="18" rx="5" class="${r * 5 + c === 7 ? 'full' : 'tone'}"/>`)).join('') + bar(42, 54, 60)), way('M188 74C214 74 214 40 240 40') + dot(248, 40, 5), card(546, 30, 150, 66, dot(574, 63, 13, 'arc') + bar(598, 52, 72) + bar(598, 68, 46)), card(562, 122, 134, 66, dot(588, 155, 13, 'arc') + bar(612, 144, 60) + bar(612, 160, 38))],
  workflows: [card(20, 86, 128, 62, dot(42, 108) + bar(56, 105, 60) + bar(38, 126, 80)), way('M148 116C196 116 176 40 224 40'), card(224, 10, 116, 54, dot(244, 30) + bar(258, 27, 54) + bar(240, 44, 70)), way('M340 30C372 2 500 -4 540 54'), card(540, 40, 140, 62, dot(562, 62) + bar(576, 59, 74) + bar(558, 80, 90)), way('M610 102C614 130 612 134 610 152'), card(552, 152, 118, 56, `<path d="M572 180l7 7 13-14" class="ink" pathLength="1"/>` + bar(602, 177, 46))],
  usage: [card(20, 70, 170, 122, [30, 52, 40, 66, 48, 74].map((h, i) => `<rect x="${40 + i * 22}" y="${174 - h}" width="13" height="${h}" rx="4" class="${i === 5 ? 'full' : 'tone'}"/>`).join('')), card(534, 48, 166, 124, dot(586, 110, 32, 'arc') + bar(634, 96, 48) + bar(634, 114, 32))],
  library: [card(28, 40, 104, 128, `<rect x="42" y="54" width="76" height="56" rx="7" class="tone"/>` + bar(42, 126, 60) + bar(42, 142, 40)), card(146, 84, 84, 104, bar(160, 102, 50) + bar(160, 118, 56) + bar(160, 134, 36)), card(500, 70, 88, 112, `<path d="M516 150l18-26 14 16 10-12 16 22" class="ink" pathLength="1"/>` + dot(562, 96, 7)), card(602, 32, 96, 122, bar(618, 52, 62) + bar(618, 68, 48) + bar(618, 84, 56) + bar(618, 100, 30))],
  all: [card(24, 60, 150, 54, dot(48, 87, 9, 'arc') + bar(68, 76, 80) + bar(68, 92, 52)), card(44, 130, 150, 54, dot(68, 157, 9) + bar(88, 146, 80) + bar(88, 162, 44)), card(546, 76, 150, 54, dot(570, 103, 9) + bar(590, 92, 76) + bar(590, 108, 56))],
};
export function art(kind) {
  const n = el('div', { className: 'art1', ariaHidden: 'true' }); n.innerHTML = '<svg viewBox="0 0 720 240"></svg>'; const svg = n.firstChild;
  (PICTURES[kind] || PICTURES.all).forEach((part, i) => { const t = document.createElementNS('http://www.w3.org/2000/svg', 'g'); t.style.setProperty('--n', i); t.innerHTML = part; svg.append(t); }); return n;
}
/* every empty page gets its picture in the same place */
export const dress = (page, kind) => { const h = page.querySelector('.hello'); if (h && !h.querySelector('.art1')) h.prepend(art(kind)); };
