/* Finished work goes into the project: sheets of paper fly from the task to its folder, and the folder is glad. */
import { calm } from '/motion.js';
import { handOver } from '/life.js';
import { celebrate } from '/people.js';

/* where a project lives on the page: its folder on the left, or the name of the open page when the left side is not there */
export const homeOf = id => [document.querySelector(`#railbody [data-k="p:${CSS.escape(id)}"] :is(.crewface,.ico)`), document.getElementById('pname'), document.getElementById('cseal')].find(n => { const r = n?.getBoundingClientRect(); return r?.width && r.bottom > 0 && r.top < innerHeight; });
export function delivered(from, projectId, files = 1) {
  if (calm()) return; const start = from?.isConnected && from.getBoundingClientRect().width ? from : null, to = homeOf(projectId); if (!to) return; if (!start || start === to) return celebrate(to);
  const n = Math.min(3, Math.max(1, files)); for (let i = 0; i < n; i++) setTimeout(handOver, i * 110, start, to); setTimeout(celebrate, 440 + (n - 1) * 110, to);
}
