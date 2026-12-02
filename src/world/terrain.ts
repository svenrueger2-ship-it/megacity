// Terrain data: height field, procedural generation (mountains, rivers, lakes, coast, climate) and editing.
// Pure data – no Three.js, so the simulation and tests can run headless.

import { N, VN, CELL, WATER_LEVEL } from '../config';
import { Noise2, Rng, clamp, smoothstep, hash01 } from '../core/rng';

export type MapPreset = 'tal' | 'kueste' | 'gebirge' | 'seen' | 'flach';
export const MAP_PRESETS: { id: MapPreset; name: string; desc: string }[] = [
  { id: 'tal', name: 'Flusstal', desc: 'Breiter Fluss zwischen Hügeln, Berge im Norden' },
  { id: 'kueste', name: 'Küste', desc: 'Meer mit Stränden im Süden, Flussmündung' },
  { id: 'gebirge', name: 'Alpenvorland', desc: 'Hohe Berge, Schnee, Bergseen und enge Täler' },
  { id: 'seen', name: 'Seenplatte', desc: 'Viele Seen, sanfte Hügel und Wälder' },
  { id: 'flach', name: 'Ebene', desc: 'Weites Flachland mit Feldern – ideal für Metropolen' },
];

export class Terrain {
  h = new Float32Array(VN * VN);       // vertex heights (m)
  trees = new Uint8Array(N * N);       // trees per cell (0..3)
  temp = new Float32Array(N * N);      // climate: temperature 0 (alpine) .. 1 (warm)
  moist = new Float32Array(N * N);     // climate: moisture 0..1
  seed = 1;
  preset: MapPreset = 'tal';
  /** dirty rectangles in cell coordinates, consumed by the renderer */
  dirty: { x0: number; z0: number; x1: number; z1: number }[] = [];
  treesDirty = true;

  hv(x: number, z: number): number { return this.h[clamp(z, 0, N) * VN + clamp(x, 0, N)]; }

