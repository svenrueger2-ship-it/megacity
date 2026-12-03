// Renders phase 4/5: roller coaster tracks (rails, ties, supports, chain, stations), moving trains,
// park guests, enclosures (fences, biome ground, furniture) and animals with walk/rest poses.

import * as THREE from 'three';
import { CELL } from '../config';
import type { City } from '../city/city';
import { Geo, glowMaterial } from './geo';
import { personGeometry } from './objects';
import { buildTrack, resample, F_CHAIN, F_STATION, F_BOOST, F_BRAKE, V3, Coaster, TrackState } from '../park/coaster';
import { COASTER, THEMES, SPECIES, Species, BIOME } from '../park/defs';
import { ParkLive, itemSpots, CAR_SEATS, CAR_LEN } from '../park/live';
import { riderBodyGeometry, riderHeadGeometry } from './parkModels';
import { hasEntrance } from '../city/city';
import { isPath } from '../park/leisure';
import { N } from '../config';
import type { Enclosure } from '../park/leisure';

class IPool {
  mesh: THREE.InstancedMesh; n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, public cap: number, private group: THREE.Group) {
    geo.setAttribute('iGlow', new THREE.InstancedBufferAttribute(new Float32Array(4096).fill(0), 1));
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    group.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(m: THREE.Matrix4, c: THREE.Color) { if (this.n >= this.cap) return; this.mesh.setMatrixAt(this.n, m); this.mesh.setColorAt(this.n, c); this.n++; }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const addS = (p: V3, a: V3, k: number, b: V3, j: number): number[] => [p[0] + a[0] * k + b[0] * j, p[1] + a[1] * k + b[1] * j, p[2] + a[2] * k + b[2] * j];

export class ParkView {
  group = new THREE.Group();
  private mat = glowMaterial();
  private trackGroup = new THREE.Group();
  private enclGroup = new THREE.Group();
  private ver = -1;
  private cars = new Map<string, IPool>();
  private guestPools: IPool[] = [];
  private balloons: IPool;
  private animalPools = new Map<string, IPool>();
  private marker: THREE.Mesh;
  private ghost: THREE.Line;
  private carLen = CAR_LEN;
  private rBody: IPool; private rHead: IPool;
  private entGroup = new THREE.Group(); private entKey = '';

  constructor(public c: City, public live: ParkLive) {
    this.group.add(this.trackGroup, this.enclGroup, this.entGroup);
    this.rBody = new IPool(riderBodyGeometry(), this.mat, 1024, this.group); this.rHead = new IPool(riderHeadGeometry(), this.mat, 1024, this.group);
    for (let k = 0; k < 3; k++) this.guestPools.push(new IPool(personGeometry(k - 1), this.mat, 400, this.group));
    const bg = new Geo(); bg.cyl(0, 1.2, 0.25, 0.01, 1.4, 0xdddddd, 3); bg.blob(0, 2.5, 0.25, 0.32, 0.55, 0xffffff);
    this.balloons = new IPool(bg.build(false), this.mat, 400, this.group);
    const mk = new Geo(); mk.cone(0, 0, 0, 1.2, 2.4, 0x22d3ee, 8);
    const mg = mk.build(false); mg.rotateX(Math.PI / 2);
    this.marker = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85, depthTest: false })); this.marker.renderOrder = 12; this.marker.visible = false;
    this.ghost = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfacc15, depthTest: false, transparent: true, opacity: 0.9 })); this.ghost.renderOrder = 12; this.ghost.visible = false;
    this.group.add(this.marker, this.ghost);
  }

  update(time: number, night: number) {
    if (this.ver !== this.c.lz.version) { this.ver = this.c.lz.version; this.rebuild(); }
    const ek = `${this.c.lz.version}/${this.c.buildVersion}/${this.c.roadsVersion}`;
    if (ek !== this.entKey) { this.entKey = ek; this.rebuildEntrances(); }
    this.drawTrains();
    this.drawGuests(time);
    this.drawAnimals(time);
    void night;
  }

  // ------------------------------------------------------------------ static geometry
  private rebuild() {
    for (const grp of [this.trackGroup, this.enclGroup]) { for (const o of [...grp.children]) { grp.remove(o); (o as THREE.Mesh).geometry?.dispose(); } }
    for (const co of this.c.lz.coasters) this.trackGroup.add(new THREE.Mesh(this.trackGeometry(co), this.mat));
    for (const m of this.trackGroup.children) { m.castShadow = true; m.receiveShadow = true; }
    for (const e of this.c.lz.enclosures) { const m = new THREE.Mesh(this.enclGeometry(e), this.mat); m.receiveShadow = true; m.castShadow = true; this.enclGroup.add(m); }
  }

  /** entrance gates of all attractions: cyan when a path reaches them, red with a pointer when not */
  private rebuildEntrances() {
    for (const o of [...this.entGroup.children]) { this.entGroup.remove(o); (o as THREE.Mesh).geometry?.dispose(); }
    const g = new Geo(), c = this.c, t = c.t;
    const gate = (cell: number, tx: number, tz: number, ok: boolean) => {
      const ex = cell % N, ez = (cell / N) | 0;
      const ix = Math.sign(tx - ex), iz = ix ? 0 : Math.sign(tz - ez);
      const dx = (ex + 0.5 + ix * 0.5) * CELL - ix * 0.5, dz = (ez + 0.5 + iz * 0.5) * CELL - iz * 0.5;
      const lx = -iz, lz = ix, y = t.heightAt(dx, dz);
      const post = ok ? 0x334155 : 0x7f1d1d, sign = ok ? 0x22d3ee : 0xef4444;
      for (const o of [-1.9, 1.9]) g.box(dx + lx * o, y, dz + lz * o, 0.25, 3.1, 0.25, post);
      g.box(dx, y + 3.0, dz, lx ? 4.1 : 0.3, 0.3, lz ? 4.1 : 0.3, post);
      g.box(dx, y + 3.3, dz, lx ? 2.6 : 0.12, 0.7, lz ? 2.6 : 0.12, sign, { glow: 0.9 });
      // entrance / exit lanes with a small divider
      g.box(dx - ix * 1.2, y, dz - iz * 1.2, ix ? 2.2 : 0.1, 0.9, iz ? 2.2 : 0.1, 0x94a3b8);
      if (!ok) { const cx = (ex + 0.5) * CELL, cz = (ez + 0.5) * CELL, cy = t.heightAt(cx, cz); g.cyl(cx, cy + 4.5, cz, 0.01, 2.0, 0xef4444, 8, 0xef4444, 1.0); g.box(cx, cy + 0.05, cz, 4.5, 0.08, 4.5, 0xef4444, { glow: 0.6 }); }
    };
    for (const b of c.buildings) {
      if (!b || b.kind !== 'svc' || !hasEntrance(b.svc)) continue;
      const e = c.entranceOf(b); if (e < 0) continue;
      gate(e, Math.min(b.x + b.w - 1, Math.max(b.x, e % N)), Math.min(b.z + b.d - 1, Math.max(b.z, (e / N) | 0)), isPath(c.road[e]));
    }
    for (const co of c.lz.coasters) {
      const se = c.lz.stationEntrance(co), st = co.start, [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][st.dir];
      const mx = Math.floor((st.x + fx * CELL / 2) / CELL) + fx, mz = Math.floor((st.z + fz * CELL / 2) / CELL) + fz;
      gate(se.cell, mx, mz, isPath(c.road[se.cell]));
    }
    const m = new THREE.Mesh(g.build(false), this.mat); m.castShadow = true; m.receiveShadow = true;
    this.entGroup.add(m);
  }

  private trackGeometry(co: Coaster): THREE.BufferGeometry {
    const T = COASTER[co.type], th = THEMES[co.theme] || THEMES[0];
    const g = new Geo();
    const b = buildTrack(co), lane = resample(b, 0.9), n = lane.p.length, t = this.c.t;
    const tube = (a: number[], bb: number[], side: V3, up: V3, side2: V3, up2: V3, r: number, col: number, glow = 0) => {
      const P = (p: number[], s: V3, u: V3, i: number) => { const ang = i * Math.PI / 2 + Math.PI / 4; return [p[0] + (s[0] * Math.cos(ang) + u[0] * Math.sin(ang)) * r, p[1] + (s[1] * Math.cos(ang) + u[1] * Math.sin(ang)) * r, p[2] + (s[2] * Math.cos(ang) + u[2] * Math.sin(ang)) * r]; };
      for (let i = 0; i < 4; i++) g.quad(P(a, side, up, i), P(bb, side2, up2, i), P(bb, side2, up2, i + 1), P(a, side, up, i + 1), col, glow);
    };
    const railC = T.railCol, spineC = co.theme ? th.second : T.spineCol;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; if (j === 0 && !co.closed) break;
      const p = lane.p[i], q = lane.p[j], up = lane.up[i], up2 = lane.up[j];
      const sd = norm(cross(lane.t[i], up)), sd2 = norm(cross(lane.t[j], up2));
      for (const o of [-0.55, 0.55]) tube(addS(p, sd, o, up, 0), addS(q, sd2, o, up2, 0), sd, up, sd2, up2, 0.09, railC);
      tube(addS(p, sd, 0, up, -0.38), addS(q, sd2, 0, up2, -0.38), sd, up, sd2, up2, T.wood ? 0.16 : 0.2, spineC);
      const f = lane.flag[i];
      if (f === F_CHAIN) tube(addS(p, sd, 0, up, -0.12), addS(q, sd2, 0, up2, -0.12), sd, up, sd2, up2, 0.05, 0x1f2937);
      if (f === F_BOOST || f === F_BRAKE) tube(addS(p, sd, 0, up, -0.1), addS(q, sd2, 0, up2, -0.1), sd, up, sd2, up2, 0.12, f === F_BOOST ? 0x22d3ee : 0xf59e0b, f === F_BOOST ? 0.6 : 0);
      if (i % 2 === 0) { // cross tie
        const a = addS(p, sd, -0.6, up, -0.1), c2 = addS(p, sd, 0.6, up, -0.1);
        tube(a, c2, lane.t[i], up, lane.t[i], up, 0.06, T.wood ? 0x8b6a45 : railC);
      }
      // supports
      if (i % 8 === 0 && f !== F_STATION) {
        const bot = addS(p, sd, 0, up, -0.45), ground = t.heightAt(bot[0], bot[2]);
        const h = bot[1] - ground;
        if (h > 0.8 && up[1] > -0.2) {
          if (T.wood) {
            for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) g.box(bot[0] + dx, ground, bot[2] + dz, 0.22, h, 0.22, T.supportCol);
            for (let y = 2; y < h; y += 2.5) { g.box(bot[0], ground + y, bot[2] - 0.9, 1.9, 0.14, 0.12, T.supportCol); g.box(bot[0] - 0.9, ground + y, bot[2], 0.12, 0.14, 1.9, T.supportCol); }
          } else { g.cyl(bot[0], ground, bot[2], 0.28, h, co.theme ? th.main : T.supportCol, 8); g.cyl(bot[0], ground, bot[2], 0.55, 0.3, 0x9ca3af, 8); }
        }
      }
      if (f !== F_STATION && i % 24 === 0 && co.theme && up[1] > 0.5) { /* themed light */ const pl = addS(p, sd, 0.75, up, 0.1); g.box(pl[0], pl[1], pl[2], 0.15, 0.15, 0.15, th.accent, { glow: 1 }); }
    }
    // station building
    const st = b.states[0], st2 = b.states[1];
    const cx = (st.x + st2.x) / 2, cz = (st.z + st2.z) / 2, along = st.dir % 2 === 1;
    const L = 3 * CELL, Wd = 5.5;
    const gy = Math.min(t.heightAt(st.x, st.z), t.heightAt(st2.x, st2.z));
    const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][st.dir];
    const lx = fz, lz = -fx; // left
    const px = cx + lx * 2.6, pz = cz + lz * 2.6;
    g.box(px, gy, pz, along ? L : 3, st.y - 0.6 - gy, along ? 3 : L, 0xcbd5e1, { top: th.main === 0xf8fafc ? 0xe5e7eb : th.main });
    const rw = along ? L + 1 : Wd + 3, rd = along ? Wd + 3 : L + 1;
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) g.box(cx + dx * (rw / 2 - 0.6), gy, cz + dz * (rd / 2 - 0.6), 0.25, st.y + 3.4 - gy, 0.25, DARKC);
    if (co.theme === 2 || co.theme === 4) g.gable(cx, st.y + 3.4, cz, rw, rd, 2.2, th.roof, th.main);
    else if (co.theme === 6) g.pyramid(cx, st.y + 3.4, cz, rw, rd, 2.4, 0xc7a35a);
    else { g.box(cx, st.y + 3.4, cz, rw, 0.4, rd, th.roof, { top: th.second }); g.box(cx + lx * (rd / 2 - 0.2) * (along ? 1 : 0), st.y + 3.85, cz, along ? rw * 0.6 : 0.2, 0.8, along ? 0.2 : rd * 0.6, th.accent, { glow: 0.7 }); }
    return g.build(false);
  }

  private enclGeometry(e: Enclosure): THREE.BufferGeometry {
    const g = new Geo(), t = this.c.t, bi = BIOME[e.biome];
    const h = (x: number, z: number) => t.heightAt(x, z);
    // ground: per-cell tinted patches
    for (let z = e.z0; z <= e.z1; z++) for (let x = e.x0; x <= e.x1; x++) {
      const x0 = x * CELL, z0 = z * CELL, x1 = x0 + CELL, z1 = z0 + CELL, col = (x * 7 + z * 3) % 3 ? bi.ground : bi.ground2;
      g.quad([x0, h(x0, z1) + 0.08, z1], [x1, h(x1, z1) + 0.08, z1], [x1, h(x1, z0) + 0.08, z0], [x0, h(x0, z0) + 0.08, z0], col);
    }
    // fence
    const X0 = e.x0 * CELL, Z0 = e.z0 * CELL, X1 = (e.x1 + 1) * CELL, Z1 = (e.z1 + 1) * CELL;
    const fenceCol = e.biome === 'arktis' ? 0x93c5fd : 0x8b6a45, post = 0x6b4a2b;
    const seg = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.6));
      for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; g.box(x, h(x, z), z, 0.22, 2.1, 0.22, post); }
      for (let k = 0; k < n; k++) for (const y of [0.7, 1.6]) {
        const xa = ax + (bx - ax) * k / n, za = az + (bz - az) * k / n, xb = ax + (bx - ax) * (k + 1) / n, zb = az + (bz - az) * (k + 1) / n;
        const ya = h(xa, za) + y, yb = h(xb, zb) + y, nx = -(zb - za) / len * 0.05 * n, nz = (xb - xa) / len * 0.05 * n;
        g.quad([xa - nx, ya, za - nz], [xb - nx, yb, zb - nz], [xb - nx, yb + 0.16, zb - nz], [xa - nx, ya + 0.16, za - nz], fenceCol);
        g.quad([xb + nx, yb, zb + nz], [xa + nx, ya, za + nz], [xa + nx, ya + 0.16, za + nz], [xb + nx, yb + 0.16, zb + nz], fenceCol);
      }
    };
    seg(X0, Z0, X1, Z0); seg(X1, Z0, X1, Z1); seg(X1, Z1, X0, Z1); seg(X0, Z1, X0, Z0);
    // biome decoration
    const W = e.x1 - e.x0 + 1, D = e.z1 - e.z0 + 1;
    for (let k = 0; k < W * D / 3; k++) {
      const x = X0 + 2 + ((k * 37) % 97) / 97 * (X1 - X0 - 4), z = Z0 + 2 + ((k * 61) % 89) / 89 * (Z1 - Z0 - 4), y = h(x, z);
      if (e.biome === 'savanne') { if (k % 3 === 0) g.blob(x, y, z, 1.0, 0.8, 0xa8a29e); else g.blob(x, y, z, 0.5, 0.6, 0xb5a14a); }
      else if (e.biome === 'wueste') { if (k % 2) { g.cyl(x, y, z, 0.3, 2.4, 0x4d7c3a, 6); g.cyl(x + 0.45, y + 1, z, 0.18, 0.9, 0x4d7c3a, 6); } else g.blob(x, y, z, 1.3, 0.9, 0xc2a36b); }
      else if (e.biome === 'arktis') g.blob(x, y, z, 1.1 + (k % 3) * 0.4, 0.9, 0xf8fafc);
      else if (e.biome === 'wald') { if (k % 2) g.box(x, y, z, 2.8, 0.5, 0.5, 0x6b4a2b); else g.blob(x, y, z, 0.7, 0.5, 0x3f7d3a); }
      else if (e.biome === 'dschungel') { g.blob(x, y, z, 1.0, 1.0, 0x2f7d32); g.blob(x + 0.6, y, z, 0.6, 1.4, 0x4caf50); }
      else g.blob(x, y, z, 0.45, 0.35, [0xfacc15, 0xf472b6, 0xffffff][k % 3]);
    }
    // furniture
    const sp = itemSpots(e);
    if (e.items.feeder) { const [x, z] = sp.feeder, y = h(x, z); g.box(x, y, z, 3, 0.7, 1.1, 0x8b6a45); g.box(x, y + 0.7, z, 2.8, 0.05, 0.9, e.food > 5 ? 0xa3b54a : 0x4b3a2a); }
    if (e.items.water) { const [x, z] = sp.water, y = h(x, z); g.cyl(x, y, z, 1.2, 0.6, 0x9ca3af, 12, 0x60a5fa); }
    if (e.items.shelter) {
      const [x, z] = sp.shelter, y = h(x, z);
      if (e.biome === 'arktis') { g.blob(x, y, z, 3.4, 3.4, 0xe0f2fe); g.box(x, y, z + 2.6, 1.6, 1.6, 1.2, 0x1e293b); }
      else if (e.biome === 'wueste' || e.biome === 'savanne') { g.box(x, y, z, 5, 2.8, 4, 0xc9a66b); g.pyramid(x, y + 2.8, z, 5, 4, 1.6, 0x8b6a45); }
      else { g.box(x, y, z, 5, 3, 4, 0x8b6a45); g.gable(x, y + 3, z, 5, 4, 1.8, 0x4d5d36, 0x8b6a45); }
    }
    if (e.items.toy) { const [x, z] = sp.toy, y = h(x, z); g.box(x, y, z, 0.3, 3.4, 0.3, 0x6b4a2b); g.box(x, y + 2.4, z, 3, 0.25, 0.25, 0x6b4a2b); g.blob(x + 1.6, y, z + 1.2, 0.55, 1.1, 0xef4444); g.box(x - 1.2, y + 1.2, z, 0.06, 1.2, 0.06, 0x9ca3af); }
    if (e.items.pond) { const [x, z] = sp.pond, y = h(x, z); g.cyl(x, y + 0.02, z, 6.2, 0.18, 0xa8a29e, 18, 0xa8a29e); g.cyl(x, y + 0.08, z, 5.6, 0.16, 0x2b8fc9, 18, 0x3aa5dc); }
    return g.build(false);
  }

  // ------------------------------------------------------------------ dynamic
  private carPool(type: string): IPool {
    let p = this.cars.get(type);
    if (!p) {
      const T = COASTER[type], g = new Geo();
      g.box(0, 0.05, 0, 1.6, 0.6, 2.2, 0xffffff); g.box(0, 0.65, -0.95, 1.6, 0.6, 0.3, 0xffffff);
      for (const z of [-0.4, 0.5]) { g.box(0, 0.65, z, 1.4, 0.45, 0.12, 0x111827); for (const x of [-0.35, 0.35]) g.box(x, 0.62, z - 0.25, 0.46, 0.06, 0.4, 0x1f2937); }
      g.box(0, -0.3, 0, 1.1, 0.35, 1.6, 0x4b5563);
      if (T.wood) g.box(0, 0.65, 1.0, 1.6, 0.4, 0.15, 0xfacc15);
      p = new IPool(g.build(false), this.mat, 64, this.group); this.cars.set(type, p);
    }
    return p;
  }
  private drawTrains() {
    for (const p of this.cars.values()) p.begin();
    this.rBody.begin(); this.rHead.begin();
    const m = new THREE.Matrix4(), col = new THREE.Color(), xa = new THREE.Vector3(), ya = new THREE.Vector3(), za = new THREE.Vector3();
    const sm = new THREE.Matrix4(), off = new THREE.Matrix4(), white = new THREE.Color(1, 1, 1), sc = new THREE.Color();
    for (const tr of this.live.trains.values()) {
      const co = tr.co, L = tr.lane, n = L.p.length, T = COASTER[co.type], pool = this.carPool(co.type);
      col.set(co.theme ? THEMES[co.theme].accent : T.carCol);
      const seated = this.live.seated(tr);
      for (let k = 0; k < T.cars; k++) {
        let s = (tr.phase === 'load' ? (T.cars - 1) * this.carLen + 1.5 : tr.s) - k * this.carLen;
        s = ((s % L.total) + L.total) % L.total;
        const i = Math.min(n - 1, Math.floor(s / L.total * n));
        const p = L.p[i], t = L.t[i], up = L.up[i];
        za.set(t[0], t[1], t[2]); ya.set(up[0], up[1], up[2]); xa.crossVectors(ya, za).normalize(); ya.crossVectors(za, xa).normalize();
        m.makeBasis(xa, ya, za); m.setPosition(p[0] + up[0] * 0.15, p[1] + up[1] * 0.15, p[2] + up[2] * 0.15);
        pool.add(m, col);
        // passengers on the occupied seats of this car
        for (let j = 0; j < CAR_SEATS; j++) {
          const shirt = seated[k * CAR_SEATS + j]; if (shirt === undefined || shirt < 0) continue;
          off.makeTranslation(j % 2 ? 0.35 : -0.35, 0.66, j < 2 ? -0.62 : 0.28); sm.multiplyMatrices(m, off);
          this.rBody.add(sm, sc.set(shirt)); this.rHead.add(sm, white);
        }
      }
    }
    for (const p of this.cars.values()) p.end();
    this.rBody.end(); this.rHead.end();
  }
  private drawGuests(time: number) {
    for (const p of this.guestPools) p.begin(); this.balloons.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (const g of this.live.guests) {
      if (g.state === 'ride' || g.state === 'gone') continue;
      const moving = g.state === 'walk' || g.state === 'leave' || (!!g.mv && (g.state === 'queue' || g.state === 'board' || g.state === 'exit'));
      const ph = time * 7 + g.id, sp = moving ? Math.sin(ph) : 0;
      const sc = g.age < 12 ? 0.68 : 1;
      q.setFromAxisAngle(up, g.yaw);
      const y = this.c.t.heightAt(g.x, g.z) + 0.12 + (moving ? Math.abs(Math.cos(ph)) * 0.05 : 0);
      m.compose(v.set(g.x, y, g.z), q, s.setScalar(sc));
      this.guestPools[sp > 0.4 ? 2 : sp < -0.4 ? 0 : 1].add(m, col.set(g.shirt));
      if (g.balloon) this.balloons.add(m, col.set(g.balloon));
    }
    for (const p of this.guestPools) p.end(); this.balloons.end();
  }
  private animalPool(sp: Species, pose: number): IPool {
    const k = sp.id + pose;
    let p = this.animalPools.get(k);
    if (!p) { p = new IPool(animalGeometry(sp, pose), this.mat, 96, this.group); this.animalPools.set(k, p); }
    return p;
  }
  private drawAnimals(time: number) {
    for (const p of this.animalPools.values()) p.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), white = new THREE.Color(1, 1, 1);
    const lz = this.c.lz;
    for (const a of lz.animals) {
      const ag = this.live.agents.get(a.id); if (!ag) continue;
      const sp = SPECIES.find((x) => x.id === a.sp)!;
      const young = a.age < sp.adult * 360 * 0.5 ? 0.6 : 1;
      const pose = ag.state === 'sleep' ? 2 : ag.moving ? (Math.sin(time * sp.speed * 3 + a.id) > 0 ? 0 : 1) : ag.state === 'eat' || ag.state === 'drink' ? 3 : 0;
      let y = this.c.t.heightAt(ag.x, ag.z) + 0.08;
      if (ag.state === 'swim') y -= 0.6 * sp.size;
      if (sp.model === 'kangaroo' && ag.moving) y += Math.abs(Math.sin(time * 5 + a.id)) * 0.8;
      q.setFromAxisAngle(up, ag.yaw);
      m.compose(v.set(ag.x, y, ag.z), q, s.setScalar(sp.size * young * 1.5));
      this.animalPool(sp, pose).add(m, white);
    }
    for (const p of this.animalPools.values()) p.end();
  }

  /** builder helpers: arrow at the open end + ghost of the next piece */
  showMarker(st: TrackState | null, ghost: V3[] | null) {
    this.marker.visible = !!st;
    if (st) { const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][st.dir]; this.marker.position.set(st.x + fx * 1.5, st.y + 1.2, st.z + fz * 1.5); this.marker.rotation.set(0, Math.atan2(fx, fz), 0); }
    this.ghost.visible = !!ghost;
    if (ghost) { this.ghost.geometry.dispose(); this.ghost.geometry = new THREE.BufferGeometry().setFromPoints(ghost.map((p) => new THREE.Vector3(p[0], p[1] + 0.3, p[2]))); }
  }
}
const DARKC = 0x374151;

