// Procedural building models (archetypes) in a bright, chunky "mobile strategy" style.
// Local space: footprint centred at origin, front faces +z, 1 cell = 8 m.
// Every archetype exists in two levels of detail: hi (near camera) and lo (far away).

import * as THREE from 'three';
import { Geo } from './geo';
import { CELL, Zone } from '../config';
import { SVC } from '../city/defs';

const S = CELL;
const WALLS = [0xfff1d6, 0xffe0b8, 0xf2d3a2, 0xfff8ee, 0xd8ecf5, 0xffd2b0, 0xdff2cf, 0xfbe7b0];
const ROOFS = [0xd2452e, 0xb8562f, 0x3d6fb8, 0xc0392b, 0x2f7f9e, 0xe0663a];
const GLASS = 0x3a5f80, GLASS2 = 0x7cc3e8, TRIM = 0xfaf7f0, STONE = 0xb9ae9c, DARK = 0x4a4a52;
const FLOWERS = [0xff5d73, 0xffc93c, 0xb05cff, 0xff8a3d, 0xffffff];

function plinth(g: Geo, x: number, z: number, w: number, d: number, color = STONE) { g.box(x, 0, z, w + 0.3, 0.45, d + 0.3, color); }
function bush(g: Geo, x: number, z: number, r: number, c = 0x4caf3c) { g.blob(x, 0, z, r, r * 1.5, c); if (g.hi) g.blob(x + r * 0.4, r * 0.4, z - r * 0.2, r * 0.7, r, 0x5fbf45); }
function tree(g: Geo, x: number, z: number, s = 1) {
  g.cyl(x, 0, z, 0.22 * s, 1.8 * s, 0x7a5533, 6);
  g.blob(x, 1.3 * s, z, 1.5 * s, 2.4 * s, 0x4caf3c);
  if (g.hi) { g.blob(x + 0.4 * s, 2.4 * s, z + 0.2 * s, 1.0 * s, 1.6 * s, 0x5fbf45); g.blob(x - 0.5 * s, 2.0 * s, z - 0.3 * s, 0.9 * s, 1.3 * s, 0x3f9a35); }
}
function fence(g: Geo, w: number, d: number, gap: number, color = 0xfdfdfd) {
  if (!g.hi) return;
  const X = w / 2, Z = d / 2;
  g.rail(-X, -Z, X, -Z, 0, 0.8, color); g.rail(-X, -Z, -X, Z, 0, 0.8, color); g.rail(X, -Z, X, Z, 0, 0.8, color);
  g.rail(-X, Z, -gap / 2, Z, 0, 0.8, color); g.rail(gap / 2, Z, X, Z, 0, 0.8, color);
}
function flowerBox(g: Geo, x: number, z: number, w: number, k: number) {
  g.box(x, 0, z, w, 0.35, 0.5, 0x8d6e4f);
  if (g.hi) for (let i = 0; i < Math.max(2, Math.round(w / 0.45)); i++) g.blob(x - w / 2 + 0.25 + i * 0.45, 0.3, z, 0.22, 0.35, FLOWERS[(i + k) % FLOWERS.length]);
}

// ------------------------------------------------------------------ residential
function house(g: Geo, v: number) {
  const w = 5.0 + (v % 2) * 0.8, d = 4.4, wall = WALLS[v % WALLS.length], roof = ROOFS[v % ROOFS.length], zc = -0.6;
  g.ground(0, 0.03, 0, S - 0.4, S - 0.4, 0x7cc24e);
  g.ground(0, 0.05, 2.8, 1.3, 2.4, 0xd9cdb8);
  if (g.hi) for (let k = 0; k < 4; k++) g.box(0, 0.05, 1.9 + k * 0.55, 1.1, 0.06, 0.4, 0xc9bda6);
  plinth(g, 0, zc, w, d);
  g.box(0, 0.45, zc, w, 2.7, d, wall);
  g.facadeQuad(0, zc, w, d, 0, -0.5, 0.5, 0.45, 2.45, 0.05, [0x8b4a2b, 0x2f6f4f, 0x2b4f8b][v % 3], 0.25);
  if (g.hi) { g.facadeBox(0, zc, w, d, 0, 0, 2.55, 1.6, 0.12, 0.7, roof); g.facadeBox(0, zc, w, d, 0, 0, 0, 1.4, 0.45, 0.5, STONE); g.facadeBox(0, zc, w, d, 0, 0.35, 1.4, 0.08, 0.08, 0.08, 0xffd34d); }
  for (const sx of [-1.65, 1.65]) {
    g.win(0, zc, w, d, 0, sx - 0.5, sx + 0.5, 1.15, 2.2, GLASS, 1);
    if (g.hi) { g.facadeQuad(0, zc, w, d, 0, sx - 0.85, sx - 0.6, 1.1, 2.25, 0.05, roof, 0); g.facadeQuad(0, zc, w, d, 0, sx + 0.6, sx + 0.85, 1.1, 2.25, 0.05, roof, 0); }
  }
  g.win(0, zc, w, d, 1, -0.5, 0.5, 1.15, 2.2, GLASS, 0.7); g.win(0, zc, w, d, 3, -0.5, 0.5, 1.15, 2.2, GLASS, 0.7);
  g.win(0, zc, w, d, 2, -1.2, -0.3, 1.15, 2.2, GLASS, 0.5); g.win(0, zc, w, d, 2, 0.4, 1.3, 1.15, 2.2, GLASS, 0.5);
  if (v % 3 === 2) g.pyramid(0, 3.15, zc, w, d, 2.0, roof);
  else {
    g.gable(0, 3.15, zc, w, d, 2.1, roof, wall);
    if (g.hi) { g.box(0, 5.2, zc, w + 0.7, 0.14, 0.3, 0x7a2e22); g.box(1.0, 3.6, zc + d / 2 - 0.2, 1.1, 0.9, 0.8, wall); g.gable(1.0, 4.5, zc + d / 2 - 0.2, 1.1, 0.8, 0.5, roof, wall); g.facadeQuad(1.0, zc + d / 2 - 0.2, 1.1, 0.8, 0, -0.3, 0.3, 3.75, 4.35, 0.03, GLASS, 0.8); }
  }
  g.box(1.5, 3.7, zc - 1.0, 0.55, 1.8, 0.55, 0xa0522d); if (g.hi) g.box(1.5, 5.5, zc - 1.0, 0.7, 0.12, 0.7, DARK);
  if (g.hi && v % 4 === 1) for (let k = 0; k < 3; k++) g.quad([-2.2 + k * 0.75, 3.6, zc - 0.6], [-1.6 + k * 0.75, 3.6, zc - 0.6], [-1.6 + k * 0.75, 4.4, zc - 1.6], [-2.2 + k * 0.75, 4.4, zc - 1.6], 0x1e3a8a, 0.05);
  if (v % 2) {
    g.box(-2.95, 0, 2.0, 2.3, 2.2, 2.4, 0xf3f4f6, { top: DARK });
    g.facadeQuad(-2.95, 2.0, 2.3, 2.4, 0, -0.9, 0.9, 0, 1.8, 0.04, 0xd1d5db, 0);
    if (g.hi) for (let k = 0; k < 5; k++) g.facadeQuad(-2.95, 2.0, 2.3, 2.4, 0, -0.9, 0.9, 0.3 + k * 0.32, 0.34 + k * 0.32, 0.06, 0x9ca3af, 0);
  } else { tree(g, -2.6, 2.4, 0.9); }
  fence(g, S - 0.6, S - 0.6, 1.6);
  if (g.hi) { flowerBox(g, 1.9, zc + d / 2 + 0.45, 1.6, v); bush(g, 3.1, 3.0, 0.55); g.box(-0.9, 0, 3.6, 0.15, 1.0, 0.15, DARK); g.box(-0.9, 1.0, 3.6, 0.45, 0.3, 0.3, 0xdc2626); }
}

