// PROJECT MEGACITY – Windows desktop shell (Electron).
// Live updates like the Android app and FUSSBALL MANAGER 2027: the game is one HTML file. New versions are
// fetched from the GitHub release "live" (manifest.json + index.html), checked with SHA-256 and stored in the
// user folder – no reinstall. The launcher checks on start (play is enabled after the check) and every 10 minutes:
// the game saves itself and reloads at the same spot. Only if the shell itself changes (shellApi > SHELL_API)
// the player is offered the new installer.
const { app, BrowserWindow, Menu, shell, ipcMain, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('force_high_performance_gpu');

const SHELL_API = 1;
const REPO = 'svenrueger2-ship-it/megacity';
const LIVE = process.env.MEGACITY_LIVE_URL || `https://github.com/${REPO}/releases/download/live/`;
// single update source: the GitHub release "live"
const MIRRORS = [LIVE];
const HEALTH_MS = Number(process.env.MEGACITY_HEALTH_MS) || 45000; // a new version must report "ready" in time, otherwise the previous one is restored
const SETUP_URL = LIVE + 'MEGACITY-Setup.exe';
const CHECK_MS = 10 * 60 * 1000;

let launcher = null, win = null, busy = null, quitting = false, returnToLauncher = true;
let live = { state: 'checking' };
const FILES = ['index.html', 'launcher.html'];
const contentRoot = () => path.join(app.getPath('userData'), 'content');
const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; return 0; };
function bundledVersion() { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'app', 'version.json'), 'utf8')).version; } catch { return '0.0.0'; } }
function active() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(contentRoot(), 'current.json'), 'utf8'));
    const dir = path.join(contentRoot(), cur.version);
    if (cmpVer(cur.version, bundledVersion()) > 0 && FILES.every((f) => fs.existsSync(path.join(dir, f)))) return { version: cur.version, dir };
  } catch { /* nothing downloaded yet */ }
  return { version: bundledVersion(), dir: path.join(__dirname, 'app') };
}
const isPortable = () => !!process.env.PORTABLE_EXECUTABLE_DIR;
const broadcast = (ch, d) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(ch, d); };
const setLive = (d) => { live = d; broadcast('megacity:live-status', d); };

async function fetchBuf(url, onBytes) {
  try { return await fetchOnce(url, onBytes); } catch { await new Promise((r) => setTimeout(r, 1500)); return fetchOnce(url, onBytes); }
}
async function fetchOnce(url, onBytes) {
  const res = await net.fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(Buffer.from(value)); n += value.length; onBytes?.(n); }
  return Buffer.concat(parts);
}

/** checks the live release; installs a newer game + launcher. result: latest | installed | needs-app | error */
function liveCheck() {
  if (busy) return busy;
  busy = (async () => {
    const cur = active();
    setLive({ state: 'checking', version: cur.version });
    try {
      let man = null, base = LIVE;
      for (const m of MIRRORS) { try { man = JSON.parse((await fetchBuf(m + 'manifest.json')).toString('utf8')); base = m; break; } catch { /* next mirror */ } }
      if (!man) throw new Error('offline');
      if ((man.shellApi || 1) > SHELL_API) return setLive({ state: 'needs-app', version: man.version }), live;
      if (cmpVer(man.version, cur.version) <= 0 || readText(badFile()) === man.version) return setLive({ state: 'latest', version: cur.version }), live;
      const files = FILES.filter((f) => man.files[f]);
      const total = files.reduce((s, f) => s + (man.files[f].size || 0), 0) || 1;
      const tmp = path.join(contentRoot(), `${man.version}.part`), dst = path.join(contentRoot(), man.version);
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
      let done = 0;
      for (const f of FILES) {
        const meta = man.files[f];
        if (!meta) { fs.copyFileSync(path.join(cur.dir, f), path.join(tmp, f)); continue; } // older manifests without launcher
        const buf = await fetchBuf(base + f, (n) => setLive({ state: 'downloading', version: man.version, percent: Math.min(99, Math.round(((done + n) / total) * 100)) }));
        if (crypto.createHash('sha256').update(buf).digest('hex') !== meta.sha256) throw new Error(`Prüfsumme von ${f} stimmt nicht`);
        fs.writeFileSync(path.join(tmp, f), buf); done += buf.length;
      }
      fs.rmSync(dst, { recursive: true, force: true }); fs.renameSync(tmp, dst);
      fs.writeFileSync(path.join(contentRoot(), 'current.json'), JSON.stringify({ version: man.version, previous: cur.version, installedAt: Date.now() }));
      if (man.health) fs.writeFileSync(pendingFile(), man.version);
      // keep the active and the previous version (rollback), remove older ones
      const keep = new Set([man.version, cur.version, 'current.json', 'pending.txt', 'bad.txt']);
      for (const d of fs.readdirSync(contentRoot())) if (!keep.has(d)) fs.rmSync(path.join(contentRoot(), d), { recursive: true, force: true });
      setLive({ state: 'installed', version: man.version, title: man.title || '' });
      if (win && !win.isDestroyed()) win.webContents.send('megacity:live', { state: 'installed', version: man.version, title: man.title || '' });
    } catch (e) { setLive({ state: 'error', version: cur.version, message: String(e?.message || e).slice(0, 160) }); }
    return live;
  })().finally(() => { busy = null; });
  return busy;
}

