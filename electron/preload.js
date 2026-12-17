const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('native', {
  post: (url, headers, body) => ipcRenderer.invoke('http:post', { url, headers, body }),
});
