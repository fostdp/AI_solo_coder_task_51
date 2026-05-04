const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    recordUpdated: () => ipcRenderer.send('record-updated')
});