function townhouse(g: Geo, v: number) {
  const floors = 3 + (v % 2), wall = WALLS[(v + 3) % WALLS.length], base = [0xc9b79c, 0xb07b5a, 0x9fb3c8][v % 3];
  const w = 7.0, d = 6.0, zc = -0.4, fh = 3.0;
  g.ground(0, 0.03, 0, S, S, 0xd6d0c4);
  plinth(g, 0, zc, w, d, base);
  g.box(0, 0.45, zc, w, fh - 0.45, d, base);
  g.box(0, fh, zc, w, (floors - 1) * fh, d, wall);
  for (let f = 0; f < floors; f++) {
    const y0 = f * fh + 0.95, y1 = f * fh + 2.35;
    for (let side = 0; side < 4; side++) {
      const len = side % 2 ? d : w, n = side % 2 ? 2 : 3;
      for (let k = 0; k < n; k++) {
        const c = -len / 2 + (k + 0.5) * (len / n);
        if (f === 0 && side === 0 && k === 1) continue;
        g.win(0, zc, w, d, side, c - 0.55, c + 0.55, y0, y1, GLASS, ((v * 7 + f * 3 + k + side) % 5) / 5 < 0.6 ? 1 : 0.15);
      }
    }
    if (g.hi && f > 0) g.box(0, f * fh - 0.1, zc, w + 0.25, 0.2, d + 0.25, TRIM);
    if (f > 0) {
      g.facadeBox(0, zc, w, d, 0, 0, f * fh, 2.6, 0.15, 1.0, 0xe5e7eb);
      if (g.hi) { const zz = zc + d / 2 + 1.0; g.rail(-1.3, zz, 1.3, zz, f * fh + 0.15, 0.9, DARK); g.blob(-0.9, f * fh + 0.15, zz - 0.4, 0.3, 0.5, 0x4caf3c); }
    }
  }
  g.facadeQuad(0, zc, w, d, 0, -0.6, 0.6, 0.45, 2.6, 0.05, 0x5b3a29, 0.5);
  if (g.hi) g.facadeBox(0, zc, w, d, 0, 0, 2.7, 2.0, 0.15, 0.9, ROOFS[v % ROOFS.length]);
  const top = floors * fh;
  if (v % 2 === 0) { g.gable(0, top, zc, w, d, 2.3, ROOFS[(v + 1) % ROOFS.length], wall); if (g.hi) { g.box(-2, top + 0.6, zc + 1.2, 1, 0.9, 1, wall); g.gable(-2, top + 1.5, zc + 1.2, 1, 1, 0.5, ROOFS[(v + 1) % ROOFS.length], wall); } }
  else { g.box(0, top, zc, w + 0.3, 0.5, d + 0.3, TRIM); if (g.hi) { g.box(1.8, top + 0.5, zc - 1, 1.6, 1.0, 1.2, 0x9ca3af); g.cyl(-2, top + 0.5, zc - 1.2, 0.6, 1.6, 0x60a5fa, 10, 0x3b82f6); } }
  if (g.hi) { tree(g, -3.1, 3.2, 0.8); flowerBox(g, 2.4, 3.3, 1.8, v); }
}

