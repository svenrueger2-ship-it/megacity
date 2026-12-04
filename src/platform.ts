// Bridge to the native shells (Android app, Windows desktop app): live updates, screenshots.
// In the plain browser everything degrades gracefully.

interface ShellBridge { ready?(): void; reloadGame(slot: string): void; quit(): void; checkUpdate(): void; saveImage(b64: string): boolean; appVersion(): string }
interface DesktopBridge extends ShellBridge { platform: string; toggleFullscreen(): void; onLive(cb: (e: LiveEvent) => void): void; onToast(cb: (t: string) => void): void; onBeforeClose?(cb: () => Promise<unknown> | void): void }
interface LiveEvent { state: string; version: string; title: string }
declare global { interface Window { MegacityAndroid?: ShellBridge; MegacityDesktop?: DesktopBridge } }

const bridge = (): ShellBridge | undefined => window.MegacityAndroid || window.MegacityDesktop;

export const platform = {
  get android() { return !!window.MegacityAndroid; },
  get desktop() { return !!window.MegacityDesktop; },
  /** running inside one of our apps (live updates available) */
  get app() { return !!bridge(); },
  get name() { return window.MegacityAndroid ? 'Android' : window.MegacityDesktop ? 'Windows' : 'Browser'; },
  /** tell the shell the game started fine (confirms a freshly installed live update, else it rolls back) */
  ready() { try { bridge()?.ready?.(); } catch { /* old shell */ } },
  appVersion(): string { try { return bridge()?.appVersion() || ''; } catch { return ''; } },
  checkUpdate() { try { bridge()?.checkUpdate(); } catch { /* ignore */ } },
  saveImage(dataUrl: string): boolean {
    const b = bridge(); if (!b) return false;
    try { return b.saveImage(dataUrl.split(',')[1]); } catch { return false; }
  },
  /** desktop: close the game window and return to the launcher */
  quitToLauncher() { window.MegacityDesktop?.quit(); },
  /** close the app (Android) or return to the launcher (Windows) */
  quit() { try { bridge()?.quit(); } catch { /* old shell */ } },
  reload(slot: string) { const b = bridge(); if (b) b.reloadGame(slot); else { location.hash = slot ? '#continue=' + slot : ''; location.reload(); } },
  /** live update installed by the shell → callback (Android calls window.__megacityLive, desktop uses IPC) */
  onLive(cb: (e: LiveEvent) => void) {
    (window as unknown as { __megacityLive: typeof cb }).__megacityLive = cb;
    window.MegacityDesktop?.onLive(cb);
  },
  onToast(cb: (t: string) => void) { window.MegacityDesktop?.onToast(cb); },
  /** desktop: the window is about to close – the returned promise is awaited (max 4 s) before it does */
  onBeforeClose(cb: () => Promise<unknown> | void) { try { window.MegacityDesktop?.onBeforeClose?.(cb); } catch { /* old shell */ } },
};
