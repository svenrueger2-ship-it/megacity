// 3D models for theme park & zoo buildings (phase 4/5). Every model takes a theme (0–7) that changes
// colours and architectural details (Western fort, fantasy castle, sci-fi chrome, medieval stone,
// pirate wood, jungle huts, future glass). Animated parts are separate instanced "spinners".

import * as THREE from 'three';
import { Geo } from './geo';
import { CELL } from '../config';
import { THEMES } from '../park/defs';
import { SVC } from '../city/defs';

const S = CELL;
const WOOD = 0x9a6b3f, DWOOD = 0x6b4426, STONE = 0xb9ae9c, METAL = 0xcbd5e1, DARK = 0x374151, GLASS = 0x7cc3e8, PAVE = 0xd9cfbd, LIGHT = 0xfff3c4;

// ------------------------------------------------------------------ themed building blocks
function tower(g: Geo, x: number, z: number, r: number, h: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  switch (th) {
    case 1: g.box(x, 0, z, r * 2, h, r * 2, T.main, { top: T.second }); for (let k = 0; k < 4; k++) g.box(x, 0.8 + k * h / 4, z + r + 0.02, r * 2, 0.12, 0.05, T.second); g.box(x, h, z, r * 2.4, 0.3, r * 2.4, T.second); for (const dx of [-r, r]) for (const dz of [-r, r]) g.box(x + dx, h + 0.3, z + dz, 0.25, 0.9, 0.25, T.second); break;
    case 2: g.cyl(x, 0, z, r, h, T.main, 12, T.main); g.cyl(x, h, z, r * 1.25, 0.4, T.accent, 12); g.cone(x, h + 0.4, z, r * 1.25, h * 0.75, T.roof, 12); g.cyl(x, h * 1.75 + 0.4, z, 0.08, 1.4, 0xfacc15, 4); g.box(x, h * 1.75 + 1.3, z + 0.3, 0.02, 0.5, 0.6, T.accent); break;
    case 3: g.cyl(x, 0, z, r, h, T.main, 12, T.main, r * 0.75); g.cyl(x, h * 0.45, z, r * 1.15, 0.35, T.accent, 16, T.accent, r * 1.15, 1); g.cyl(x, h, z, r * 1.4, 0.3, DARK, 16, T.second); g.cyl(x, h + 0.3, z, 0.12, 2.4, METAL, 6); g.blob(x, h + 2.6, z, 0.4, 0.6, T.accent); break;
    case 4: g.box(x, 0, z, r * 2, h, r * 2, T.main, { top: T.second }); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; g.box(x + Math.cos(a) * r * 0.75, h, z + Math.sin(a) * r * 0.75, 0.6, 0.9, 0.6, T.main); } g.box(x, h * 0.6, z + r + 0.02, 0.4, 1.2, 0.06, DARK); g.box(x, h + 0.9, z, 0.08, 2.4, 0.08, DARK); g.box(x + 0.5, h + 2.6, z, 1, 0.6, 0.03, T.accent); break;
    case 5: g.box(x, 0, z, r * 2, h, r * 2, T.main, { top: DWOOD }); g.box(x, h, z, r * 2.3, 0.35, r * 2.3, DWOOD); g.box(x, h + 0.35, z, 0.18, 5, 0.18, DWOOD); g.box(x + 0.75, h + 4.3, z, 1.4, 0.9, 0.03, 0x111111); g.blob(x + 0.75, h + 4.55, z + 0.02, 0.18, 0.3, 0xf8fafc); g.box(x, h + 3.2, z, 2.4, 0.08, 0.08, DWOOD); break;
    case 6: for (const dx of [-r, r]) for (const dz of [-r, r]) g.cyl(x + dx * 0.8, 0, z + dz * 0.8, 0.18, h, 0x8b6a3e, 6); g.box(x, h * 0.35, z, r * 2, 0.2, r * 2, WOOD); g.pyramid(x, h, z, r * 2.4, r * 2.4, h * 0.55, 0xc7a35a); g.blob(x, h + h * 0.5, z, 0.6, 0.6, T.second); break;
    case 7: g.cyl(x, 0, z, r * 0.8, h, T.main, 16, T.main, r * 0.55); g.cyl(x, h * 0.3, z, r * 1.2, 0.25, T.second, 20, T.second, r * 1.2, 1); g.cyl(x, h * 0.7, z, r * 1.0, 0.25, T.accent, 20, T.accent, r, 1); g.cyl(x, h, z, r * 1.3, 0.6, GLASS, 20, T.main, r * 0.9, 0.6); break;
    default: g.cyl(x, 0, z, r, h, T.main, 12, T.main); g.cone(x, h, z, r * 1.25, h * 0.55, T.roof, 12); g.cyl(x, h * 1.55, z, 0.06, 1.2, DARK, 4); g.box(x + 0.35, h * 1.55 + 0.7, z, 0.7, 0.45, 0.03, T.accent);
  }
}
/** awning / roof over a stall or kiosk */
function roof(g: Geo, x: number, y: number, z: number, w: number, d: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  switch (th) {
    case 1: g.box(x, y, z, w + 0.6, 0.18, d + 0.6, T.second); g.box(x, y + 0.18, z + d / 2 + 0.2, w + 0.6, 1.1, 0.12, T.main); break;
    case 2: g.cone(x, y, z, Math.max(w, d) * 0.72, 2.6, T.roof, 10); g.cyl(x, y + 2.6, z, 0.05, 0.8, 0xfacc15, 4); break;
    case 3: g.cyl(x, y, z, Math.max(w, d) * 0.7, 0.35, T.main, 16, T.second, Math.max(w, d) * 0.5, 0); g.cyl(x, y + 0.1, z, Math.max(w, d) * 0.72, 0.12, T.accent, 16, T.accent, Math.max(w, d) * 0.72, 1); break;
    case 4: g.gable(x, y, z, w, d, 1.6, 0x8b3a2a, T.main); break;
    case 5: g.box(x, y, z, w + 0.4, 0.2, d + 0.4, DWOOD); g.quad([x - w / 2, y + 0.2, z - d / 2], [x + w / 2, y + 0.2, z - d / 2], [x, y + 2.2, z], [x, y + 2.2, z], 0xf1e6d0); g.cyl(x, y, z, 0.08, 2.4, DWOOD, 4); break;
    case 6: g.pyramid(x, y, z, w + 0.6, d + 0.6, 1.8, 0xc7a35a); break;
    case 7: g.box(x, y, z, w + 0.8, 0.14, d + 0.8, T.main); g.box(x, y + 0.14, z, w + 0.2, 0.06, d + 0.2, T.second, { glow: 1 }); break;
    default: { // striped awning
      const n = 6;
      for (let k = 0; k < n; k++) { const x0 = x - w / 2 - 0.3 + k * (w + 0.6) / n, x1 = x0 + (w + 0.6) / n; g.quad([x0, y, z + d / 2 + 0.6], [x1, y, z + d / 2 + 0.6], [x1, y + 1.1, z - d / 2], [x0, y + 1.1, z - d / 2], k % 2 ? T.second : 0xffffff); }
    }
  }
}
function flags(g: Geo, x: number, z: number, h: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  g.cyl(x, 0, z, 0.07, h, METAL, 5); g.box(x + 0.55, h - 1, z, 1.1, 0.7, 0.03, [T.accent, T.second, T.roof][Math.abs(Math.round(x)) % 3]);
}
function lamp(g: Geo, x: number, z: number, h = 3.2) { g.cyl(x, 0, z, 0.06, h, DARK, 5); g.blob(x, h, z, 0.22, 0.4, LIGHT); }
function lampsGlow(g: Geo, x: number, z: number, h = 3.2) { g.cyl(x, 0, z, 0.06, h, DARK, 5); g.box(x, h, z, 0.35, 0.35, 0.35, LIGHT, { glow: 1 }); }
function benchRow(g: Geo, x: number, z: number, n: number, dir = 0) { for (let k = 0; k < n; k++) { const xx = x + (dir ? 0 : k * 1.8), zz = z + (dir ? k * 1.8 : 0); g.box(xx, 0.4, zz, dir ? 0.45 : 1.4, 0.08, dir ? 1.4 : 0.45, WOOD); g.box(xx, 0, zz, dir ? 0.4 : 1.2, 0.4, dir ? 1.2 : 0.4, DARK); } }
function plaza(g: Geo, W: number, D: number, col = PAVE) { g.ground(0, 0.03, 0, W - 0.2, D - 0.2, col); }
function hedge(g: Geo, x: number, z: number, w: number, d: number) { g.box(x, 0, z, w, 0.8, d, 0x3f7d3a); }
function tree(g: Geo, x: number, z: number, s = 1, th = 0) {
  if (th === 6) { g.cyl(x, 0, z, 0.15 * s, 4 * s, 0x8b6a3e, 5); for (let k = 0; k < 5; k++) { const a = k * 1.26; g.quad([x, 4 * s, z], [x + Math.cos(a) * 2 * s, 3.2 * s, z + Math.sin(a) * 2 * s], [x + Math.cos(a + 0.4) * 2 * s, 3.4 * s, z + Math.sin(a + 0.4) * 2 * s], [x, 4 * s, z], 0x3f9a3a); g.quad([x, 4 * s, z], [x + Math.cos(a + 0.4) * 2 * s, 3.4 * s, z + Math.sin(a + 0.4) * 2 * s], [x + Math.cos(a) * 2 * s, 3.2 * s, z + Math.sin(a) * 2 * s], [x, 4 * s, z], 0x3f9a3a); } return; }
  g.cyl(x, 0, z, 0.15 * s, 1.6 * s, 0x6b4a2b, 5); g.blob(x, 1.2 * s, z, 1.3 * s, 2.4 * s, th === 4 ? 0x4f7a37 : 0x5fae45);
}

