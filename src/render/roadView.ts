// Road rendering: auto-connecting tiles from a procedurally painted texture atlas (all road types ×
// 16 connection masks), bridges with pillars over water, and street lamps that light up at night.

import * as THREE from 'three';
import { N, CELL, WATER_LEVEL } from '../config';
import { City, DIRS } from '../city/city';
import { Geo, glowMaterial, lightPoolMaterial, updateLightPool, poolGeometry } from './geo';
import type { Signals } from '../city/signals';

const TS = 128;          // tile size px
const PX = TS / CELL;    // px per metre
const TYPES = 9, ROWS = TYPES * 2; // 16 masks per type, 8 tiles per row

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
  const rails = (gauge: number) => { // sleepers + two steel rails along every connected arm
    for (let d = 0; d < 4; d++) if (con(d) || n === 0) {
      const vert = d % 2 === 0, sgn = d === 0 || d === 1 ? 1 : -1;
      for (let s = 0.4; s < 4.2; s += 0.75) { const p = 4 + sgn * s; if (vert) R(2.2, p - 0.17, 5.8, p + 0.17, '#6b4f36'); else R(p - 0.17, 2.2, p + 0.17, 5.8, '#6b4f36'); }
      for (const o of [-gauge / 2, gauge / 2]) { if (vert) R(4 + o - 0.09, d === 0 ? 4 : 0, 4 + o + 0.09, d === 0 ? 8 : 4, '#cbd5e1'); else R(d === 1 ? 4 : 0, 4 + o - 0.09, d === 1 ? 8 : 4, 4 + o + 0.09, '#cbd5e1'); }
    }
  };
  if (type === 8) { // rail: gravel bed, sleepers, rails
    ctx.clearRect(0, 0, TS, TS);
    arms(1.4, '#77736b'); arms(1.7, '#9a948a');
    for (let i = 0; i < 500; i++) { const g = 110 + Math.random() * 60; ctx.fillStyle = `rgba(${g},${g - 4},${g - 10},0.6)`; ctx.fillRect(Math.random() * TS, Math.random() * TS, 2, 2); }
    ctx.save(); ctx.beginPath(); ctx.rect(1.7 * PX, 1.7 * PX, 4.6 * PX, 4.6 * PX); for (let d = 0; d < 4; d++) if (con(d)) { if (d === 0) ctx.rect(1.7 * PX, 4 * PX, 4.6 * PX, 4 * PX); if (d === 2) ctx.rect(1.7 * PX, 0, 4.6 * PX, 4 * PX); if (d === 1) ctx.rect(4 * PX, 1.7 * PX, 4 * PX, 4.6 * PX); if (d === 3) ctx.rect(0, 1.7 * PX, 4 * PX, 4.6 * PX); } ctx.clip();
    rails(1.45); ctx.restore();
  } else if (type === 9) { // level crossing: asphalt with rails, red-white markings
    R(0, 0, CELL, CELL, '#3d4249'); noise(0.08);
    rails(1.45);
    for (const y of [0.4, 7.6]) for (let x = 0; x < 8; x += 1) R(x, y - 0.15, x + 0.5, y + 0.15, x % 2 ? '#ef4444' : '#f8fafc');
  } else if (type === 6) { // bike path: red asphalt lane with white edge + bike symbols
    ctx.clearRect(0, 0, TS, TS);
    arms(1.9, '#8a857b'); arms(2.1, '#b5473a'); noise(0.08);
    for (let d = 0; d < 4; d++) if (con(d)) { if (d % 2 === 0) dash(4, 4, 4, d === 0 ? 8.5 : -0.5, '#f1f5f9', 0.1, 0.8, 0.8); else dash(4, 4, d === 1 ? 8.5 : -0.5, 4, '#f1f5f9', 0.1, 0.8, 0.8); }
    if (straightZ || straightX) { // bicycle pictogram
      ctx.save(); ctx.translate(TS / 2, TS / 2); if (straightX) ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2.2;
      for (const y of [-11, 11]) { ctx.beginPath(); ctx.arc(0, y, 6.5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(-5, 0); ctx.lineTo(0, 11); ctx.moveTo(-5, 0); ctx.lineTo(4, -4); ctx.lineTo(0, -11); ctx.moveTo(4, -4); ctx.lineTo(7, -6); ctx.stroke();
      ctx.restore();
    }
  } else if (type === 7) { // pedestrian zone: warm stone paving, pattern band and gutter
    R(0, 0, CELL, CELL, '#d9c7a7');
    for (let y = 0; y < CELL; y += 0.5) for (let x = 0; x < CELL; x += 1) {
      const ox2 = (Math.round(y * 2) % 2) * 0.5, sh = 200 + Math.floor(Math.random() * 30);
      ctx.fillStyle = `rgb(${sh},${sh - 18},${sh - 46})`; ctx.fillRect((x + ox2) * PX + 0.5, y * PX + 0.5, PX - 1, 0.5 * PX - 1);
    }
    if (straightZ) R(3.6, 0, 4.4, 8, '#9c8f7a'); if (straightX) R(0, 3.6, 8, 4.4, '#9c8f7a');
    if (n >= 3 || n === 0) { ctx.strokeStyle = '#a3917a'; ctx.lineWidth = 0.35 * PX; ctx.beginPath(); ctx.arc(TS / 2, TS / 2, 2.4 * PX, 0, Math.PI * 2); ctx.stroke(); }
    noise(0.05);
  } else if (type === 4) { // foot path: transparent around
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
  } else { // street / avenue / tunnel portal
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
  const cv = document.createElement('canvas'); cv.width = TS * 8; cv.height = TS * ROWS;
  const ctx = cv.getContext('2d')!;
  for (let type = 1; type <= TYPES; type++) for (let m = 0; m < 16; m++) {
    const k = (type - 1) * 16 + m; drawTile(ctx, (k % 8) * TS, Math.floor(k / 8) * TS, type, m);
  }
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  return t;
}

const grp = (r: number) => r === 4 || r === 6 ? 1 : r === 8 ? 2 : 0;

export class RoadView {
  group = new THREE.Group();
  mesh: THREE.Mesh; bridges: THREE.Mesh; lamps: THREE.InstancedMesh;
  /** warm pools of light on the street under every lamp (night only) */
  pools: THREE.InstancedMesh;
  /** tunnel cells that are underground (cars there are hidden) */
  hiddenCells = new Uint8Array(N * N);
  private ver = -1; private terrainVer = -1;
  /** traffic lights: poles + bulbs (3 per head: red, yellow, green), heads = cell and axis of the approach */
  signals: Signals | null = null;
  poles: THREE.InstancedMesh; bulbs: THREE.InstancedMesh;
  private heads: number[] = [];
  private sigVer = -1; private sigMode = -1;
  constructor(public c: City) {
    const mat = new THREE.MeshStandardMaterial({ map: roadAtlas(), roughness: 0.9, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.mesh.receiveShadow = true;
    this.bridges = new THREE.Mesh(new THREE.BufferGeometry(), glowMaterial({ roughness: 0.9 })); this.bridges.castShadow = this.bridges.receiveShadow = true;
    const lg = new Geo(); lg.box(0, 0, 0, 0.18, 6, 0.18, 0x374151); lg.box(0.5, 5.9, 0, 1.2, 0.15, 0.2, 0x374151); lg.box(1.0, 5.75, 0, 0.5, 0.15, 0.35, 0xfff3c4, { glow: 1 });
    this.lamps = new THREE.InstancedMesh(lg.build(), glowMaterial(), 6000);
    this.lamps.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(new Float32Array(6000).fill(1), 1));
    this.lamps.count = 0; this.lamps.frustumCulled = false;
    const pm = lightPoolMaterial(0.32);
    this.pools = new THREE.InstancedMesh(poolGeometry(1.4, 0, 5.2, 0.24, [1.0, 0.74, 0.42]), pm, 6000);
    this.pools.count = 0; this.pools.frustumCulled = false; this.pools.renderOrder = 2;
    this.pools.onBeforeRender = () => updateLightPool(pm);
    this.group.add(this.mesh, this.bridges, this.lamps, this.pools);
    // traffic light: pole, arm over the lane, black housing (local +z faces the approaching cars)
    const pg = new Geo();
    pg.box(0, 0, 0, 0.24, 5.4, 0.24, 0x4b5563); pg.box(-1.1, 5.2, 0, 2.3, 0.18, 0.18, 0x4b5563);
    pg.box(-2.0, 3.75, 0, 0.62, 1.7, 0.42, 0x111827); pg.box(-2.0, 3.75, -0.04, 0.82, 1.9, 0.1, 0xe5e7eb);
    pg.box(0, 2.0, 0.14, 0.38, 0.75, 0.2, 0x111827); // small pedestrian head on the pole
    this.poles = new THREE.InstancedMesh(pg.build(), glowMaterial(), 3000); this.poles.count = 0; this.poles.frustumCulled = false; this.poles.castShadow = true;
    this.bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.42, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 9000);
    this.bulbs.count = 0; this.bulbs.frustumCulled = false;
    this.bulbs.setColorAt(0, new THREE.Color(0));
    this.group.add(this.poles, this.bulbs);
  }
  /** place the traffic light poles (after road changes or when the mode changes) */
  private buildLights() {
    const sg = this.signals, c = this.c, t = c.t;
    this.heads = [];
    if (!sg || c.signalMode === 0) { this.poles.count = 0; this.bulbs.count = 0; return; }
    sg.refresh();
    const m4 = new THREE.Matrix4(), off = new THREE.Matrix4();
    let pn = 0, bn = 0;
    for (const j of sg.list) {
      const x = j.i % N, z = (j.i / N) | 0, cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
      for (let d = 0; d < 4; d++) {
        if (!(j.arms >> d & 1) || pn >= 3000) continue;
        const fx = DIRS[d][0], fz = DIRS[d][1];            // towards the approaching cars
        const rx = fz, rz = -fx;                          // right-hand side of the cars (travel = -f)
        const px = cx + fx * (CELL / 2 + 0.3) + rx * (CELL / 2 - 0.35), pz = cz + fz * (CELL / 2 + 0.3) + rz * (CELL / 2 - 0.35);
        const ang = Math.atan2(fx, fz), h = t.heightAt(px, pz);
        m4.makeRotationY(ang).setPosition(px, h, pz);
        this.poles.setMatrixAt(pn++, m4);
        for (let k = 0; k < 3; k++) { off.makeTranslation(-2.0, 4.28 - k * 0.53, 0.23); this.bulbs.setMatrixAt(bn++, m4.clone().multiply(off)); }
        this.heads.push(j.i, d === 1 || d === 3 ? 0 : 1);
      }
    }
    this.poles.count = pn; this.bulbs.count = bn;
    this.poles.instanceMatrix.needsUpdate = true; this.bulbs.instanceMatrix.needsUpdate = true;
  }
  /** every frame: light the right bulbs */
  tickLights() {
    const sg = this.signals; if (!sg) return;
    if (this.sigVer !== this.c.roadsVersion || this.sigMode !== this.c.signalMode || this.terrainVer !== this.sigTerrain) { this.sigVer = this.c.roadsVersion; this.sigMode = this.c.signalMode; this.sigTerrain = this.terrainVer; this.buildLights(); }
    const H = this.heads, col = this.bulbs.instanceColor; if (!col || !H.length) return;
    const a = col.array as Float32Array;
    for (let h = 0; h < H.length / 2; h++) {
      const st = sg.state(H[h * 2], H[h * 2 + 1]), o = h * 9;
      // red, yellow, green: lit (HDR, blooms) or dark glass
      a[o] = st === 2 ? 3.2 : 0.12; a[o + 1] = st === 2 ? 0.25 : 0.03; a[o + 2] = st === 2 ? 0.2 : 0.03;
      a[o + 3] = st === 1 ? 3.0 : 0.12; a[o + 4] = st === 1 ? 1.9 : 0.09; a[o + 5] = st === 1 ? 0.1 : 0.02;
      a[o + 6] = st === 0 ? 0.15 : 0.02; a[o + 7] = st === 0 ? 3.0 : 0.1; a[o + 8] = st === 0 ? 1.1 : 0.05;
    }
    col.needsUpdate = true;
  }
  private sigTerrain = -1;
  mask(x: number, z: number): number {
    const c = this.c, r = c.road[z * N + x]; let m = 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
      if (!c.inside(nx, nz)) continue;
      const o = c.road[nz * N + nx];
      if (o && (grp(o) === grp(r) || (o === 7 && r !== 8) || (r === 7 && o !== 8) || (r === 8 && o === 9) || (r === 9 && o === 8))) m |= 1 << d; // paths connect to paths, roads to roads; plazas merge with both
    }
    return m;
  }
  /** rails, sleepers and crossbuck signs on a level crossing */
  private crossing(g: Geo, x: number, z: number) {
    const c = this.c, isR = (xx: number, zz: number) => c.inside(xx, zz) && (c.road[zz * N + xx] === 8 || c.road[zz * N + xx] === 9);
    const alongX = isR(x - 1, z) || isR(x + 1, z);
    const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL, h = c.t.cellAvg(x, z) + 0.12;
    for (const o of [-0.72, 0.72]) alongX ? g.box(cx, h, cz + o, CELL, 0.1, 0.12, 0xcbd5e1) : g.box(cx + o, h, cz, 0.12, 0.1, CELL, 0xcbd5e1);
    for (const sx of [-1, 1]) {
      const px = alongX ? cx + sx * 3.4 : cx + sx * 3.7, pz = alongX ? cz + sx * 3.7 : cz + sx * 3.4;
      g.box(px, h, pz, 0.12, 2.8, 0.12, 0xe5e7eb);
      g.box(px, h + 2.4, pz, alongX ? 0.06 : 1.1, 0.16, alongX ? 1.1 : 0.06, 0xef4444); g.box(px, h + 2.4, pz, alongX ? 0.06 : 0.16, 1.1, alongX ? 0.16 : 0.06, 0xef4444);
      g.box(px, h + 1.6, pz, 0.25, 0.25, 0.25, 0xff3b30, { glow: 0.6 });
    }
  }
  update(terrainVersion: number) {
    if (this.ver === this.c.roadsVersion && this.terrainVer === terrainVersion) return;
    this.ver = this.c.roadsVersion; this.terrainVer = terrainVersion;
    const c = this.c, t = c.t;
    const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
    const bg = new Geo();
    const m4 = new THREE.Matrix4(); let lampN = 0;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const r = c.road[z * N + x]; if (!r) { this.hiddenCells[z * N + x] = 0; continue; }
      const mask = this.mask(x, z);
      // tunnels: only the portals at both ends are visible, the rest runs under the terrain
      let portalDir = -1;
      if (r === 5) {
        const ti = z * N + x, under = t.hv(x, z) + 0.6 > c.tunnelH[ti] + 4.5 || t.hv(x + 1, z + 1) + 0.6 > c.tunnelH[ti] + 4.5;
        for (let d = 0; d < 4; d++) { const nx = x + DIRS[d][0], nz = z + DIRS[d][1]; if (c.inside(nx, nz) && c.road[nz * N + nx] && c.road[nz * N + nx] !== 5) portalDir = d; }
        this.hiddenCells[ti] = portalDir < 0 && under ? 1 : 0;
        if (portalDir < 0) { if (!under) this.tunnelCover(bg, x, z, mask); continue; }
      } else this.hiddenCells[z * N + x] = 0;
      const k = (r === 9 ? 0 : r - 1) * 16 + mask; // level crossing: street tile + rail geometry
      if (r === 9) this.crossing(bg, x, z);
      const u0 = (k % 8) / 8, v0 = Math.floor(k / 8) / ROWS, du = 1 / 8, dv = 1 / ROWS;
      const e = 0.5 / (TS * 8), ev = 0.5 / (TS * ROWS); // avoid bleeding
      const water = t.isWater(x, z);
      const hs = water || r === 5 ? [0, 0, 0, 0].map(() => c.roadDeck(x, z) + (r === 5 ? 0.1 : 0)) : [t.hv(x, z), t.hv(x + 1, z), t.hv(x + 1, z + 1), t.hv(x, z + 1)].map((h) => h + 0.1);
      if (r === 5) this.portal(bg, x, z, portalDir, hs[0]);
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
      uv.push(u0 + e, v0 + ev, u0 + du - e, v0 + ev, u0 + du - e, v0 + dv - ev, u0 + e, v0 + dv - ev);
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
          this.pools.setMatrixAt(lampN, m4); this.lamps.setMatrixAt(lampN++, m4); break;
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
    this.pools.count = lampN; this.pools.instanceMatrix.needsUpdate = true;
  }
  /** concrete portal frame where a tunnel enters the hill; d = direction of the open side */
  private portal(g: Geo, x: number, z: number, d: number, h: number) {
    const cx = x * CELL + CELL / 2, cz = z * CELL + CELL / 2;
    const ox = -DIRS[d][0], oz = -DIRS[d][1];          // into the hill
    const px = cx + ox * (CELL / 2 - 0.6), pz = cz + oz * (CELL / 2 - 0.6);
    const along = ox !== 0;                            // road runs along x
    const W = CELL + 1.2;
    if (along) {
      g.box(px, h, cz - W / 2 + 0.6, 1.2, 6.2, 1.2, 0xa8a29e); g.box(px, h, cz + W / 2 - 0.6, 1.2, 6.2, 1.2, 0xa8a29e);
      g.box(px, h + 5.4, cz, 1.4, 2.2, W, 0xb8b2a8); g.box(px + ox * 1.2, h - 0.5, cz, 1.2, 8, W + 2, 0x6b6560);
      g.box(px - ox * 0.75, h + 5.9, cz, 0.15, 0.6, 3.4, 0x1d4ed8, { glow: 0.5 });
      g.box(px + ox * 0.6, h, cz, 0.4, 5.3, CELL - 0.4, 0x111111);
    } else {
      g.box(cx - W / 2 + 0.6, h, pz, 1.2, 6.2, 1.2, 0xa8a29e); g.box(cx + W / 2 - 0.6, h, pz, 1.2, 6.2, 1.2, 0xa8a29e);
      g.box(cx, h + 5.4, pz, W, 2.2, 1.4, 0xb8b2a8); g.box(cx, h - 0.5, pz + oz * 1.2, W + 2, 8, 1.2, 0x6b6560);
      g.box(cx, h + 5.9, pz - oz * 0.75, 3.4, 0.6, 0.15, 0x1d4ed8, { glow: 0.5 });
      g.box(cx, h, pz + oz * 0.6, CELL - 0.4, 5.3, 0.4, 0x111111);
    }
    for (const s of [-1, 1]) { // tunnel lights
      const lx = along ? px - ox * 0.7 : cx + s * (CELL / 2 - 0.4), lz = along ? cz + s * (CELL / 2 - 0.4) : pz - oz * 0.7;
      g.box(lx, h + 4.4, lz, 0.3, 0.3, 0.3, 0xffe8a3, { glow: 1 });
    }
  }
  /** short tunnel section that is not deep under the terrain: a covered concrete gallery */
  private tunnelCover(g: Geo, x: number, z: number, mask: number) {
    const cx = x * CELL + CELL / 2, cz = z * CELL + CELL / 2, h = this.c.tunnelH[z * N + x];
    const along = (mask & 0b1010) !== 0;
    if (along) { g.box(cx, h, cz - CELL / 2 + 0.4, CELL, 5.6, 0.8, 0x9c968c); g.box(cx, h, cz + CELL / 2 - 0.4, CELL, 5.6, 0.8, 0x9c968c); }
    else { g.box(cx - CELL / 2 + 0.4, h, cz, 0.8, 5.6, CELL, 0x9c968c); g.box(cx + CELL / 2 - 0.4, h, cz, 0.8, 5.6, CELL, 0x9c968c); }
    g.box(cx, h + 5.6, cz, CELL + 0.4, 0.8, CELL + 0.4, 0x7f9a5a);
  }
}
