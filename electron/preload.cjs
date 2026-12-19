const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('foundryDesktop', {
  isElectron: true,
  platform: process.platform,
  openServerUrlDialog: () => ipcRenderer.invoke('open-server-url-dialog'),
});
