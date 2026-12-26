/* The only thing the page can do with this app: send it a message. The app checks who sends it, and what. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('botmatesShell', { send: m => ipcRenderer.send('botmates', JSON.parse(JSON.stringify(m))) });