const pendingFile = () => path.join(contentRoot(), 'pending.txt');
const badFile = () => path.join(contentRoot(), 'bad.txt');
function readText(f) { try { return fs.readFileSync(f, 'utf8').trim() || null; } catch { return null; } }
let healthTimer = null;
function armHealth() {
  clearTimeout(healthTimer);
  const pend = readText(pendingFile());
  if (pend && pend === active().version) healthTimer = setTimeout(rollback, HEALTH_MS);
}
/** the new version did not start: mark it broken and go back to the previous one */
function rollback() {
  const bad = readText(pendingFile()); if (!bad) return;
  fs.writeFileSync(badFile(), bad); fs.rmSync(pendingFile(), { force: true });
  let prev = null; try { prev = JSON.parse(fs.readFileSync(path.join(contentRoot(), 'current.json'), 'utf8')).previous; } catch { /* none */ }
  if (prev && fs.existsSync(path.join(contentRoot(), prev, 'index.html'))) fs.writeFileSync(path.join(contentRoot(), 'current.json'), JSON.stringify({ version: prev, installedAt: Date.now() }));
  else fs.rmSync(path.join(contentRoot(), 'current.json'), { force: true }); // back to the bundled version
  fs.rmSync(path.join(contentRoot(), bad), { recursive: true, force: true });
  setLive({ state: 'latest', version: active().version });
  dialog.showMessageBox({ type: 'warning', title: 'Update zurückgesetzt', message: `Update ${bad} ist nicht richtig gestartet.`, detail: `MEGACITY nutzt wieder Version ${active().version}. Deine Spielstände sind sicher.` });
  if (win && !win.isDestroyed()) loadGame('auto');
  if (launcher && !launcher.isDestroyed()) launcher.loadFile(path.join(active().dir, 'launcher.html'));
}

function offerNewApp() {
  const r = dialog.showMessageBoxSync(launcher || win || undefined, {
    type: 'info', buttons: ['Herunterladen', 'Später'], defaultId: 0, cancelId: 1, title: 'Neue App-Version',
    message: 'Für die neuesten Inhalte wird eine neue Version der MEGACITY-App benötigt.', detail: 'Deine Spielstände bleiben erhalten.',
  });
  if (r === 0) shell.openExternal(SETUP_URL);
}

const webPreferences = { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.cjs') };

function createLauncher() {
  launcher = new BrowserWindow({
    width: 1180, height: 720, minWidth: 1000, minHeight: 640, frame: false, resizable: true, maximizable: false, show: false,
    backgroundColor: '#0b1220', title: 'MEGACITY – Launcher', icon: path.join(__dirname, 'icon.png'), webPreferences,
  });
  launcher.loadFile(path.join(active().dir, 'launcher.html'));
  launcher.once('ready-to-show', () => launcher.show());
  launcher.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  launcher.on('closed', () => { launcher = null; if (!win && !quitting) app.quit(); });
}

function createGame({ fullscreen, slot } = {}) {
  if (win && !win.isDestroyed()) { win.focus(); return; }
  win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1024, minHeight: 600, show: false, backgroundColor: '#0b1220', autoHideMenuBar: true,
    fullscreen: !!fullscreen, title: 'PROJECT MEGACITY', icon: path.join(__dirname, 'icon.png'), webPreferences,
  });
  loadGame(slot);
  win.once('ready-to-show', () => { if (!fullscreen) win.maximize(); win.show(); if (launcher) launcher.hide(); });
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'F12') win.webContents.toggleDevTools();
  });
  // closing with X / Alt+F4 / app quit: let the game save first (max 4 s; old game pages never answer)
  let closeOk = false;
  win.on('close', (e) => {
    if (closeOk || !win || win.webContents.isLoading()) return;
    e.preventDefault();
    const w = win, done = () => { if (closeOk) return; closeOk = true; ipcMain.removeListener('megacity:closed-ok', onOk); if (!w.isDestroyed()) w.close(); };
    const onOk = (ev) => { if (BrowserWindow.fromWebContents(ev.sender) === w) done(); };
    ipcMain.on('megacity:closed-ok', onOk);
    setTimeout(done, 4000);
    w.webContents.send('megacity:before-close');
  });
  win.on('closed', () => {
    win = null;
    if (quitting) return;
    if (returnToLauncher && launcher) { launcher.loadFile(path.join(active().dir, 'launcher.html')); launcher.show(); launcher.focus(); }
    else app.quit();
  });
}
function loadGame(slot) { armHealth(); win.loadFile(path.join(active().dir, 'index.html'), slot ? { hash: `continue=${encodeURIComponent(slot)}` } : undefined); }