function apartmentTower(g: Geo, v: number) {
  const floors = 9 + (v % 4) * 2, wall = [0xf5f5f4, 0xfde7c7, 0xd6e6f2, 0xe9e2f5][v % 4], accent = [0xe76f51, 0x2a9d8f, 0x457b9d, 0xe9c46a][v % 4];
  const w = 6.6, fh = 2.9;
  g.ground(0, 0.03, 0, S, S, 0xd6d0c4);
  plinth(g, 0, 0, 7.4, 7.4, 0x8d99ae);
  g.box(0, 0.45, 0, 7.4, 3.2, 7.4, 0x8d99ae);
  g.facadeQuad(0, 0, 7.4, 7.4, 0, -2.8, 2.8, 0.6, 3.3, 0.05, GLASS2, 0.9);
  if (g.hi) { g.facadeBox(0, 0, 7.4, 7.4, 0, 0, 3.4, 4.0, 0.2, 1.6, accent); for (const sx of [-1.8, 1.8]) g.facadeBox(0, 0, 7.4, 7.4, 0, sx, 0, 0.18, 3.4, 1.4, DARK); }
  g.box(0, 3.65, 0, w, floors * fh, w, wall, { top: 0x6b7280 });
  for (let f = 0; f < floors; f++) {
    const y0 = 3.65 + f * fh + 0.7, y1 = y0 + 1.5;
    for (let side = 0; side < 4; side++) for (let k = 0; k < 3; k++) {
      const c = -w / 2 + (k + 0.5) * (w / 3);
      g.win(0, 0, w, w, side, c - 0.6, c + 0.6, y0, y1, GLASS, ((v * 13 + f * 5 + k * 3 + side * 7) % 10) / 10 < 0.5 ? 1 : 0.1, TRIM);
    }
    if (g.hi && f % 2 === 1) for (let side = 0; side < 4; side += 2) g.facadeBox(0, 0, w, w, side, 0, 3.65 + f * fh, w - 0.6, 0.12, 0.8, 0xe5e7eb);
  }
  if (g.hi) for (const sx of [-w / 2, w / 2]) for (const sz of [-w / 2, w / 2]) g.box(sx, 3.65, sz, 0.35, floors * fh, 0.35, accent);
  const top = 3.65 + floors * fh;
  g.box(0, top, 0, w + 0.3, 0.4, w + 0.3, accent);
  g.box(1.2, top + 0.4, -1, 2.2, 1.8, 2.2, 0x9ca3af);
  if (g.hi) { g.cyl(-1.6, top + 0.4, 1.3, 0.9, 2.2, 0xd1d5db, 12, 0x9ca3af); g.box(-1.6, top + 2.6, 1.3, 0.1, 2.5, 0.1, DARK); if (v % 2) g.box(0, top + 0.42, 1.8, 3.2, 0.05, 2.2, 0x4caf3c); }
  if (g.hi) { tree(g, -3.4, 3.4, 0.7); tree(g, 3.4, 3.4, 0.7); }
}

// ------------------------------------------------------------------ commercial
function shop(g: Geo, v: number) {
  const wall = [0xfff3c4, 0xd8f0ff, 0xffe0ec, 0xe6f8c9, 0xffe7cc][v % 5];
  const accent = [0xe63946, 0x1d7cd6, 0x2a9d47, 0xf08c00, 0x8e44ad][v % 5];
  const w = 6.8, d = 5.4, zc = -0.8;
  g.ground(0, 0.03, 0, S, S, 0xd6d0c4);
  plinth(g, 0, zc, w, d);
  g.box(0, 0.45, zc, w, 3.9, d, wall, { top: 0x9ca3af });
  g.box(0, 4.35, zc, w + 0.3, 0.45, d + 0.3, accent);
  g.facadeQuad(0, zc, w, d, 0, -3.0, -0.8, 0.7, 3.0, 0.05, GLASS2, 1); g.facadeQuad(0, zc, w, d, 0, 0.8, 3.0, 0.7, 3.0, 0.05, GLASS2, 1);
  g.facadeQuad(0, zc, w, d, 0, -0.6, 0.6, 0.45, 2.9, 0.05, 0xc7e7f7, 0.8);
  const az = zc + d / 2, n = g.hi ? 8 : 1;
  for (let k = 0; k < n; k++) {
    const x0 = -3.3 + k * (6.6 / n), x1 = x0 + 6.6 / n;
    g.quad([x0, 3.3, az + 1.4], [x1, 3.3, az + 1.4], [x1, 3.9, az], [x0, 3.9, az], k % 2 ? 0xffffff : accent);
  }
  g.facadeBox(0, zc, w, d, 0, 0, 3.95, 4.4, 0.75, 0.15, 0xffffff, 0.6);
  if (g.hi) {
    for (let k = 0; k < 5; k++) g.facadeBox(0, zc, w, d, 0, -1.6 + k * 0.8, 4.1, 0.5, 0.45, 0.22, accent, 1);
    for (const sx of [-2.4, 2.4]) { g.cyl(sx, 0, 2.9, 0.06, 2.2, 0xd1d5db); g.cone(sx, 2.0, 2.9, 1.1, 0.5, accent, 8); g.cyl(sx, 0, 2.9, 0.45, 0.75, 0xfafafa, 10); }
    g.box(-2, 4.8, zc - 1.2, 1.4, 0.8, 1.2, 0xb0b7c0); flowerBox(g, 0, 3.6, 1.2, v);
  }
}

function shopHouse(g: Geo, v: number) {
  const wall = WALLS[(v + 5) % WALLS.length], accent = [0xe63946, 0x1d7cd6, 0x0fa3b1, 0xf08c00][v % 4];
  const floors = 3 + (v % 2), w = 7.2, d = 6.6, zc = -0.3, fh = 3.0;
  g.ground(0, 0.03, 0, S, S, 0xd6d0c4);
  plinth(g, 0, zc, w, d);
  g.box(0, 0.45, zc, w, 3.3, d, 0xf8fafc);
  g.facadeQuad(0, zc, w, d, 0, -3.3, 3.3, 0.6, 3.1, 0.05, GLASS2, 1);
  if (g.hi) for (const sx of [-1.1, 1.1]) g.facadeQuad(0, zc, w, d, 0, sx - 0.06, sx + 0.06, 0.6, 3.1, 0.07, DARK, 0);
  g.facadeBox(0, zc, w, d, 0, 0, 3.2, w, 0.55, 0.25, accent, 1);
  g.box(0, 3.75, zc, w, floors * fh, d, wall);
  for (let f = 0; f < floors; f++) for (let side = 0; side < 4; side++) for (let k = 0; k < 3; k++) {
    const len = side % 2 ? d : w, c = -len / 2 + (k + 0.5) * (len / 3);
    g.win(0, zc, w, d, side, c - 0.5, c + 0.5, 3.75 + f * fh + 0.8, 3.75 + f * fh + 2.2, GLASS, ((v * 3 + f + k + side) % 3) ? 1 : 0.15);
  }
  const top = 3.75 + floors * fh;
  g.box(0, top, zc, w + 0.35, 0.5, d + 0.35, TRIM);
  if (g.hi) { g.facadeBox(0, zc, w, d, 0, 0, top + 0.5, 3.0, 1.2, 0.2, accent, 1); g.box(-2, top + 0.5, zc - 1.5, 1.5, 1.0, 1.5, 0xb0b7c0); }
}

