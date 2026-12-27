/* The chosen theme is there before anything is drawn, so nothing flashes. */
try { const t = localStorage.getItem('botmates-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch { /* private window */ }
/* The friends greet you once, when BotMates is opened; not each time the page is loaded again. */
try { if (!sessionStorage.getItem('botmates-greeted') && localStorage.getItem('botmates-motion') !== 'calm' && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.documentElement.dataset.greet = window.webkit?.messageHandlers?.botmates || window.botmatesShell ? 'stay' : 'yes'; sessionStorage.setItem('botmates-greeted', '1'); } catch { /* private window */ }