  /** bilinear height at world position (metres) */
  heightAt(wx: number, wz: number): number {
    const fx = clamp(wx / CELL, 0, N - 0.0001), fz = clamp(wz / CELL, 0, N - 0.0001);
    const x = Math.floor(fx), z = Math.floor(fz), tx = fx - x, tz = fz - z;
    const a = this.h[z * VN + x], b = this.h[z * VN + x + 1], c = this.h[(z + 1) * VN + x], d = this.h[(z + 1) * VN + x + 1];
    // two triangles like the mesh (diagonal from (0,0) to (1,1))
    if (tx > tz) return a + (b - a) * tx + (d - b) * tz;
    return a + (d - c) * tx + (c - a) * tz;
  }
  cellMin(x: number, z: number): number { return Math.min(this.hv(x, z), this.hv(x + 1, z), this.hv(x, z + 1), this.hv(x + 1, z + 1)); }
  cellMax(x: number, z: number): number { return Math.max(this.hv(x, z), this.hv(x + 1, z), this.hv(x, z + 1), this.hv(x + 1, z + 1)); }
  cellAvg(x: number, z: number): number { return (this.hv(x, z) + this.hv(x + 1, z) + this.hv(x, z + 1) + this.hv(x + 1, z + 1)) / 4; }
  isWater(x: number, z: number): boolean { return this.cellAvg(x, z) < WATER_LEVEL - 0.3; }
  slope(x: number, z: number): number { return this.cellMax(x, z) - this.cellMin(x, z); }
  /** next to water (within r cells) */
  nearWater(x: number, z: number, r = 1): boolean {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const cx = x + dx, cz = z + dz;
      if (cx >= 0 && cz >= 0 && cx < N && cz < N && this.isWater(cx, cz)) return true;
    }
    return false;
  }

  markDirty(x0: number, z0: number, x1: number, z1: number) { this.dirty.push({ x0, z0, x1, z1 }); }

  // ------------------------------------------------------------------ generation
  generate(seed: number, preset: MapPreset) {
    this.seed = seed; this.preset = preset;
    const n1 = new Noise2(seed), n2 = new Noise2(seed + 101), n3 = new Noise2(seed + 202), n4 = new Noise2(seed + 303);
    const r = new Rng(seed * 7 + 3);
    const P = {
      tal:     { base: 14, hills: 22, mount: 90, mountN: true, river: 1, coast: false, lakes: 0.0, rough: 1 },
      kueste:  { base: 10, hills: 18, mount: 55, mountN: true, river: 1, coast: true, lakes: 0.0, rough: 1 },
      gebirge: { base: 30, hills: 40, mount: 210, mountN: false, river: 1, coast: false, lakes: 0.35, rough: 1.4 },
      seen:    { base: 9, hills: 16, mount: 30, mountN: false, river: 0, coast: false, lakes: 0.75, rough: 0.8 },
      flach:   { base: 6, hills: 6, mount: 20, mountN: true, river: 1, coast: false, lakes: 0.0, rough: 0.5 },
    }[preset];

    // river course: a meandering line from north to south (x as function of z)
    const rx0 = r.range(0.35, 0.65) * N, rAmp = r.range(18, 34), rFreq = r.range(1.4, 2.4), rPh = r.range(0, 6.28);
    const riverX = (z: number) => rx0 + Math.sin(z / N * rFreq * Math.PI + rPh) * rAmp + n4.fbm(z * 0.012, 3.3, 3) * 30;
    const tribZ = r.range(0.35, 0.6) * N, tribDir = r.chance(0.5) ? 1 : -1;

    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const u = x / N, v = z / N;
      let hgt = P.base + n1.fbm(u * 4, v * 4, 5) * P.hills * P.rough;
      // mountains: ridged noise, stronger in the north for some presets
      const mMask = P.mountN ? smoothstep(0.55, 0.0, v) : 0.5 + 0.5 * n2.fbm(u * 1.6 + 7, v * 1.6, 3);
      hgt += n2.ridged(u * 3.2, v * 3.2, 5) * P.mount * mMask;
      // gentle plains in the middle for city building
      const flat = smoothstep(0.35, 0.0, Math.hypot(u - 0.5, v - 0.55));
      hgt = hgt * (1 - flat * 0.55) + P.base * 0.8 * flat * 0.55;

      if (P.coast) { // sea in the south, beaches
        const coastLine = 0.78 + n3.fbm(u * 3, 9.1, 4) * 0.08;
        const d = v - coastLine;
        if (d > 0) hgt = hgt - d * 420;
        else hgt = hgt * smoothstep(0.0, -0.12, d) + 1.6 * (1 - smoothstep(0.0, -0.12, d));
      }
      if (P.lakes > 0) { // basins
        const l = n3.fbm(u * 5 + 3, v * 5 + 1, 3);
        if (l > 0.42 - P.lakes * 0.25) hgt -= (l - (0.42 - P.lakes * 0.25)) * 160;
      }
      if (P.river) { // carve river and tributary
        const dx = Math.abs(x - riverX(z));
        const w = 3.2 + v * 3.5;
        const carve = 1 - smoothstep(w, w + 10, dx);
        hgt = hgt * (1 - carve) + (-4.5 * (1 - smoothstep(0, w, dx)) + 1.5 * smoothstep(0, w, dx)) * carve;
        if (z > tribZ - 2) {
          const tx = riverX(tribZ) + tribDir * (z - tribZ) * 1.6;
          const t2 = Math.abs(x - tx) + Math.abs(z - tribZ) * 0;
          if ((tribDir > 0 ? x >= riverX(tribZ) : x <= riverX(tribZ)) && z < tribZ + N * 0.25) {
            const c2 = 1 - smoothstep(2.2, 9, t2);
            hgt = hgt * (1 - c2) + (-3.2 * (1 - smoothstep(0, 2.2, t2)) + 1.2 * smoothstep(0, 2.2, t2)) * c2;
          }
        }
      }
      // map border falls off gently so the world edge looks natural
      const edge = Math.min(u, v, 1 - u, 1 - v);
      if (edge < 0.035) { const k = smoothstep(0, 0.035, edge); hgt = hgt * k + (P.coast && v > 0.5 ? hgt : P.coast ? Math.max(1.2, Math.min(hgt, 6)) : 1.2) * (1 - k); }
      if (P.coast && v > 0.97) hgt = Math.min(hgt, -12);
      this.h[z * VN + x] = hgt;
    }

    // climate + forests
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x, avg = this.cellAvg(x, z);
      const lat = z / N; // north (0) cold, south (1) warm
      this.temp[i] = clamp(0.25 + lat * 0.6 - Math.max(0, avg) / 260 + n3.get(x * 0.03, z * 0.03) * 0.08, 0, 1);
      this.moist[i] = clamp(0.5 + n4.fbm(x * 0.02, z * 0.02, 3) * 0.7, 0, 1);
      let t = 0;
      if (!this.isWater(x, z) && avg > 1.2 && this.slope(x, z) < 9 && this.temp[i] > 0.12) {
        const forest = n1.fbm(x * 0.035 + 50, z * 0.035 + 50, 4) + (this.moist[i] - 0.5) * 0.6;
        if (forest > 0.12) t = forest > 0.3 ? 3 : forest > 0.2 ? 2 : 1;
        else if (hash01(x, z, seed) < 0.025) t = 1; // scattered single trees
        if (preset === 'flach' && forest < 0.25) t = 0;
      }
      this.trees[i] = t;
    }
    this.markDirty(0, 0, N - 1, N - 1);
    this.treesDirty = true;
  }

  // ------------------------------------------------------------------ editing
  /** brush edit on vertices around world position. mode: raise/lower/smooth/flatten. returns changed volume (m³) for costs. */
  brush(wx: number, wz: number, radiusCells: number, mode: 'raise' | 'lower' | 'smooth' | 'flatten', strength: number, target = 0,
        locked?: (vx: number, vz: number) => boolean): number {
    const cx = wx / CELL, cz = wz / CELL, R = radiusCells;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(N, Math.ceil(cx + R));
    const z0 = Math.max(0, Math.floor(cz - R)), z1 = Math.min(N, Math.ceil(cz + R));
    let vol = 0;
    const src = mode === 'smooth' ? this.h.slice() : this.h;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, z - cz) / R;
      if (d >= 1) continue;
      if (locked && locked(x, z)) continue;
      const f = (1 - d * d) * (1 - d * d) * strength;
      const i = z * VN + x, old = this.h[i];
      let nv = old;
      if (mode === 'raise') nv = old + f;
      else if (mode === 'lower') nv = old - f;
      else if (mode === 'flatten') nv = old + (target - old) * Math.min(1, f * 0.35);
      else { // smooth
        let s = 0, c = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx > N || zz > N) continue;
          s += src[zz * VN + xx]; c++;
        }
        nv = old + (s / c - old) * Math.min(1, f * 0.5);
      }
      nv = clamp(nv, -40, 400);
      this.h[i] = nv; vol += Math.abs(nv - old) * CELL * CELL;
    }
    this.markDirty(Math.max(0, x0 - 1), Math.max(0, z0 - 1), Math.min(N - 1, x1), Math.min(N - 1, z1));
    // trees on steep/underwater cells disappear
    for (let z = Math.max(0, z0 - 1); z < Math.min(N, z1 + 1); z++) for (let x = Math.max(0, x0 - 1); x < Math.min(N, x1 + 1); x++) {
      const i = z * N + x;
      if (this.trees[i] && (this.isWater(x, z) || this.slope(x, z) > 12)) { this.trees[i] = 0; this.treesDirty = true; }
    }
    return vol;
  }

  /** set all 4 corners of a cell to a height (used to level building lots) */
  levelCell(x: number, z: number, hgt: number) {
    for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) this.h[(z + dz) * VN + x + dx] = hgt;
    this.markDirty(Math.max(0, x - 1), Math.max(0, z - 1), Math.min(N - 1, x + 1), Math.min(N - 1, z + 1));
  }

  /** trees brush: add or remove trees. returns number of trees changed */
  treeBrush(wx: number, wz: number, radiusCells: number, add: boolean, canPlant: (x: number, z: number) => boolean): number {
    const cx = wx / CELL - 0.5, cz = wz / CELL - 0.5, R = radiusCells; let n = 0;
    for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
      if (x < 0 || z < 0 || x >= N || z >= N || Math.hypot(x - cx, z - cz) > R) continue;
      const i = z * N + x;
      if (add) {
        if (this.trees[i] < 3 && canPlant(x, z) && !this.isWater(x, z)) { this.trees[i]++; n++; }
      } else if (this.trees[i]) { n += this.trees[i]; this.trees[i] = 0; }
    }
    if (n) this.treesDirty = true;
    return n;
  }
}