function mall(g: Geo, v: number) {
  const accent = [0xe63946, 0x7b2cbf, 0x2a9d8f][v % 3];
  g.ground(0, 0.03, 0, S, S, 0xd6d0c4);
  plinth(g, 0, -0.3, 7.6, 7.2);
  g.box(0, 0.45, -0.3, 7.6, 5.6, 7.2, 0xeef2f7, { top: 0x64748b });
  g.facadeQuad(0, -0.3, 7.6, 7.2, 0, -3.6, 3.6, 0.6, 5.6, 0.05, GLASS2, 1);
  g.facadeQuad(0, -0.3, 7.6, 7.2, 1, -3.4, 3.4, 2.6, 5.6, 0.05, GLASS2, 0.8);
  if (g.hi) for (let k = -3; k <= 3; k++) g.facadeQuad(0, -0.3, 7.6, 7.2, 0, k - 0.05, k + 0.05, 0.6, 5.6, 0.07, 0xe5e7eb, 0);
  g.facadeBox(0, -0.3, 7.6, 7.2, 0, 0, 5.6, 6, 0.9, 0.3, accent, 1);
  const floors = 6 + (v % 3) * 2;
  g.tower(0, 6.05, -0.8, 5.6, 5.4, floors, 3.2, 0xdbe4ee, 0x8ecae6, { top: 0x475569, seed: v + 4, bands: true, glowP: 0.8 });
  if (g.hi) {
    for (let f = 1; f < floors; f++) g.box(0, 6.05 + f * 3.2 - 0.08, -0.8, 5.8, 0.16, 5.6, 0xf8fafc);
    const top = 6.05 + floors * 3.2 + 0.3;
    g.box(0, top, -0.8, 3, 2.2, 3, accent); g.box(0, top + 2.2, -0.8, 0.12, 4, 0.12, 0xe5e7eb);
    tree(g, -3.4, 3.4, 0.7); tree(g, 3.4, 3.4, 0.7);
  }
}

// ------------------------------------------------------------------ industry
function shed(g: Geo, v: number) {
  const wall = [0xc9ced6, 0xa7b4c2, 0xd4a373, 0xbfc5cc][v % 4], accent = [0xf4a261, 0x2a9d8f, 0xe63946, 0x3d6fb8][v % 4];
  const zc = -0.8, w = 7, d = 5.6;
  g.ground(0, 0.03, 0, S, S, 0xbdb7ab);
  plinth(g, 0, zc, w, d, 0x9a9488);
  g.box(0, 0.45, zc, w, 3.8, d, wall, { top: 0x6b7280 });
  for (let k = 0; k < 3; k++) { g.gable(-2.33 + k * 2.33, 4.25, zc, 2.33, d, 1.0, accent, wall); if (g.hi) g.facadeQuad(-2.33 + k * 2.33, zc, 2.33, d, 0, -0.7, 0.7, 4.35, 4.95, 0.04, GLASS2, 0.6); }
  g.facadeQuad(0, zc, w, d, 0, -1.9, 1.9, 0.45, 3.4, 0.05, 0x9ca3af, 0.15);
  if (g.hi) {
    for (let k = 0; k < 7; k++) g.facadeQuad(0, zc, w, d, 0, -1.9, 1.9, 0.6 + k * 0.4, 0.66 + k * 0.4, 0.07, 0x6b7280, 0);
    g.facadeBox(0, zc, w, d, 0, 0, 3.5, 4.4, 0.15, 1.2, accent);
    g.box(2.9, 0, 2.5, 1.3, 1.0, 1.0, 0xc68642); g.box(2.9, 1.0, 2.5, 1.0, 0.8, 0.9, 0xb5763a);
    g.box(-2.8, 0, 2.6, 1.6, 0.15, 1.2, 0x8d6e4f); g.box(-2.8, 0.15, 2.6, 1.2, 0.9, 1.0, 0x2a9d8f);
    g.cyl(3.0, 4.25, -2.6, 0.25, 1.4, 0x9ca3af, 8, DARK);
  }
}

function factory(g: Geo, v: number) {
  const main = [0xe76f51, 0xadb5bd, 0xd4a373][v % 3];
  g.ground(0, 0.03, 0, S, S, 0xa8a29e);
  plinth(g, -0.8, -0.5, 5.6, 6.4, 0x8d8a82);
  g.box(-0.8, 0.45, -0.5, 5.6, 5.6, 6.4, main, { top: 0x4b5563 });
  for (const fy of [1.2, 3.8]) for (const sx of [-1.7, 0, 1.7]) g.win(-0.8, -0.5, 5.6, 6.4, 0, sx - 0.55, sx + 0.55, fy, fy + 1.4, GLASS, v % 2 ? 0.9 : 0.4, 0xe5e7eb);
  g.cyl(2.6, 0, -2.2, 0.7, 15, 0xe5e7eb, 12, 0x1f2937);
  for (const y of [5, 9, 13]) g.cyl(2.6, y, -2.2, 0.78, 0.5, 0xe63946, 12, 0xe63946);
  g.cyl(2.6, 0, 1.8, 1.3, 5, 0xd1d5db, 14, 0x9ca3af);
  if (g.hi) {
    g.cone(2.6, 5, 1.8, 1.35, 0.6, 0xb0b7c0, 14);
    for (let k = 0; k < 8; k++) g.box(2.6 + 1.32, 0.3 + k * 0.6, 1.8, 0.05, 0.05, 0.5, DARK);
    g.box(0.9, 3.5, 0.2, 2.2, 0.35, 0.35, 0x9ca3af); g.box(1.9, 0, 0.2, 0.35, 3.85, 0.35, 0x9ca3af);
    g.facadeBox(-0.8, -0.5, 5.6, 6.4, 3, 0, 0, 3.2, 0.9, 1.2, 0x6b7280);
    g.cyl(-2.4, 6.05, -2.2, 0.35, 1.2, 0xb0b7c0, 8, DARK);
  }
}

