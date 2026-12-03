// Procedural building models (archetypes) in a bright, chunky "mobile strategy" style.
// Local space: footprint centred at origin, front faces +z, 1 cell = 8 m.
// Every archetype exists in two levels of detail: hi (near camera) and lo (far away).

import { transitModel } from './transitModels';
import { parkModel, parkSpinners, ParkSpinKind } from './parkModels';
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
  if (parkModel(g, id, v)) return;
  if (transitModel(g, id, v)) return;
  if (svcModel2(g, id, v)) return;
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

// ================================================================== additional designs (7 per level and zone)
const BRICK = 0xb5563c, WOOD = 0xa0703f, CONC = 0xc9c5bd;
/** generic window grid on all 4 sides of a block */
function grid(g: Geo, x: number, z: number, w: number, d: number, y: number, floors: number, fh: number, glass = GLASS, frame = TRIM, per = 2.2, glowP = 0.55, seed = 1) {
  for (let f = 0; f < floors; f++) for (let side = 0; side < 4; side++) {
    const len = side % 2 ? d : w, n = Math.max(1, Math.floor(len / per));
    for (let k = 0; k < n; k++) { const c = -len / 2 + (k + 0.5) * (len / n); g.win(x, z, w, d, side, c - 0.45, c + 0.45, y + f * fh + fh * 0.3, y + f * fh + fh * 0.78, glass, ((seed * 7 + f * 3 + k * 5 + side) % 10) / 10 < glowP ? 1 : 0.12, frame); }
  }
}
function lawn(g: Geo, c = 0x7cc24e) { g.ground(0, 0.03, 0, S - 0.4, S - 0.4, c); }
function pave(g: Geo, c = 0xd6d0c4) { g.ground(0, 0.03, 0, S, S, c); }

// ---------- residential L1
function bungalow(g: Geo, v: number) {
  lawn(g); plinth(g, 0, -0.5, 6.4, 4.6);
  g.box(0, 0.45, -0.5, 6.4, 2.6, 4.6, WALLS[(v + 2) % 8], { top: 0x6b7280 });
  g.box(0, 3.05, -0.5, 6.9, 0.25, 5.1, 0x52525b);
  g.facadeQuad(0, -0.5, 6.4, 4.6, 0, -2.8, 0.4, 0.6, 2.6, 0.05, GLASS2, 0.9); g.facadeQuad(0, -0.5, 6.4, 4.6, 0, 1.2, 2.0, 0.45, 2.6, 0.05, 0x7a4a2b, 0.2);
  if (g.hi) { for (let k = 0; k < 4; k++) g.box(-2.6 + k * 0.9, 2.6, 2.6, 0.12, 0.12, 2.0, WOOD); g.box(-2.6, 0, 3.5, 0.15, 2.7, 0.15, WOOD); g.box(0.1, 0, 3.5, 0.15, 2.7, 0.15, WOOD); g.box(-1.2, 0, 2.8, 1.6, 0.4, 0.9, 0x8d6e4f); bush(g, 3.2, 3.0, 0.6); }
  g.cyl(-2.6, 0.03, 3.2, 1.0, 0.06, 0x37b5e0, 14, 0x4fc3ec); tree(g, 3.0, -3.0, 0.8);
  fence(g, S - 0.6, S - 0.6, 1.6, 0x8d6e4f);
}
function fachwerk(g: Geo, v: number) {
  lawn(g, 0x6fb944); plinth(g, 0, -0.6, 5.2, 4.4, 0x9a8f80);
  g.box(0, 0.45, -0.6, 5.2, 4.8, 4.4, 0xfff4e0);
  if (g.hi) {
    for (let side = 0; side < 4; side++) {
      const len = side % 2 ? 4.4 : 5.2;
      for (let k = 0; k <= 4; k++) g.facadeQuad(0, -0.6, 5.2, 4.4, side, -len / 2 + k * (len / 4) - 0.08, -len / 2 + k * (len / 4) + 0.08, 0.45, 5.25, 0.04, 0x5b3a22, 0);
      for (const y of [0.5, 2.7, 5.1]) g.facadeQuad(0, -0.6, 5.2, 4.4, side, -len / 2, len / 2, y, y + 0.16, 0.045, 0x5b3a22, 0);
    }
  }
  for (const sx of [-1.3, 1.3]) for (const y of [1.1, 3.4]) g.win(0, -0.6, 5.2, 4.4, 0, sx - 0.4, sx + 0.4, y, y + 1.0, GLASS, 1, 0xf4e3c3);
  g.facadeQuad(0, -0.6, 5.2, 4.4, 0, -0.45, 0.45, 0.45, 2.4, 0.06, 0x6b3b1f, 0.3);
  g.gable(0, 5.25, -0.6, 5.2, 4.4, 2.6, [0x8c3a2b, 0x5b4636][v % 2], 0xfff4e0);
  g.box(-1.4, 6.0, -1.4, 0.5, 1.8, 0.5, 0xa0522d);
  if (g.hi) { flowerBox(g, 0, 1.9, 2.4, v); tree(g, 2.8, 2.8, 0.9); }
  fence(g, S - 0.6, S - 0.6, 1.4, 0x8d6e4f);
}
function cubeHouse(g: Geo, v: number) {
  lawn(g, 0x84c95a); plinth(g, 0, -0.4, 5.6, 5.0, CONC);
  g.box(-0.6, 0.45, -0.4, 4.4, 2.8, 5.0, 0xf5f5f4); g.box(0.6, 3.25, -0.7, 4.4, 2.8, 4.4, [0x2d3748, WOOD, 0xe5e7eb][v % 3], { top: 0x374151 });
  g.facadeQuad(-0.6, -0.4, 4.4, 5.0, 0, -2.0, 1.4, 0.6, 2.9, 0.05, GLASS2, 1);
  g.facadeQuad(0.6, -0.7, 4.4, 4.4, 0, -1.8, 1.8, 3.5, 5.6, 0.05, GLASS2, 0.9);
  if (g.hi) { g.rail(-1.6, 1.55, 2.6, 1.55, 3.25, 1.0, 0x9ca3af); for (let k = 0; k < 6; k++) g.facadeQuad(0.6, -0.7, 4.4, 4.4, 1, -2 + k * 0.8, -1.9 + k * 0.8, 3.3, 6.0, 0.06, 0x7a4a2b, 0); g.cyl(2.8, 0, 2.8, 0.5, 0.5, 0x6b7280, 10, 0x4caf3c); }
  tree(g, -3.0, 3.0, 0.8); fence(g, S - 0.6, S - 0.6, 2.0, 0x374151);
}
function doubleHouse(g: Geo, v: number) {
  lawn(g); plinth(g, 0, -0.6, 6.8, 4.4);
  const wl = WALLS[v % 8], wr = WALLS[(v + 4) % 8];
  g.box(-1.7, 0.45, -0.6, 3.4, 2.8, 4.4, wl); g.box(1.7, 0.45, -0.6, 3.4, 2.8, 4.4, wr);
  g.gable(0, 3.25, -0.6, 6.8, 4.4, 2.2, ROOFS[(v + 2) % ROOFS.length], wl);
  for (const sx of [-1, 1]) {
    g.facadeQuad(0, -0.6, 6.8, 4.4, 0, sx * 2.6 - 0.45, sx * 2.6 + 0.45, 0.45, 2.45, 0.05, sx < 0 ? 0x2f6f4f : 0x8b4a2b, 0.3);
    g.win(0, -0.6, 6.8, 4.4, 0, sx * 1.0 - 0.5, sx * 1.0 + 0.5, 1.15, 2.25, GLASS, 1);
    if (g.hi) { g.facadeBox(0, -0.6, 6.8, 4.4, 0, sx * 2.6, 2.55, 1.3, 0.1, 0.6, 0x6b7280); g.blob(sx * 1.5, 0, 3.0, 0.5, 0.7, 0x4caf3c); }
  }
  g.box(-2.2, 3.8, -1.4, 0.45, 1.6, 0.45, 0xa0522d); g.box(2.2, 3.8, -1.4, 0.45, 1.6, 0.45, 0xa0522d);
  if (g.hi) { g.rail(0, -3.7, 0, 3.7, 0, 0.9, 0xfdfdfd); }
  fence(g, S - 0.6, S - 0.6, 5.6);
}
function villa(g: Geo, v: number) {
  lawn(g, 0x6cc644); plinth(g, -0.6, -0.8, 4.6, 4.0); plinth(g, 2.0, 0.8, 2.6, 3.2);
  const wall = [0xfff8ee, 0xfde8cd, 0xe8f1f8][v % 3];
  g.box(-0.6, 0.45, -0.8, 4.6, 5.4, 4.0, wall); g.box(2.0, 0.45, 0.8, 2.6, 2.9, 3.2, wall);
  g.pyramid(-0.6, 5.85, -0.8, 4.6, 4.0, 2.0, 0x3d5a80); g.pyramid(2.0, 3.35, 0.8, 2.6, 3.2, 1.2, 0x3d5a80);
  grid(g, -0.6, -0.8, 4.6, 4.0, 0.45, 2, 2.7, GLASS, TRIM, 1.6, 0.6, v);
  g.win(2.0, 0.8, 2.6, 3.2, 0, -0.8, 0.8, 1.0, 2.6, GLASS2, 1);
  if (g.hi) { for (const sx of [-1.6, -0.4]) g.cyl(sx, 0.45, 1.6, 0.18, 2.7, TRIM, 8); g.box(-1.0, 3.1, 1.6, 2.2, 0.2, 1.4, TRIM); g.cyl(-2.6, 0.03, 3.0, 1.1, 0.05, 0x37b5e0, 16, 0x4fc3ec); bush(g, 3.4, 3.4, 0.5); bush(g, -3.4, -3.4, 0.5); }
  tree(g, 3.2, -3.0, 1.0); fence(g, S - 0.6, S - 0.6, 1.8, 0xe5e7eb);
}

// ---------- residential L2
function rowHouses(g: Geo, v: number) {
  pave(g); const cols = [WALLS[v % 8], [0xf4a261, 0x9ad1d4, 0xe9c46a][v % 3], WALLS[(v + 5) % 8]];
  for (let k = 0; k < 3; k++) {
    const x = -2.4 + k * 2.4, h = 7.5 + ((k + v) % 2) * 1.0;
    plinth(g, x, -0.4, 2.3, 6.2); g.box(x, 0.45, -0.4, 2.3, h, 6.2, cols[k]);
    g.facadeQuad(x, -0.4, 2.3, 6.2, 0, -0.4, 0.4, 0.45, 2.4, 0.05, [0x2b4f8b, 0x8b4a2b, 0x2f6f4f][k], 0.3);
    for (let f = 1; f < 3; f++) g.win(x, -0.4, 2.3, 6.2, 0, -0.5, 0.5, f * 2.8 + 0.6, f * 2.8 + 1.8, GLASS, (k + f + v) % 3 ? 1 : 0.2);
    g.gable(x, h + 0.45, -0.4, 2.3, 6.2, 1.6, ROOFS[(k + v) % ROOFS.length], cols[k]);
    if (g.hi) g.facadeBox(x, -0.4, 2.3, 6.2, 0, 0, 0, 1.0, 0.35, 0.6, STONE);
  }
}
function brickBlock(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.3, 7.2, 6.6, 0x8d8a82);
  const floors = 4 + (v % 2);
  g.box(0, 0.45, -0.3, 7.2, floors * 2.9, 6.6, BRICK, { top: 0x4b5563 });
  grid(g, 0, -0.3, 7.2, 6.6, 0.45, floors, 2.9, GLASS, 0xf8fafc, 1.8, 0.55, v);
  if (g.hi) for (let f = 1; f < floors; f++) g.box(0, 0.45 + f * 2.9 - 0.08, -0.3, 7.35, 0.16, 6.75, 0xd9cdb8);
  g.box(0, 0.45 + floors * 2.9, -0.3, 7.5, 0.5, 6.9, 0xd9cdb8);
  if (g.hi) { g.box(-2, 0.95 + floors * 2.9, -1.5, 1.2, 1.4, 1.2, BRICK); g.facadeBox(0, -0.3, 7.2, 6.6, 0, 0, 2.7, 2.2, 0.15, 1.0, 0x374151); }
}
function altbau(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.3, 7.2, 6.6, 0x9a8f80);
  const wall = [0xf3e3c3, 0xe7d2c0, 0xd8e2dc][v % 3], floors = 4;
  g.box(0, 0.45, -0.3, 7.2, 3.4, 6.6, 0xcdbfa8);
  g.box(0, 3.85, -0.3, 7.2, (floors - 1) * 3.0, 6.6, wall);
  g.facadeQuad(0, -0.3, 7.2, 6.6, 0, -3.0, -0.6, 0.6, 3.0, 0.05, GLASS2, 0.9);
  grid(g, 0, -0.3, 7.2, 6.6, 3.85, floors - 1, 3.0, GLASS, 0xffffff, 1.8, 0.6, v);
  if (g.hi) {
    for (let f = 0; f < floors - 1; f++) for (let k = 0; k < 4; k++) g.facadeBox(0, -0.3, 7.2, 6.6, 0, -2.7 + k * 1.8, 3.85 + f * 3 + 2.4, 1.1, 0.25, 0.15, 0xffffff);
    g.box(0, 3.75, -0.3, 7.4, 0.2, 6.8, 0xffffff);
    g.facadeBox(0, -0.3, 7.2, 6.6, 0, 1.8, 6.85, 1.6, 0.15, 0.9, 0xffffff); g.rail(1.0, 3.75, 2.6, 3.75, 7.0, 0.8, 0x1f2937);
  }
  const top = 3.85 + (floors - 1) * 3;
  g.box(0, top, -0.3, 7.5, 0.55, 6.9, 0xffffff);
  g.cyl(3.1, top + 0.55, 2.6, 1.1, 2.0, wall, 12, wall); g.cone(3.1, top + 2.55, 2.6, 1.3, 2.4, 0x3d5a80, 12);
  g.gable(-0.5, top + 0.55, -0.3, 6, 6, 1.8, 0x8c3a2b, wall);
}
function woodBlock(g: Geo, v: number) {
  pave(g, 0xcfe8c4); plinth(g, 0, -0.3, 7.0, 6.4, CONC);
  const floors = 4 + (v % 2);
  g.box(0, 0.45, -0.3, 7.0, floors * 3.0, 6.4, 0xf5f5f4, { top: 0x6b7280 });
  for (let f = 0; f < floors; f++) {
    g.facadeQuad(0, -0.3, 7.0, 6.4, 0, -3.3, 3.3, 0.45 + f * 3 + 0.6, 0.45 + f * 3 + 2.6, 0.05, GLASS2, (f + v) % 2 ? 1 : 0.4);
    if (f > 0) { g.facadeBox(0, -0.3, 7.0, 6.4, 0, 0, 0.45 + f * 3, 7.0, 0.18, 1.4, WOOD); if (g.hi) { g.rail(-3.4, 4.3, 3.4, 4.3, 0.63 + f * 3, 1.0, 0x374151); for (const sx of [-2.4, 0.6, 2.6]) g.blob(sx, 0.63 + f * 3, 3.7, 0.35, 0.6, 0x4caf3c); } }
    grid(g, 0, -0.3, 7.0, 6.4, 0.45 + f * 3, 1, 3.0, GLASS, WOOD, 2.2, 0.6, v + f);
  }
  if (g.hi) for (let k = 0; k < 10; k++) g.facadeQuad(0, -0.3, 7.0, 6.4, 1, -3.1 + k * 0.65, -2.9 + k * 0.65, 0.45, 0.45 + floors * 3, 0.06, WOOD, 0);
  g.box(0, 0.45 + floors * 3, -0.3, 7.3, 0.3, 6.7, 0x4b5563); if (g.hi) g.ground(0, 0.8 + floors * 3, -0.3, 6.6, 6.0, 0x5fbf45);
}
function courtyard(g: Geo, v: number) {
  pave(g); const wall = WALLS[(v + 1) % 8], floors = 3;
  for (const [x, z, w, d] of [[0, -2.6, 7.4, 2.6], [-2.6, 0.9, 2.2, 4.4], [2.6, 0.9, 2.2, 4.4]] as number[][]) {
    plinth(g, x, z, w, d); g.box(x, 0.45, z, w, floors * 3, d, wall, { top: 0x6b7280 });
    grid(g, x, z, w, d, 0.45, floors, 3, GLASS, TRIM, 1.9, 0.55, v + x);
    g.box(x, 0.45 + floors * 3, z, w + 0.2, 0.4, d + 0.2, ROOFS[v % ROOFS.length]);
  }
  g.ground(0, 0.06, 1.2, 2.8, 4.4, 0x6cc644); tree(g, 0, 1.4, 0.8);
  if (g.hi) { g.box(-0.8, 0.4, 2.8, 1.4, 0.1, 0.4, WOOD); flowerBox(g, 0.9, 0, 0.9, v); }
}

