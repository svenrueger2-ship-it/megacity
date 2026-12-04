// 3D models for phase 6: stops, depots, stations, harbour, airport, winter service – and the vehicles
// (bus, tram, metro, train, ferry, cruise ship, plane, snow plough).

import * as THREE from 'three';
import { Geo } from './geo';
import { CELL } from '../config';
import { SVC } from '../city/defs';

const S = CELL, GLASS = 0x8ec9e8, DARK = 0x374151, METAL = 0xcbd5e1, CONC = 0xbfb8aa, LIGHT = 0xfff3c4;

function shelter(g: Geo, x: number, z: number, w: number, col: number) {
  g.box(x, 0, z - 0.7, w, 0.12, 1.6, CONC);
  for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) g.box(x + dx, 0.12, z - 1.3, 0.08, 2.4, 0.08, DARK);
  g.facadeQuad(x, z - 1.3, w, 0.05, 2, -w / 2 + 0.1, w / 2 - 0.1, 0.2, 2.3, 0.01, GLASS, 0.3);
  g.box(x, 2.5, z - 0.8, w + 0.3, 0.12, 1.5, col);
  g.box(x, 0.12, z - 1.05, w * 0.7, 0.45, 0.4, 0x8b6a45);
  g.box(x + w / 2 - 0.2, 0.9, z - 1.32, 0.5, 1.2, 0.04, 0xffffff, { glow: 0.5 });
}
function hall(g: Geo, W: number, D: number, col: number, roof: number) {
  g.box(0, 0, -D * 0.1, W - 1.5, 6, D * 0.7, col, { top: roof });
  for (let k = 0; k < 4; k++) { const x = -W / 2 + 2 + k * (W - 4) / 3; g.quad([x - 2.6, 6, -D * 0.45], [x + 2.6, 6, -D * 0.45], [x + 2.6, 7.6, -D * 0.1], [x - 2.6, 7.6, -D * 0.1], roof); g.quad([x - 2.6, 7.6, -D * 0.1], [x + 2.6, 7.6, -D * 0.1], [x + 2.6, 6, D * 0.25], [x - 2.6, 6, D * 0.25], GLASS, 0.2); }
  g.facadeQuad(0, -D * 0.1, W - 1.5, D * 0.7, 0, -W / 2 + 2, W / 2 - 2, 0.2, 4.6, 0.02, 0x4b5563, 0.2);
}
function busModel(g: Geo, col: number) {
  g.box(0, 0.45, 0, 2.5, 2.6, 11, col, { top: 0xf1f5f9 });
  g.box(0, 1.5, 0, 2.55, 1.0, 10.4, 0x1f2937, { glow: 0.25 });
  g.box(0, 1.2, 5.52, 2.3, 1.5, 0.05, 0x1f2937); g.box(0, 2.75, 5.5, 1.6, 0.35, 0.06, 0xfacc15, { glow: 0.9 });
  for (const z of [-3.6, 3.4]) for (const x of [-1.18, 1.18]) g.cyl(x, 0, z, 0.5, 0.35, 0x111111, 8);
  g.box(0, 0.5, 5.55, 2.4, 0.3, 0.05, 0xfff3c4, { glow: 1 });
}
function tramCar(g: Geo, z: number, len: number, col: number) {
  g.box(0, 0.35, z, 2.4, 2.9, len, col, { top: 0xe5e7eb });
  g.box(0, 1.35, z, 2.45, 1.2, len - 0.6, 0x1f2937, { glow: 0.25 });
  g.box(0, 3.25, z, 1.4, 0.3, len * 0.5, DARK);
}
export function vehicleModel(kind: string): THREE.BufferGeometry {
  const g = new Geo();
  switch (kind) {
    case 'bus': busModel(g, 0xffffff); break;
    case 'tram': tramCar(g, -6, 11.6, 0xffffff); tramCar(g, 6, 11.6, 0xffffff); g.box(0, 0.35, 0, 2.2, 2.6, 0.6, 0x4b5563); g.quad([-0.6, 3.6, 2], [0.6, 3.6, 2], [0.3, 5, 3], [-0.3, 5, 3], DARK); g.box(0, 0.5, 11.85, 2.2, 0.3, 0.05, 0xfff3c4, { glow: 1 }); break;
    case 'metro': for (let k = 0; k < 3; k++) { g.box(0, 0.2, -12 + k * 12, 2.8, 3, 11.6, 0xe5e7eb); g.box(0, 1.3, -12 + k * 12, 2.85, 1.1, 11, 0x1f2937, { glow: 0.3 }); g.box(0, 0.3, -12 + k * 12, 2.86, 0.35, 11.6, 0xffffff); } break;
    case 'loco': g.box(0, 0.6, 0, 2.9, 3.4, 16, 0xffffff); g.box(0, 2.1, 7.6, 2.6, 1.1, 0.8, 0x1f2937, { glow: 0.3 }); g.box(0, 0.6, 0, 2.95, 0.6, 16, 0xdc2626); g.box(0, 4, 0, 1.6, 0.3, 4, DARK); g.box(0, 1.0, 8.02, 2.2, 0.3, 0.05, 0xfff3c4, { glow: 1 }); for (const z of [-5, 5]) g.box(0, 0, z, 2.2, 0.6, 3, 0x111111); break;
    case 'coach': g.box(0, 0.6, 0, 2.9, 3.3, 16, 0xf1f5f9); g.box(0, 2.0, 0, 2.95, 0.9, 15, 0x1f2937, { glow: 0.3 }); g.box(0, 0.6, 0, 2.95, 0.5, 16, 0xdc2626); for (const z of [-5.5, 5.5]) g.box(0, 0, z, 2.2, 0.6, 3, 0x111111); break;
    case 'ferry': {
      g.box(0, -1, 0, 9, 3, 30, 0xf8fafc); g.box(0, -1, 0, 9.1, 1.2, 30.2, 0x1e3a8a);
      g.box(0, 2, -2, 7.4, 2.6, 18, 0xffffff); g.box(0, 3.0, -2, 7.5, 0.9, 17, 0x1f2937, { glow: 0.3 });
      g.box(0, 4.6, 2, 5, 2.2, 6, 0xffffff); g.box(0, 5.4, 4.6, 4.6, 0.8, 0.2, 0x1f2937, { glow: 0.4 });
      g.cyl(0, 6.8, -3, 0.9, 3, 0x0891b2, 10, 0x111827); break;
    }
    case 'cruise': {
      g.box(0, -2, 0, 18, 6, 90, 0xffffff); g.box(0, -2.5, 0, 18.2, 2.2, 90.4, 0x0f172a);
      for (let k = 0; k < 5; k++) { g.box(0, 4 + k * 3, -5 - k * 2, 16 - k * 1.6, 3, 70 - k * 9, 0xffffff); for (const x of [-(8 - k * 0.8) - 0.02, 8 - k * 0.8 + 0.02]) g.box(x, 4.8 + k * 3, -5 - k * 2, 0.05, 1.2, 66 - k * 9, 0x1f2937, { glow: 0.5 }); }
      g.cyl(0, 19, -22, 2.4, 6, 0x0ea5e9, 12, 0x111827); g.box(0, 5, 42, 10, 2, 4, 0xffffff); g.blob(0, 19.2, 10, 3, 1.2, 0x38bdf8);
      g.quad([-9, 4, 45], [9, 4, 45], [0, 4, 52], [0, 4, 52], 0xffffff); break;
    }
    case 'plane': {
      // fuselage (along z)
      for (let k = 0; k < 10; k++) { const z = -14 + k * 3, r = k === 0 ? 1.2 : k === 9 ? 1.4 : 1.9; g.box(0, 2.2, z + 1.5, r * 2, r * 2, 3, 0xf8fafc); }
      g.box(0, 2.9, 0, 3.9, 0.5, 26, 0x1f2937, { glow: 0.2 });
      g.box(0, 1.6, 0, 3.85, 0.25, 28, 0x2563eb);
      g.quad([-17, 1.9, -2], [0, 1.9, -6], [0, 1.9, 2], [-17, 1.9, -4], 0xe5e7eb); g.quad([0, 1.9, -6], [-17, 1.9, -2], [-17, 1.9, -4], [0, 1.9, 2], 0xe5e7eb);
      g.quad([0, 1.9, -6], [17, 1.9, -2], [17, 1.9, -4], [0, 1.9, 2], 0xe5e7eb); g.quad([17, 1.9, -2], [0, 1.9, -6], [0, 1.9, 2], [17, 1.9, -4], 0xe5e7eb);
      for (const x of [-6.5, 6.5]) g.box(x, 0.6, -2, 1.6, 1.6, 3.6, 0x9ca3af);
      g.quad([0, 3.8, -13], [0, 3.8, -10], [0, 9, -15.5], [0, 9, -14], 0x2563eb); g.quad([0, 3.8, -10], [0, 3.8, -13], [0, 9, -14], [0, 9, -15.5], 0x2563eb);
      g.quad([-6, 3.4, -14], [0, 3.4, -11], [0, 3.4, -10], [-6, 3.4, -13], 0xe5e7eb); g.quad([0, 3.4, -11], [6, 3.4, -14], [6, 3.4, -13], [0, 3.4, -10], 0xe5e7eb);
      g.box(0, 0, 10, 0.3, 1.4, 0.3, DARK); for (const x of [-2, 2]) g.box(x, 0, -1, 0.4, 1.0, 0.8, DARK);
      g.box(-17, 1.95, -3, 0.3, 0.3, 0.3, 0xff3b30, { glow: 1 }); g.box(17, 1.95, -3, 0.3, 0.3, 0.3, 0x22c55e, { glow: 1 });
      break;
    }
    case 'plow': g.box(0, 0.5, 0, 2.4, 2.4, 6, 0xf97316); g.box(0, 2.9, 1.6, 2.2, 0.3, 0.4, 0xfacc15, { glow: 1 }); g.quad([-1.8, 0.2, 3.5], [1.8, 0.2, 4.2], [1.8, 1.4, 4.2], [-1.8, 1.4, 3.5], 0xe5e7eb); for (const z of [-1.8, 1.8]) for (const x of [-1.1, 1.1]) g.cyl(x, 0, z, 0.55, 0.35, 0x111111, 8); break;
  }
  return g.build(false);
}

