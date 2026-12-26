/* The chosen theme is there before anything is drawn, so nothing flashes. */
try { const t = localStorage.getItem('botmates-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch { /* private window */ }
