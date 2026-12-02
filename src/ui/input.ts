// Pointer / touch / keyboard input → camera + tools.
// Mouse: left = tool (or pan with inspect), right = rotate/tilt, middle = pan, wheel = zoom.
// Touch: 1 finger = tool (or pan), 2 fingers = pan + pinch zoom + twist rotate, 3 fingers up/down = tilt.

import * as THREE from 'three';
import { Game } from '../game/game';

export function bindInput(g: Game, el: HTMLElement) {
  const pts = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; btn: number }>();
  let mode: '' | 'tool' | 'pan' | 'rotate' | 'gesture' = '';
  let moved = false;
  let gest = { d: 0, a: 0, mx: 0, my: 0 };
  const norm = (x: number, y: number) => { const r = el.getBoundingClientRect(); return { nx: ((x - r.left) / r.width) * 2 - 1, ny: -((y - r.top) / r.height) * 2 + 1 }; };
  const pick = (x: number, y: number) => { const n = norm(x, y); return g.pick(n.nx, n.ny); };
  const usesDrag = () => g.tool.kind !== 'inspect' && g.tool.kind !== 'svc' && g.tool.kind !== 'prop';
  const gestState = () => {
    const a = [...pts.values()];
    const dx = a[1].x - a[0].x, dy = a[1].y - a[0].y;
    return { d: Math.hypot(dx, dy), a: Math.atan2(dy, dx), mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 };
  };

  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    if (g.menuMode) return;
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), btn: e.button });
    moved = false;
    if (pts.size === 2) {
      if (mode === 'tool') g.up(null);
      mode = 'gesture'; gest = gestState(); return;
    }
    if (pts.size > 2) { mode = 'gesture'; return; }
    if (e.pointerType === 'mouse') {
      if (e.button === 2) mode = 'rotate';
      else if (e.button === 1) mode = 'pan';
      else if (usesDrag()) { mode = 'tool'; g.down(pick(e.clientX, e.clientY)); }
      else mode = 'pan';
    } else {
      if (usesDrag()) { mode = 'tool'; g.down(pick(e.clientX, e.clientY)); } else mode = 'pan';
    }
  });
  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse' && !g.menuMode) g.move(pick(e.clientX, e.clientY), false); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 8) moved = true;
    if (mode === 'gesture') {
      if (pts.size === 2) {
        const s = gestState();
        if (gest.d > 0) g.cam.zoom(gest.d / Math.max(10, s.d));
        let da = s.a - gest.a; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
        g.cam.rotate(-da);
        g.cam.pan(s.mx - gest.mx, s.my - gest.my);
        gest = s;
      } else if (pts.size >= 3) g.cam.tilt(dy / pts.size * 0.006);
      return;
    }
    if (mode === 'pan') g.cam.pan(dx, dy);
    else if (mode === 'rotate') { g.cam.rotate(-dx * 0.006); g.cam.tilt(dy * 0.004); }
    else if (mode === 'tool') g.move(pick(e.clientX, e.clientY), true);
  });
  const end = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    if (mode === 'gesture') { if (pts.size === 0) mode = ''; else if (pts.size === 2) gest = gestState(); return; }
    const quick = performance.now() - p.t < 450;
    if (mode === 'tool') g.up(pick(e.clientX, e.clientY));
    if (!moved && quick && (mode === 'pan' || mode === 'tool') && p.btn === 0) g.tap(pick(e.clientX, e.clientY));
    mode = '';
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); if (mode === 'tool') g.up(null); mode = ''; });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (g.menuMode) return;
    const p = pick(e.clientX, e.clientY);
    g.cam.zoom(Math.pow(1.0015, e.deltaY), p ? new THREE.Vector3(p.x, p.y, p.z) : undefined);
  }, { passive: false });
  el.addEventListener('pointerleave', () => { if (!pts.size) g.hover(null); });

  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    g.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  });
  window.addEventListener('keyup', (e) => { g.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); });
  window.addEventListener('blur', () => g.keys.clear());
}