function plant(g: Geo, v: number) {
  g.ground(0, 0.03, 0, S, S, 0x9a9488);
  plinth(g, 0, -1.2, 7.4, 5, 0x77736b);
  g.box(0, 0.45, -1.2, 7.4, 7.5, 5, 0x8d99ae, { top: 0x374151 });
  g.facadeQuad(0, -1.2, 7.4, 5, 0, -3.4, 3.4, 5.2, 6.6, 0.05, 0xffc857, 0.8);
  if (g.hi) for (let k = -3; k <= 3; k++) g.facadeQuad(0, -1.2, 7.4, 5, 0, k * 0.95 - 0.05, k * 0.95 + 0.05, 0.45, 7.9, 0.07, 0x6b7280, 0);
  for (const sx of [-2.4, 0, 2.4]) {
    const hh = 8 + (v % 2) * 3;
    g.cyl(sx, 0, 2.6, 1.0, hh, 0xf1f5f9, 14, 0xe2e8f0); g.cone(sx, hh, 2.6, 1.05, 0.8, 0xcbd5e1, 14);
    if (g.hi) for (const y of [2, hh - 1.5]) g.cyl(sx, y, 2.6, 1.06, 0.25, 0x2a9d8f, 14, 0x2a9d8f);
  }
  g.cyl(-3, 7.95, -2.6, 0.5, 10, 0xe5e7eb, 10, 0x111827);
  if (g.hi) { g.cyl(-3, 15, -2.6, 0.55, 0.6, 0xe63946, 10, 0xe63946); g.box(0, 7.95, -1.2, 2.5, 1.2, 1.5, 0x6b7280); g.box(0, 2.6, 1.0, 6, 0.3, 0.3, 0x9ca3af); }
}

// ------------------------------------------------------------------ offices
function office(g: Geo, v: number, floors: number, w: number) {
  const glass = [0x6fb7e6, 0x58c4dd, 0x8aa2f5, 0x5fd3bf, 0x9cc9f0][v % 5];
  const frame = [0x2d3748, 0xf1f5f9, 0x1e293b, 0x64748b][v % 4];
  const fh = 3.4;
  g.ground(0, 0.03, 0, S, S, 0xd6d0c4);
  plinth(g, 0, 0, w + 0.6, w + 0.6, 0x8d99ae);
  g.box(0, 0.45, 0, w + 0.6, 3.4, w + 0.6, frame);
  g.facadeQuad(0, 0, w + 0.6, w + 0.6, 0, -w / 2 + 0.2, w / 2 - 0.2, 0.6, 3.6, 0.05, GLASS2, 1);
  if (g.hi) g.facadeBox(0, 0, w + 0.6, w + 0.6, 0, 0, 3.7, w * 0.7, 0.18, 1.6, frame);
  const setback = floors > 12 ? Math.floor(floors * 0.7) : floors;
  g.tower(0, 3.85, 0, w, w, setback, fh, frame, glass, { top: 0x1f2937, seed: v + 7, bands: true, glowP: 0.75 });
  if (g.hi) {
    for (let k = 0; k < 4; k++) for (let side = 0; side < 4; side++) { const c = -w / 2 + (k + 0.5) * (w / 4); g.facadeQuad(0, 0, w, w, side, c - 0.05, c + 0.05, 3.85, 3.85 + setback * fh, 0.09, frame, 0); }
    for (let f = 1; f < setback; f++) g.box(0, 3.85 + f * fh - 0.07, 0, w + 0.12, 0.14, w + 0.12, frame);
  }
  let top = 3.85 + setback * fh + 0.3;
  if (setback < floors) {
    const w2 = w * 0.72, rest = floors - setback;
    g.box(0, top, 0, w + 0.2, 0.3, w + 0.2, frame);
    g.tower(0, top + 0.3, 0, w2, w2, rest, fh, frame, glass, { top: 0x1f2937, seed: v + 9, bands: true, glowP: 0.8 });
    top += 0.3 + rest * fh + 0.3;
    g.box(0, top, 0, w2 * 0.6, 3, w2 * 0.6, frame);
    g.cyl(0, top + 3, 0, 0.15, 7 + v, 0xe5e7eb);
    if (g.hi) g.box(0, top + 10 + v, 0, 0.35, 0.35, 0.35, 0xff3b3b, { glow: 1 });
  } else {
    g.box(1, top, 1, 1.8, 1.2, 1.8, 0x6b7280);
    if (g.hi) { g.box(-1.2, top, -1.2, 1.4, 0.9, 1.0, 0x9ca3af); g.ground(-1, top + 0.02, 1.4, 2.4, 2.4, 0x4caf3c); }
  }
  if (g.hi) { tree(g, -3.5, 3.5, 0.6); tree(g, 3.5, 3.5, 0.6); }
}

// ------------------------------------------------------------------ farms
function farmField(g: Geo, _v: number) {
  for (let r = 0; r < 7; r++) {
    g.box(0, 0, -3.3 + r * 1.1, 7.6, 0.4, 0.6, 0xffffff);
    if (g.hi) for (let k = 0; k < 9; k++) g.blob(-3.5 + k * 0.88, 0.3, -3.3 + r * 1.1, 0.32, 0.45, 0xf2f2f2);
  }
}
function barn(g: Geo, v: number) {
  const red = [0xc0392b, 0xd35400, 0x9b2c2c][v % 3];
  g.ground(0, 0.03, 0, S - 0.4, S - 0.4, 0xb59a6a);
  g.box(-1.2, 0, -1.2, 4.6, 3.6, 4.4, red);
  g.gable(-1.2, 3.6, -1.2, 4.6, 4.4, 2.2, 0x5b4636, red);
  g.facadeQuad(-1.2, -1.2, 4.6, 4.4, 0, -1.1, 1.1, 0, 2.8, 0.05, 0xfdf6e3, 0.2);
  if (g.hi) { g.facadeQuad(-1.2, -1.2, 4.6, 4.4, 0, -1.0, 1.0, 0.1, 2.7, 0.08, red, 0); g.facadeQuad(-1.2, -1.2, 4.6, 4.4, 0, -0.06, 0.06, 0.1, 2.7, 0.1, 0xfdf6e3, 0); g.facadeQuad(-1.2, -1.2, 4.6, 4.4, 0, -0.5, 0.5, 4.1, 4.9, 0.05, 0xfdf6e3, 0.5); }
  g.cyl(2.5, 0, -2.2, 1.0, 7, 0xd6d3d1, 12, 0x9ca3af); g.cone(2.5, 7, -2.2, 1.05, 1.2, 0x5b6b7a, 12);
  g.box(2, 0, 2.3, 3, 2.4, 2.4, 0xfff4dc); g.gable(2, 2.4, 2.3, 3, 2.4, 1.2, 0xc0392b, 0xfff4dc);
  g.win(2, 2.3, 3, 2.4, 0, -0.9, -0.2, 0.9, 1.8, GLASS, 0.9);
  if (g.hi) {
    for (let k = 0; k < 3; k++) g.cyl(-3.2 + k * 1.1, 0, 2.8, 0.45, 0.8, 0xe9c46a, 10, 0xf4d58d);
    g.rail(-3.8, 1.6, -3.8, 3.8, 0, 0.9, 0x8d6e4f); g.rail(-3.8, 3.8, 0.2, 3.8, 0, 0.9, 0x8d6e4f);
    tree(g, 3.3, -3.3, 0.8);
  }
}

