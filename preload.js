// Safe bridge between the UI and the main process
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (cfg) => ipcRenderer.invoke('config:save', cfg),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  fetchNews: (sources) => ipcRenderer.invoke('news:fetch', sources),
  toHindi: (texts) => ipcRenderer.invoke('news:toHindi', texts),
  xStatus: () => ipcRenderer.invoke('x:status'),
  setXToken: (token) => ipcRenderer.invoke('x:setToken', token),
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  setAiKey: (provider, key) => ipcRenderer.invoke('ai:setKey', provider, key),
  aiModels: (provider) => ipcRenderer.invoke('ai:models', provider),
  aiAsk: (request) => ipcRenderer.invoke('ai:ask', request),
  aiImpact: (item) => ipcRenderer.invoke('ai:impact', item),
  aiStop: (id) => ipcRenderer.invoke('ai:stop', id),
  onAiText: (cb) => { // returns a function that stops listening
    const fn = (_e, msg) => cb(msg);
    ipcRenderer.on('ai:text', fn);
    return () => ipcRenderer.removeListener('ai:text', fn);
  },
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