// ---------- residential L3
function roundTower(g: Geo, v: number) {
  pave(g); plinth(g, 0, 0, 7.4, 7.4, 0x8d99ae);
  const floors = 12 + (v % 3) * 2, fh = 2.9, wall = [0xf5f5f4, 0xfde7c7, 0xd6e6f2][v % 3];
  g.cyl(0, 0.45, 0, 3.6, 3.2, 0x8d99ae, 18, 0x8d99ae, 3.6, 0.6);
  for (let f = 0; f < floors; f++) {
    const y = 3.65 + f * fh;
    g.cyl(0, y, 0, 3.1, fh * 0.35, wall, 16, wall);
    g.cyl(0, y + fh * 0.35, 0, 3.05, fh * 0.5, GLASS, 16, GLASS, 3.05, (f + v) % 3 ? 1 : 0.2);
    g.cyl(0, y + fh * 0.85, 0, 3.1, fh * 0.15, wall, 16, wall);
    if (g.hi && f % 2 === 0) g.cyl(0, y, 0, 3.7, 0.15, 0xe5e7eb, 16, 0xe5e7eb);
  }
  const top = 3.65 + floors * fh;
  g.cyl(0, top, 0, 3.3, 0.5, [0xe76f51, 0x2a9d8f, 0x457b9d][v % 3], 16); g.cyl(0, top + 0.5, 0, 1.4, 2, 0x9ca3af, 12, 0x6b7280);
}
function steppedTower(g: Geo, v: number) {
  pave(g); const wall = [0xfff1d6, 0xe9e2f5, 0xd8ecf5][v % 3]; let y = 0.45, w = 7.4;
  plinth(g, 0, 0, 7.4, 7.4, 0x8d99ae);
  for (let s = 0; s < 4; s++) {
    const floors = 3 + (v % 2); g.box(0, y, 0, w, floors * 2.9, w, wall, { top: 0x5fbf45 });
    grid(g, 0, 0, w, w, y, floors, 2.9, GLASS, TRIM, 1.9, 0.55, v + s);
    y += floors * 2.9;
    if (g.hi) { g.rail(-w / 2, w / 2, w / 2, w / 2, y, 0.9, 0x9ca3af); g.blob(w / 2 - 0.8, y, w / 2 - 0.8, 0.4, 0.8, 0x4caf3c); }
    w -= 1.3;
  }
  g.box(0, y, 0, 2, 2, 2, 0x9ca3af);
}
function twinTowers(g: Geo, v: number) {
  pave(g); const wall = [0xf5f5f4, 0xdbe4ee, 0xfde7c7][v % 3], floors = 11 + (v % 3) * 2;
  for (const sx of [-2.0, 2.0]) {
    plinth(g, sx, 0, 3.4, 6.6, 0x8d99ae);
    g.box(sx, 0.45, 0, 3.4, floors * 2.9, 6.6, wall, { top: 0x6b7280 });
    grid(g, sx, 0, 3.4, 6.6, 0.45, floors, 2.9, GLASS, TRIM, 1.6, 0.5, v + sx);
    g.box(sx, 0.45 + floors * 2.9, 0, 3.6, 0.5, 6.8, [0xe76f51, 0x2a9d8f, 0x457b9d][v % 3]);
  }
  for (const y of [floors * 1.4, floors * 2.4]) { g.box(0, y, 0, 0.8, 2.6, 2.8, GLASS2, { glow: 0.7 }); g.box(0, y + 2.6, 0, 0.9, 0.2, 3.0, TRIM); }
}
function glassResidential(g: Geo, v: number) {
  pave(g); plinth(g, 0, 0, 7, 7, 0x8d99ae);
  const floors = 14 + (v % 3) * 3;
  g.tower(0, 0.45, 0, 6.4, 6.4, floors, 3.0, [0xe5e7eb, 0x334155, 0xf8fafc][v % 3], [0x7cc3e8, 0x8aa2f5, 0x5fd3bf][v % 3], { top: 0x1f2937, seed: v, bands: true, glowP: 0.6 });
  for (let f = 1; f < floors; f += 1) { g.box(0, 0.45 + f * 3.0 - 0.06, 0, 6.6, 0.12, 6.6, 0xf8fafc); if (g.hi && f % 3 === 0) g.facadeBox(0, 0, 6.4, 6.4, (f / 3) % 4, 1.2, 0.45 + f * 3, 2.4, 0.12, 1.0, 0xf8fafc); }
  const top = 0.45 + floors * 3 + 0.3;
  g.box(0, top, 0, 3.6, 2.4, 3.6, 0x475569); if (g.hi) g.box(0, top + 2.4, 0, 0.12, 5, 0.12, 0xe5e7eb);
}
function brickTower(g: Geo, v: number) {
  pave(g); plinth(g, 0, 0, 7, 7, 0x77736b);
  const f1 = 8 + (v % 3), f2 = 4;
  g.box(0, 0.45, 0, 6.8, f1 * 2.9, 6.8, BRICK); grid(g, 0, 0, 6.8, 6.8, 0.45, f1, 2.9, GLASS, 0xf3efe6, 1.7, 0.55, v);
  const y = 0.45 + f1 * 2.9; g.box(0, y, 0, 7.1, 0.4, 7.1, 0xd9cdb8);
  g.box(0, y + 0.4, 0, 4.8, f2 * 2.9, 4.8, BRICK); grid(g, 0, 0, 4.8, 4.8, y + 0.4, f2, 2.9, GLASS, 0xf3efe6, 1.7, 0.6, v + 3);
  const y2 = y + 0.4 + f2 * 2.9; g.box(0, y2, 0, 5.1, 0.4, 5.1, 0xd9cdb8); g.pyramid(0, y2 + 0.4, 0, 4.8, 4.8, 2.4, 0x3d5a80);
  if (g.hi) for (let f = 2; f < f1; f += 3) for (let s = 0; s < 4; s += 2) g.facadeBox(0, 0, 6.8, 6.8, s, 0, 0.45 + f * 2.9, 2.4, 0.12, 0.8, 0xd9cdb8);
}
function greenTower(g: Geo, v: number) {
  pave(g, 0xcfe8c4); plinth(g, 0, 0, 7, 7, CONC);
  const floors = 13 + (v % 3) * 2, fh = 3.0;
  g.box(0, 0.45, 0, 6.2, floors * fh, 6.2, 0xf1f5f9, { top: 0x5fbf45 });
  grid(g, 0, 0, 6.2, 6.2, 0.45, floors, fh, GLASS, 0x94a3b8, 2.0, 0.55, v);
  for (let f = 1; f < floors; f++) { const side = (f + v) % 4; g.facadeBox(0, 0, 6.2, 6.2, side, 0, 0.45 + f * fh, 4.4, 0.2, 1.2, 0xe5e7eb); if (g.hi) for (let k = 0; k < 4; k++) g.facadeBox(0, 0, 6.2, 6.2, side, -1.6 + k * 1.05, 0.65 + f * fh, 0.7, 0.55, 1.0, 0x4caf3c); }
  if (g.hi) { tree(g, 0, 0, 0); }
  g.blob(0, 0.45 + floors * fh, 0, 2.4, 2.4, 0x4caf3c);
}

