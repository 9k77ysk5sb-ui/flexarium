const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('flexarium', {
  config: () => ipcRenderer.invoke('config'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: s => ipcRenderer.invoke('settings:set', s),
  open: what => ipcRenderer.invoke('open', what),
  win: action => ipcRenderer.send('win', action),
  getAccount: () => ipcRenderer.invoke('account:get'),
  login: () => ipcRenderer.invoke('account:login'),
  logout: () => ipcRenderer.invoke('account:logout'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  applyUpdate: () => ipcRenderer.invoke('update:apply'),
  launcherReady: () => ipcRenderer.invoke('update:launcherReady'),
  onLauncherReady: cb => ipcRenderer.on('launcher-ready', (e, d) => cb(d)),
  openLauncherUpdate: () => ipcRenderer.invoke('update:openLauncher'),
  flexGet: () => ipcRenderer.invoke('flex:get'),
  flexRefresh: () => ipcRenderer.invoke('flex:refresh'),
  flexLogin: (mail, pw) => ipcRenderer.invoke('flex:login', mail, pw),
  flexLogout: () => ipcRenderer.invoke('flex:logout'),
  play: () => ipcRenderer.invoke('play'),
  onProgress: cb => ipcRenderer.on('progress', (e, d) => cb(d)),
  onGame: cb => ipcRenderer.on('game', (e, d) => cb(d))
})
