const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('native', {
  post: (url, headers, body) => ipcRenderer.invoke('http:post', { url, headers, body }),
  setTray: (enabled) => ipcRenderer.invoke('tray:set', enabled),
  setAutoStart: (enabled) => ipcRenderer.invoke('app:autostart', enabled),
  notify: (title, body) => ipcRenderer.invoke('app:notify', { title, body }),
});