// ---------- commercial L1
function cafe(g: Geo, v: number) {
  pave(g, 0xe7dfd2); plinth(g, 0, -1.0, 6.4, 4.8);
  const wall = [0xfde2e4, 0xe2f0cb, 0xfff1d6][v % 3], acc = [0x9b2226, 0x2a9d8f, 0x6d597a][v % 3];
  g.box(0, 0.45, -1.0, 6.4, 3.5, 4.8, wall); g.box(0, 3.95, -1.0, 6.7, 0.4, 5.1, acc);
  g.facadeQuad(0, -1.0, 6.4, 4.8, 0, -2.8, 1.0, 0.7, 2.9, 0.05, GLASS2, 1); g.facadeQuad(0, -1.0, 6.4, 4.8, 0, 1.6, 2.6, 0.45, 2.8, 0.05, 0x5b3a29, 0.4);
  g.facadeBox(0, -1.0, 6.4, 4.8, 0, -0.8, 3.1, 3.8, 0.6, 0.15, 0xffffff, 0.7);
  for (const [x, z] of [[-2.4, 2.4], [0, 2.8], [2.4, 2.4]]) { g.cyl(x, 0, z, 0.45, 0.75, 0xfafafa, 10); if (g.hi) { g.cyl(x, 0, z, 0.05, 2.3, 0x9ca3af); g.cone(x, 2.1, z, 1.2, 0.55, acc, 10); g.box(x - 0.6, 0, z, 0.35, 0.45, 0.35, WOOD); g.box(x + 0.6, 0, z, 0.35, 0.45, 0.35, WOOD); } }
  if (g.hi) flowerBox(g, -2.6, 1.6, 1.4, v);
}
function kiosk(g: Geo, v: number) {
  pave(g, 0xe7dfd2); const acc = [0x1d7cd6, 0xe63946, 0x2a9d47][v % 3];
  g.box(-1.6, 0, -1.6, 3.2, 3.0, 3.0, 0xfffbeb); g.pyramid(-1.6, 3.0, -1.6, 3.2, 3.0, 1.2, acc);
  g.facadeQuad(-1.6, -1.6, 3.2, 3.0, 0, -1.3, 1.3, 0.9, 2.4, 0.05, GLASS2, 1); g.facadeBox(-1.6, -1.6, 3.2, 3.0, 0, 0, 0.9, 2.8, 0.1, 0.5, acc);
  for (const [x, z] of [[1.8, -1.6], [1.8, 1.8], [-1.2, 2.0]]) { g.cyl(x, 0, z, 0.05, 2.3, 0x9ca3af); g.cone(x, 2.0, z, 1.3, 0.6, [0xffd166, 0xe63946, 0x06d6a0][(x > 0 ? 1 : 0) + v % 2], 10); g.cyl(x, 0, z, 0.5, 0.75, 0xfafafa, 10); }
  if (g.hi) { g.box(3.0, 0, -3.2, 0.8, 1.6, 0.5, 0xe63946); g.box(-3.3, 0, 3.2, 1.6, 0.45, 0.45, WOOD); tree(g, -3.0, -3.3, 0.7); }
}
function gasStation(g: Geo, v: number) {
  pave(g, 0x9ca3af); const acc = [0xe63946, 0x1d7cd6, 0x2a9d47][v % 3];
  for (const [x, z] of [[-2.5, -0.5], [2.5, -0.5], [-2.5, 2.5], [2.5, 2.5]]) g.box(x, 0, z, 0.35, 4.2, 0.35, 0xe5e7eb);
  g.box(0, 4.2, 1.0, 6.4, 0.5, 4.4, 0xffffff); g.box(0, 4.15, 1.0, 6.5, 0.18, 4.5, acc, { glow: 0.6 });
  for (const x of [-1.2, 1.2]) { g.box(x, 0, 1.0, 0.7, 1.6, 0.5, 0xf1f5f9); g.box(x, 1.0, 1.26, 0.5, 0.35, 0.02, 0x1f2937, { glow: 0.8 }); g.box(x, 0, 1.0, 0.9, 0.15, 1.8, 0xd1d5db); }
  g.box(0, 0, -3.0, 5.0, 3.0, 1.8, 0xfafafa); g.facadeQuad(0, -3.0, 5.0, 1.8, 0, -2.2, 2.2, 0.4, 2.4, 0.05, GLASS2, 1);
  g.box(3.4, 0, 3.4, 0.3, 6, 0.3, 0x9ca3af); g.box(3.4, 6, 3.4, 1.4, 1.4, 0.3, acc, { glow: 1 });
}
function supermarket(g: Geo, v: number) {
  pave(g, 0x9ca3af); const acc = [0xf08c00, 0xe63946, 0x2a9d47, 0x1d7cd6][v % 4];
  plinth(g, 0, -1.4, 7.6, 4.8, 0x8d8a82); g.box(0, 0.45, -1.4, 7.6, 3.8, 4.8, 0xf8fafc, { top: 0x9ca3af });
  g.box(0, 4.25, -1.4, 7.8, 0.6, 5.0, acc); g.facadeQuad(0, -1.4, 7.6, 4.8, 0, -1.5, 1.5, 0.45, 2.8, 0.05, GLASS2, 1);
  g.facadeBox(0, -1.4, 7.6, 4.8, 0, 0, 3.0, 5, 0.9, 0.2, acc, 1);
  for (let k = 0; k < 4; k++) g.ground(-3 + k * 2, 0.05, 2.7, 0.08, 2.2, 0xffffff);
  if (g.hi) { g.box(-3.0, 0, 1.6, 1.4, 0.9, 0.7, 0x9ca3af); for (let k = 0; k < 4; k++) g.box(-3.3 + k * 0.25, 0.1, 1.6, 0.2, 0.7, 0.6, 0x6b7280); }
}
function bakery(g: Geo, v: number) {
  pave(g, 0xe7dfd2); plinth(g, 0, -0.8, 5.6, 5.0);
  const wall = [0xfde68a, 0xfed7aa, 0xfce7f3][v % 3];
  g.box(0, 0.45, -0.8, 5.6, 3.4, 5.0, wall); g.gable(0, 3.85, -0.8, 5.6, 5.0, 2.0, 0x8c3a2b, wall);
  g.facadeQuad(0, -0.8, 5.6, 5.0, 0, -2.4, -0.4, 0.7, 2.7, 0.05, GLASS2, 1); g.facadeQuad(0, -0.8, 5.6, 5.0, 0, 0.3, 1.3, 0.45, 2.7, 0.05, 0x6b3b1f, 0.4);
  g.facadeBox(0, -0.8, 5.6, 5.0, 0, 0, 3.0, 4.6, 0.5, 0.12, 0x7c2d12, 0.6);
  if (g.hi) { g.facadeBox(0, -0.8, 5.6, 5.0, 0, 2.2, 2.0, 0.08, 0.08, 0.9, DARK); g.cyl(2.2, 1.6, 2.6, 0.35, 0.08, 0xf59e0b, 12, 0xf59e0b); g.box(-2.2, 0, 2.6, 1.2, 0.8, 0.5, WOOD); g.box(1.6, 4.8, -1.8, 0.5, 1.8, 0.5, 0x9ca3af); }
}
function pharmacy(g: Geo, v: number) {
  pave(g, 0xe7dfd2); plinth(g, 0, -0.6, 6.6, 5.4);
  g.box(0, 0.45, -0.6, 6.6, 3.4, 5.4, 0xffffff); g.box(0, 3.85, -0.6, 6.9, 0.35, 5.7, 0x16a34a);
  g.facadeQuad(0, -0.6, 6.6, 5.4, 0, -3.0, 3.0, 0.6, 2.9, 0.05, GLASS2, 1);
  g.facadeBox(0, -0.6, 6.6, 5.4, 0, 2.4, 3.2, 0.25, 0.9, 0.2, 0x22c55e, 1); g.facadeBox(0, -0.6, 6.6, 5.4, 0, 2.4, 3.525, 0.9, 0.25, 0.2, 0x22c55e, 1);
  g.box(0, 4.2, -0.6, 5.6, 3.0, 4.6, WALLS[(v + 3) % 8]); grid(g, 0, -0.6, 5.6, 4.6, 4.2, 1, 3, GLASS, TRIM, 1.8, 0.6, v);
  g.pyramid(0, 7.2, -0.6, 5.6, 4.6, 1.4, 0x8c3a2b);
  if (g.hi) { flowerBox(g, -2, 2.6, 1.6, v); bush(g, 3.0, 3.2, 0.5); }
}

// ---------- commercial L2
function hotelSmall(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.4, 7.2, 6.4); const wall = [0xfff1d6, 0xe8f1f8, 0xf6e2d6][v % 3], acc = [0x9b2226, 0x1e3a8a, 0x065f46][v % 3];
  g.box(0, 0.45, -0.4, 7.2, 14.5, 6.4, wall);
  g.facadeQuad(0, -0.4, 7.2, 6.4, 0, -1.4, 1.4, 0.45, 3.0, 0.05, GLASS2, 1);
  grid(g, 0, -0.4, 7.2, 6.4, 3.4, 4, 2.8, GLASS, TRIM, 1.6, 0.7, v);
  for (let f = 0; f < 4; f++) for (const sx of [-2.4, 0, 2.4]) g.facadeBox(0, -0.4, 7.2, 6.4, 0, sx, 3.4 + f * 2.8, 1.4, 0.12, 0.7, 0xe5e7eb);
  g.facadeBox(0, -0.4, 7.2, 6.4, 0, 0, 3.0, 4.0, 0.2, 2.2, acc);
  g.box(0, 14.95, -0.4, 7.5, 0.5, 6.7, acc); g.facadeBox(0, -0.4, 7.2, 6.4, 0, 0, 13.0, 3.4, 1.0, 0.2, 0xffd166, 1);
  if (g.hi) for (const sx of [-2.3, 2.3]) { g.blob(sx, 0, 3.4, 0.5, 1.2, 0x2f7a45); g.box(sx, 0, 3.4, 0.7, 0.5, 0.7, DARK); }
}
function cinema(g: Geo, v: number) {
  pave(g, 0x6b7280); plinth(g, 0, -0.8, 7.6, 5.6, 0x4b5563);
  const acc = [0x7b2cbf, 0xe63946, 0x0ea5e9][v % 3];
  g.box(0, 0.45, -0.8, 7.6, 8.0, 5.6, 0x1f2937, { top: 0x374151 });
  g.facadeQuad(0, -0.8, 7.6, 5.6, 0, -3.4, 3.4, 0.6, 3.0, 0.05, 0xfbbf24, 0.9);
  g.facadeBox(0, -0.8, 7.6, 5.6, 0, 0, 3.2, 7.8, 1.6, 1.2, acc, 1);
  if (g.hi) for (let k = 0; k < 14; k++) g.facadeBox(0, -0.8, 7.6, 5.6, 0, -3.6 + k * 0.55, 4.85, 0.2, 0.2, 1.25, 0xfff3c4, 1);
  for (const sx of [-2.2, 2.2]) g.facadeBox(0, -0.8, 7.6, 5.6, 0, sx, 5.4, 2.2, 2.6, 0.12, [0xef476f, 0x06d6a0, 0xffd166][(v + (sx > 0 ? 1 : 0)) % 3], 0.8);
  g.box(0, 8.45, -2.4, 3, 1.5, 1.5, acc, { glow: 0.8 });
}
function deptStore(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.3, 7.6, 7.0, 0xb9ae9c);
  const stone = [0xe7dcc8, 0xd6d3d1, 0xf1e4cf][v % 3];
  g.box(0, 0.45, -0.3, 7.6, 12, 7.0, stone);
  g.facadeQuad(0, -0.3, 7.6, 7.0, 0, -3.4, 3.4, 0.6, 3.6, 0.05, GLASS2, 1);
  grid(g, 0, -0.3, 7.6, 7.0, 4.2, 3, 2.7, GLASS, stone, 1.5, 0.75, v);
  if (g.hi) for (let k = 0; k < 5; k++) g.facadeBox(0, -0.3, 7.6, 7.0, 0, -3.2 + k * 1.6, 0.45, 0.4, 12, 0.3, 0xffffff);
  g.box(0, 12.45, -0.3, 8.0, 0.7, 7.4, 0xffffff); g.facadeBox(0, -0.3, 7.6, 7.0, 0, 0, 3.7, 5, 0.6, 0.2, [0xc1121f, 0x1d4ed8, 0x065f46][v % 3], 1);
  if (g.hi) g.cyl(0, 13.15, -0.3, 1.6, 1.8, 0x3d8a7a, 12, 0x3d8a7a, 0.4);
}
function fastFood(g: Geo, v: number) {
  pave(g, 0x9ca3af); const acc = [0xe63946, 0xffb703, 0x2a9d47][v % 3];
  plinth(g, -0.5, -1.2, 5.8, 4.6); g.box(-0.5, 0.45, -1.2, 5.8, 3.4, 4.6, 0xfef3c7); g.box(-0.5, 3.85, -1.2, 6.1, 0.7, 4.9, acc);
  g.facadeQuad(-0.5, -1.2, 5.8, 4.6, 0, -2.6, 2.6, 0.6, 2.8, 0.05, GLASS2, 1); g.facadeQuad(-0.5, -1.2, 5.8, 4.6, 1, -1.6, 1.6, 0.6, 2.8, 0.05, GLASS2, 1);
  g.box(3.3, 0, 2.6, 0.35, 9, 0.35, 0x9ca3af); g.box(3.3, 9, 2.6, 2.2, 2.2, 0.4, acc, { glow: 1 }); g.box(3.3, 9.6, 2.8, 1.2, 1.0, 0.05, 0xffffff, { glow: 1 });
  for (let k = 0; k < 3; k++) g.ground(-2.5 + k * 2.2, 0.05, 2.6, 0.08, 2.4, 0xffffff);
  if (g.hi) { g.box(2.5, 0.45, -1.2, 0.8, 1.6, 0.6, 0x1f2937, { glow: 0.6 }); g.cyl(-2.8, 0, 2.5, 0.5, 0.75, 0xfafafa, 10); g.cone(-2.8, 2.0, 2.5, 1.2, 0.5, acc, 10); g.cyl(-2.8, 0, 2.5, 0.05, 2.1, 0x9ca3af); }
}
function restaurant(g: Geo, v: number) {
  pave(g, 0xe7dfd2); plinth(g, 0, -0.6, 7.0, 6.0);
  const wall = [0xf1e4cf, 0xe8d5c4, 0xdde5b6][v % 3], acc = [0x6d2e46, 0x2a9d8f, 0xbc6c25][v % 3];
  g.box(0, 0.45, -0.6, 7.0, 6.0, 6.0, wall); grid(g, 0, -0.6, 7.0, 6.0, 0.45, 2, 3.0, GLASS, 0xffffff, 1.7, 0.85, v);
  g.box(0, 6.45, -0.6, 7.3, 0.3, 6.3, acc);
  if (g.hi) { g.rail(-3.5, -3.6, 3.5, -3.6, 6.75, 0.9, DARK); g.rail(-3.5, 2.4, 3.5, 2.4, 6.75, 0.9, DARK); for (const [x, z] of [[-2, -1], [1.5, 0.5]]) { g.cyl(x, 6.75, z, 0.05, 2.0, 0x9ca3af); g.cone(x, 8.5, z, 1.2, 0.5, 0xffffff, 10); g.cyl(x, 6.75, z, 0.45, 0.75, 0xfafafa, 10); } }
  for (let k = 0; k < 6; k++) { const x0 = -3.4 + k * 1.15; g.quad([x0, 2.9, 2.4 + 1.2], [x0 + 1.15, 2.9, 2.4 + 1.2], [x0 + 1.15, 3.5, 2.4], [x0, 3.5, 2.4], k % 2 ? 0xffffff : acc); }
}
function gym(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.4, 7.4, 6.4, CONC);
  g.box(0, 0.45, -0.4, 7.4, 7.0, 6.4, 0x1f2937, { top: 0x374151 });
  for (const side of [0, 1, 3]) g.facadeQuad(0, -0.4, 7.4, 6.4, side, -3.4, 3.4, 0.7, 6.8, 0.05, [0x7dd3fc, 0x86efac, 0xfca5a5][v % 3], 0.9);
  if (g.hi) for (let k = -3; k <= 3; k++) g.facadeQuad(0, -0.4, 7.4, 6.4, 0, k - 0.05, k + 0.05, 0.7, 6.8, 0.07, 0x1f2937, 0);
  g.facadeBox(0, -0.4, 7.4, 6.4, 0, 0, 6.0, 4.4, 1.0, 0.2, [0xef476f, 0x06d6a0, 0xffd166][v % 3], 1);
  g.box(0, 7.45, -0.4, 7.6, 0.4, 6.6, 0x374151); if (g.hi) for (let k = 0; k < 3; k++) g.box(-2 + k * 2, 7.85, -1.4, 1.2, 0.8, 1.2, 0x9ca3af);
}

