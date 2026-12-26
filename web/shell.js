/* The desktop app around this page: the Mac app, or the one for Windows and Linux. In a browser there is none. */
const mac = window.webkit?.messageHandlers?.botmates, other = window.botmatesShell, has = w => new RegExp(w).test(navigator.userAgent);
export const inApp = !!(mac || other), onMac = /Mac/.test(navigator.platform), canDock = has('BotMatesDock'), canPick = !mac || has('BotMatesFiles'), hears = has('BotMatesVoice');
export const tell = m => { if (mac) mac.postMessage(m); else other?.send(m); };
/* the names people know on their own computer */
export const SHOW = onMac ? 'Show in Finder' : /Win/.test(navigator.platform) ? 'Show in Explorer' : 'Open its folder';
export const CMD = onMac ? '⌘' : 'Ctrl+';
if (!onMac) document.documentElement.classList.add('slim');
