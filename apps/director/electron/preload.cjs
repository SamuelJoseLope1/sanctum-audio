'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sanctumDesktop', {
  isElectron: true,
  auth: {
    getSession: () => ipcRenderer.invoke('auth:get-session'),
    listUsersCount: () => ipcRenderer.invoke('auth:list-users-count'),
    register: (payload) => ipcRenderer.invoke('auth:register', payload),
    login: (payload) => ipcRenderer.invoke('auth:login', payload),
    logout: () => ipcRenderer.invoke('auth:logout')
  },
  link: {
    getStatus: () => ipcRenderer.invoke('link:get-status'),
    updateDirector: (patch) => ipcRenderer.invoke('link:update-director', patch)
  },
  app: {
    getInfo: () => ipcRenderer.invoke('app:get-info'),
    toggleDevTools: () => ipcRenderer.invoke('app:toggle-devtools'),
    openLogsFolder: () => ipcRenderer.invoke('app:open-logs-folder'),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url)
  }
});