// ---------- commercial L3
function hotelTower(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.4, 7.6, 7.0, 0xb9ae9c);
  const acc = [0xd4a373, 0x1e3a8a, 0x9b2226][v % 3], floors = 16 + (v % 3) * 2;
  g.box(0, 0.45, -0.4, 7.6, 4.2, 7.0, 0xe7dcc8); g.facadeQuad(0, -0.4, 7.6, 7.0, 0, -3.4, 3.4, 0.6, 4.2, 0.05, GLASS2, 1);
  g.facadeBox(0, -0.4, 7.6, 7.0, 0, 0, 4.2, 5, 0.3, 2.4, acc);
  g.box(0, 4.65, -0.6, 6.2, floors * 2.9, 5.6, [0xf8fafc, 0xe0e7ef, 0xfdf2e9][v % 3]);
  grid(g, 0, -0.6, 6.2, 5.6, 4.65, floors, 2.9, 0x2b4c6f, acc, 1.4, 0.7, v);
  const top = 4.65 + floors * 2.9;
  g.box(0, top, -0.6, 6.5, 1.2, 5.9, acc); g.facadeBox(0, -0.6, 6.2, 5.6, 0, 0, top + 0.15, 3.6, 0.9, 0.2, 0xffd166, 1);
  if (g.hi) { g.cyl(0, top + 1.2, -0.6, 2.2, 0.1, 0x4b5563, 16, 0x4b5563); g.box(0, top + 1.31, -0.6, 2.2, 0.02, 0.3, 0xffffff); }
}
function arcade(g: Geo, v: number) {
  pave(g, 0xe7dfd2); plinth(g, 0, 0, 7.6, 7.6, 0xb9ae9c);
  g.box(0, 0.45, 0, 7.6, 7.0, 7.6, [0xf1e4cf, 0xe5e7eb, 0xfde2e4][v % 3]);
  grid(g, 0, 0, 7.6, 7.6, 0.45, 2, 3.5, GLASS2, 0xffffff, 1.9, 0.9, v);
  g.box(0, 7.45, 0, 7.9, 0.5, 7.9, 0xffffff);
  g.cyl(0, 7.95, 0, 3.2, 1.0, 0xffffff, 18, 0xffffff); g.cyl(0, 8.95, 0, 3.0, 2.5, 0x9cc9f0, 18, 0x9cc9f0, 0.6, 0.8);
  if (g.hi) { g.cyl(0, 11.45, 0, 0.6, 1.0, 0xd4a373, 10, 0xd4a373); g.cone(0, 12.45, 0, 0.4, 1.6, 0xd4a373, 8); for (let k = 0; k < 4; k++) g.facadeBox(0, 0, 7.6, 7.6, k, 0, 7.45, 2.4, 2.0, 0.3, 0xffffff); }
}
function podiumTower(g: Geo, v: number) {
  pave(g); plinth(g, 0, 0, 7.6, 7.6, 0x8d99ae);
  const acc = [0xe63946, 0xf08c00, 0x0ea5e9][v % 3];
  g.box(0, 0.45, 0, 7.6, 6.5, 7.6, 0xf1f5f9); g.facadeQuad(0, 0, 7.6, 7.6, 0, -3.6, 3.6, 0.6, 6.2, 0.05, GLASS2, 1); g.facadeQuad(0, 0, 7.6, 7.6, 1, -3.6, 3.6, 0.6, 6.2, 0.05, GLASS2, 1);
  for (let k = 0; k < 3; k++) g.facadeBox(0, 0, 7.6, 7.6, k, 0, 5.2, 5.6, 1.0, 0.2, acc, 1);
  const floors = 14 + (v % 3) * 3;
  g.tower(1.0, 6.95, -1.0, 4.8, 4.8, floors, 3.3, 0x334155, 0x7cc3e8, { top: 0x1f2937, seed: v + 5, bands: true, glowP: 0.75 });
  if (g.hi) { g.ground(-2.2, 7.0, 2.2, 3, 3, 0x5fbf45); tree(g, -2.2, 2.2, 0); }
}
function neonBlock(g: Geo, v: number) {
  pave(g, 0x4b5563); plinth(g, 0, 0, 7.6, 7.6, 0x374151);
  g.box(0, 0.45, 0, 7.6, 16, 7.6, 0x111827, { top: 0x1f2937 });
  const neon = [0xff3cac, 0x00e5ff, 0xffd60a, 0x7cff6b, 0xff6b35];
  for (let f = 0; f < 7; f++) for (let side = 0; side < 4; side++) g.facadeQuad(0, 0, 7.6, 7.6, side, -3.6, 3.6, 1.0 + f * 2.2, 1.3 + f * 2.2, 0.05, neon[(f + side + v) % 5], 1);
  for (let side = 0; side < 4; side++) g.facadeBox(0, 0, 7.6, 7.6, side, 0, 10, 5, 3, 0.3, neon[(side + v + 2) % 5], 1);
  g.facadeQuad(0, 0, 7.6, 7.6, 0, -3.0, 3.0, 0.6, 3.0, 0.05, 0xffd166, 1);
  if (g.hi) { g.box(0, 16.45, 0, 1, 6, 1, 0x9ca3af); g.cone(0, 22.45, 0, 0.6, 2, neon[v % 5], 6); }
}
function roofGardenStore(g: Geo, v: number) {
  pave(g); plinth(g, 0, 0, 7.6, 7.6, 0xb9ae9c);
  const wall = [0xe9d8a6, 0xd6e2e9, 0xe5c3a6][v % 3];
  let y = 0.45, w = 7.6;
  for (let s = 0; s < 3; s++) { g.box(0, y, 0, w, 6, w, wall, { top: 0x5fbf45 }); g.facadeQuad(0, 0, w, w, 0, -w / 2 + 0.2, w / 2 - 0.2, y + 0.6, y + 5.4, 0.05, GLASS2, 0.9); g.facadeQuad(0, 0, w, w, 1, -w / 2 + 0.2, w / 2 - 0.2, y + 0.6, y + 5.4, 0.05, GLASS2, 0.9); y += 6; if (g.hi) for (let k = 0; k < 3; k++) g.blob(-w / 2 + 0.8 + k * 1.5, y, w / 2 - 0.6, 0.5, 0.9, 0x4caf3c); w -= 1.8; }
  g.facadeBox(0, 0, 7.6, 7.6, 0, 0, 5.0, 5, 0.9, 0.2, [0xc1121f, 0x0a9396, 0xee9b00][v % 3], 1);
}
function conference(g: Geo, v: number) {
  pave(g, 0xe7dfd2); plinth(g, 0, -0.5, 7.6, 6.6, CONC);
  g.box(0, 0.45, -0.5, 7.6, 9, 6.6, 0xf8fafc);
  g.quad([-3.8, 9.45, 2.8], [3.8, 9.45, 2.8], [3.8, 12.5, -3.8], [-3.8, 12.5, -3.8], [0x0ea5e9, 0x64748b, 0x2a9d8f][v % 3]);
  g.quad([-3.8, 9.45, 2.8], [-3.8, 12.5, -3.8], [-3.8, 9.45, -3.8], [-3.8, 9.45, -3.8], 0xe5e7eb); g.quad([3.8, 9.45, 2.8], [3.8, 9.45, -3.8], [3.8, 12.5, -3.8], [3.8, 12.5, -3.8], 0xe5e7eb);
  g.facadeQuad(0, -0.5, 7.6, 6.6, 0, -3.6, 3.6, 0.6, 9.0, 0.05, GLASS2, 0.9);
  if (g.hi) for (let k = -3; k <= 3; k++) g.facadeQuad(0, -0.5, 7.6, 6.6, 0, k - 0.06, k + 0.06, 0.6, 9.0, 0.07, 0xf8fafc, 0);
  for (const sx of [-3, -1.5, 0, 1.5, 3]) g.box(sx, 0, 3.6, 0.1, 5, 0.1, 0x9ca3af); for (const [sx, c] of [[-3, 0xe63946], [-1.5, 0xffd166], [0, 0x2a9d8f], [1.5, 0x1d7cd6], [3, 0xf8fafc]] as number[][]) g.box(sx + 0.35, 3.8, 3.6, 0.6, 1.0, 0.02, c);
}

// ---------- industry L1
function warehouse(g: Geo, v: number) {
  pave(g, 0xbdb7ab); plinth(g, 0, -1.2, 7.4, 5.0, 0x8d8a82);
  const wall = [0xd4d4d8, 0x93c5fd, 0xfde68a][v % 3];
  g.box(0, 0.45, -1.2, 7.4, 4.6, 5.0, wall, { top: 0x6b7280 });
  if (g.hi) for (let k = 0; k < 14; k++) g.facadeQuad(0, -1.2, 7.4, 5.0, 1, -2.4 + k * 0.35, -2.3 + k * 0.35, 0.45, 5.05, 0.05, 0x9ca3af, 0);
  for (const sx of [-2.3, 0, 2.3]) { g.facadeQuad(0, -1.2, 7.4, 5.0, 0, sx - 0.9, sx + 0.9, 0.45, 3.2, 0.05, 0x6b7280, 0.1); g.facadeBox(0, -1.2, 7.4, 5.0, 0, sx, 3.3, 2.0, 0.12, 0.8, 0x374151); }
  g.box(-1.0, 0, 2.9, 2.3, 2.6, 3.0, 0xffffff); g.box(-1.0, 0.5, 4.6, 2.2, 1.9, 0.6, [0xe63946, 0x1d7cd6, 0x2a9d47][v % 3]);
  if (g.hi) { g.box(2.6, 0, 2.6, 1.0, 1.0, 1.0, 0xc68642); g.box(2.6, 1, 2.6, 1.0, 1.0, 1.0, 0xb5763a); g.box(3.3, 0, 3.4, 0.6, 1.3, 1.1, 0xfacc15); }
}
function sawmill(g: Geo, v: number) {
  pave(g, 0xc4a77d);
  g.box(-1.0, 0, -1.4, 5.0, 3.6, 4.4, WOOD); g.gable(-1.0, 3.6, -1.4, 5.0, 4.4, 1.6, 0x5b4636, WOOD);
  g.facadeQuad(-1.0, -1.4, 5.0, 4.4, 0, -1.4, 1.4, 0, 2.8, 0.05, 0x3f2d20, 0.3);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) { g.cyl(-2.2 + k * 0.8 + r * 0.4, 0.35 + r * 0.65, 3.0, 0.35, 0.01, 0x8b5a2b); g.box(-2.2 + k * 0.8 + r * 0.4, 0.05 + r * 0.65, 3.0, 0.68, 0.62, 1.8, 0x9c6b3f); }
  if (g.hi) { for (let k = 0; k < 5; k++) g.box(2.6, k * 0.25, 2.4, 1.6, 0.2, 2.4, k % 2 ? 0xd4a373 : 0xc99a6b); g.cyl(2.8, 0, -2.8, 0.4, 5, 0x9ca3af, 8, DARK); tree(g, 3.3, 0.2, 0.7); }
}
function greenhouse(g: Geo, v: number) {
  pave(g, 0x8fb070);
  for (const sx of [-1.9, 1.9]) {
    g.box(sx, 0, -0.3, 3.4, 2.4, 7.0, 0xd6f5ff, { glow: 0.3 });
    g.quad([sx - 1.7, 2.4, 3.2], [sx, 3.6, 3.2], [sx, 3.6, -3.8], [sx - 1.7, 2.4, -3.8], 0xc7f0ff); g.quad([sx, 3.6, 3.2], [sx + 1.7, 2.4, 3.2], [sx + 1.7, 2.4, -3.8], [sx, 3.6, -3.8], 0xc7f0ff);
    if (g.hi) for (let k = 0; k < 6; k++) g.box(sx, 0, -3.3 + k * 1.2, 2.8, 0.6, 0.6, [0x4caf3c, 0xe63946, 0xffd166][(k + v) % 3]);
  }
  if (g.hi) { g.cyl(0, 0, 3.6, 0.6, 2.0, 0x60a5fa, 10, 0x3b82f6); }
}
function recycling(g: Geo, v: number) {
  pave(g, 0xa8a29e); const cs = [0x2a9d47, 0x1d7cd6, 0xffd166, 0xe63946];
  g.box(-2.2, 0, -2.2, 3.4, 3.2, 3.2, 0xd1d5db, { top: 0x6b7280 }); g.facadeBox(-2.2, -2.2, 3.4, 3.2, 0, 0, 2.4, 3.0, 0.6, 0.12, 0x16a34a, 1);
  for (let k = 0; k < 4; k++) { g.box(1.0 + (k % 2) * 2.1, 0, -2.6 + Math.floor(k / 2) * 2.2, 1.8, 1.2, 1.6, cs[(k + v) % 4]); }
  for (let k = 0; k < 3; k++) g.blob(-2.5 + k * 1.3, 0, 2.6, 0.8, 1.2, [0x9ca3af, 0x8d6e4f, 0x60a5fa][k]);
  if (g.hi) { g.box(2.4, 0, 2.6, 0.3, 4.5, 0.3, 0xfacc15); g.box(1.2, 4.3, 2.6, 2.6, 0.25, 0.25, 0xfacc15); g.box(0.2, 3.4, 2.6, 0.1, 1.0, 0.1, DARK); fence(g, S - 0.6, S - 0.6, 2.5, 0x9ca3af); }
}
function workshop(g: Geo, v: number) {
  pave(g, 0xbdb7ab); plinth(g, 0, -0.8, 6.8, 5.6, 0x8d8a82);
  const wall = [0xe9edc9, 0xccd5ae, 0xfefae0][v % 3];
  g.box(0, 0.45, -0.8, 6.8, 5.4, 5.6, wall); g.gable(0, 5.85, -0.8, 6.8, 5.6, 1.4, 0x52525b, wall);
  g.facadeQuad(0, -0.8, 6.8, 5.6, 0, -2.0, 0.6, 0.45, 4.2, 0.05, 0x6b7280, 0.15); g.win(0, -0.8, 6.8, 5.6, 0, 1.4, 2.8, 1.2, 2.6, GLASS, 1);
  if (g.hi) { for (let k = 0; k < 9; k++) g.facadeQuad(0, -0.8, 6.8, 5.6, 0, -2.0, 0.6, 0.6 + k * 0.42, 0.66 + k * 0.42, 0.07, 0x4b5563, 0); g.box(-2.6, 0, 3.0, 2.0, 1.0, 1.4, 0x1d4ed8); g.box(-2.6, 1.0, 3.0, 1.6, 0.6, 1.0, 0x22303f); g.box(2.4, 0, 2.8, 1.4, 0.8, 1.0, 0xc68642); }
  g.box(3.6, 0.45, -0.8, 0.2, 6.5, 0.2, 0xfacc15);
}
function tankYard(g: Geo, v: number) {
  pave(g, 0xa8a29e);
  for (const [x, z, r, h] of [[-2.2, -2.2, 1.6, 4.5], [1.8, -2.4, 1.4, 4.0], [-2.0, 1.8, 1.2, 3.4], [2.0, 1.6, 1.6, 5.0]]) {
    g.cyl(x, 0, z, r, h, [0xf1f5f9, 0xe5e7eb, 0xfde68a][v % 3], 16, 0xd1d5db); g.cyl(x, h * 0.6, z, r + 0.04, 0.3, [0x2a9d8f, 0xe63946, 0x1d7cd6][v % 3], 16, 0x2a9d8f);
    if (g.hi) for (let k = 0; k < Math.floor(h / 0.5); k++) g.box(x + r + 0.02, 0.2 + k * 0.5, z, 0.04, 0.05, 0.4, DARK);
  }
  if (g.hi) { g.box(0, 2.6, -2.3, 2.6, 0.3, 0.3, 0x9ca3af); g.box(0, 2.2, 1.7, 2.6, 0.3, 0.3, 0x9ca3af); fence(g, S - 0.6, S - 0.6, 2.5, 0x9ca3af); }
}

