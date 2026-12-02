// Road rendering: auto-connecting tiles from a procedurally painted texture atlas (all road types ×
// 16 connection masks), bridges with pillars over water, and street lamps that light up at night.

import * as THREE from 'three';
import { N, CELL, WATER_LEVEL } from '../config';
import { City, DIRS } from '../city/city';
import { Geo, glowMaterial } from './geo';

const TS = 128;          // tile size px
const PX = TS / CELL;    // px per metre

function drawTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, type: number, mask: number) {
  const con = (d: number) => (mask >> d) & 1;
  const n = con(0) + con(1) + con(2) + con(3);
  const straightZ = mask === 0b0101, straightX = mask === 0b1010;
  ctx.save(); ctx.translate(ox, oy);
  ctx.beginPath(); ctx.rect(0, 0, TS, TS); ctx.clip();
  // rect in metres
  const R = (x0: number, y0: number, x1: number, y1: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x0 * PX, y0 * PX, (x1 - x0) * PX, (y1 - y0) * PX); };
  const arms = (inset: number, c: string) => {
    R(inset, inset, CELL - inset, CELL - inset, c);
    if (con(0)) R(inset, 4, CELL - inset, CELL, c);   // +z = down in the tile
    if (con(2)) R(inset, 0, CELL - inset, 4, c);
    if (con(1)) R(4, inset, CELL, CELL - inset, c);   // +x = right
    if (con(3)) R(0, inset, 4, CELL - inset, c);
  };
  const dash = (x0: number, y0: number, x1: number, y1: number, c: string, w: number, seg = 1.2, gap = 1.0) => {
    ctx.strokeStyle = c; ctx.lineWidth = w * PX; ctx.setLineDash(seg ? [seg * PX, gap * PX] : []);
    ctx.beginPath(); ctx.moveTo(x0 * PX, y0 * PX); ctx.lineTo(x1 * PX, y1 * PX); ctx.stroke(); ctx.setLineDash([]);
  };
  const noise = (alpha: number) => {
    for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${alpha * Math.random()})`; ctx.fillRect(Math.random() * TS, Math.random() * TS, 2, 2); }
  };
  if (type === 4) { // foot path: transparent around
    ctx.clearRect(0, 0, TS, TS);
    arms(2.4, '#8f8571'); arms(2.7, '#cdbfa3');
    noise(0.12);
  } else if (type === 3) { // highway
    R(0, 0, CELL, CELL, '#6b7280');
    arms(0.4, '#2f3237'); noise(0.08);
    for (let d = 0; d < 4; d++) if (!con(d) && n <= 2) { // solid edge lines
      if (d === 0) dash(0.9, 7.2, 7.1, 7.2, '#e5e7eb', 0.15, 0); if (d === 2) dash(0.9, 0.8, 7.1, 0.8, '#e5e7eb', 0.15, 0);
      if (d === 1) dash(7.2, 0.9, 7.2, 7.1, '#e5e7eb', 0.15, 0); if (d === 3) dash(0.8, 0.9, 0.8, 7.1, '#e5e7eb', 0.15, 0);
    }
    if (straightZ) { R(3.8, 0, 4.2, 8, '#9ca3af'); for (const x of [1.9, 6.1]) dash(x, 0, x, 8, '#f1f5f9', 0.14, 2, 1.6); }
    if (straightX) { R(0, 3.8, 8, 4.2, '#9ca3af'); for (const y of [1.9, 6.1]) dash(0, y, 8, y, '#f1f5f9', 0.14, 2, 1.6); }
    if (n === 1 || (n === 2 && !straightX && !straightZ)) for (let d = 0; d < 4; d++) if (con(d)) {
      if (d % 2 === 0) dash(4, 4, 4, d === 0 ? 8 : 0, '#9ca3af', 0.4, 0); else dash(4, 4, d === 1 ? 8 : 0, 4, '#9ca3af', 0.4, 0);
    }
  } else {
    const avenue = type === 2;
    const inset = avenue ? 0.7 : 1.5;
    R(0, 0, CELL, CELL, '#b9b4aa');
    // sidewalk paving joints
    ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 1;
    for (let k = 0; k <= CELL; k += 1) { ctx.beginPath(); ctx.moveTo(k * PX, 0); ctx.lineTo(k * PX, TS); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, k * PX); ctx.lineTo(TS, k * PX); ctx.stroke(); }
    arms(inset - 0.18, '#8a857b');           // curb
    arms(inset, '#3a3d42'); noise(0.07);
    if (n >= 3) { // zebra crossings at the arms
      for (let d = 0; d < 4; d++) if (con(d)) for (let k = 0; k < 6; k++) {
        const a = inset + 0.3 + k * ((CELL - 2 * inset - 0.6) / 6), w = 0.45;
        if (d === 0) R(a, 6.6, a + w, 7.8, '#e5e7eb'); if (d === 2) R(a, 0.2, a + w, 1.4, '#e5e7eb');
        if (d === 1) R(6.6, a, 7.8, a + w, '#e5e7eb'); if (d === 3) R(0.2, a, 1.4, a + w, '#e5e7eb');
      }
    } else if (avenue && (straightZ || straightX)) {
      if (straightZ) { R(3.3, 0, 4.7, 8, '#8a857b'); R(3.45, 0, 4.55, 8, '#5d8a46'); for (const x of [2.0, 6.0]) dash(x, 0, x, 8, '#e5e7eb', 0.12); }
      else { R(0, 3.3, 8, 4.7, '#8a857b'); R(0, 3.45, 8, 4.55, '#5d8a46'); for (const y of [2.0, 6.0]) dash(0, y, 8, y, '#e5e7eb', 0.12); }
    } else {
      for (let d = 0; d < 4; d++) if (con(d)) {
        if (d % 2 === 0) dash(4, 4, 4, d === 0 ? 8.5 : -0.5, '#e8e2cf', 0.13);
        else dash(4, 4, d === 1 ? 8.5 : -0.5, 4, '#e8e2cf', 0.13);
      }
    }
  }
  ctx.restore();
}

export function roadAtlas(): THREE.Texture {
  const cv = document.createElement('canvas'); cv.width = cv.height = TS * 8;
  const ctx = cv.getContext('2d')!;
  for (let type = 1; type <= 4; type++) for (let m = 0; m < 16; m++) {
    const k = (type - 1) * 16 + m; drawTile(ctx, (k % 8) * TS, Math.floor(k / 8) * TS, type, m);
  }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  return t;
}

export class RoadView {
  group = new THREE.Group();
  mesh: THREE.Mesh; bridges: THREE.Mesh; lamps: THREE.InstancedMesh;
  private ver = -1; private terrainVer = -1;
  constructor(public c: City) {
    const mat = new THREE.MeshStandardMaterial({ map: roadAtlas(), roughness: 0.9, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.mesh.receiveShadow = true;
    this.bridges = new THREE.Mesh(new THREE.BufferGeometry(), glowMaterial({ roughness: 0.9 })); this.bridges.castShadow = this.bridges.receiveShadow = true;
    const lg = new Geo(); lg.box(0, 0, 0, 0.18, 6, 0.18, 0x374151); lg.box(0.5, 5.9, 0, 1.2, 0.15, 0.2, 0x374151); lg.box(1.0, 5.75, 0, 0.5, 0.15, 0.35, 0xfff3c4, { glow: 1 });
    this.lamps = new THREE.InstancedMesh(lg.build(), glowMaterial(), 6000);
    this.lamps.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(new Float32Array(6000).fill(1), 1));
    this.lamps.count = 0; this.lamps.frustumCulled = false;
    this.group.add(this.mesh, this.bridges, this.lamps);
  }
  mask(x: number, z: number): number {
    const c = this.c, r = c.road[z * N + x]; let m = 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
      if (!c.inside(nx, nz)) continue;
      const o = c.road[nz * N + nx];
      if (o && ((o === 4) === (r === 4))) m |= 1 << d; // paths connect to paths, roads to roads
    }
    return m;
  }
  update(terrainVersion: number) {
    if (this.ver === this.c.roadsVersion && this.terrainVer === terrainVersion) return;
    this.ver = this.c.roadsVersion; this.terrainVer = terrainVersion;
    const c = this.c, t = c.t;
    const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
    const bg = new Geo();
    const m4 = new THREE.Matrix4(); let lampN = 0;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const r = c.road[z * N + x]; if (!r) continue;
      const mask = this.mask(x, z), k = (r - 1) * 16 + mask;
      const u0 = (k % 8) / 8, v0 = Math.floor(k / 8) / 8, du = 1 / 8;
      const e = 0.5 / (TS * 8); // avoid bleeding
      const water = t.isWater(x, z);
      const hs = water ? [0, 0, 0, 0].map(() => c.roadDeck(x, z)) : [t.hv(x, z), t.hv(x + 1, z), t.hv(x + 1, z + 1), t.hv(x, z + 1)].map((h) => h + 0.1);
      if (!water) { // bridge head: corners touching a bridge take the deck height
        const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
        corners.forEach(([cx, cz], ci) => {
          for (const [dx, dz] of [[cx - 1, cz - 1], [cx, cz - 1], [cx - 1, cz], [cx, cz]]) {
            const nx = x + dx, nz = z + dz;
            if (c.inside(nx, nz) && c.road[nz * N + nx] && t.isWater(nx, nz) && (nx !== x || nz !== z)) hs[ci] = Math.max(hs[ci], c.roadDeck(nx, nz));
          }
        });
      }
      const b = pos.length / 3;
      const X0 = x * CELL, X1 = X0 + CELL, Z0 = z * CELL, Z1 = Z0 + CELL;
      pos.push(X0, hs[0], Z0, X1, hs[1], Z0, X1, hs[2], Z1, X0, hs[3], Z1);
      uv.push(u0 + e, v0 + e, u0 + du - e, v0 + e, u0 + du - e, v0 + du - e, u0 + e, v0 + du - e);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      idx.push(b, b + 3, b + 2, b, b + 2, b + 1);
      if (water) {
        const h = hs[0], cx = X0 + CELL / 2, cz = Z0 + CELL / 2;
        bg.box(cx, h - 1.2, cz, CELL, 1.15, CELL, 0x9ca3af, { top: 0x9ca3af });
        if ((x + z) % 2 === 0) bg.box(cx, WATER_LEVEL - 6, cz, 1.4, h - 1.2 - (WATER_LEVEL - 6), 1.4, 0x8b8f96);
        // railings
        const ax = mask & 0b1010 ? 1 : 0;
        if (ax) { bg.box(cx, h, Z0 + 0.2, CELL, 1, 0.2, 0xd1d5db); bg.box(cx, h, Z1 - 0.2, CELL, 1, 0.2, 0xd1d5db); }
        else { bg.box(X0 + 0.2, h, cz, 0.2, 1, CELL, 0xd1d5db); bg.box(X1 - 0.2, h, cz, 0.2, 1, CELL, 0xd1d5db); }
      }
      // street lamps on free sides of streets/avenues
      if ((r === 1 || r === 2) && (x + z) % 2 === 0 && lampN < 6000 && !water) {
        for (let d = 0; d < 4; d++) {
          if (mask >> d & 1) continue;
          const lx = X0 + CELL / 2 + DIRS[d][0] * (CELL / 2 - 0.6), lz = Z0 + CELL / 2 + DIRS[d][1] * (CELL / 2 - 0.6);
          const ang = Math.atan2(-DIRS[d][1], -DIRS[d][0]);
          m4.makeRotationY(-ang).setPosition(lx, t.heightAt(lx, lz), lz);
          this.lamps.setMatrixAt(lampN++, m4); break;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
    this.bridges.geometry.dispose(); this.bridges.geometry = bg.build();
    this.lamps.count = lampN; this.lamps.instanceMatrix.needsUpdate = true;
  }
}