// ------------------------------------------------------------------ services
function svcModel(g: Geo, id: string, v: number) {
  const s = SVC[id], W = s.w * S, D = s.d * S;
  switch (id) {
    case 'wind':
      g.cyl(0, 0, 0, 1.2, 0.6, 0xd1d5db, 12, 0xd1d5db);
      g.cyl(0, 0.6, 0, 0.6, 29.4, 0xffffff, 12, 0xffffff, 0.32);
      if (g.hi) for (const y of [2, 4]) g.cyl(0, y, 0, 0.62, 0.3, 0x2a9d8f, 12, 0x2a9d8f);
      g.box(0, 29.6, 0.2, 1.3, 1.4, 3.2, 0xf1f5f9);
      break;
    case 'solar':
      g.ground(0, 0.03, 0, W - 0.5, D - 0.5, 0x9fc07a);
      for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) {
        const x = -W / 2 + 2.5 + c * (W - 5) / 3, z = -D / 2 + 2.5 + r * (D - 5) / 6;
        g.box(x, 0, z, 0.15, 0.9, 0.15, 0x6b7280);
        g.quad([x - 2.4, 0.8, z + 1.1], [x + 2.4, 0.8, z + 1.1], [x + 2.4, 1.9, z - 1.0], [x - 2.4, 1.9, z - 1.0], 0x1d4ed8, 0.05);
        if (g.hi) for (let k = 1; k < 4; k++) g.quad([x - 2.4 + k * 1.2 - 0.03, 0.81, z + 1.1], [x - 2.4 + k * 1.2 + 0.03, 0.81, z + 1.1], [x - 2.4 + k * 1.2 + 0.03, 1.91, z - 1.0], [x - 2.4 + k * 1.2 - 0.03, 1.91, z - 1.0], 0xdbeafe, 0);
      }
      g.box(W / 2 - 3, 0, D / 2 - 2.5, 3, 2.5, 2.5, 0xf1f5f9, { top: 0x2a9d8f });
      fence(g, W - 0.6, D - 0.6, 3, 0x9ca3af);
      break;
    case 'gas':
      g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xa8a29e);
      plinth(g, -3, 1, 12, 9, 0x77736b);
      g.tower(-3, 0.45, 1, 12, 9, 3, 4, 0xadb5bd, 0x374151, { seed: 3, glowP: 0.5, top: 0x4b5563 });
      g.cyl(6, 0, -6, 1.5, 26, 0xf1f5f9, 14, 0x1f2937); for (const y of [8, 16, 23]) g.cyl(6, y, -6, 1.58, 0.6, 0xe63946, 14, 0xe63946);
      g.cyl(2, 0, -7, 1.4, 22, 0xf1f5f9, 14, 0x1f2937); for (const y of [7, 15]) g.cyl(2, y, -7, 1.48, 0.6, 0xe63946, 14, 0xe63946);
      g.cyl(-7, 0, -7, 2.6, 5, 0xe5e7eb, 16, 0xcbd5e1); g.cyl(7, 0, 6, 2.6, 5, 0xe5e7eb, 16, 0xcbd5e1);
      if (g.hi) { g.box(0, 4, -6.5, 12, 0.5, 0.5, 0x9ca3af); g.box(7, 3, 2, 0.5, 0.5, 8, 0x9ca3af); }
      fence(g, W - 0.6, D - 0.6, 4, 0x9ca3af);
      break;
    case 'pump':
      plinth(g, 0, -0.5, 4, 4);
      g.box(0, 0.45, -0.5, 4, 2.6, 4, 0xa9d6f5); g.gable(0, 3.05, -0.5, 4, 4, 1.2, 0x1d4ed8, 0xa9d6f5);
      g.win(0, -0.5, 4, 4, 1, -0.5, 0.5, 1.2, 2.2, GLASS, 0.8);
      g.cyl(0, 0, 2.5, 0.4, 0.8, 0x64748b); g.box(0, 0.4, 3.6, 0.8, 0.8, 2.6, 0x64748b);
      if (g.hi) { g.facadeQuad(0, -0.5, 4, 4, 0, -0.5, 0.5, 0.45, 2.4, 0.05, 0x1d4ed8, 0.3); g.cyl(1.5, 0, 2.5, 0.25, 1.2, 0x2a9d8f, 8, 0x1e7a70); }
      break;
    case 'tower':
      for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) g.box(x, 0, z, 0.4, 12, 0.4, 0xb0b7c0);
      if (g.hi) for (const y of [4, 8]) { g.box(0, y, -1.6, 3.2, 0.2, 0.2, 0xb0b7c0); g.box(0, y, 1.6, 3.2, 0.2, 0.2, 0xb0b7c0); g.box(-1.6, y, 0, 0.2, 0.2, 3.2, 0xb0b7c0); g.box(1.6, y, 0, 0.2, 0.2, 3.2, 0xb0b7c0); }
      g.cyl(0, 0, 0, 0.35, 12, 0x9ca3af);
      g.cyl(0, 12, 0, 3.2, 5, 0x4ea8ff, 16, 0x1d4ed8); g.cone(0, 17, 0, 3.4, 1.8, 0x1e40af, 16);
      if (g.hi) { g.cyl(0, 13.8, 0, 3.25, 0.5, 0xffffff, 16, 0xffffff); g.cyl(0, 18.8, 0, 0.12, 1.2, 0xe5e7eb); }
      break;
    case 'police':
      civic(g, W, D, 0xe8eeff, 0x1d4ed8, v); g.box(W / 2 - 2, 0, D / 2 - 2, 0.12, 8, 0.12, 0xe5e7eb); g.box(W / 2 - 1.4, 6.8, D / 2 - 2, 1.2, 0.8, 0.05, 0x1d4ed8);
      if (g.hi) { g.box(-W / 2 + 3, 0, D / 2 - 2.5, 1.9, 1.4, 4.3, 0xffffff); g.box(-W / 2 + 3, 1.4, D / 2 - 2.5, 1.7, 0.2, 1.5, 0x1d4ed8, { glow: 1 }); }
      break;
    case 'fire':
      civic(g, W, D, 0xffe5e5, 0xc1121f, v);
      for (const sx of [-3.5, 0, 3.5]) { g.facadeQuad(0, -1, W - 2, D - 5, 0, sx - 1.3, sx + 1.3, 0.45, 3.4, 0.06, 0xd62828, 0.3); if (g.hi) for (let k = 0; k < 6; k++) g.facadeQuad(0, -1, W - 2, D - 5, 0, sx - 1.3, sx + 1.3, 0.7 + k * 0.45, 0.76 + k * 0.45, 0.08, 0xa4161a, 0); }
      g.box(-W / 2 + 2.5, 0, -D / 2 + 2.5, 2.6, 14, 2.6, 0xc1121f, { top: 0x7f1d1d });
      if (g.hi) { g.pyramid(-W / 2 + 2.5, 14, -D / 2 + 2.5, 2.6, 2.6, 1.6, 0x7f1d1d); g.box(2.5, 0, D / 2 - 2, 2.2, 2.0, 4.8, 0xd62828); g.box(2.5, 2.0, D / 2 - 2, 0.4, 0.3, 4.4, 0xe5e7eb); }
      break;
    case 'clinic':
      civic(g, W, D, 0xffffff, 0x0ea5e9, v);
      g.box(0, 8.4, D / 2 - 2.6, 2.6, 0.7, 0.2, 0xe63946, { glow: 1 }); g.box(0, 7.4, D / 2 - 2.6, 0.7, 2.6, 0.2, 0xe63946, { glow: 1 });
      if (g.hi) { g.cyl(-3, 7.95, -3, 2.2, 0.1, 0x4b5563, 16, 0x4b5563); g.box(-3, 8.06, -3, 0.25, 0.02, 1.6, 0xffffff); g.box(2.5, 0, D / 2 - 2, 2.0, 2.2, 4.6, 0xffffff); g.box(2.5, 2.2, D / 2 - 2, 2.0, 0.3, 4.6, 0xe63946); }
      break;
    case 'school':
      civic(g, W, D, 0xfff3b0, 0xe09f3e, v);
      g.ground(4, 0.05, 4, 6, 6, 0xe2b07a);
      g.box(4, 0, 4, 0.2, 3, 0.2, 0x9ca3af); g.box(4, 2.6, 4, 1.5, 1, 0.1, 0xf8fafc);
      if (g.hi) { g.box(-4, 0, 4.5, 2.4, 1.6, 0.2, 0x2a9d8f); g.cone(-2, 0, 5, 0.8, 1.2, 0xe63946, 8); g.box(0, 7.65, -1, 1.5, 1.4, 1.5, 0xe09f3e); g.cyl(0, 9.05, -1, 0.45, 0.2, 0xffffff, 12, 0x1f2937); }
      break;
    case 'park': park(g, W, D, v, false); break;
    case 'plaza': park(g, W, D, v, true); break;
    case 'sport':
      g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xc8553d);
      g.ground(0, 0.05, 0, W - 5, D - 5, 0x4caf3c);
      if (g.hi) for (let k = 0; k < 8; k++) g.ground(-(W - 5) / 2 + (k + 0.5) * ((W - 5) / 8), 0.06, 0, (W - 5) / 8, D - 5, k % 2 ? 0x45a336 : 0x55b844);
      g.ground(0, 0.07, 0, 0.2, D - 5.5, 0xffffff); g.ground(0, 0.07, 0, W - 5.5, 0.2, 0xffffff);
      g.box(-(W - 6) / 2, 0, 0, 0.2, 2.4, 6, 0xffffff); g.box((W - 6) / 2, 0, 0, 0.2, 2.4, 6, 0xffffff);
      g.box(0, 0, -D / 2 + 1.2, W - 6, 2.4, 1.6, 0x64748b);
      if (g.hi) for (let r = 0; r < 3; r++) g.box(0, r * 0.7, -D / 2 + 0.8 + r * 0.5, W - 6.4, 0.25, 0.4, [0xe63946, 0xffffff, 0x1d4ed8][r]);
      for (const [x, z] of [[-W / 2 + 1, -D / 2 + 1], [W / 2 - 1, D / 2 - 1]]) { g.box(x, 0, z, 0.3, 14, 0.3, 0x9ca3af); g.box(x, 14, z, 1.6, 0.8, 0.5, 0xf8fafc, { glow: 1 }); }
      break;
  }
}
function civic(g: Geo, W: number, D: number, wall: number, accent: number, v: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xd6d0c4);
  plinth(g, 0, -1, W - 2, D - 5);
  g.box(0, 0.45, -1, W - 2, 7.2, D - 5, wall, { top: 0x6b7280 });
  for (let f = 0; f < 2; f++) for (let side = 0; side < 4; side++) {
    const len = side % 2 ? D - 5 : W - 2, n = Math.floor(len / 2.4);
    for (let k = 0; k < n; k++) { const c = -len / 2 + (k + 0.5) * (len / n); if (f === 0 && side === 0 && Math.abs(c) < 1.6) continue; g.win(0, -1, W - 2, D - 5, side, c - 0.6, c + 0.6, 0.45 + f * 3.6 + 1.0, 0.45 + f * 3.6 + 2.6, GLASS, (k + f + v) % 3 ? 0.9 : 0.2); }
  }
  g.box(0, 7.65, -1, W - 1.6, 0.6, D - 4.6, accent);
  g.facadeQuad(0, -1, W - 2, D - 5, 0, -1.4, 1.4, 0.45, 3.0, 0.06, accent, 0.5);
  if (g.hi) {
    g.facadeBox(0, -1, W - 2, D - 5, 0, 0, 3.1, 4.4, 0.25, 1.8, accent);
    for (const sx of [-1.9, 1.9]) g.facadeBox(0, -1, W - 2, D - 5, 0, sx, 0.45, 0.25, 2.65, 1.6, TRIM);
    g.facadeBox(0, -1, W - 2, D - 5, 0, 0, 0, 3.4, 0.3, 1.2, STONE);
    g.box(-1.5, 8.25, -2, 2, 1.1, 1.6, 0x9ca3af);
  }
  tree(g, -W / 2 + 1.5, D / 2 - 1.5, 1.0); tree(g, W / 2 - 1.5, D / 2 - 1.5, 1.0);
}
function park(g: Geo, W: number, D: number, v: number, pond: boolean) {
  g.ground(0, 0.04, 0, W - 0.3, D - 0.3, 0x6cc644);
  g.ground(0, 0.06, 0, W - 0.3, 1.4, 0xead9b0); g.ground(0, 0.06, 0, 1.4, D - 0.3, 0xead9b0);
  if (pond) {
    g.cyl(-W / 4, 0.02, -D / 4, 3.4, 0.1, 0xb9ae9c, 18, 0xb9ae9c); g.cyl(-W / 4, 0.05, -D / 4, 3.1, 0.1, 0x37b5e0, 18, 0x4fc3ec);
    g.cyl(W / 4, 0, D / 4, 1.0, 0.6, 0xd6d3d1, 12, 0x7dd3fc); g.cyl(W / 4, 0.6, D / 4, 0.18, 1.2, 0xd6d3d1); g.cone(W / 4, 1.8, D / 4, 0.25, 0.9, 0xdbeafe, 8);
    if (g.hi) { g.box(-W / 4 + 1, 0.15, -D / 4 + 2.6, 1.4, 0.12, 0.6, 0x8d6e4f); g.blob(-W / 4 - 1.2, 0.1, -D / 4 - 0.6, 0.3, 0.3, 0xffffff); }
  }
  const pts = pond ? [[W / 4, -D / 4], [-W / 4, D / 4], [W / 3, D / 3 - 4], [-W / 3 + 1, -D / 3 + 5], [W / 4 + 2, D / 4 - 4]] : [[-2.3, -2.3], [2.3, 2.3], [2.4, -2.2]];
  for (const [x, z] of pts) tree(g, x, z, 1.0 + (v % 3) * 0.12);
  g.box(-2, 0.4, 1.1, 1.5, 0.1, 0.45, 0x8d6e4f); if (g.hi) { g.box(-2, 0.5, 0.9, 1.5, 0.45, 0.08, 0x8d6e4f); for (const x of [-2.6, -1.4]) g.box(x, 0, 1.1, 0.08, 0.42, 0.4, DARK); }
  if (g.hi) {
    for (let k = 0; k < 6; k++) g.blob(-3 + (k % 3) * 0.5, 0.05, -3 + Math.floor(k / 3) * 0.5, 0.25, 0.35, FLOWERS[(k + v) % FLOWERS.length]);
    g.box(1.2, 0, -1.2, 0.12, 3.4, 0.12, DARK); g.box(1.2, 3.3, -1.2, 0.4, 0.35, 0.4, 0xfff3c4, { glow: 1 });
    bush(g, 3.2, -3.2, 0.6); bush(g, -3.2, 3.2, 0.6);
  }
}