// ---------- industry L2
function brewery(g: Geo, v: number) {
  pave(g, 0xbdb7ab); plinth(g, -1.4, -1.0, 4.8, 5.6, 0x8d8a82);
  g.box(-1.4, 0.45, -1.0, 4.8, 6.5, 5.6, BRICK); grid(g, -1.4, -1.0, 4.8, 5.6, 0.45, 2, 3.2, GLASS, 0xf3efe6, 1.6, 0.6, v);
  g.gable(-1.4, 6.95, -1.0, 4.8, 5.6, 1.8, 0x3d5a80, BRICK); g.cyl(-2.6, 6.95, -2.6, 0.5, 6, BRICK, 10, DARK);
  for (const z of [-2.4, 0, 2.4]) { g.cyl(2.6, 0, z, 1.0, 5.0, 0xd08c60, 14, 0xb87333); g.cone(2.6, 5.0, z, 1.05, 0.8, 0xb87333, 14); }
  if (g.hi) { g.box(2.6, 4.2, 0, 0.25, 0.25, 5.2, 0x9ca3af); for (let k = 0; k < 3; k++) g.cyl(-3.4 + k * 0.7, 0, 3.4, 0.3, 0.6, 0x8d6e4f, 10, 0x6b4f35); }
}
function carFactory(g: Geo, v: number) {
  pave(g, 0xa8a29e); plinth(g, 0, -1.4, 7.6, 4.8, 0x77736b);
  g.box(0, 0.45, -1.4, 7.6, 6.0, 4.8, [0xe5e7eb, 0xadb5bd, 0xdee2e6][v % 3], { top: 0x4b5563 });
  for (let k = 0; k < 4; k++) g.gable(-2.85 + k * 1.9, 6.45, -1.4, 1.9, 4.8, 0.8, 0x1d4ed8, 0xe5e7eb);
  g.facadeQuad(0, -1.4, 7.6, 4.8, 0, -3.4, 3.4, 4.2, 5.8, 0.05, GLASS2, 0.7); g.facadeQuad(0, -1.4, 7.6, 4.8, 0, -1.5, 1.5, 0.45, 3.4, 0.05, 0x6b7280, 0.1);
  for (let k = 0; k < 4; k++) { const cx = -3.0 + k * 2.0, col = [0xe63946, 0x1d4ed8, 0xf8fafc, 0x1f2937][(k + v) % 4]; g.box(cx, 0, 2.8, 1.5, 0.55, 3.2, col); g.box(cx, 0.55, 2.6, 1.3, 0.45, 1.6, 0x22303f); }
  if (g.hi) { g.facadeBox(0, -1.4, 7.6, 4.8, 0, 0, 5.9, 3.5, 0.6, 0.2, 0x1d4ed8, 1); g.box(-3.0, 6.45, -2.6, 1.2, 1.0, 1.2, 0x9ca3af); }
}
function foodPlant(g: Geo, v: number) {
  pave(g, 0xbdb7ab); plinth(g, -1.2, 0, 5.0, 7.0, 0x8d8a82);
  g.box(-1.2, 0.45, 0, 5.0, 5.5, 7.0, 0xfafafa, { top: 0x6b7280 }); grid(g, -1.2, 0, 5.0, 7.0, 0.45, 2, 2.75, GLASS2, 0xffffff, 1.8, 0.7, v);
  g.facadeBox(-1.2, 0, 5.0, 7.0, 0, 0, 4.4, 4, 1.0, 0.2, [0x2a9d47, 0xf08c00, 0xe63946][v % 3], 1);
  for (const z of [-2.4, 0, 2.4]) { g.cyl(2.8, 0, z, 0.9, 8, 0xe5e7eb, 14, 0xd1d5db); g.cone(2.8, 8, z, 0.95, 1.2, 0xcbd5e1, 14); }
  if (g.hi) { g.box(2.8, 7.2, 0, 0.3, 0.3, 5.2, 0x9ca3af); g.box(1.8, 5.5, 0, 1.4, 0.3, 0.3, 0x9ca3af); }
}
function metalworks(g: Geo, v: number) {
  pave(g, 0x8d8a82); plinth(g, -0.8, -1.0, 6.0, 5.6, 0x6b6964);
  g.box(-0.8, 0.45, -1.0, 6.0, 7.0, 5.6, [0x6d6875, 0x5c677d, 0x7f5539][v % 3], { top: 0x374151 });
  g.facadeQuad(-0.8, -1.0, 6.0, 5.6, 0, -2.6, 2.6, 5.4, 6.8, 0.05, 0xff8c42, 0.9);
  g.facadeQuad(-0.8, -1.0, 6.0, 5.6, 0, -1.2, 1.2, 0.45, 4.0, 0.05, 0x3f3f46, 0.4);
  for (const sx of [-2.6, -0.8]) g.cyl(sx, 7.45, -2.6, 0.45, 6, 0x9ca3af, 10, 0x111827);
  g.quad([2.4, 0.6, 3.6], [3.6, 0.6, 3.6], [3.6, 4.5, -0.2], [2.4, 4.5, -0.2], 0x52525b);
  if (g.hi) { for (let k = 0; k < 4; k++) g.box(3.0, 1.0 + k * 0.95, 3.0 - k * 0.95, 0.6, 0.3, 0.6, 0xa8a29e); g.box(3.0, 0, 3.6, 1.6, 0.8, 1.2, 0x9a3412); }
}
function printHall(g: Geo, v: number) {
  pave(g, 0xbdb7ab); plinth(g, 0, -0.6, 7.4, 6.0, 0x8d8a82);
  g.box(0, 0.45, -0.6, 7.4, 4.8, 6.0, [0xe9ecef, 0xffe8d6, 0xe3f2fd][v % 3], { top: 0x6b7280 });
  for (let k = 0; k < 5; k++) { const x = -2.9 + k * 1.45; g.quad([x - 0.6, 5.25, 2.4], [x + 0.6, 5.25, 2.4], [x + 0.6, 6.2, 2.4], [x - 0.6, 5.25, 2.4], 0x7cc3e8); g.quad([x - 0.6, 5.25, -3.6], [x + 0.6, 6.2, -3.6], [x + 0.6, 6.2, 2.4], [x - 0.6, 5.25, 2.4], 0x9ca3af); g.quad([x + 0.6, 5.25, 2.4], [x + 0.6, 5.25, -3.6], [x + 0.6, 6.2, -3.6], [x + 0.6, 6.2, 2.4], GLASS2, 0.6); }
  grid(g, 0, -0.6, 7.4, 6.0, 0.45, 1, 4.0, GLASS, 0xffffff, 1.6, 0.7, v);
  if (g.hi) { g.box(-2.6, 0, 3.4, 1.2, 1.2, 1.2, 0xffffff); g.box(-1.3, 0, 3.4, 1.0, 1.0, 1.0, 0xfafafa); }
}
function chemical(g: Geo, v: number) {
  pave(g, 0xa8a29e);
  g.box(-2.0, 0, -2.0, 3.6, 4.0, 3.6, 0xd1d5db, { top: 0x6b7280 }); grid(g, -2.0, -2.0, 3.6, 3.6, 0, 1, 4.0, GLASS, 0xffffff, 1.5, 0.6, v);
  g.cyl(2.0, 0, -2.0, 1.3, 9, 0xf1f5f9, 14, 0xe2e8f0); g.cyl(2.0, 9, -2.0, 0.5, 2, 0x9ca3af, 10, 0x111827);
  g.cyl(-2.0, 0, 2.2, 1.2, 0.01, 0xe5e7eb); g.blob(-2.0, 0, 2.2, 1.3, 2.4, 0xf8fafc);
  g.cyl(2.2, 0, 2.2, 1.0, 5.5, [0xffd166, 0x06d6a0, 0xef476f][v % 3], 14, 0xe5e7eb);
  if (g.hi) { g.box(0, 3.2, -2.0, 4.0, 0.3, 0.3, 0x9ca3af); g.box(0, 2.6, 2.2, 4.0, 0.3, 0.3, 0xe63946); g.box(2.1, 2.0, 0, 0.3, 0.3, 4.2, 0x2a9d8f); g.box(-0.3, 0, 0, 0.3, 3.2, 0.3, 0x9ca3af); fence(g, S - 0.6, S - 0.6, 2.4, 0x9ca3af); }
}

// ---------- industry L3
function refinery(g: Geo, v: number) {
  pave(g, 0x8d8a82);
  for (const [x, z, h] of [[-2.4, -2.4, 18], [0, -2.6, 14], [2.4, -2.4, 20]]) { g.cyl(x, 0, z, 0.8, h, 0xe5e7eb, 12, 0x9ca3af); if (g.hi) for (let y = 3; y < h; y += 4) g.cyl(x, y, z, 1.05, 0.15, 0xfacc15, 12, 0xfacc15); g.box(x, h, z, 0.1, 1.5, 0.1, 0xe5e7eb); }
  g.cyl(2.6, 0, 2.4, 0.3, 22, 0xd1d5db, 8, DARK); g.cone(2.6, 22, 2.4, 0.5, 1.4, 0xff8c42, 8);
  for (const [x, z] of [[-2.4, 2.2], [0, 2.4]]) g.cyl(x, 0, z, 1.2, 4, 0xf1f5f9, 14, 0xe2e8f0);
  if (g.hi) { g.box(0, 6, -2.5, 5, 0.35, 0.35, 0x9ca3af); g.box(0, 3, 0, 0.35, 0.35, 5, 0x9ca3af); g.box(-1.2, 8, -2.5, 2.4, 0.2, 1.2, 0xfacc15); }
}
function steelworks(g: Geo, v: number) {
  pave(g, 0x6b6964); plinth(g, -1.0, 0, 5.4, 7.4, 0x57534e);
  g.box(-1.0, 0.45, 0, 5.4, 9, 7.4, 0x52525b, { top: 0x27272a }); g.facadeQuad(-1.0, 0, 5.4, 7.4, 0, -2.4, 2.4, 6.0, 8.4, 0.05, 0xff6b35, 1);
  g.cyl(2.6, 0, -1.8, 1.5, 16, 0x78716c, 14, 0x44403c, 1.0); g.cyl(2.6, 16, -1.8, 0.8, 3, 0x57534e, 10, 0x1c1917);
  g.cyl(2.8, 0, 2.4, 0.6, 20, 0xa8a29e, 10, 0x111827); for (const y of [6, 12, 18]) g.cyl(2.8, y, 2.4, 0.68, 0.5, 0xe63946, 10, 0xe63946);
  if (g.hi) { g.quad([1.2, 9.4, -1.8], [2.6, 14, -1.8], [2.6, 14, -1.0], [1.2, 9.4, -1.0], 0x9ca3af); g.box(-1.0, 9.45, -2.0, 1.4, 1.6, 1.4, 0x9ca3af); }
}
function logistics(g: Geo, v: number) {
  pave(g, 0xa8a29e); const cols = [0xe63946, 0x1d7cd6, 0x2a9d47, 0xffd166, 0xf08c00, 0x6d597a];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) for (let h = 0; h < 1 + ((r + c + v) % 3); h++) g.box(-2.6 + c * 1.5, h * 1.3, -2.4 + r * 2.6, 1.3, 1.25, 2.4, cols[(r * 2 + c + h + v) % 6]);
  for (const x of [0.8, 3.4]) { g.box(x, 0, -3.4, 0.4, 12, 0.4, 0xfacc15); g.box(x, 0, 3.4, 0.4, 12, 0.4, 0xfacc15); }
  g.box(2.1, 12, -3.4, 3.0, 0.6, 0.6, 0xfacc15); g.box(2.1, 12, 3.4, 3.0, 0.6, 0.6, 0xfacc15); g.box(-0.4, 12.4, 0, 8.6, 0.6, 0.8, 0xfacc15);
  if (g.hi) { g.box(-0.4, 11.0, 0, 1.2, 1.2, 1.2, 0x374151); g.box(-0.4, 7.0, 0, 0.05, 4.0, 0.05, DARK); g.box(-0.4, 6.0, 0, 1.3, 1.0, 2.4, cols[v % 6]); }
}
function dataCenter(g: Geo, v: number) {
  pave(g, 0xd6d3d1); plinth(g, 0, -0.4, 7.4, 6.6, CONC);
  g.box(0, 0.45, -0.4, 7.4, 7.5, 6.6, [0xf1f5f9, 0x1f2937, 0xe2e8f0][v % 3], { top: 0x4b5563 });
  for (let f = 0; f < 4; f++) for (let s = 0; s < 4; s++) g.facadeQuad(0, -0.4, 7.4, 6.6, s, -3.4, 3.4, 1.0 + f * 1.7, 1.15 + f * 1.7, 0.05, 0x22d3ee, 0.9);
  for (let k = 0; k < 6; k++) { const x = -2.8 + (k % 3) * 2.8, z = -2.2 + Math.floor(k / 3) * 3.2; g.box(x, 7.95, z, 1.8, 0.9, 1.8, 0x9ca3af); if (g.hi) g.cyl(x, 8.85, z, 0.7, 0.05, 0x374151, 12, 0x374151); }
  if (g.hi) fence(g, S - 0.6, S - 0.6, 2.2, 0x9ca3af);
}
function heavyComplex(g: Geo, v: number) {
  pave(g, 0x8d8a82);
  g.box(-1.6, 0, -1.6, 4.6, 10, 4.6, [0x7d8597, 0x6c757d, 0x8d99ae][v % 3], { top: 0x343a40 }); grid(g, -1.6, -1.6, 4.6, 4.6, 0, 3, 3.3, GLASS, 0xadb5bd, 1.5, 0.5, v);
  g.box(2.4, 0, 0, 2.8, 5, 7.2, 0xadb5bd, { top: 0x495057 });
  g.cyl(-2.6, 0, 2.8, 1.0, 12, 0xe9ecef, 12, 0xced4da); g.cyl(-0.4, 0, 2.8, 1.0, 12, 0xe9ecef, 12, 0xced4da);
  g.cyl(2.4, 5, -2.4, 0.5, 14, 0xdee2e6, 10, 0x111827); for (const y of [9, 15]) g.cyl(2.4, y, -2.4, 0.56, 0.5, 0xe63946, 10, 0xe63946);
  if (g.hi) { g.box(-1.5, 11, 2.8, 2.6, 0.4, 0.4, 0x9ca3af); g.box(0.6, 7, 0, 0.4, 0.4, 3, 0x9ca3af); }
}