// ------------------------------------------------------------------ launcher bridge
ipcMain.on('megacity:launch', async (_e, o) => { if (busy) await busy; createGame(o || {}); });
ipcMain.handle('megacity:live-status', () => live);
ipcMain.on('megacity:live-check', () => liveCheck().then((r) => { if (r.state === 'needs-app') offerNewApp(); }));
ipcMain.handle('megacity:info', () => ({ version: active().version, appVersion: app.getVersion(), portable: isPortable() }));
ipcMain.on('megacity:reload-launcher', () => { setTimeout(() => launcher?.loadFile(path.join(active().dir, 'launcher.html')), 1200); });
ipcMain.on('megacity:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on('megacity:open', (_e, u) => { if (/^https:\/\//.test(String(u))) shell.openExternal(String(u)); });
// ------------------------------------------------------------------ game bridge
ipcMain.on('megacity:reload', (_e, slot) => { if (win) loadGame(slot); });
ipcMain.on('megacity:quit', (e) => { if (win && BrowserWindow.fromWebContents(e.sender) === win) { returnToLauncher = true; win.close(); } else { quitting = true; app.quit(); } });
ipcMain.on('megacity:check', async () => {
  const r = await liveCheck();
  if (r.state === 'needs-app') offerNewApp();
  else if (r.state !== 'installed' && win) win.webContents.send('megacity:toast', r.state === 'latest' ? `MEGACITY ist aktuell (Version ${r.version})` : 'Update-Server nicht erreichbar');
});
ipcMain.on('megacity:ready', () => { clearTimeout(healthTimer); fs.rmSync(pendingFile(), { force: true }); });
ipcMain.on('megacity:version', (e) => { e.returnValue = active().version; });
ipcMain.on('megacity:fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
ipcMain.on('megacity:save-image', (e, b64) => {
  try {
    const dir = path.join(app.getPath('pictures'), 'MEGACITY'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `megacity-${Date.now()}.png`), Buffer.from(String(b64), 'base64'));
    e.returnValue = true;
  } catch { e.returnValue = false; }
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = win || launcher; if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createLauncher();
    // forced check before playing; after 9 s the play button unlocks anyway
    setTimeout(() => { if (live.state === 'checking') setLive({ state: 'error', version: active().version }); }, 9000);
    setTimeout(() => liveCheck().then((r) => { if (r.state === 'needs-app') offerNewApp(); }), 500);
    setInterval(() => liveCheck(), CHECK_MS);
  });
}
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());

// ------------------------------------------------------------------ automated smoke test (dev only)
if (process.env.MEGACITY_SHOT_DIR) {
  const dir = process.env.MEGACITY_SHOT_DIR;
  const log = (m) => fs.appendFileSync(path.join(dir, 'test.txt'), m + '\n');
  const shot = async (w, f) => fs.writeFileSync(path.join(dir, f), (await w.capturePage()).toPNG());
  app.whenReady().then(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      await wait(7000); if (launcher) await shot(launcher, 'launcher.png');
      log(JSON.stringify({ live, active: active() }));
      createGame({});
      win.webContents.on('console-message', (_e, lvl, msg) => { if (lvl >= 2) log('console: ' + msg.slice(0, 200)); });
      await wait(20000);
      const js = "(()=>{const g=window.__mc&&window.__mc.game;const gl=g&&g.sc.renderer.getContext();return JSON.stringify({gl:!!gl,r:gl&&gl.getParameter(gl.RENDERER),t:g&&g.time,menu:g&&g.menuMode})})()";
      log('gl ' + await Promise.race([win.webContents.executeJavaScript(js), wait(10000).then(() => 'timeout')]));
      await shot(win, 'game.png');
    } catch (e) { log('ERR ' + e); }
    quitting = true; app.quit();
  });
}