// ------------------------------------------------------------------ animals
/** low-poly animal, facing +z, ground at 0, ~1 m reference size (scaled by species.size). pose: 0/1 walk, 2 lying, 3 head down */
export function animalGeometry(sp: Species, pose: number): THREE.BufferGeometry {
  const g = new Geo(true), C = sp.col, C2 = sp.col2, C3 = sp.col3 ?? sp.col2;
  const lie = pose === 2, down = pose === 3, sw = pose === 0 ? 0.35 : pose === 1 ? -0.35 : 0;
  const leg = (x: number, z: number, top: number, len: number, w: number, ang: number, col: number) => {
    if (lie) { g.box(x, 0, z + 0.15, w, w * 0.8, len * 0.6, col); return; }
    const s = Math.sin(ang), c = Math.cos(ang);
    const P = (dx: number, dy: number, dz: number) => [x + dx, top + dy * c - dz * s, z + dy * s + dz * c];
    const a = P(-w / 2, -len, -w / 2), b = P(w / 2, -len, -w / 2), cc = P(w / 2, -len, w / 2), dd = P(-w / 2, -len, w / 2);
    const e = P(-w / 2, 0, -w / 2), f = P(w / 2, 0, -w / 2), gg = P(w / 2, 0, w / 2), hh = P(-w / 2, 0, w / 2);
    g.quad(dd, cc, gg, hh, col); g.quad(b, a, e, f, col); g.quad(cc, b, f, gg, col); g.quad(a, dd, hh, e, col); g.quad(a, b, cc, dd, col);
  };
  const quad4 = (bw: number, bh: number, bl: number, legLen: number, legW: number, col: number, legCol = col) => {
    const top = lie ? legW * 0.8 : legLen;
    g.box(0, top, 0, bw, bh, bl, col);
    for (const [x, z, k] of [[-bw * 0.32, bl * 0.36, 1], [bw * 0.32, bl * 0.36, -1], [-bw * 0.32, -bl * 0.36, -1], [bw * 0.32, -bl * 0.36, 1]] as [number, number, number][]) leg(x, z, top + 0.05, legLen, legW, sw * k, legCol);
    return top;
  };
  const head = (y: number, z: number, w: number, h: number, l: number, col: number) => { const dy = down ? -h * 0.9 : 0; g.box(0, y + dy, z, w, h, l, col); g.box(-w * 0.2, y + dy + h * 0.6, z + l * 0.42, 0.07, 0.07, 0.04, 0x111111); g.box(w * 0.2, y + dy + h * 0.6, z + l * 0.42, 0.07, 0.07, 0.04, 0x111111); return dy; };
  const tail = (y: number, z: number, len: number, col: number) => g.box(0, y - len * 0.6, z - 0.05, 0.08, len, 0.08, col);
  switch (sp.model) {
    case 'cat': {
      const top = quad4(0.7, 0.62, 1.7, 0.62, 0.2, C);
      const dy = head(top + 0.35, 1.0, 0.58, 0.52, 0.55, C);
      if (sp.id === 'lion') g.blob(0, top + 0.08 + dy, 0.86, 0.6, 0.95, C3);
      if (sp.id === 'tiger') for (let k = 0; k < 6; k++) g.box(0, top + 0.02, -0.65 + k * 0.26, 0.74, 0.64, 0.06, C2);
      g.box(0, top + 0.15 + dy, 1.3, 0.3, 0.2, 0.15, C3);
      tail(top + 0.55, -0.85, 0.9, C); break;
    }
    case 'wolf': { const top = quad4(0.5, 0.5, 1.4, 0.6, 0.16, C); const dy = head(top + 0.35, 0.85, 0.42, 0.4, 0.55, C); g.box(0, top + 0.28 + dy, 1.2, 0.22, 0.2, 0.3, C2); for (const x of [-0.14, 0.14]) g.box(x, top + 0.75 + dy, 0.75, 0.1, 0.22, 0.08, C); tail(top + 0.45, -0.75, 0.7, C); break; }
    case 'elephant': {
      const top = quad4(1.6, 1.5, 2.6, 1.3, 0.55, C);
      const dy = head(top + 0.75, 1.55, 1.0, 1.1, 0.8, C);
      for (const x of [-0.75, 0.75]) g.box(x, top + 0.6 + dy, 1.35, 0.1, 1.1, 0.9, C2);
      g.cyl(0, top - 0.9 + dy, 2.05, 0.15, 1.6, C, 8, C, 0.3);
      for (const x of [-0.28, 0.28]) g.box(x, top + 0.35 + dy, 2.05, 0.1, 0.1, 0.6, 0xfafaf0);
      tail(top + 1.2, -1.3, 0.8, C); break;
    }
    case 'rhino': { const top = quad4(1.2, 1.1, 2.3, 0.8, 0.38, C); const dy = head(top + 0.35, 1.45, 0.75, 0.7, 0.9, C); g.cone(0, top + 0.95 + dy, 1.75, 0.16, 0.6, 0xd6d3d1, 6); g.cone(0, top + 0.95 + dy, 1.45, 0.11, 0.35, 0xd6d3d1, 6); tail(top + 0.8, -1.15, 0.5, C); break; }
    case 'hippo': { const top = quad4(1.4, 1.0, 2.3, 0.55, 0.42, C); const dy = head(top + 0.15, 1.45, 1.05, 0.8, 0.95, C); g.box(0, top + 0.05 + dy, 1.85, 0.9, 0.45, 0.3, C2); for (const x of [-0.3, 0.3]) g.box(x, top + 0.98 + dy, 1.2, 0.18, 0.18, 0.18, C); break; }
    case 'bear': { const top = quad4(1.0, 0.9, 1.8, 0.65, 0.32, C); const dy = head(top + 0.45, 1.05, 0.7, 0.65, 0.65, C); g.box(0, top + 0.5 + dy, 1.45, 0.34, 0.3, 0.2, C2); for (const x of [-0.25, 0.25]) g.blob(x, top + 1.05 + dy, 0.95, 0.12, 0.18, C); break; }
    case 'horse': {
      const top = quad4(0.6, 0.7, 1.6, 0.95, 0.15, C);
      if (sp.id === 'zebra') for (let k = 0; k < 7; k++) g.box(0, top, -0.7 + k * 0.23, 0.62, 0.72, 0.07, C2);
      if (sp.id === 'camel') { g.blob(0, top + 0.6, 0.05, 0.45, 0.7, C); }
      const ny = down ? top - 0.1 : top + 0.6;
      g.quad([-0.14, top + 0.55, 0.65], [0.14, top + 0.55, 0.65], [0.14, ny + 0.6, 1.05], [-0.14, ny + 0.6, 1.05], C); g.quad([0.14, top + 0.55, 0.65], [-0.14, top + 0.55, 0.65], [-0.14, ny + 0.6, 1.05], [0.14, ny + 0.6, 1.05], C);
      g.box(0, ny + 0.4, 1.15, 0.28, 0.32, 0.6, C); if (sp.id === 'zebra') g.box(0, ny + 0.75, 0.9, 0.06, 0.2, 0.5, C2);
      tail(top + 0.6, -0.8, 0.6, C2); break;
    }
    case 'goat': { const top = quad4(0.45, 0.42, 0.95, 0.42, 0.11, C, C2); const dy = head(top + 0.3, 0.6, 0.3, 0.32, 0.38, C); for (const x of [-0.08, 0.08]) g.box(x, top + 0.62 + dy, 0.5, 0.05, 0.25, 0.05, C2); break; }
    case 'giraffe': {
      const top = quad4(0.7, 0.8, 1.5, 1.8, 0.14, C);
      for (let k = 0; k < 8; k++) g.box(((k * 37) % 10) / 10 * 0.5 - 0.25, top + 0.2 + (k % 3) * 0.2, -0.6 + k * 0.17, 0.74, 0.18, 0.12, C2);
      const ny = down ? top + 0.4 : top + 2.4, nz = down ? 1.6 : 1.0;
      for (const sx of [-1, 1]) g.quad([sx * 0.15, top + 0.6, 0.55], [sx * 0.15, top + 0.6, 0.8], [sx * 0.12, ny, nz + 0.12], [sx * 0.12, ny, nz], C);
      g.quad([-0.15, top + 0.6, 0.8], [0.15, top + 0.6, 0.8], [0.12, ny, nz + 0.12], [-0.12, ny, nz + 0.12], C); g.quad([0.15, top + 0.6, 0.55], [-0.15, top + 0.6, 0.55], [-0.12, ny, nz], [0.12, ny, nz], C);
      g.box(0, ny - 0.05, nz + 0.2, 0.26, 0.28, 0.55, C); for (const x of [-0.07, 0.07]) g.box(x, ny + 0.2, nz, 0.05, 0.2, 0.05, C2);
      tail(top + 0.7, -0.75, 0.6, C2); break;
    }
    case 'penguin': {
      const y0 = lie ? 0 : 0.1;
      if (lie) { g.box(0, 0.05, 0, 0.42, 0.35, 0.8, C); g.box(0, 0.06, 0.05, 0.36, 0.05, 0.6, C2); break; }
      g.cyl(0, y0, 0, 0.24, 0.65, C, 8, C, 0.18); g.box(0, y0 + 0.05, 0.12, 0.3, 0.55, 0.12, C2); g.blob(0, y0 + 0.6, 0.02, 0.17, 0.3, C); g.box(0, y0 + 0.73, 0.22, 0.08, 0.06, 0.16, C3);
      for (const x of [-0.25, 0.25]) g.box(x, y0 + 0.2 + sw * 0.2, 0, 0.05, 0.35, 0.16, C); for (const x of [-0.09, 0.09]) g.box(x, 0, 0.06 + (x > 0 ? sw : -sw) * 0.1, 0.1, 0.08, 0.18, C3);
      break;
    }
    case 'meerkat': {
      if (lie) { g.box(0, 0.05, 0, 0.2, 0.2, 0.5, C); break; }
      g.cyl(0, 0.12, 0, 0.11, 0.42, C, 7, C, 0.09); g.blob(0, 0.5, 0.04, 0.09, 0.16, C); g.box(0, 0.56, 0.12, 0.06, 0.05, 0.1, C2);
      for (const x of [-0.06, 0.06]) g.box(x, 0, 0.03, 0.06, 0.13, 0.08, C); g.box(0, 0.02, -0.12, 0.04, 0.04, 0.3, C2); break;
    }
    case 'ape': {
      const top = lie ? 0.25 : 0.8;
      g.box(0, top, 0.1, 0.8, lie ? 0.5 : 0.85, lie ? 1.2 : 0.7, C);
      if (!lie) { for (const x of [-0.5, 0.5]) leg(x, top + 0.75, 0.05 + 0.1, 0.95, 0.22, (x > 0 ? sw : -sw), C); for (const x of [-0.22, 0.22]) leg(x, top, -0.05, 0.75, 0.24, (x > 0 ? -sw : sw), C); }
      g.box(0, top + (lie ? 0.2 : 0.8), 0.4, 0.45, 0.45, 0.4, C); g.box(0, top + (lie ? 0.25 : 0.88), 0.6, 0.32, 0.25, 0.08, C2); break;
    }
    case 'flamingo': {
      const top = lie ? 0.15 : 1.0;
      g.blob(0, top, 0, 0.32, 0.45, C);
      if (!lie) { leg(-0.05, top + 0.05, 0, 1.0, 0.04, sw, C); leg(0.05, top + 0.05, 0, 1.0, 0.04, -sw, C); }
      const hy = down ? top - 0.1 : top + 0.85;
      g.quad([-0.04, top + 0.3, 0.2], [0.04, top + 0.3, 0.2], [0.04, hy, 0.35], [-0.04, hy, 0.35], C); g.quad([0.04, top + 0.3, 0.2], [-0.04, top + 0.3, 0.2], [-0.04, hy, 0.35], [0.04, hy, 0.35], C);
      g.box(0, hy - 0.05, 0.42, 0.1, 0.12, 0.2, C); g.box(0, hy - 0.08, 0.55, 0.06, 0.06, 0.12, C2); break;
    }
    case 'kangaroo': {
      const top = lie ? 0.2 : 0.55;
      g.box(0, top, 0, 0.45, lie ? 0.4 : 0.85, lie ? 1.0 : 0.5, C); g.box(0, top + 0.1, 0.18, 0.3, 0.5, 0.15, C2);
      g.box(0, top + (lie ? 0.25 : 0.85), 0.2, 0.25, 0.3, 0.42, C); for (const x of [-0.08, 0.08]) g.box(x, top + (lie ? 0.5 : 1.1), 0.12, 0.06, 0.22, 0.05, C);
      if (!lie) for (const x of [-0.15, 0.15]) { g.box(x, 0, 0.12, 0.12, top, 0.22, C); g.box(x, 0, 0.3, 0.12, 0.08, 0.35, C); }
      g.quad([-0.08, top + 0.1, -0.2], [0.08, top + 0.1, -0.2], [0.04, 0.05, -1.0], [-0.04, 0.05, -1.0], C); g.quad([0.08, top + 0.1, -0.2], [-0.08, top + 0.1, -0.2], [-0.04, 0.05, -1.0], [0.04, 0.05, -1.0], C); break;
    }
    case 'croc': {
      g.box(0, 0.05, 0, 0.6, 0.32, 1.7, C, { top: C2 }); g.box(0, 0.05, 1.15, 0.32, 0.22, 0.75, C, { top: C2 });
      g.quad([-0.22, 0.12, -0.85], [0.22, 0.12, -0.85], [0.02, 0.12, -2.2], [-0.02, 0.12, -2.2], C2); g.quad([-0.22, 0.2, -0.85], [-0.02, 0.18, -2.2], [0.02, 0.18, -2.2], [0.22, 0.2, -0.85], C);
      for (const [x, z] of [[-0.38, 0.5], [0.38, 0.5], [-0.38, -0.5], [0.38, -0.5]]) g.box(x, 0, z + (x > 0 ? sw : -sw) * 0.2, 0.2, 0.12, 0.3, C);
      for (const x of [-0.1, 0.1]) g.box(x, 0.3, 0.95, 0.08, 0.08, 0.08, 0xfacc15); break;
    }
  }
  return g.build(false);
}