// ---------- offices: 7 shapes × 3 heights
function officeShape(g: Geo, v: number, level: number) {
  const shape = Math.floor(v / 1) % 7;
  const floors = level === 1 ? 3 + (v % 2) : level === 2 ? 7 + (v % 3) : 15 + (v % 4) * 3;
  const glass = [0x6fb7e6, 0x58c4dd, 0x8aa2f5, 0x5fd3bf, 0x9cc9f0, 0x93c5fd, 0x67e8f9][v % 7];
  const frame = [0x2d3748, 0xf1f5f9, 0x1e293b, 0x64748b, 0xe2e8f0, 0x334155, 0xcbd5e1][(v + level) % 7];
  pave(g); plinth(g, 0, 0, 7.2, 7.2, 0x8d99ae);
  switch (shape) {
    case 0: office(g, v, floors, level === 3 ? 6.4 : 6.8); return;
    case 1: { // round glass tower
      g.cyl(0, 0.45, 0, 3.4, 3.4, frame, 18, frame);
      g.cyl(0, 3.85, 0, 3.1, floors * 3.4, glass, 18, 0x1f2937, 3.1, 0.7);
      for (let f = 1; f <= floors; f++) g.cyl(0, 3.85 + f * 3.4 - 0.1, 0, 3.18, 0.2, frame, 18, frame);
      if (g.hi) g.cyl(0, 3.95 + floors * 3.4, 0, 0.12, 6, 0xe5e7eb); return; }
    case 2: { // twin slabs
      for (const sx of [-1.9, 1.9]) { g.tower(sx, 0.45, 0, 3.0, 6.4, floors, 3.4, frame, glass, { top: 0x1f2937, seed: v + sx, bands: true, glowP: 0.7 }); }
      g.box(0, 0.45, 0, 1.0, 3.6, 4, GLASS2, { glow: 0.8 }); return; }
    case 3: { // slanted roof
      g.tower(0, 0.45, 0, 6.4, 6.4, floors, 3.4, frame, glass, { top: frame, seed: v, bands: true, glowP: 0.75 });
      const y = 0.75 + floors * 3.4;
      g.quad([-3.2, y, 3.2], [3.2, y, 3.2], [3.2, y + 4, -3.2], [-3.2, y + 4, -3.2], glass, 0.4);
      g.quad([-3.2, y, 3.2], [-3.2, y + 4, -3.2], [-3.2, y, -3.2], [-3.2, y, -3.2], frame); g.quad([3.2, y, 3.2], [3.2, y, -3.2], [3.2, y + 4, -3.2], [3.2, y + 4, -3.2], frame); return; }
    case 4: { // stacked boxes, alternately rotated
      for (let f = 0; f < floors; f += 2) { const w = f % 4 ? 6.0 : 5.0, d = f % 4 ? 5.0 : 6.4; g.box(0, 0.45 + f * 3.3, 0, w, Math.min(2, floors - f) * 3.3, d, frame); g.facadeQuad(0, 0, w, d, f % 4 ? 0 : 1, -w / 2 + 0.2, w / 2 - 0.2, 0.75 + f * 3.3, 0.45 + (f + Math.min(2, floors - f)) * 3.3 - 0.3, 0.05, glass, 0.8); g.facadeQuad(0, 0, w, d, f % 4 ? 2 : 3, -w / 2 + 0.2, w / 2 - 0.2, 0.75 + f * 3.3, 0.45 + (f + Math.min(2, floors - f)) * 3.3 - 0.3, 0.05, glass, 0.8); }
      return; }
    case 5: { // atrium with green core
      g.tower(0, 0.45, 0, 6.6, 6.6, floors, 3.4, frame, glass, { top: 0x1f2937, seed: v + 2, bands: true, glowP: 0.7 });
      for (let f = 2; f < floors; f += 3) for (let s = 0; s < 4; s++) g.facadeBox(0, 0, 6.6, 6.6, s, 0, 0.45 + f * 3.4, 4, 0.5, 0.6, 0x4caf3c);
      if (g.hi) g.blob(0, 0.75 + floors * 3.4, 0, 2.2, 1.6, 0x4caf3c); return; }
    default: { // tapering crown
      g.tower(0, 0.45, 0, 6.4, 6.4, Math.ceil(floors * 0.8), 3.4, frame, glass, { top: frame, seed: v + 4, bands: true, glowP: 0.75 });
      const y = 0.75 + Math.ceil(floors * 0.8) * 3.4;
      g.pyramid(0, y, 0, 6.2, 6.2, 6 + level * 2, glass);
      if (g.hi) g.cyl(0, y + 6 + level * 2, 0, 0.1, 4, 0xe5e7eb);
    }
  }
}

const RES1 = [house, house, house, bungalow, fachwerk, cubeHouse, doubleHouse, villa];
const RES2 = [townhouse, townhouse, rowHouses, brickBlock, altbau, woodBlock, courtyard];
const RES3 = [apartmentTower, apartmentTower, roundTower, steppedTower, twinTowers, glassResidential, brickTower, greenTower];
const COM1 = [shop, shop, cafe, kiosk, gasStation, supermarket, bakery, pharmacy];
const COM2 = [shopHouse, shopHouse, hotelSmall, cinema, deptStore, fastFood, restaurant, gym];
const COM3 = [mall, mall, hotelTower, arcade, podiumTower, neonBlock, roofGardenStore, conference];
const IND1 = [shed, shed, warehouse, sawmill, greenhouse, recycling, workshop, tankYard];
const IND2 = [factory, factory, brewery, carFactory, foodPlant, metalworks, printHall, chemical];
const IND3 = [plant, plant, refinery, steelworks, logistics, dataCenter, heavyComplex];
/** number of building variants per zone level */
export const VARIANTS = 8;
function pickDesign(list: ((g: Geo, v: number) => void)[], v: number) { return list[v % list.length]; }

