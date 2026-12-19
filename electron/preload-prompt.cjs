const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('promptApi', {
  saveUrl: (nextUrl) => ipcRenderer.invoke('prompt-save-url', nextUrl),
});
