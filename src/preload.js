const { contextBridge, ipcRenderer, webUtils } = require('electron');
const api = {}; for (const n of ['init','config','hardware','pick','pickDir','expand','add','remove','cancel','convert','busy','overall','finished','play','reveal']) api[n] = (...a) => ipcRenderer.invoke(n, ...a);
api.pathOf = f => webUtils ? webUtils.getPathForFile(f) : '';
api.on = (c, f) => { if (['thumb', 'progress'].includes(c)) ipcRenderer.on(c, (_e, d) => f(d)); };
contextBridge.exposeInMainWorld('jvc', api);
