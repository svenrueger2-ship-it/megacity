// Bridge to the Android shell (live updates, screenshots). In the browser everything degrades gracefully.

interface AndroidBridge { reloadGame(slot: string): void; quit(): void; checkUpdate(): void; saveImage(b64: string): boolean; appVersion(): string }
interface Shim { platform?: string; onLive?: (cb: (e: { state: string; version: string; title: string }) => void) => void }
declare global { interface Window { MegacityAndroid?: AndroidBridge; megacity?: Shim } }

export const platform = {
  get android() { return !!window.MegacityAndroid; },
  appVersion(): string { try { return window.MegacityAndroid?.appVersion() || ''; } catch { return ''; } },
  checkUpdate() { try { window.MegacityAndroid?.checkUpdate(); } catch { /* ignore */ } },
  saveImage(dataUrl: string): boolean {
    if (!window.MegacityAndroid) return false;
    try { return window.MegacityAndroid.saveImage(dataUrl.split(',')[1]); } catch { return false; }
  },
  reload(slot: string) { if (window.MegacityAndroid) window.MegacityAndroid.reloadGame(slot); else { location.hash = slot ? '#continue=' + slot : ''; location.reload(); } },
  /** live update installed by the shell → callback */
  onLive(cb: (e: { state: string; version: string; title: string }) => void) {
    (window as unknown as { __megacityLive: typeof cb }).__megacityLive = cb;
  },
};
