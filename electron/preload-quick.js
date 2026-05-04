const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quickAddAPI', {
    close: () => ipcRenderer.send('quick-add-close'),
    notifySuccess: () => ipcRenderer.send('quick-add-success')
});
