// Safe bridge between the UI and the main process
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (cfg) => ipcRenderer.invoke('config:save', cfg),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  fetchRss: (url) => ipcRenderer.invoke('rss:fetch', url),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