/** returns geometry for an archetype key */
export function buildArchetype(key: string, hi = true): THREE.BufferGeometry {
  const g = new Geo(hi);
  const [kind, a, b, c] = key.split('_');
  if (kind === 'z') {
    const type = +a, level = +b, v = +c;
    const L = (a: typeof RES1, b: typeof RES1, c: typeof RES1) => pickDesign(level === 1 ? a : level === 2 ? b : c, v);
    if (type === Zone.Res) L(RES1, RES2, RES3)(g, v);
    else if (type === Zone.Com) L(COM1, COM2, COM3)(g, v);
    else if (type === Zone.Ind) L(IND1, IND2, IND3)(g, v);
    else if (type === Zone.Office) officeShape(g, v, level);
    else if (type === Zone.Farm) (level === 0 ? farmField : barn)(g, v);
    else if (type === Zone.Leisure) L(LEI1, LEI2, LEI3)(g, v);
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
  return `z_${type}_${level}_${variant % VARIANTS}`;
}

// ================================================================== v0.3: new services & leisure zone
function coalPlant(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x8d8a82);
  plinth(g, -4, 3, 11, 12, 0x6b6964);
  g.box(-4, 0.45, 3, 11, 11, 12, 0x7c7f86, { top: 0x3f3f46 }); grid(g, -4, 3, 11, 12, 0.45, 3, 3.5, GLASS, 0x9ca3af, 2.6, 0.6, 5);
  g.box(-4, 11.45, 3, 6, 4, 8, 0x6b7280, { top: 0x374151 });
  for (const [x, z] of [[5.5, -5.5], [5.5, 4.5]]) { // cooling towers (hyperboloid)
    g.cyl(x, 0, z, 4.2, 6, 0xd6d3d1, 20, 0xd6d3d1, 3.2); g.cyl(x, 6, z, 3.2, 6, 0xd6d3d1, 20, 0x57534e, 3.5);
    if (g.hi) { g.cyl(x, 11.6, z, 3.55, 0.5, 0xb91c1c, 20, 0x57534e, 3.55); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.box(x + Math.cos(a) * 4.1, 0, z + Math.sin(a) * 4.1, 0.4, 1.4, 0.4, 0x9ca3af); } }
  }
  g.cyl(-8.5, 0, -6.5, 1.1, 30, 0xe5e7eb, 12, 0x1f2937, 0.7); for (const y of [10, 20, 28]) g.cyl(-8.5, y, -6.5, 0.95 - y * 0.008, 0.8, 0xe63946, 12, 0xe63946, 0.95 - y * 0.008);
  for (let k = 0; k < 5; k++) g.blob(-1 + k * 1.6, 0, -8 + (k % 2), 1.4, 1.2, 0x27272a); // coal heaps
  if (g.hi) { g.box(-3, 6, -4.5, 0.6, 0.6, 9, 0x9ca3af); g.quad([-3, 0.4, -9], [-2.4, 0.4, -9], [-2.4, 6.6, -4], [-3, 6.6, -4], 0x52525b); }
  fence(g, W - 0.6, D - 0.6, 4, 0x9ca3af);
}
function waterworks(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x9fc07a);
  plinth(g, -3.5, -3, 7, 6); g.box(-3.5, 0.45, -3, 7, 5, 6, 0xe0f2fe, { top: 0x1d4ed8 }); g.gable(-3.5, 5.45, -3, 7, 6, 1.6, 0x1e40af, 0xe0f2fe);
  grid(g, -3.5, -3, 7, 6, 0.45, 1, 4.6, GLASS, TRIM, 1.8, 0.6, 2);
  for (const [x, z] of [[3.5, -3.5], [3.5, 3.5], [-3.5, 4]]) { g.cyl(x, 0, z, 2.8, 1.2, 0xb9ae9c, 18, 0xb9ae9c); g.cyl(x, 0.2, z, 2.5, 1.05, 0x38bdf8, 18, 0x3fb7e8); if (g.hi) g.box(x, 1.25, z, 5, 0.12, 0.25, 0x9ca3af); }
  if (g.hi) { g.box(0, 0.6, 0, 0.5, 0.5, 8, 0x64748b); g.cyl(-6.5, 0, 6.5, 0.12, 6, 0x9ca3af); g.box(-6.0, 5.4, 6.5, 1, 0.6, 0.05, 0x1d4ed8); }
}
function sewagePlant(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xa3b18a);
  for (const [x, z] of [[-7, -2.5], [0, -2.5], [7, -2.5]]) { g.cyl(x, 0, z, 3.2, 1.4, 0xc9c5bd, 20, 0xc9c5bd); g.cyl(x, 0.3, z, 2.9, 1.15, 0x6b8f71, 20, 0x7a9a6a); if (g.hi) { g.box(x, 1.5, z, 6, 0.15, 0.3, 0x9ca3af); g.cyl(x, 1.5, z, 0.3, 0.8, 0x6b7280); } }
  plinth(g, -4, 4.2, 9, 3.8); g.box(-4, 0.45, 4.2, 9, 3.6, 3.8, 0xe7e5e4, { top: 0x57534e }); grid(g, -4, 4.2, 9, 3.8, 0.45, 1, 3.4, GLASS, TRIM, 2, 0.6, 8);
  g.cyl(5.5, 0, 4.4, 2, 6, 0x84cc16, 16, 0x4d7c0f, 1.4); // digester
  if (g.hi) g.cone(5.5, 6, 4.4, 1.4, 1, 0x4d7c0f, 16);
  fence(g, W - 0.6, D - 0.6, 4, 0x9ca3af);
}
function landfill(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x8b7d5b);
  const cols = [0x6b7280, 0x8d6e4f, 0x9ca3af, 0x57534e, 0x78716c, 0xa8a29e];
  for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 2 + (k % 5) * 1.6; g.blob(Math.cos(a) * r - 1, 0, Math.sin(a) * r, 2.4 + (k % 3) * 0.7, 2.6 + (k % 4) * 0.8, cols[k % 6]); }
  if (g.hi) for (let k = 0; k < 18; k++) g.box(-6 + (k * 3.7) % 12, 1 + (k % 3), -6 + (k * 5.3) % 12, 0.6, 0.4, 0.5, [0xe63946, 0x1d7cd6, 0xffd166, 0x2a9d47][k % 4]);
  g.box(8, 0, 8, 4, 3, 4, 0xf1f5f9, { top: 0x6b7280 }); g.box(5.5, 0, 6, 1.8, 1.6, 3, 0xfacc15); g.box(5.5, 1.6, 5.2, 1.6, 1.0, 1.2, 0xfacc15);
  fence(g, W - 0.6, D - 0.6, 3, 0x6b7280);
}
function recyclingCenter(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x9ca3af);
  plinth(g, -2, -2.5, 11, 9); g.box(-2, 0.45, -2.5, 11, 6, 9, 0x2a9d47, { top: 0x14532d });
  for (let k = 0; k < 3; k++) g.facadeQuad(-2, -2.5, 11, 9, 0, -4.5 + k * 3.4, -2.3 + k * 3.4, 0.45, 4, 0.05, 0x374151, 0.2);
  g.facadeBox(-2, -2.5, 11, 9, 0, 0, 4.6, 6, 1.1, 0.1, 0xffffff, 0.6);
  for (let k = 0; k < 4; k++) g.box(-6 + k * 2.8, 0, 5.8, 2.4, 1.6, 2.6, [0x1d7cd6, 0xffd166, 0x16a34a, 0x9ca3af][k]);
  if (g.hi) { g.box(6.0, 0, -4, 2.4, 3.2, 6, 0xd1d5db); g.quad([4.8, 3.2, -1], [7.2, 3.2, -1], [7.2, 7, -6], [4.8, 7, -6], 0x6b7280); }
}
function incinerator(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xa8a29e);
  plinth(g, -1, 0, 11, 11, 0x78716c);
  g.box(-1, 0.45, 0, 11, 9, 11, [0x0ea5e9, 0xf97316, 0x64748b][0], { top: 0x1f2937 });
  for (let f = 0; f < 3; f++) g.facadeQuad(-1, 0, 11, 11, 0, -5, 5, 1.2 + f * 2.8, 1.5 + f * 2.8, 0.05, 0xffffff, 0);
  g.facadeQuad(-1, 0, 11, 11, 1, -4.5, 4.5, 3, 7.5, 0.05, GLASS2, 0.9);
  g.cyl(5.8, 0, -5.8, 1.2, 28, 0xe5e7eb, 14, 0x111827, 0.8); g.cyl(5.8, 25, -5.8, 0.85, 1.2, 0x0ea5e9, 14, 0x111827, 0.85);
  if (g.hi) { g.box(-1, 9.45, 0, 4, 2, 4, 0x9ca3af); g.box(4, 0, 6.5, 3, 3, 2, 0x374151); }
}
function hospital(g: Geo, W: number, D: number, v: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xd6d0c4);
  plinth(g, 0, -3, 18, 9); g.tower(0, 0.45, -3, 18, 9, 3, 3.4, 0xffffff, GLASS, { top: 0x6b7280, seed: v + 3, glowP: 0.7 });
  plinth(g, -4, -2, 8, 8); g.tower(-4, 0.45, -2, 8, 8, 8, 3.4, 0xf8fafc, 0x7cc3e8, { top: 0x6b7280, seed: v + 5, bands: true, glowP: 0.75 });
  const top = 0.75 + 8 * 3.4;
  g.cyl(-4, top, -2, 3, 0.15, 0x4b5563, 18, 0x4b5563); g.box(-4, top + 0.16, -2, 0.6, 0.02, 2.6, 0xffffff); g.box(-4.9, top + 0.16, -2, 0.25, 0.02, 2.6, 0xffffff); g.box(-3.1, top + 0.16, -2, 0.25, 0.02, 2.6, 0xffffff);
  g.box(-4, top - 5, 2.2, 3, 0.8, 0.2, 0xe63946, { glow: 1 }); g.box(-4, top - 6.1, 2.2, 0.8, 3, 0.2, 0xe63946, { glow: 1 });
  g.box(4.5, 0, 5.5, 6, 3.2, 3, 0xe63946, { top: 0xffffff }); g.facadeQuad(4.5, 5.5, 6, 3, 0, -2.5, 2.5, 0.2, 2.8, 0.05, 0xf1f5f9, 0.6);
  if (g.hi) { for (const x of [2.5, 6.5]) g.box(x, 0, 9.3, 2, 2.3, 4.6, 0xffffff); tree(g, -9, 9, 1); tree(g, 9.5, -9, 1); }
}
function highschool(g: Geo, W: number, D: number, v: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0xd6d0c4);
  plinth(g, -2, -2, 18, 7); g.tower(-2, 0.45, -2, 18, 7, 3, 3.4, [0xb5563c, 0xfff3b0, 0xe2e8f0][v % 3], GLASS, { top: 0x4b5563, seed: v + 9, glowP: 0.6 });
  g.facadeBox(-2, -2, 18, 7, 0, 0, 0.45, 4, 10.5, 0.6, 0xf8fafc); g.box(-2, 10.9, -2, 3, 1.2, 3, 0xe09f3e);
  if (g.hi) { g.cyl(-2, 12.1, -2, 0.8, 0.3, 0xffffff, 12, 0x1f2937); g.ground(5, 0.05, 4.8, 9, 5, 0xc8553d); g.ground(5, 0.06, 4.8, 7, 3.4, 0x4caf3c); g.box(1, 0, 4.8, 0.15, 2, 2.2, 0xffffff); g.box(9, 0, 4.8, 0.15, 2, 2.2, 0xffffff); tree(g, -10, 5, 1); }
}
function university(g: Geo, W: number, D: number, v: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x7cc24e);
  g.ground(0, 0.05, 2, 6, D - 2, 0xead9b0); g.ground(0, 0.05, 1, W - 2, 3, 0xead9b0);
  plinth(g, 0, -7, 16, 7); g.box(0, 0.45, -7, 16, 9, 7, 0xf5f0e1, { top: 0x6b7280 }); grid(g, 0, -7, 16, 7, 0.45, 2, 4.2, GLASS, TRIM, 1.8, 0.6, v);
  for (let k = 0; k < 6; k++) g.cyl(-5 + k * 2, 0.45, -3.2, 0.35, 7, 0xffffff, 10);
  g.quad([-7, 9.45, -3], [7, 9.45, -3], [0, 12.5, -3], [0, 12.5, -3], 0xf5f0e1); g.box(0, 9.45, -5, 14.4, 0.4, 4.5, 0xe5e0d1);
  g.cyl(0, 9.45, -8, 2.6, 2, 0xf5f0e1, 16, 0xf5f0e1); g.cyl(0, 11.45, -8, 2.4, 3, 0x2f7f9e, 16, 0x2f7f9e, 0.3);
  for (const sx of [-12, 12]) { plinth(g, sx, 2, 7, 12); g.tower(sx, 0.45, 2, 7, 12, 3, 3.6, 0xb5563c, GLASS, { top: 0x4b5563, seed: v + sx, glowP: 0.6 }); }
  if (g.hi) { for (const [x, z] of [[-4, 6], [4, 6], [-4, 9], [4, 9]]) tree(g, x, z, 1.1); g.cyl(0, 0, 8, 1.2, 0.6, 0xd6d3d1, 12, 0x7dd3fc); }
}
function outdoorPool(g: Geo, W: number, D: number) {
  g.ground(0, 0.03, 0, W - 0.4, D - 0.4, 0x7cc24e);
  g.ground(-2, 0.05, -1, 15, 10, 0xe7e5e4);
  g.box(-2, 0, -1, 13, 0.12, 8, 0xe0f2fe); g.ground(-2, 0.14, -1, 12.4, 7.4, 0x38bdf8, 0.15);
  if (g.hi) for (let k = 1; k < 5; k++) g.ground(-2, 0.15, -4.7 + k * 1.5, 12.4, 0.08, 0xffffff);
  g.ground(6.5, 0.14, 6, 4, 4, 0x7dd3fc, 0.15); g.box(6.5, 0, 6, 4.4, 0.1, 4.4, 0xe0f2fe);
  // slide tower
  g.box(7, 0, -6, 2, 7, 2, 0xf97316); g.box(7, 7, -6, 2.4, 0.3, 2.4, 0xfacc15);
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 1.5, y = 7 - k * 0.68; g.box(7 + Math.cos(a) * 2.2 - 0.4, y, -6 + Math.sin(a) * 2.2 + 0.4 * k / 10 + 1.4 * k / 10, 1.2, 0.3, 1.2, 0x06b6d4); }
  for (let k = 0; k < 6; k++) { const x = -9 + k * 2.6; g.box(x, 0.05, 7.5, 0.8, 0.12, 1.8, [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2][k % 4]); if (g.hi && k % 2 === 0) { g.cyl(x + 1.3, 0, 7.5, 0.05, 2.2, 0x9ca3af); g.cone(x + 1.3, 2.0, 7.5, 1.2, 0.5, [0xef476f, 0xffd166][k % 4 ? 1 : 0], 10); } }
  g.box(-8, 0, -8, 6, 3, 2.6, 0xfff1d6, { top: 0x2a9d8f });
  fence(g, W - 0.6, D - 0.6, 3, 0x2a9d8f);
}
function island(g: Geo) {
  g.cyl(0, 0, 0, 3.4, 0.35, 0xd1d5db, 20, 0x7cc24e);
  if (g.hi) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.blob(Math.cos(a) * 2.2, 0.35, Math.sin(a) * 2.2, 0.35, 0.4, FLOWERS[k % FLOWERS.length]); }
  tree(g, 0, 0, 1.1);
}
function svcModel2(g: Geo, id: string, v: number): boolean {
  const s = SVC[id], W = s.w * S, D = s.d * S;
  switch (id) {
    case 'coal': coalPlant(g, W, D); return true;
    case 'waterworks': waterworks(g, W, D); return true;
    case 'sewage': sewagePlant(g, W, D); return true;
    case 'landfill': landfill(g, W, D); return true;
    case 'recycling': recyclingCenter(g, W, D); return true;
    case 'incinerator': incinerator(g, W, D); return true;
    case 'hospital': hospital(g, W, D, v); return true;
    case 'highschool': highschool(g, W, D, v); return true;
    case 'university': university(g, W, D, v); return true;
    case 'pool': outdoorPool(g, W, D); return true;
    case 'island': island(g); return true;
  }
  return false;
}