// ------------------------------------------------------------------ models
function gate(g: Geo, W: number, D: number, th: number, zoo: boolean) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D, zoo ? 0xcbbf9a : PAVE);
  const span = W * 0.62;
  tower(g, -span / 2, 0, 1.6, 7.5, th); tower(g, span / 2, 0, 1.6, 7.5, th);
  // arch & sign
  g.box(0, 6.2, 0, span, 1.4, 1.2, T.second, { top: T.main });
  g.box(0, 6.4, 0.62, span * 0.78, 0.9, 0.06, T.accent, { glow: 0.7 });
  if (zoo) { // giraffe silhouette & leaves
    g.box(span * 0.2, 7.6, 0, 1.6, 0.9, 0.4, 0xe2b55a); g.box(span * 0.2 + 0.7, 7.6, 0, 0.35, 2.8, 0.35, 0xe2b55a); g.box(span * 0.2 + 1, 10.2, 0, 0.9, 0.4, 0.35, 0xe2b55a);
    for (let k = 0; k < 7; k++) g.blob(-span / 2 + k * span / 6, 7.4, -0.2, 0.9, 1.2, k % 2 ? 0x3f9a3a : 0x5fae45);
  } else {
    for (let k = 0; k < 9; k++) g.blob(-span / 2 + 1 + k * (span - 2) / 8, 7.6, 0.4, 0.22, 0.4, [T.accent, T.second, 0xffffff][k % 3]);
  }
  // ticket booths + turnstiles
  for (const sx of [-1, 1]) { g.box(sx * (span / 2 + 3.2), 0, 2, 2.6, 2.8, 2.4, T.main, { top: T.second }); g.facadeQuad(sx * (span / 2 + 3.2), 2, 2.6, 2.4, 0, -0.8, 0.8, 1.1, 2.1, 0.02, GLASS, 0.5); roof(g, sx * (span / 2 + 3.2), 2.8, 2, 2.6, 2.4, th); }
  for (let k = -2; k <= 2; k++) { g.box(k * 1.6, 0, 0.5, 0.25, 1.1, 1.6, METAL); }
  for (const x of [-W / 2 + 1, W / 2 - 1]) flags(g, x, D / 2 - 1, 6, th);
  if (g.hi) { lampsGlow(g, -span / 2 + 3, D / 2 - 0.8); lampsGlow(g, span / 2 - 3, D / 2 - 0.8); hedge(g, -W / 2 + 1.2, -D / 2 + 1.2, 2, 1.2); hedge(g, W / 2 - 1.2, -D / 2 + 1.2, 2, 1.2); }
}
function stall(g: Geo, th: number, kind: string) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, S, S);
  const w = 4.2, d = 3;
  g.box(0, 0, -0.6, w, 2.6, d, th === 1 || th === 5 || th === 6 ? WOOD : th === 4 ? STONE : T.main, { top: T.second });
  g.box(0, 1.0, -0.6 + d / 2 + 0.25, w, 0.12, 0.5, 0xe5e7eb); // counter
  g.facadeQuad(0, -0.6, w, d, 0, -w / 2 + 0.3, w / 2 - 0.3, 1.15, 2.4, 0.02, 0x2a3442, 0.4);
  roof(g, 0, 2.6, -0.6, w, d, th);
  const sy = th === 2 ? 5.4 : 4.2;
  if (kind === 'foodstall') { g.cyl(0, sy - 0.6, -0.6, 0.9, 0.35, 0xd4a056, 12, 0xd4a056); g.cyl(0, sy - 0.25, -0.6, 0.95, 0.2, 0x7c2d12, 12); g.cyl(0, sy - 0.05, -0.6, 0.9, 0.35, 0xd4a056, 12, 0xe0b46a, 0.5); }
  else if (kind === 'drinkstall') { g.cyl(0, sy - 0.9, -0.6, 0.45, 1.3, 0xffffff, 10, 0xef4444, 0.6); g.cyl(0.25, sy + 0.4, -0.6, 0.05, 0.6, 0xef4444, 4); }
  else if (kind === 'icecream') { g.cyl(0, sy - 2.4, -0.6, 0.03, 1.2, 0xd4a056, 8, 0xd4a056, 0.5); g.blob(0, sy - 1.25, -0.6, 0.6, 0.8, 0xf9a8d4); }
  else if (kind === 'souvenir') { for (let k = 0; k < 5; k++) { g.cyl(-0.6 + k * 0.3, sy - 1.6, -0.6, 0.02, 1.4 + (k % 2) * 0.3, 0xd1d5db, 3); g.blob(-0.6 + k * 0.3, sy - 0.3 + (k % 2) * 0.3, -0.6, 0.35, 0.7, [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xa855f7][k]); } }
  else if (kind === 'toilets') { g.box(-0.8, 2.9, 0.92, 0.7, 0.7, 0.05, 0x2563eb); g.box(0.8, 2.9, 0.92, 0.7, 0.7, 0.05, 0xec4899); }
  if (g.hi) { g.box(-1.8, 0, 2.2, 0.9, 0.9, 0.9, 0x64748b); g.box(2, 0, 2.6, 1.6, 0.45, 0.5, WOOD); }
}
function carouselBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D);
  g.cyl(0, 0, 0, 5.4, 0.4, DARK, 24, T.main);
  g.cyl(0, 0.4, 0, 0.5, 4.6, T.accent, 10);
  // roof (static) + bulbs
  g.cyl(0, 4.6, 0, 5.8, 0.6, T.second, 24, T.second, 5.8, 0.3); g.cone(0, 5.2, 0, 5.9, 2.4, T.roof, 24); g.cyl(0, 7.6, 0, 0.1, 1, 0xfacc15, 4);
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; g.box(Math.cos(a) * 5.85, 4.7, Math.sin(a) * 5.85, 0.18, 0.18, 0.18, LIGHT, { glow: 1 }); }
  for (const [x, z] of [[-W / 2 + 1, D / 2 - 1], [W / 2 - 1, -D / 2 + 1]]) lamp(g, x, z);
  g.rail(-W / 2 + 0.5, D / 2 - 0.4, W / 2 - 0.5, D / 2 - 0.4, 0, 0.9, T.accent);
}
function cupsBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D, 0xe7e0d2); g.cyl(0, 0, 0, 6.2, 0.25, T.main, 28, T.second);
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.cyl(Math.cos(a) * 6.6, 0, Math.sin(a) * 6.6, 0.12, 4.2, T.accent, 5); }
  g.cyl(0, 4.2, 0, 7, 0.3, T.second, 24, T.second, 6.8, 0.25); if (th === 0 || th === 2) g.cone(0, 4.5, 0, 7.1, 1.6, T.roof, 24); else roof(g, 0, 4.5, 0, 9, 9, th);
}
function bumperBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D);
  g.box(0, 0, 0, W - 1.6, 0.25, D - 1.6, 0x4b5563, { top: 0x6b7280 });
  for (const [x0, z0, x1, z1] of [[-W / 2 + 0.8, -D / 2 + 0.8, W / 2 - 0.8, -D / 2 + 0.8], [-W / 2 + 0.8, D / 2 - 0.8, W / 2 - 0.8, D / 2 - 0.8], [-W / 2 + 0.8, -D / 2 + 0.8, -W / 2 + 0.8, D / 2 - 0.8], [W / 2 - 0.8, -D / 2 + 0.8, W / 2 - 0.8, D / 2 - 0.8]]) g.box((x0 + x1) / 2, 0.25, (z0 + z1) / 2, Math.max(0.4, x1 - x0), 0.6, Math.max(0.4, z1 - z0), T.accent);
  for (const x of [-W / 2 + 1, 0, W / 2 - 1]) for (const z of [-D / 2 + 1, D / 2 - 1]) g.box(x, 0, z, 0.3, 5, 0.3, METAL);
  g.box(0, 5, 0, W - 1, 0.35, D - 1, T.second, { top: T.main }); g.box(0, 4.6, 0, W - 2, 0.1, D - 2, 0x9ca3af);
  for (let k = 0; k < 10; k++) g.box(-W / 2 + 1.5 + k * (W - 3) / 9, 4.9, D / 2 - 0.5, 0.25, 0.2, 0.2, LIGHT, { glow: 1 });
  g.box(0, 5.35, D / 2 - 0.5, W * 0.5, 1.3, 0.2, T.accent, { glow: 0.5 });
}
function chairsBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D); g.cyl(0, 0, 0, 2.2, 0.5, DARK, 16, T.main);
  g.cyl(0, 0.5, 0, 0.7, 10.5, T.main, 12, T.main, 0.55); for (let k = 0; k < 5; k++) g.cyl(0, 1.5 + k * 2, 0, 0.75, 0.25, T.accent, 12, T.accent, 0.75, 0.5);
  g.rail(-W / 2 + 0.5, D / 2 - 0.4, W / 2 - 0.5, D / 2 - 0.4, 0, 0.9, T.second);
}
function ferrisBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D);
  for (const z of [-1.2, 1.2]) { g.quad([-6, 0, z], [-5.4, 0, z], [0.3, 10.3, z], [-0.3, 10.3, z], T.second); g.quad([5.4, 0, z], [6, 0, z], [0.3, 10.3, z], [-0.3, 10.3, z], T.second); g.quad([-5.4, 0, z], [-6, 0, z], [-0.3, 10.3, z], [0.3, 10.3, z], T.second); g.quad([6, 0, z], [5.4, 0, z], [-0.3, 10.3, z], [0.3, 10.3, z], T.second); }
  g.box(0, 0, 3, 5, 0.6, 2.4, T.main, { top: T.accent }); g.box(0, 0, -6, W - 2, 0.2, 1, T.accent);
  roof(g, 8.5, 2.6, 4, 3, 2.5, th); g.box(8.5, 0, 4, 3, 2.6, 2.5, T.main);
}
function pirateBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D, 0xd6c7a8);
  for (const z of [-2.2, 2.2]) for (const s of [-1, 1]) { const x0 = s * 6; g.quad([x0 - 0.3, 0, z], [x0 + 0.3, 0, z], [0.2, 11, z], [-0.2, 11, z], th === 5 ? DWOOD : T.second); g.quad([x0 + 0.3, 0, z], [x0 - 0.3, 0, z], [-0.2, 11, z], [0.2, 11, z], th === 5 ? DWOOD : T.second); }
  g.box(0, 10.8, 0, 0.6, 0.6, 5, METAL);
  g.box(0, 0, 4.4, 10, 0.4, 1.6, T.main, { top: WOOD });
}
function dropBase(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D);
  g.box(0, 0, 0, 2.6, 46, 2.6, T.main, { top: T.second });
  for (let k = 0; k < 15; k++) g.box(0, 2 + k * 3, 1.32, 2.4, 0.2, 0.05, T.second);
  for (let k = 0; k < 8; k++) g.box(0, 3 + k * 5.5, -1.33, 0.4, 0.4, 0.05, LIGHT, { glow: 1 });
  g.cyl(0, 46, 0, 2.2, 1.2, T.accent, 12, T.roof); g.cone(0, 47.2, 0, 1.6, 3, T.roof, 12); g.box(0, 50, 0, 0.3, 0.3, 0.3, 0xff2a2a, { glow: 1 });
  g.cyl(0, 0, 0, 4.2, 0.4, DARK, 16, T.second);
  g.rail(-W / 2 + 0.5, D / 2 - 0.4, W / 2 - 0.5, D / 2 - 0.4, 0, 1, T.accent);
}
function restaurant(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D);
  const bw = W - 6, bd = D * 0.5;
  g.box(0, 0, -D / 2 + bd / 2 + 0.6, bw, 4.4, bd, th === 1 || th === 5 || th === 6 ? WOOD : th === 4 ? STONE : T.main, { top: T.second });
  g.facadeQuad(0, -D / 2 + bd / 2 + 0.6, bw, bd, 0, -bw / 2 + 0.6, bw / 2 - 0.6, 0.6, 3.4, 0.02, GLASS, 0.6);
  if (th === 4) g.gable(0, 4.4, -D / 2 + bd / 2 + 0.6, bw, bd, 2.6, 0x8b3a2a, STONE); else if (th === 2) { g.pyramid(0, 4.4, -D / 2 + bd / 2 + 0.6, bw, bd, 3, T.roof); tower(g, bw / 2 - 1, -D / 2 + 1.5, 1, 6, th); } else roof(g, 0, 4.4, -D / 2 + bd / 2 + 0.6, bw, bd, th);
  g.box(0, 4.6, -D / 2 + bd + 0.65, bw * 0.6, 0.9, 0.08, T.accent, { glow: 0.6 });
  // terrace with umbrellas
  for (const [x, z] of [[-4, 3.5], [0, 4.5], [4, 3.5]]) { g.cyl(x, 0, z, 0.6, 0.75, 0xffffff, 8, 0xffffff); g.cyl(x, 0, z, 0.05, 2.6, DARK, 4); g.cyl(x, 2.4, z, 1.8, 0.01, T.second, 8, T.second, 0.05); for (const a of [0, 2.1, 4.2]) g.box(x + Math.cos(a) * 1, 0, z + Math.sin(a) * 1, 0.4, 0.45, 0.4, DWOOD); }
}
function stage(g: Geo, W: number, D: number, th: number) {
  const T = THEMES[th] || THEMES[0];
  plaza(g, W, D, 0x9ca3af);
  g.box(0, 0, -D / 2 + 3.2, W - 4, 1.2, 5, DARK, { top: WOOD });
  for (const x of [-W / 2 + 2.3, W / 2 - 2.3]) for (const z of [-D / 2 + 1, -D / 2 + 5.5]) g.box(x, 0, z, 0.3, 7.5, 0.3, METAL);
  g.box(0, 7.4, -D / 2 + 3.2, W - 4.2, 0.4, 4.8, METAL);
  for (let k = 0; k < 8; k++) g.box(-W / 2 + 3.5 + k * (W - 7) / 7, 7, -D / 2 + 5.4, 0.4, 0.4, 0.5, [T.accent, T.second, 0xffffff][k % 3], { glow: 1 });
  g.box(0, 1.2, -D / 2 + 1, W - 6, 5.8, 0.15, T.second); g.box(0, 3.5, -D / 2 + 1.1, W * 0.35, 1.6, 0.05, T.accent, { glow: 0.8 });
  for (const x of [-W / 2 + 2.3, W / 2 - 2.3]) g.box(x, 1.2, -D / 2 + 5.3, 1.4, 2.2, 1.1, 0x111827);
  benchRow(g, -W / 2 + 3.5, 2.6, 9); benchRow(g, -W / 2 + 3.5, 4.4, 9); benchRow(g, -W / 2 + 3.5, 6.2, 9);
  if (th) tower(g, W / 2 - 1.5, D / 2 - 1.5, 0.9, 4, th);
}
function zooHouse(g: Geo, W: number, D: number, kind: string) {
  plaza(g, W, D, 0xcbbf9a);
  if (kind === 'aquarium') {
    g.box(0, 0, -1, W - 4, 6, D - 6, 0x0e7490, { top: 0x155e75 });
    g.facadeQuad(0, -1, W - 4, D - 6, 0, -(W - 4) / 2 + 0.6, (W - 4) / 2 - 0.6, 0.6, 5.4, 0.02, 0x38bdf8, 0.9);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI; g.box(Math.cos(a) * (W / 2 - 3), 6 + Math.sin(a) * 3, -1, 1.4, 0.4, D - 6.4, 0x67e8f9, { glow: 0.3 }); }
    g.quad([2, 9.2, -1], [5, 6.4, -1], [6, 6.4, -1], [2.3, 10.6, -1], 0x64748b); g.quad([6, 6.4, -1], [5, 6.4, -1], [2, 9.2, -1], [2.3, 10.6, -1], 0x64748b); // shark fin
    g.box(0, 6.2, (D - 6) / 2 - 0.9, W * 0.45, 1, 0.1, 0x22d3ee, { glow: 0.9 });
    for (let k = 0; k < 3; k++) g.cyl(-W / 2 + 3 + k * 2, 0, D / 2 - 2, 0.6, 2.2 + k, 0x38bdf8, 10, 0x7dd3fc, 0.6, 0.4);
    return;
  }
  if (kind === 'reptile') {
    g.box(0, 0, -0.5, W - 3, 3.2, D - 4, 0x6b7d48, { top: 0x4d5d36 });
    g.cyl(0, 3.2, -0.5, (W - 3) / 2, 2.6, GLASS, 16, 0xb5e3f5, 1.2, 0.3);
    g.facadeQuad(0, -0.5, W - 3, D - 4, 0, -1.5, 1.5, 0, 2.6, 0.02, 0x1f2937, 0.4);
    for (let k = 0; k < 5; k++) g.box(-4 + k * 2, 0, (D - 4) / 2 + 0.4, 1.2, 0.2 + (k % 2) * 0.3, 0.3, 0x4d5d36);
    tree(g, -W / 2 + 1.5, D / 2 - 1.5, 0.8, 6); tree(g, W / 2 - 1.5, D / 2 - 1.5, 0.8, 6);
    return;
  }
  if (kind === 'vetclinic') {
    g.box(0, 0, -1, W - 4, 4, D - 5, 0xf8fafc, { top: 0xcbd5e1 });
    g.facadeQuad(0, -1, W - 4, D - 5, 0, -4, 4, 1, 3, 0.02, GLASS, 0.6);
    g.box(0, 4.2, (D - 5) / 2 - 1, 1.6, 0.5, 0.1, 0x16a34a); g.box(0, 3.65, (D - 5) / 2 - 1, 0.5, 1.6, 0.1, 0x16a34a);
    g.box(W / 2 - 2, 0, D / 2 - 2, 2.6, 1.8, 2, 0xffffff); g.box(W / 2 - 2, 0, D / 2 - 0.9, 2.2, 0.1, 0.1, 0xdc2626);
    return;
  }
  // petting zoo: fenced meadow, barn, goats
  g.ground(0, 0.05, 0.5, W - 2, D - 3, 0x8cc152);
  for (const [x0, z0, x1, z1] of [[-W / 2 + 1, -D / 2 + 2, W / 2 - 1, -D / 2 + 2], [-W / 2 + 1, D / 2 - 1, W / 2 - 1, D / 2 - 1], [-W / 2 + 1, -D / 2 + 2, -W / 2 + 1, D / 2 - 1], [W / 2 - 1, -D / 2 + 2, W / 2 - 1, D / 2 - 1]]) g.rail(x0, z0, x1, z1, 0, 1, WOOD);
  g.box(-W / 2 + 4, 0, -D / 2 + 4.5, 5, 3, 4, 0xb91c1c, { top: 0x7f1d1d }); g.gable(-W / 2 + 4, 3, -D / 2 + 4.5, 5, 4, 1.8, 0x7f1d1d, 0xb91c1c); g.box(-W / 2 + 4, 0, -D / 2 + 6.52, 1.6, 2.2, 0.05, 0xf8fafc);
  for (let k = 0; k < 5; k++) { const x = -2 + k * 2.2, z = 1 + (k % 2) * 2; g.box(x, 0.45, z, 0.9, 0.55, 0.45, 0xf1ede4); g.box(x + 0.5, 0.8, z, 0.35, 0.35, 0.3, 0xf1ede4); for (const dx of [-0.3, 0.3]) for (const dz of [-0.15, 0.15]) g.box(x + dx, 0, z + dz, 0.1, 0.45, 0.1, 0x6b5b4b); }
  g.box(W / 2 - 3, 0, -D / 2 + 3.5, 2, 0.5, 0.8, WOOD);
}
function minigolf(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xd9cfbd);
  const lanes = [[-W / 2 + 2.5, -3, 8, 1.6], [-W / 2 + 2.5, 0.5, 8, 1.6], [-W / 2 + 2.5, 4, 8, 1.6], [3, -3, 1.6, 7], [6.5, 1, 1.6, 9]];
  for (const [x, z, w, d] of lanes) { g.box(x + w / 2 - (w > d ? 0 : 0), 0, z, w + 0.3, 0.25, d + 0.3, 0x8d6e4f); g.box(x + w / 2 - 0, 0.25, z, w, 0.02, d, 0x22c55e); }
  g.box(-1, 0.25, 0.5, 1, 1.2, 1, 0xef4444); g.pyramid(-1, 1.45, 0.5, 1, 1, 0.6, 0x1f2937); // windmill house
  g.box(-W / 2 + 4, 0.25, -3, 1.4, 0.6, 1.4, 0x3b82f6); g.cyl(3.8, 0.25, -5.5, 0.6, 0.5, 0x38bdf8, 10, 0x38bdf8);
  g.box(W / 2 - 2, 0, -D / 2 + 1.5, 2.2, 2.4, 2, 0xf8fafc, { top: 0x22c55e }); g.box(W / 2 - 2, 2.4, -D / 2 + 1.5, 2.6, 0.2, 2.4, 0x22c55e);
  for (const [x, z] of [[-W / 2 + 1, D / 2 - 1], [W / 2 - 1, D / 2 - 1]]) lamp(g, x, z);
}
function playground(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xe9d8a6);
  // climbing castle with slide
  g.box(-3, 0, -3, 3, 0.3, 3, WOOD); for (const dx of [-1.4, 1.4]) for (const dz of [-1.4, 1.4]) g.box(-3 + dx, 0, -3 + dz, 0.25, 3.4, 0.25, WOOD);
  g.box(-3, 1.8, -3, 3, 0.15, 3, WOOD); g.pyramid(-3, 3.4, -3, 3.2, 3.2, 1.8, 0xef4444);
  g.quad([-1.5, 1.95, -3.6], [-1.5, 1.95, -2.4], [2.5, 0.2, -2.4], [2.5, 0.2, -3.6], 0xfacc15); g.quad([-1.5, 1.95, -2.4], [-1.5, 1.95, -3.6], [2.5, 0.2, -3.6], [2.5, 0.2, -2.4], 0xfacc15);
  // swings
  for (const x of [1, 5]) g.box(x, 0, 3, 0.15, 2.8, 0.15, 0x3b82f6); g.box(3, 2.8, 3, 4.2, 0.15, 0.15, 0x3b82f6);
  for (const x of [2.2, 3.8]) { g.box(x, 0.6, 3, 0.03, 2.2, 0.03, DARK); g.box(x, 0.55, 3, 0.6, 0.08, 0.35, 0xef4444); }
  g.cyl(-3, 0, 3, 1.4, 0.3, 0xe5d3a1, 12, 0xf5e7bd); // sandbox
  g.box(3.5, 0, -3, 0.2, 0.7, 2.6, 0x22c55e); g.box(3.5, 0.7, -3, 0.25, 0.1, 2.6, 0x22c55e);
  tree(g, -W / 2 + 1.2, D / 2 - 1.2, 0.8); tree(g, W / 2 - 1.2, -D / 2 + 1.2, 0.8);
}
function climbing(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x7a5f3c);
  const pts = [[-7, -7], [-1, -8], [6, -6], [7, 1], [2, 6], [-5, 6], [-8, 0], [0, -1]];
  for (const [x, z] of pts) { g.cyl(x, 0, z, 0.4, 13, 0x6b4a2b, 6); g.blob(x, 9, z, 2.6, 6, 0x3f7d3a); g.cyl(x, 5, z, 1.4, 0.25, WOOD, 8, WOOD); }
  for (let k = 0; k < pts.length; k++) { const [x0, z0] = pts[k], [x1, z1] = pts[(k + 1) % pts.length]; const n = 10; for (let i = 0; i <= n; i++) { const t = i / n, sag = Math.sin(t * Math.PI) * 0.8; g.box(x0 + (x1 - x0) * t, 5.1 - sag, z0 + (z1 - z0) * t, 0.5, 0.06, 0.5, 0xfacc15); } }
  g.box(W / 2 - 2.5, 0, D / 2 - 2, 3, 2.6, 2.4, WOOD, { top: 0x3f7d3a });
}
function gokart(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.2, D - 0.2, 0x7cb342);
  const rx = W / 2 - 3, rz = D / 2 - 3, n = 40;
  for (let k = 0; k < n; k++) {
    const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2;
    const P = (a: number, r: number) => [Math.cos(a) * rx * r, 0.06, Math.sin(a) * rz * r];
    g.quad(P(a0, 1.18), P(a1, 1.18), P(a1, 0.72), P(a0, 0.72), 0x4b5563);
    if (k % 2 === 0) { const p = P(a0, 1.24); g.cyl(p[0], 0, p[2], 0.35, 0.5, k % 4 ? 0x111827 : 0xef4444, 8); }
  }
  g.box(0, 0, 0, W * 0.3, 2.6, 2.4, 0xf8fafc, { top: 0xdc2626 }); g.box(0, 2.6, 0, W * 0.32, 0.2, 3, 0xdc2626);
  for (let k = 0; k < 8; k++) g.box(rx * 0.95, 0.07, -2 + k * 0.5, 0.5, 0.01, 0.25, k % 2 ? 0xffffff : 0x111111);
}

