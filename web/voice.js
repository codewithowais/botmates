/* Speaking instead of typing, and answers read aloud. In the Mac app the Mac itself listens; in a browser the browser does. */
import { icon } from '/icons.js';
import { pref } from '/prefs.js';
const app = /BotMatesVoice/.test(navigator.userAgent), /* the app for Windows and Linux has no speech service of its own */
  Web = !window.botmatesShell && (globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);
export const LANGS = [['', 'Like this computer'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['ur-PK', 'Urdu'], ['hi-IN', 'Hindi'], ['ar-SA', 'Arabic'], ['de-DE', 'German'], ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['tr-TR', 'Turkish'], ['zh-CN', 'Chinese'], ['ja-JP', 'Japanese']];
export const canListen = app || !!Web, where = app ? 'The Mac listens. If it has no model for a language on this computer, macOS sends the sound to Apple.' : 'Your browser listens. Some browsers, such as Chrome, send the sound to their maker.';
let now = null, spoken = false;
export const wasSpoken = () => { const s = spoken; spoken = false; return s; };
export function stopListening() { const n = now; now = null; if (!n) return; n.button.classList.remove('hearing'); n.button.setAttribute('aria-pressed', 'false'); if (app) window.webkit.messageHandlers.botmates.postMessage({ listen: '' }); else n.web?.stop(); }
/* a microphone button that writes into a text field */
export function mic({ el, toast }, area) {
  const button = el('button', { type: 'button', className: 'icon mic', title: 'Speak', ariaLabel: 'Speak', hidden: !canListen }, icon('mic')); button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    if (now) { const same = now.button === button; stopListening(); if (same) return; } quiet();
    const start = area.selectionStart, before = area.value.slice(0, start), after = area.value.slice(area.selectionEnd), gap = before && !/\s$/.test(before) ? ' ' : '', me = now = { button }, lang = pref('lang') || navigator.language;
    const write = text => { if (now !== me && !me.last) return; area.value = before + gap + text + after; const at = before.length + gap.length + text.length; area.setSelectionRange(at, at); area.dispatchEvent(new Event('input')); spoken = true; };
    const fail = why => { stopListening(); toast(why); }; button.classList.add('hearing'); button.setAttribute('aria-pressed', 'true'); area.focus();
    if (app) { window.botmatesHeard = r => { if (now !== me) return; if (r.error) return fail(r.error); write(r.text); if (r.final) stopListening(); }; return window.webkit.messageHandlers.botmates.postMessage({ listen: lang }); }
    const w = me.web = new Web(); w.lang = lang; w.continuous = true; w.interimResults = true; w.onresult = e => { me.last = now !== me; write([...e.results].map(r => r[0].transcript).join('').trim()); }; w.onend = () => { if (now === me) stopListening(); };
    w.onerror = e => { if (now !== me || e.error === 'aborted') return; fail({ 'not-allowed': 'The microphone is not allowed for this page. Allow it in your browser.', 'no-speech': 'Nothing was heard. Try again.', 'language-not-supported': 'This browser cannot listen in that language.', network: 'The browser could not reach its speech service.' }[e.error] || 'Listening did not work.'); }; w.start();
  };
  return button;
}
/* ---- reading aloud ---- */
export const voices = () => globalThis.speechSynthesis?.getVoices() || [];
export const quiet = () => { globalThis.speechSynthesis?.cancel(); document.querySelector('.reading')?.classList.remove('reading'); };
const plain = t => t.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/^\s*\|?[-:| ]+\|\s*$/gm, ' ').replace(/[*_`#>|~]/g, ' ').replace(/[ \t]+/g, ' ').trim();
export function read(text, button, toast = () => {}) {
  const s = globalThis.speechSynthesis; if (!s) return toast('This browser cannot read aloud.'); const was = button?.classList.contains('reading'); quiet(); if (was) return; const t = plain(text); if (!t) return;
  const arabic = /[\u0600-\u06ff]/.test(t), all = voices(), own = all.find(v => v.voiceURI === pref('voice')), v = arabic ? all.find(v => /^ur/i.test(v.lang)) : own; if (arabic && !v) return toast('This computer has no Urdu voice. You can add voices in System Settings, under Accessibility and Spoken Content.');
  /* short pieces, because some browsers stop in the middle of long ones */
  const parts = t.match(/[^.!?\u06d4\n]{1,220}(?:[.!?\u06d4\n]+|\s|$)/g) || [t]; button?.classList.add('reading');
  parts.forEach((p, i) => { const u = new SpeechSynthesisUtterance(p.trim()); if (v) { u.voice = v; u.lang = v.lang; } u.rate = Number(pref('rate')) || 1; if (i === parts.length - 1) u.onend = () => button?.classList.remove('reading'); s.speak(u); });
}
