// Small, safe APIs for the launcher and the game page – no Node access in the pages themselves.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('MegacityDesktop', {
  platform: 'windows',
  reloadGame: (slot) => ipcRenderer.send('megacity:reload', slot || ''),
  quit: () => ipcRenderer.send('megacity:quit'),
  ready: () => ipcRenderer.send('megacity:ready'),
  checkUpdate: () => ipcRenderer.send('megacity:check'),
  appVersion: () => ipcRenderer.sendSync('megacity:version'),
  saveImage: (b64) => ipcRenderer.sendSync('megacity:save-image', b64),
  toggleFullscreen: () => ipcRenderer.send('megacity:fullscreen'),
  onLive: (cb) => ipcRenderer.on('megacity:live', (_e, d) => cb(d)),
  onToast: (cb) => ipcRenderer.on('megacity:toast', (_e, t) => cb(t)),
  onBeforeClose: (cb) => ipcRenderer.on('megacity:before-close', () => Promise.resolve().then(cb).catch(() => {}).then(() => ipcRenderer.send('megacity:closed-ok'))),
});
contextBridge.exposeInMainWorld('MegacityLauncher', {
  launch: (o) => ipcRenderer.send('megacity:launch', o),
  minimize: () => ipcRenderer.send('megacity:minimize'),
  close: () => ipcRenderer.send('megacity:quit'),
  quit: () => ipcRenderer.send('megacity:quit'),
  liveStatus: () => ipcRenderer.invoke('megacity:live-status'),
  liveCheck: () => ipcRenderer.send('megacity:live-check'),
  onLiveStatus: (cb) => ipcRenderer.on('megacity:live-status', (_e, d) => cb(d)),
  openUrl: (u) => ipcRenderer.send('megacity:open', u),
  info: () => ipcRenderer.invoke('megacity:info'),
  reloadLauncher: () => ipcRenderer.send('megacity:reload-launcher'),
});
