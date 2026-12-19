// Safe bridge between the UI and the main process
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (cfg) => ipcRenderer.invoke('config:save', cfg),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  fetchRss: (url) => ipcRenderer.invoke('rss:fetch', url),
  fetchNews: (sources) => ipcRenderer.invoke('news:fetch', sources),
  xStatus: () => ipcRenderer.invoke('x:status'),
  setXToken: (token) => ipcRenderer.invoke('x:setToken', token),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
