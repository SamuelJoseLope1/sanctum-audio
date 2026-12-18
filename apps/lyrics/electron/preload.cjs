const { contextBridge, ipcRenderer } = require('electron');

const VALID_SEND = new Set(['sanctum-remote-state']);
const VALID_INVOKE = new Set(['sanctum-remote-info', 'sanctum-get-displays']);
const VALID_ON = new Set(['sanctum-remote-cmd', 'sanctum-remote-clients']);

const listenerMap = new WeakMap();

contextBridge.exposeInMainWorld('electron', {
  ipcRenderer: {
    send(channel, ...args) {
      if (VALID_SEND.has(channel)) ipcRenderer.send(channel, ...args);
    },
    invoke(channel, ...args) {
      if (VALID_INVOKE.has(channel)) return ipcRenderer.invoke(channel, ...args);
      return Promise.reject(new Error('Invalid IPC channel'));
    },
    on(channel, fn) {
      if (!VALID_ON.has(channel) || typeof fn !== 'function') return;
      const wrapped = (_event, ...args) => fn(_event, ...args);
      listenerMap.set(fn, wrapped);
      ipcRenderer.on(channel, wrapped);
    },
    removeListener(channel, fn) {
      if (!VALID_ON.has(channel)) return;
      const wrapped = listenerMap.get(fn);
      if (wrapped) {
        ipcRenderer.removeListener(channel, wrapped);
        listenerMap.delete(fn);
      }
    }
  }
});