// ---------- leisure zone (Freizeit)
function beerGarden(g: Geo, v: number) {
  lawn(g, 0x8bc34a); g.box(-2.2, 0, -2.2, 3.4, 3, 3.2, WOOD, { top: 0x7f1d1d }); g.gable(-2.2, 3, -2.2, 3.4, 3.2, 1.3, 0x7f1d1d, WOOD);
  for (let k = 0; k < 4; k++) { const x = -1.8 + (k % 2) * 3.6, z = 1.4 + Math.floor(k / 2) * 2.2; g.box(x + 1, 0.7, z, 2.2, 0.1, 0.7, WOOD); if (g.hi) { g.box(x + 1, 0.4, z - 0.6, 2.2, 0.08, 0.3, WOOD); g.box(x + 1, 0.4, z + 0.6, 2.2, 0.08, 0.3, WOOD); g.box(x + 1, 0, z, 0.1, 0.7, 0.1, WOOD); } }
  tree(g, 2.4, -2.2, 1.2); if (g.hi) for (let k = 0; k < 6; k++) g.blob(-3.6 + k * 1.4, 3.6, 3.6, 0.12, 0.12, [0xfff3c4, 0xffd166][k % 2]);
  void v;
}
function minigolf(g: Geo, v: number) {
  lawn(g, 0x6cc644);
  for (let k = 0; k < 4; k++) { const x = -2.2 + (k % 2) * 4.2, z = -2.2 + Math.floor(k / 2) * 4.2; g.box(x, 0, z, 3.4, 0.25, 1.2, 0xe5e7eb); g.ground(x, 0.27, z, 3.1, 0.9, 0x16a34a); if (g.hi) { g.cyl(x + 1.2, 0.27, z, 0.12, 0.02, 0x111827, 8); g.box(x + 1.2, 0.27, z, 0.04, 1, 0.04, 0xffffff); g.box(x + 1.35, 0.95, z, 0.3, 0.2, 0.02, [0xe63946, 0xffd166, 0x1d7cd6, 0xf97316][k]); } }
  g.box(0, 0, 0, 1.6, 1.8, 1.6, 0xffd166, { top: 0xe63946 }); if (g.hi) g.cone(0, 1.8, 0, 1.3, 1.2, 0xe63946, 8);
  void v;
}
function iceCream(g: Geo, v: number) {
  pave(g, 0xf5e6d3); plinth(g, 0, -1.5, 5, 4);
  const c = [0xffc8dd, 0xbde0fe, 0xfff3b0][v % 3];
  g.box(0, 0.45, -1.5, 5, 3.2, 4, c, { top: 0xffffff }); g.facadeQuad(0, -1.5, 5, 4, 0, -2, 2, 0.9, 2.8, 0.05, GLASS2, 1);
  for (let k = 0; k < 5; k++) g.facadeQuad(0, -1.5, 5, 4, 0, -2.5 + k, -2 + k, 3.0, 3.65, 0.25, k % 2 ? 0xffffff : 0xef476f, 0);
  g.cone(2.4, 3.65, 1.0, 0.5, -1.6, 0xd4a373, 8); g.blob(2.4, 3.7, 1.0, 0.55, 0.7, 0xffc8dd);
  for (const x of [-2.4, 0, 2.4]) { g.cyl(x, 0, 2.8, 0.45, 0.75, 0xffffff, 10); if (g.hi) { g.cyl(x, 0, 2.8, 0.05, 2.2, 0x9ca3af); g.cone(x, 2.0, 2.8, 1.1, 0.5, [0xef476f, 0x06d6a0, 0xffd166][(x + 3) % 3 | 0], 10); } }
}
function playground(g: Geo, v: number) {
  lawn(g, 0x7cc24e); g.ground(0, 0.05, 0, 6.8, 6.8, 0xe9c46a);
  g.box(-2, 0, -2, 1.8, 2.2, 1.8, 0xe63946); g.pyramid(-2, 2.2, -2, 1.8, 1.8, 1, 0x1d7cd6);
  g.quad([-1.1, 1.8, -1.6], [-1.1, 1.8, -2.4], [1.6, 0.1, -2.4], [1.6, 0.1, -1.6], 0xffd166);
  for (const x of [1.2, 3.0]) g.box(x, 0, 1.5, 0.12, 2.4, 0.12, 0x1d7cd6); g.box(2.1, 2.4, 1.5, 2, 0.12, 0.12, 0x1d7cd6);
  if (g.hi) { for (const x of [1.7, 2.5]) { g.box(x, 0.6, 1.5, 0.5, 0.06, 0.25, 0x111827); g.box(x, 0.66, 1.5, 0.02, 1.7, 0.02, 0x6b7280); } g.cyl(-2, 0, 2.2, 1.1, 0.3, 0xf4e1c1, 12); tree(g, 3, -3, 1); }
  void v;
}
function bowling(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.8, 7, 5.4); g.box(0, 0.45, -0.8, 7, 5.5, 5.4, [0x6d28d9, 0x1d4ed8, 0xbe185d][v % 3], { top: 0x1f2937 });
  g.facadeQuad(0, -0.8, 7, 5.4, 0, -3, 3, 0.45, 2.8, 0.05, GLASS2, 1);
  g.box(2.4, 6, 2.2, 0.25, 3.5, 0.25, 0x9ca3af); g.cyl(2.4, 8.4, 2.4, 0.55, 2.2, 0xffffff, 10, 0xffffff, 0.3, 0.5); g.cyl(2.4, 9.4, 2.4, 0.42, 0.3, 0xe63946, 10, 0xe63946, 0.42, 0.8);
  g.facadeBox(0, -0.8, 7, 5.4, 0, -1, 3.4, 4, 1.2, 0.15, 0xfacc15, 0.9);
}
function carousel(g: Geo, v: number) {
  lawn(g, 0x6cc644); g.ground(0, 0.05, 0, 7.4, 7.4, 0xead9b0);
  g.cyl(0, 0, 0, 3.4, 0.4, 0xb45309, 16, 0xfef3c7);
  g.cyl(0, 0.4, 0, 0.5, 3.6, 0xfacc15, 10);
  g.cyl(0, 4.0, 0, 3.6, 0.6, [0xe63946, 0x1d7cd6, 0x7c3aed][v % 3], 16, 0xffffff); g.cone(0, 4.6, 0, 3.7, 1.6, [0xe63946, 0x1d7cd6, 0x7c3aed][v % 3], 16);
  if (g.hi) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; g.box(Math.cos(a) * 3.6, 4.1, Math.sin(a) * 3.6, 0.15, 0.15, 0.15, 0xfff3c4, { glow: 1 }); }
}
function climbingHall(g: Geo, v: number) {
  pave(g); plinth(g, 0, -0.5, 7, 6);
  g.box(0, 0.45, -0.5, 7, 9, 6, 0x334155, { top: 0x1f2937 });
  g.facadeQuad(0, -0.5, 7, 6, 0, -3.3, 3.3, 0.8, 9.2, 0.05, 0x64748b, 0);
  for (let k = 0; k < 30; k++) g.facadeBox(0, -0.5, 7, 6, 0, -3 + (k * 1.37) % 6, 1 + (k * 2.71) % 8, 0.25, 0.25, 0.15, [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf97316][k % 5]);
  g.facadeQuad(0, -0.5, 7, 6, 1, -2.5, 2.5, 1, 7, 0.05, GLASS2, 0.9); void v;
}
function arcadeHall(g: Geo, v: number) {
  pave(g, 0x374151); plinth(g, 0, -0.6, 7, 5.6, 0x1f2937);
  g.box(0, 0.45, -0.6, 7, 6.5, 5.6, 0x111827, { top: 0x000000 });
  for (let k = 0; k < 4; k++) g.facadeQuad(0, -0.6, 7, 5.6, 0, -3.3, 3.3, 1 + k * 1.5, 1.15 + k * 1.5, 0.05, [0xf72585, 0x4cc9f0, 0x7209b7, 0x4361ee][(k + v) % 4], 1);
  g.facadeQuad(0, -0.6, 7, 5.6, 0, -1.4, 1.4, 0.45, 2.8, 0.06, GLASS2, 1);
  g.facadeBox(0, -0.6, 7, 5.6, 0, 0, 5.6, 5, 1.2, 0.2, 0xf72585, 1);
}
function ferrisBase(g: Geo, v: number) {
  lawn(g, 0x6cc644); g.ground(0, 0.05, 0, 7.4, 7.4, 0xead9b0);
  for (const z of [-0.9, 0.9]) { g.quad([-2.8, 0, z], [-2.5, 0, z], [0.15, 5.4, z], [-0.15, 5.4, z], 0xe5e7eb); g.quad([2.5, 0, z], [2.8, 0, z], [0.15, 5.4, z], [-0.15, 5.4, z], 0xe5e7eb); g.quad([-0.15, 5.4, z], [0.15, 5.4, z], [2.5, 0, z], [2.8, 0, z], 0xe5e7eb); g.quad([-2.8, 0, z], [-0.15, 5.4, z], [0.15, 5.4, z], [-2.5, 0, z], 0xe5e7eb); }
  g.box(0, 0, 3.2, 2.4, 1.6, 1.2, [0xe63946, 0x1d7cd6][v % 2], { top: 0xffffff });
}
function arena(g: Geo, v: number) {
  pave(g, 0xd6d0c4);
  g.cyl(0, 0, 0, 3.9, 4.5, 0xe5e7eb, 24, 0x9ca3af, 3.6);
  g.cyl(0, 0.2, 0, 3.0, 4.4, 0x4caf3c, 24, 0x4caf3c, 3.0);
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; g.box(Math.cos(a) * 3.8, 0, Math.sin(a) * 3.8, 0.25, 5.5, 0.25, 0x9ca3af); }
  g.cyl(0, 5.2, 0, 4.1, 0.5, [0xe63946, 0x1d7cd6, 0x16a34a][v % 3], 24, [0xe63946, 0x1d7cd6, 0x16a34a][v % 3], 4.1, 0.4);
  if (g.hi) for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.78; g.box(Math.cos(a) * 3.8, 5.7, Math.sin(a) * 3.8, 0.3, 2.5, 0.3, 0x9ca3af); g.box(Math.cos(a) * 3.8, 8.2, Math.sin(a) * 3.8, 0.9, 0.6, 0.3, 0xf8fafc, { glow: 1 }); }
}
function slideTower(g: Geo, v: number) {
  lawn(g, 0x6cc644); g.ground(0, 0.05, 0, 7.4, 7.4, 0xe0f2fe);
  g.ground(1.2, 0.08, 1.2, 4.6, 4.6, 0x38bdf8, 0.2);
  g.box(-2.6, 0, -2.6, 1.8, 12, 1.8, 0xf97316); g.box(-2.6, 12, -2.6, 2.4, 0.3, 2.4, 0xfacc15); g.pyramid(-2.6, 13.6, -2.6, 2.2, 2.2, 1.2, 0xe63946);
  for (const c of [0x06b6d4, 0xa855f7]) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2.2 + (c === 0x06b6d4 ? 0 : 2), r = 2.0 - k * 0.05, y = 11.8 - k * 0.72; g.box(-2.6 + Math.cos(a) * r + k * 0.18, y, -2.6 + Math.sin(a) * r + k * 0.18, 1.0, 0.3, 1.0, c); }
  void v;
}
function casinoTower(g: Geo, v: number) {
  pave(g, 0x1f2937); plinth(g, 0, 0, 7.2, 7.2, 0x111827);
  const fl = 12 + (v % 3) * 3;
  g.tower(0, 0.45, 0, 6.2, 6.2, fl, 3.3, 0x1f2937, 0xfbbf24, { top: 0x111827, seed: v + 7, bands: true, glowP: 0.85 });
  const y = 0.75 + fl * 3.3; g.cyl(0, y, 0, 2.8, 2.2, 0xfbbf24, 16, 0xfef3c7, 2.0, 0.9); g.cyl(0, y + 2.2, 0, 0.12, 5, 0xe5e7eb);
  g.facadeBox(0, 0, 6.2, 6.2, 0, 0, 3.6, 5, 1.2, 0.3, 0xf72585, 1);
}
const LEI1 = [beerGarden, minigolf, iceCream, playground];
const LEI2 = [bowling, carousel, climbingHall, arcadeHall];
const LEI3 = [ferrisBase, arena, slideTower, casinoTower];
/** names of the leisure designs, same order as the lists (used by city/names.ts) */
export const LEISURE_KINDS = [['Biergarten', 'Minigolf', 'Eisdiele', 'Spielplatz'], ['Bowlingcenter', 'Karussell', 'Kletterhalle', 'Spielhalle'], ['Riesenrad', 'Arena', 'Rutschenturm', 'Casino']];

/** animated parts of an archetype (spinning rotors, wheels, carousels) in local coordinates */
export interface Spinner { kind: 'rotor' | 'wheel' | 'carousel' | ParkSpinKind; x: number; y: number; z: number }
export function spinnersOf(key: string): Spinner[] {
  const [kind, a, b, c] = key.split('_');
  if (kind === 's' && a === 'wind') return [{ kind: 'rotor', x: 0, y: 30.2, z: 1.75 }];
  if (kind === 's' && SVC[a]?.pk) return parkSpinners(a);
  if (kind === 'z' && +a === Zone.Leisure) {
    const level = +b, v = +c;
    if (level === 3 && v % LEI3.length === 0) return [{ kind: 'wheel', x: 0, y: 5.4, z: 0 }];
    if (level === 2 && v % LEI2.length === 1) return [{ kind: 'carousel', x: 0, y: 0.4, z: 0 }];
  }
  return [];
}
/** Ferris wheel (rotates around local z axis), radius 8.6 */
export function wheelGeometry(): THREE.BufferGeometry {
  const g = new Geo(), R = 8.4, n = 24;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
    for (const z of [-0.7, 0.7]) {
      const p = (a: number, r: number, dz = 0) => [Math.cos(a) * r, Math.sin(a) * r, z + dz];
      g.quad(p(a0, R - 0.25), p(a1, R - 0.25), p(a1, R + 0.25), p(a0, R + 0.25), 0xf8fafc, 0); g.quad(p(a0, R + 0.25), p(a1, R + 0.25), p(a1, R - 0.25), p(a0, R - 0.25), 0xf8fafc, 0);
      if (i % 2 === 0) { const s0 = p(a0, 0.3), s1 = p(a0, R); g.quad([s0[0], s0[1], z - 0.07], [s1[0], s1[1], z - 0.07], [s1[0], s1[1], z + 0.07], [s0[0], s0[1], z + 0.07], 0xe5e7eb); g.quad([s0[0] - 0.07, s0[1], z], [s1[0] - 0.07, s1[1], z], [s1[0] + 0.07, s1[1], z], [s0[0] + 0.07, s0[1], z], 0xe5e7eb); }
    }
    g.box(Math.cos(a0) * R, Math.sin(a0) * R - 0.1, 0, 0.2, 0.2, 1.5, 0xfff3c4, { glow: 1 });
  }
  g.cyl(0, 0, -0.9, 0.6, 1.8, 0x9ca3af, 10);
  return g.build(false);
}
export function gondolaGeometry(): THREE.BufferGeometry {
  const g = new Geo(); g.box(0, -1.4, 0, 1.2, 1.1, 1.0, 0xffffff, { top: 0xffffff }); g.box(0, -0.35, 0, 1.3, 0.15, 1.1, 0xffffff); g.box(0, -0.3, 0, 0.08, 0.3, 0.08, 0x6b7280);
  g.facadeQuad(0, 0, 1.2, 1.0, 0, -0.45, 0.45, -1.2, -0.6, 0.02, GLASS2, 0.6);
  return g.build(false);
}
/** carousel top (rotates around y) with horses */
export function carouselGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2, x = Math.cos(a) * 2.5, z = Math.sin(a) * 2.5, y = 0.6 + (k % 2) * 0.35;
    g.box(x, 0, z, 0.08, 3.6, 0.08, 0xfacc15);
    const c = [0xffffff, 0x8d6e4f, 0x111827, 0xf4a261][k % 4];
    g.box(x, y, z, 0.5, 0.45, 1.1, c); g.box(x, y + 0.35, z + 0.55, 0.3, 0.6, 0.3, c); g.box(x, y - 0.6, z - 0.35, 0.12, 0.6, 0.12, c); g.box(x, y - 0.6, z + 0.35, 0.12, 0.6, 0.12, c);
  }
  return g.build(false);
}