/** dispatch for archetypes.ts – returns true for transport buildings */
export function transitModel(g: Geo, id: string, v: number): boolean {
  if (id === 'fuel') { fuelStation(g, v); return true; }
  if (id === 'parking') { parkingGarage(g, v); return true; }
  const s = SVC[id]; if (!s?.tr) return false;
  const W = s.w * S, D = s.d * S;
  void v;
  switch (id) {
    case 'busstop': g.ground(0, 0.03, 0, S - 0.2, S - 0.2, 0xd6d3d1); shelter(g, 0, 3.4, 4.6, 0x16a34a); g.cyl(2.8, 0, 3.4, 0.06, 2.8, DARK, 5); g.cyl(2.8, 2.8, 3.4, 0.45, 0.1, 0xfacc15, 12, 0x16a34a); return true;
    case 'tramstop': g.ground(0, 0.03, 0, S - 0.2, S - 0.2, 0xd6d3d1); g.box(0, 0, 2.6, S - 0.6, 0.35, 2.4, CONC, { top: 0xe5e7eb }); shelter(g, 0, 3.6, 4.2, 0xdc2626); g.box(-3.4, 0.35, 3.6, 0.12, 5.6, 0.12, DARK); g.box(-3.4, 5.6, 2.2, 0.08, 0.08, 3, DARK); return true;
    case 'busdepot': case 'tramdepot': {
      g.ground(0, 0.03, 0, W - 0.2, D - 0.2, 0x9ca3af);
      hall(g, W, D, id === 'busdepot' ? 0xe5e7eb : 0xf1e4cf, id === 'busdepot' ? 0x2563eb : 0xb91c1c);
      for (let k = 0; k < 4; k++) g.box(-W / 2 + 3 + k * 3.4, 0, D / 2 - 3.2, 2.6, 0.04, 5.5, 0xf8fafc);
      if (id === 'busdepot') for (let k = 0; k < 3; k++) { g.box(-W / 2 + 3 + k * 3.4, 0.45, D / 2 - 3.2, 2.4, 2.6, 5.4, [0x2563eb, 0xfacc15, 0x16a34a][k], { top: 0xf1f5f9 }); }
      else for (let k = 0; k < 3; k++) { g.box(-W / 2 + 3 + k * 3.4, 0.35, D / 2 - 3.2, 2.3, 2.8, 6, 0xdc2626, { top: 0xe5e7eb }); for (const o of [-0.7, 0.7]) g.box(-W / 2 + 3 + k * 3.4 + o, 0.05, 0, 0.1, 0.08, D, METAL); }
      g.box(W / 2 - 2, 6.2, -D * 0.45 + 0.2, 4, 1, 0.2, 0xffffff, { glow: 0.6 });
      return true;
    }
    case 'metro': {
      g.ground(0, 0.03, 0, W - 0.2, D - 0.2, 0xcfc8ba);
      g.box(0, 0, 0, 7, 0.4, 9, 0x6b7280, { top: 0x9ca3af });
      for (let k = 0; k < 8; k++) g.box(0, 0.4 - k * 0.2, -2.6 + k * 0.8, 4.4, 0.2, 0.8, 0x4b5563); // stairs down
      for (const x of [-2.4, 2.4]) g.box(x, 0.4, 0, 0.12, 1.1, 8, 0x16a34a);
      g.box(0, 0.4, 3.6, 5.2, 3, 0.2, GLASS, { glow: 0.2 }); g.quad([-3, 3.4, -4.5], [3, 3.4, -4.5], [3, 3.4, 4.2], [-3, 3.4, 4.2], 0x16a34a);
      g.cyl(5.5, 0, 5.5, 0.1, 4.4, DARK, 5); g.box(5.5, 4.4, 5.5, 1.4, 1.4, 0.2, 0x2563eb, { glow: 0.7 }); g.box(5.5, 4.4, 5.62, 0.5, 0.9, 0.02, 0xffffff, { glow: 1 });
      return true;
    }
    case 'trainstation': {
      g.ground(0, 0.03, 0, W - 0.2, D - 0.2, 0xcfc8ba);
      // historic station building facing the road side (-z), platform with canopy on the rail side (+z)
      g.box(0, 0, -3.5, W - 8, 8, 6.5, 0xb45309, { top: 0x7c2d12 }); g.facadeQuad(0, -3.5, W - 8, 6.5, 0, -(W - 8) / 2 + 1, (W - 8) / 2 - 1, 1, 7, 0.02, 0xfff1c4, 0.5);
      g.gable(0, 8, -3.5, W - 8, 6.5, 3, 0x334155, 0xb45309);
      g.box(0, 0, -3.5, 4.5, 15, 4.5, 0xc2410c, { top: 0x7c2d12 }); g.pyramid(0, 15, -3.5, 5, 5, 3.4, 0x334155); g.cyl(0, 12.2, -1.24, 1.3, 0.1, 0xffffff, 16, 0xffffff); g.box(0, 12.2, -1.18, 0.1, 1, 0.05, DARK);
      g.box(0, 0, 4.4, W - 1, 1, 4, CONC, { top: 0xe5e7eb });
      for (let k = 0; k < 6; k++) g.box(-W / 2 + 2 + k * (W - 4) / 5, 1, 4.6, 0.25, 4.2, 0.25, 0x1f2937);
      g.quad([-W / 2 + 0.5, 5.2, 2.4], [W / 2 - 0.5, 5.2, 2.4], [W / 2 - 0.5, 4.8, 7], [-W / 2 + 0.5, 4.8, 7], 0x9ca3af);
      g.quad([W / 2 - 0.5, 5.2, 2.4], [-W / 2 + 0.5, 5.2, 2.4], [-W / 2 + 0.5, 4.8, 7], [W / 2 - 0.5, 4.8, 7], 0x9ca3af);
      for (let k = 0; k < 5; k++) g.box(-W / 2 + 4 + k * 6, 4.6, 5, 0.6, 0.4, 0.15, LIGHT, { glow: 1 });
      g.box(-W / 2 + 4, 1, 6, 1.6, 0.9, 0.1, 0x1d4ed8, { glow: 0.6 });
      return true;
    }
    case 'harbor': {
      g.ground(0, 0.03, -2, W - 0.2, D - 4, 0xbcb5a6);
      g.box(0, -1, D / 2 - 2.5, W - 2, 1.6, 6, 0x8b7d6b, { top: 0xa8a29e }); // quay
      for (let k = 0; k < 6; k++) g.cyl(-W / 2 + 2 + k * (W - 4) / 5, 0.6, D / 2 + 0.2, 0.25, 0.6, 0x1f2937, 8);
      g.box(-4, 0, -5, 9, 5, 7, 0xf8fafc, { top: 0x0891b2 }); g.facadeQuad(-4, -5, 9, 7, 0, -4, 4, 0.8, 4.4, 0.02, GLASS, 0.5);
      g.quad([-8.5, 5, -8.5], [0.5, 5, -8.5], [0.5, 7.5, -5], [-8.5, 7.5, -5], 0x0891b2); g.quad([-8.5, 7.5, -5], [0.5, 7.5, -5], [0.5, 5, -1.5], [-8.5, 5, -1.5], 0x0891b2);
      // container crane
      for (const x of [5, 9]) for (const z of [-1, 4]) g.box(x, 0, z, 0.4, 13, 0.4, 0xf59e0b);
      g.box(7, 13, 3, 6, 0.8, 16, 0xf59e0b); g.box(7, 12, 9, 1.4, 1, 1.4, DARK); g.box(7, 8, 9, 0.05, 4, 0.05, DARK);
      for (let k = 0; k < 4; k++) g.box(6 + (k % 2) * 2.6, (k >> 1) * 2.6, -8, 2.4, 2.5, 6, [0xdc2626, 0x2563eb, 0x16a34a, 0xf59e0b][k]);
      g.box(-10, 0, 2, 0.15, 6, 0.15, METAL); g.box(-10, 6, 2, 1.2, 0.6, 0.3, LIGHT, { glow: 1 });
      return true;
    }
    case 'airport': {
      g.ground(0, 0.02, 0, W - 0.1, D - 0.1, 0x8fae6a);
      const rz = D * 0.22;
      g.ground(0, 0.05, rz, W - 1, 7, 0x3f4349);
      for (let x = -W / 2 + 3; x < W / 2 - 3; x += 5) g.ground(x, 0.07, rz, 2.4, 0.35, 0xf8fafc);
      for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) g.ground(sx * (W / 2 - 3), 0.07, rz - 2.6 + k * 1.05, 2.2, 0.4, 0xf8fafc);
      for (let x = -W / 2 + 1; x < W / 2; x += 4) for (const o of [-3.6, 3.6]) g.box(x, 0.05, rz + o, 0.25, 0.25, 0.25, x % 8 ? 0xfacc15 : 0x22c55e, { glow: 1 });
      g.ground(-4, 0.05, rz - 7, 3, 7, 0x4b5563); // taxiway
      g.ground(-2, 0.04, -D * 0.2, W * 0.6, 8, 0x6b7280); // apron
      // terminal
      g.box(-6, 0, -D / 2 + 4.5, 26, 6, 7, 0xe5e7eb, { top: 0x94a3b8 }); g.facadeQuad(-6, -D / 2 + 4.5, 26, 7, 0, -12, 12, 0.6, 5.6, 0.02, GLASS, 0.7);
      g.quad([-19.5, 6, -D / 2 + 0.6], [7.5, 6, -D / 2 + 0.6], [7.5, 8, -D / 2 + 4.5], [-19.5, 8, -D / 2 + 4.5], 0xf1f5f9); g.quad([-19.5, 8, -D / 2 + 4.5], [7.5, 8, -D / 2 + 4.5], [7.5, 6, -D / 2 + 8.4], [-19.5, 6, -D / 2 + 8.4], 0xf1f5f9);
      for (const x of [-14, -4, 4]) { g.box(x, 3, -D / 2 + 10, 1.6, 2.4, 4, 0xcbd5e1); }
      // control tower
      g.cyl(16, 0, -D / 2 + 5, 1.4, 18, 0xe5e7eb, 12, 0xe5e7eb, 1.2); g.cyl(16, 18, -D / 2 + 5, 3, 3, GLASS, 12, 0x334155, 3.4, 0.6); g.cyl(16, 21, -D / 2 + 5, 3.5, 0.6, 0xe5e7eb, 12); g.box(16, 21.6, -D / 2 + 5, 0.3, 2, 0.3, DARK); g.box(16, 23.6, -D / 2 + 5, 0.4, 0.4, 0.4, 0xff2a2a, { glow: 1 });
      // hangar
      g.box(26, 0, -D / 2 + 6, 10, 7, 10, 0xd1d5db); g.cyl(26, 7, -D / 2 + 6, 5, 0.01, 0xd1d5db); g.box(26, 0, -D / 2 + 11.02, 8.6, 6, 0.05, 0x6b7280);
      g.box(-24, 0, -D / 2 + 3, 6, 2, 5, 0x1f2937); g.box(-24, 2, -D / 2 + 3, 6.2, 0.15, 5.2, 0x475569);
      return true;
    }
    case 'snowplow': {
      g.ground(0, 0.03, 0, W - 0.2, D - 0.2, 0x9ca3af);
      g.box(-2.5, 0, -2.5, 8, 4.5, 6, 0xf97316, { top: 0x7c2d12 }); g.box(-2.5, 0, 0.52, 6, 3.6, 0.05, 0x475569);
      g.cyl(4.2, 0, 3.6, 2.8, 0.01, 0xd6d3d1); g.cone(4.2, 0, 3.6, 3, 3.4, 0xe7e5e4, 12);
      g.box(-4, 0.5, 4.5, 2.4, 2.4, 5, 0xf97316); g.box(-4, 2.9, 5.6, 2.2, 0.3, 0.4, 0xfacc15, { glow: 1 });
      return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ gas station & parking garage (local +z faces the street)
const BRANDS = [0xdc2626, 0x16a34a, 0x2563eb];
/** a slab seen from below (normal down) – lit canopy / deck ceilings */
function ceiling(g: Geo, x0: number, x1: number, z0: number, z1: number, y: number, col: number, glow: number) { g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], col, glow); }
function fuelStation(g: Geo, v: number) {
  const B = BRANDS[v % 3];
  g.ground(0, 0.04, 0, 15.8, 15.8, 0x8b9099);
  for (const x of [-5.2, 0, 5.2]) for (const sx of [-1.25, 1.25]) g.ground(x + sx, 0.05, 0.6, 0.12, 6.4, 0xe5e7eb);
  // pump islands with two pumps each (display glows at night)
  for (const ix of [-2.6, 2.6]) {
    g.box(ix, 0.04, 0.4, 1.1, 0.22, 4.6, 0xd1d5db, { top: 0xe5e7eb });
    for (const pz of [-0.9, 1.7]) {
      g.box(ix, 0.26, pz, 0.62, 1.75, 0.55, 0xf8fafc, { top: B });
      g.box(ix, 1.15, pz, 0.64, 0.42, 0.57, 0x0f172a, { glow: 0.85 });
      g.box(ix, 1.95, pz, 0.66, 0.22, 0.6, B, { glow: 0.4 });
      for (const sx of [-0.33, 0.33]) g.box(ix + sx, 0.5, pz, 0.05, 0.55, 0.12, 0x111827); // nozzles
    }
    g.box(ix, 0.26, 3.2, 0.5, 0.7, 0.4, 0xfacc15); // bollard
  }
  // canopy
  for (const [px, pz] of [[-2.6, -2.2], [2.6, -2.2], [-2.6, 3.0], [2.6, 3.0]]) g.box(px, 0.26, pz, 0.36, 4.4, 0.36, 0xe5e7eb);
  g.box(0, 4.62, 0.4, 14, 0.7, 8.6, 0xf8fafc, { top: 0xcbd5e1 });
  g.box(0, 4.72, 0.4, 14.12, 0.42, 8.72, B, { glow: 0.55 });
  ceiling(g, -7, 7, -3.9, 4.7, 4.6, 0xfff6d5, 0.95);
  // shop with glass front, sign band and a little car wash
  g.box(-2.6, 0.04, -6.0, 9.6, 3.4, 3.6, 0xf1f5f9, { top: 0x94a3b8 });
  g.box(-3.4, 0.35, -4.18, 6.6, 2.3, 0.06, 0x8ec9e8, { glow: 0.55 });
  g.box(-2.6, 3.44, -4.17, 9.6, 0.62, 0.12, B, { glow: 0.75 });
  g.box(5.2, 0.04, -6.0, 4.6, 3.2, 3.6, 0xe5e7eb, { top: 0x64748b });
  g.box(5.2, 0.04, -4.18, 3.2, 2.6, 0.05, 0x1f2937);
  for (let k = 0; k < 3; k++) g.box(5.2, 2.75 - k * 0.0, -4.16, 3.8, 0.12, 0.05, k === 0 ? 0x38bdf8 : 0x0ea5e9, { glow: 0.6 });
  // price pylon at the street corner
  g.box(7.0, 0, 6.9, 0.5, 4.2, 0.4, 0x1f2937);
  g.box(7.0, 4.2, 6.9, 1.4, 2.6, 0.5, B, { glow: 0.35 });
  for (let k = 0; k < 3; k++) g.box(7.0, 4.45 + k * 0.7, 7.17, 1.0, 0.42, 0.04, 0xfff3c4, { glow: 1 });
  // air pump, bins, a few plants
  g.box(-7.0, 0.04, 3.4, 0.4, 1.3, 0.4, 0x1d4ed8); g.box(-7.0, 0.04, -2.0, 0.6, 0.9, 0.6, 0x334155);
  for (const [px, pz] of [[-7.1, 7.1], [-7.1, -7.4], [7.3, -7.6]]) g.blob(px, 0.04, pz, 0.7, 1.2, 0x2f7d32);
}
function parkingGarage(g: Geo, v: number) {
  const CON = 0xc9c4ba, STRIPE = [0x2563eb, 0x0891b2, 0x7c3aed][v % 3];
  g.ground(0, 0.04, 0, 15.8, 15.8, 0x6b7280);
  // parking area (lx -7.8..4.2) with three upper decks; ramp tower on the right (lx 4.2..8)
  for (const y of [3, 6, 9]) {
    g.box(-1.8, y - 0.38, 0, 12.0, 0.38, 15.6, CON, { top: y === 9 ? 0x6b7280 : 0x8b8f96 });
    ceiling(g, -7.8, 4.2, -7.8, 7.8, y - 0.39, 0xfff3c4, y === 9 ? 0.55 : 0.55);
    // parapets with a coloured band
    g.box(-1.8, y, 7.7, 12.0, 0.95, 0.2, CON); g.box(-1.8, y, -7.7, 12.0, 0.95, 0.2, CON); g.box(-7.7, y, 0, 0.2, 0.95, 15.6, CON);
    g.box(-1.8, y + 0.55, 7.81, 12.0, 0.22, 0.03, STRIPE); g.box(-1.8, y + 0.55, -7.81, 12.0, 0.22, 0.03, STRIPE); g.box(-7.81, y + 0.55, 0, 0.03, 0.22, 15.6, STRIPE);
  }
  for (const lx of [-7.6, -3.0, 1.8]) for (const lz of [-7.6, 0, 7.6]) g.box(lx, 0, lz, 0.35, 9, 0.35, CON);
  // parking bay lines on every deck
  for (const y of [0.06, 3.01, 6.01, 9.01]) for (const lx of [-7.8, -5.4, -3.0, -0.6, 1.8, 4.2]) for (const lz of [-4.6, 4.6]) g.ground(lx, y, lz, 0.1, 4.6, 0xf8fafc);
  // ramp tower with slanted ramp bands, dark entrance and a big "P"
  g.box(6.1, 0.04, 0, 3.8, 10.2, 15.6, 0xd6d3d1, { top: 0x9ca3af });
  for (let k = 0; k < 6; k++) { const y0 = 0.8 + k * 1.6; g.quad([8.02, y0, 7.6], [8.02, y0, -7.6], [8.02, y0 + 1.5, -7.6], [8.02, y0 + 0.3, 7.6], 0x57534e); }
  g.box(6.1, 0.04, 7.8, 2.9, 2.7, 0.06, 0x0b1220);
  g.box(6.1, 2.85, 7.84, 3.4, 0.5, 0.06, 0x16a34a, { glow: 0.9 }); // "frei" light band
  g.box(4.45, 0.04, 7.95, 0.3, 1.05, 0.3, 0xfacc15);
  g.box(6.1, 10.4, 6.6, 2.6, 2.6, 0.35, 0x1d4ed8, { glow: 0.7 });
  g.box(5.55, 10.75, 6.8, 0.38, 1.9, 0.04, 0xffffff, { glow: 1 }); g.box(6.25, 12.27, 6.8, 1.0, 0.38, 0.04, 0xffffff, { glow: 1 });
  g.box(6.25, 11.3, 6.8, 1.0, 0.38, 0.04, 0xffffff, { glow: 1 }); g.box(6.75, 11.3, 6.8, 0.38, 1.35, 0.04, 0xffffff, { glow: 1 });
  // pay machine & pedestrian stairs
  g.box(3.6, 0.04, 7.4, 0.5, 1.5, 0.4, 0x334155); g.box(3.6, 0.9, 7.62, 0.36, 0.3, 0.02, 0x7dd3fc, { glow: 0.9 });
  g.box(-6.6, 0, 7.4, 1.8, 10, 0.8, 0x94a3b8); g.box(-6.6, 0.3, 7.82, 1.2, 9.2, 0.05, 0x8ec9e8, { glow: 0.4 });
}