/** dispatch: returns true when the id is a park model */
export function parkModel(g: Geo, id: string, v: number): boolean {
  const s = SVC[id]; if (!s?.pk) return false;
  const W = s.w * S, D = s.d * S, th = v % 8;
  switch (id) {
    case 'parkgate': gate(g, W, D, th, false); return true;
    case 'zoogate': gate(g, W, D, th || 6, true); return true;
    case 'carousel': carouselBase(g, W, D, th); return true;
    case 'teacups': cupsBase(g, W, D, th); return true;
    case 'bumper': bumperBase(g, W, D, th); return true;
    case 'chairswing': chairsBase(g, W, D, th); return true;
    case 'ferris': ferrisBase(g, W, D, th); return true;
    case 'pirate': pirateBase(g, W, D, th); return true;
    case 'droptower': dropBase(g, W, D, th); return true;
    case 'foodstall': case 'drinkstall': case 'icecream': case 'souvenir': case 'toilets': stall(g, th, id); return true;
    case 'restaurant': restaurant(g, W, D, th); return true;
    case 'stage': stage(g, W, D, th); return true;
    case 'vetclinic': case 'petting': case 'reptile': case 'aquarium': zooHouse(g, W, D, id); return true;
    case 'minigolf': minigolf(g, W, D); return true;
    case 'playground': playground(g, W, D); return true;
    case 'climbing': climbing(g, W, D); return true;
    case 'gokart': gokart(g, W, D); return true;
  }
  return false;
}

