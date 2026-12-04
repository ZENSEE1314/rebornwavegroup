const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('meiStudio', { openStage: (url) => ipcRenderer.invoke('open-stage', url) });