/** returns geometry for an archetype key */
export function buildArchetype(key: string, hi = true): THREE.BufferGeometry {
  const g = new Geo(hi);
  const [kind, a, b, c] = key.split('_');
  if (kind === 'z') {
    const type = +a, level = +b, v = +c;
    if (type === Zone.Res) (level === 1 ? house : level === 2 ? townhouse : apartmentTower)(g, v);
    else if (type === Zone.Com) (level === 1 ? shop : level === 2 ? shopHouse : mall)(g, v);
    else if (type === Zone.Ind) (level === 1 ? shed : level === 2 ? factory : plant)(g, v);
    else if (type === Zone.Office) office(g, v, level === 1 ? 3 + (v % 2) : level === 2 ? 7 + (v % 3) : 16 + (v % 4) * 3, level === 3 ? 6.4 : 6.8);
    else if (type === Zone.Farm) (level === 0 ? farmField : barn)(g, v);
  } else if (kind === 's') svcModel(g, a, +(b || 0));
  return g.build();
}

/** wind turbine rotor (animated separately) */
export function rotorGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const p = (r: number, w: number) => [ca * r - sa * w, sa * r + ca * w, 0];
    g.quad(p(0.3, -0.4), p(11, -0.12), p(11, 0.18), p(0.3, 0.5), 0xffffff);
    g.quad(p(0.3, 0.5), p(11, 0.18), p(11, -0.12), p(0.3, -0.4), 0xffffff);
    g.quad(p(9.6, -0.15), p(11, -0.12), p(11, 0.18), p(9.6, 0.22), 0xe63946);
  }
  g.cone(0, 0, 0, 0.6, 0.01, 0xe5e7eb, 10);
  return g.build(false);
}

/** key of a zone building archetype */
export function zoneKey(type: number, level: number, variant: number): string {
  if (type === Zone.Farm) return `z_${type}_${variant === 1 ? 1 : 0}_${variant % 3}`;
  return `z_${type}_${level}_${variant % 3}`;
}