/** animated parts of park buildings (local coordinates) */
export type ParkSpinKind = 'carousel' | 'wheel' | 'cups' | 'bumper' | 'chairs' | 'ship' | 'drop' | 'karts';
export function parkSpinners(id: string): { kind: ParkSpinKind; x: number; y: number; z: number }[] {
  switch (id) {
    case 'carousel': return [{ kind: 'carousel', x: 0, y: 0.4, z: 0 }];
    case 'ferris': return [{ kind: 'wheel', x: 0, y: 10.3, z: 0 }];
    case 'teacups': return [{ kind: 'cups', x: 0, y: 0.25, z: 0 }];
    case 'bumper': return [{ kind: 'bumper', x: 0, y: 0.25, z: 0 }];
    case 'chairswing': return [{ kind: 'chairs', x: 0, y: 11, z: 0 }];
    case 'pirate': return [{ kind: 'ship', x: 0, y: 11, z: 0 }];
    case 'droptower': return [{ kind: 'drop', x: 0, y: 0, z: 0 }];
    case 'gokart': return [{ kind: 'karts', x: 0, y: 0.1, z: 0 }];
  }
  return [];
}
/** seated ride passenger: body (tinted with the shirt colour) and head – drawn only on occupied seats */
export function riderBodyGeometry(): THREE.BufferGeometry { const g = new Geo(); g.box(0, 0, 0, 0.44, 0.46, 0.3, 0xffffff); return g.build(false); }
export function riderHeadGeometry(): THREE.BufferGeometry { const g = new Geo(); g.box(0, 0.46, 0, 0.3, 0.3, 0.28, 0xf1c27d); g.box(0, 0.7, 0.03, 0.31, 0.08, 0.3, 0x4a3426); return g.build(false); }
export function cupsGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.cyl(0, 0, 0, 5.4, 0.15, 0xf8fafc, 24, 0xe2e8f0);
  const C = [0xf472b6, 0x60a5fa, 0xfacc15, 0x34d399, 0xf97316, 0xa78bfa];
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, x = Math.cos(a) * 3.4, z = Math.sin(a) * 3.4; g.cyl(x, 0.15, z, 0.7, 0.3, 0xe5e7eb, 10); g.cyl(x, 0.45, z, 1.0, 1.1, C[k], 12, 0x1f2937, 1.25); g.box(x + 1.2, 0.8, z, 0.15, 0.6, 0.6, C[k]); }
  return g.build(false);
}
export function bumperCarGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.box(0, 0, 0, 1.5, 0.45, 2.1, 0xffffff); g.box(0, 0, 0, 1.75, 0.25, 2.35, 0x111827); g.box(0, 0.45, -0.3, 0.9, 0.5, 0.6, 0x1f2937);
  g.cyl(0, 0.45, -0.7, 0.04, 2.6, 0x9ca3af, 4); g.box(0, 3.0, -0.7, 0.12, 0.12, 0.12, 0xfff3c4, { glow: 1 });
  return g.build(false);
}
export function chairsGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.cyl(0, -0.6, 0, 3.4, 0.9, 0xffffff, 16, 0xef4444, 1.4); g.cone(0, 0.3, 0, 1.6, 1.6, 0xef4444, 12);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, r0 = 3.2, r1 = 6.2, ca = Math.cos(a), sa = Math.sin(a);
    // chains tilted outwards (spinning)
    const x0 = ca * r0, z0 = sa * r0, x1 = ca * r1, z1 = sa * r1, y1 = -5.2;
    g.quad([x0 - 0.03, -0.6, z0], [x0 + 0.03, -0.6, z0], [x1 + 0.03, y1, z1], [x1 - 0.03, y1, z1], 0x9ca3af);
    g.box(x1, y1 - 0.5, z1, 0.6, 0.5, 0.6, [0xfacc15, 0x3b82f6, 0xef4444, 0x22c55e][k % 4]);
  }
  return g.build(false);
}
export function shipGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  // arms from the pivot (y=0) down to the hull
  for (const z of [-2.2, 2.2]) { g.quad([-0.15, 0, z], [0.15, 0, z], [3.2, -8.6, z], [2.8, -8.6, z], 0x9ca3af); g.quad([-0.15, 0, z], [0.15, 0, z], [-2.8, -8.6, z], [-3.2, -8.6, z], 0x9ca3af); }
  const hull = 0x8b5e34, n = 10;
  for (let k = 0; k < n; k++) {
    const x0 = -6 + k * 12 / n, x1 = x0 + 12 / n, y0 = -9.5 + Math.pow(Math.abs(x0) / 6, 2) * 2.2, y1 = -9.5 + Math.pow(Math.abs(x1) / 6, 2) * 2.2;
    for (const z of [-2, 2]) g.quad([x0, y0 - 1.6, z], [x1, y1 - 1.6, z], [x1, y1 + 0.6, z], [x0, y0 + 0.6, z], hull);
    g.quad([x0, y0 - 1.6, -2], [x1, y1 - 1.6, -2], [x1, y1 - 1.6, 2], [x0, y0 - 1.6, 2], 0x6b4426);
    g.box((x0 + x1) / 2, (y0 + y1) / 2 - 0.4, 0, 12 / n, 0.15, 3.8, 0xc19a6b);
  }
  g.box(0, -9.6, 0, 0.2, 7, 0.2, 0x6b4426); g.box(0.2, -5.5, 0, 0.05, 3, 3.2, 0xf8fafc); g.box(0, -2.8, 0, 0.05, 0.9, 1.4, 0x111111);
  return g.build(false);
}
export function dropRingGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.cyl(0, 0, 0, 3.4, 1.4, 0xfacc15, 16, 0x1f2937, 3.4); g.cyl(0, 0.2, 0, 1.6, 1.2, 0x111827, 12);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.box(Math.cos(a) * 3.6, -0.6, Math.sin(a) * 3.6, 0.6, 1.0, 0.6, 0x1f2937); }
  return g.build(false);
}
export function kartGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.box(0, 0.1, 0, 1.0, 0.3, 1.8, 0xffffff); g.box(0, 0.4, -0.2, 0.55, 0.5, 0.6, 0x111827);
  for (const x of [-0.55, 0.55]) for (const z of [-0.6, 0.6]) g.box(x, 0, z, 0.18, 0.35, 0.35, 0x111111);
  return g.build(false);
}
