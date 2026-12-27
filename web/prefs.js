/* What the owner chose for this window: colours, size, movement and habits. Kept in the browser, applied at once. */
import { see } from '/net.js';
import { themed } from '/shell.js';
export const saved = { get: k => { try { return localStorage.getItem('botmates-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('botmates-' + k, v); } catch { /* private window */ } } };
/* name: [on light, on dark]. All can be read as text on their background. */
export const ACCENTS = { Blue: ['#2f55d4', '#8ea8ff'], Violet: ['#6d3fd1', '#b9a1ff'], Pink: ['#b0256a', '#ff9ac6'], Red: ['#b3321f', '#ff9280'], Orange: ['#96480a', '#ffb375'], Green: ['#17734f', '#5ccb9c'], Teal: ['#0b6b7d', '#62cfe0'], Graphite: ['#454c56', '#c5cbd3'] };
export const FONTS = { '': ['BotMates', "Familjen,system-ui,sans-serif"], system: ['System', 'system-ui,sans-serif'], rounded: ['Rounded', 'ui-rounded,system-ui,sans-serif'], serif: ['Book', "ui-serif,Georgia,serif"] };
export const SIZES = { 0.9: 'Small', 1: 'Normal', 1.1: 'Large', 1.25: 'Very large' };
export const SCENES = { '': 'None', dawn: 'Dawn', sea: 'Sea', forest: 'Forest', night: 'Night', dots: 'Dots', own: 'Your picture' };
export const DEFAULTS = { theme: '', accent: 'Blue', bubbles: 'soft', size: '1', font: '', backdrop: '', motion: '', sound: 'off', send: 'enter', steps: 'on', start: '', lang: '', speak: 'off', voice: '', rate: '1', 'note-ask': 'on', 'note-done': 'on', 'note-stop': 'on', 'note-chat': 'on', 'note-remind': 'on', dock: 'on', island: 'on', 'dock-edge': 'right', 'dock-idle': 'off', 'dock-top': 'on' };
export const pref = k => saved.get(k) ?? DEFAULTS[k];
export function setPref(k, v) { saved.set(k, v); apply(); dispatchEvent(new CustomEvent('botmates-pref', { detail: k })); }
export function apply() {
  const root = document.documentElement, set = (k, v) => v ? root.style.setProperty(k, v) : root.style.removeProperty(k), data = (k, v) => { if (v) root.dataset[k] = v; else delete root.dataset[k]; };
  const theme = pref('theme'), a = ACCENTS[pref('accent')], plain = !a || pref('accent') === 'Blue', solid = pref('bubbles') === 'solid', ink = a || ACCENTS.Blue;
  data('theme', ['light', 'dark'].includes(theme) && theme); themed(theme); data('motion', pref('motion') === 'calm' && 'calm'); data('steps', pref('steps') === 'off' && 'off');
  for (const k of ['--link', '--busy']) set(k, plain ? '' : `light-dark(${a[0]},${a[1]})`);
  set('--mine', solid ? ink[0] : plain ? '' : `light-dark(color-mix(in srgb,${a[0]} 14%,#fff),color-mix(in srgb,${a[0]} 45%,#1d1f23))`); set('--mine-ink', solid ? '#fff' : '');
  set('--font', FONTS[pref('font')]?.[1] && pref('font') ? FONTS[pref('font')][1] : ''); const size = Number(pref('size')); set('--zoom', size && size !== 1 ? String(size) : '');
  const scene = Object.hasOwn(SCENES, pref('backdrop')) ? pref('backdrop') : ''; data('scene', scene); set('--own', scene === 'own' ? `url("${see(`/api/backdrop?at=${saved.get('backdrop-at') || 0}`)}")` : '');
}
apply(); addEventListener('storage', e => { if (e.key?.startsWith('botmates-')) apply(); });
