// The only bridge between the renderer and the operating system. The renderer
// gets file dialogs and file bytes, never Node or the filesystem directly.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('boothlab', {
  appInfo: () => ipcRenderer.invoke('app:info'),
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  readTemplate: (file) => ipcRenderer.invoke('templates:read', file),
  openTemplateFile: () => ipcRenderer.invoke('template:open'),
  openImage: () => ipcRenderer.invoke('image:open'),
  getAsset: (relative) => ipcRenderer.invoke('assets:get', relative),
  testImages: () => ipcRenderer.invoke('test:images'),
  saveJson: (payload) => ipcRenderer.invoke('file:save-json', payload),
  savePng: (payload) => ipcRenderer.invoke('file:save-png', payload),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  captureSources: () => ipcRenderer.invoke('capture:sources'),
  captureStart: (options) => ipcRenderer.invoke('capture:start', options),
  captureShoot: () => ipcRenderer.invoke('capture:shoot'),
  capturePreview: () => ipcRenderer.invoke('capture:preview'),
  captureWebcamFrame: (payload) => ipcRenderer.invoke('capture:webcam-frame', payload),
  captureStop: () => ipcRenderer.invoke('capture:stop'),
  captureStatus: () => ipcRenderer.invoke('capture:status'),
  onMenu: (handler) => ipcRenderer.on('menu', (_event, action) => handler(action))
});
