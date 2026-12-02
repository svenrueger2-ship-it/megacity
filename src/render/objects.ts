// Instanced rendering of buildings (per archetype), trees (per species, seasonal colours),
// decorations, cars and animated wind-turbine rotors.

import * as THREE from 'three';
import { N, CELL, Zone } from '../config';
import { City, Building } from '../city/city';
import { Traffic } from '../city/traffic';
import { Citizens } from '../city/citizens';
import { Geo, glowMaterial } from './geo';
import { buildArchetype, rotorGeometry, zoneKey } from './archetypes';
import { hash01 } from '../core/rng';
import { SVC } from '../city/defs';

class Pool {
  mesh: THREE.InstancedMesh; glow: THREE.InstancedBufferAttribute; n = 0;
  constructor(public geo: THREE.BufferGeometry, public mat: THREE.Material, public cap: number, shadows = true) {
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1);
    geo.setAttribute('iGlow', this.glow);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.castShadow = shadows; this.mesh.receiveShadow = true;
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
  }
  grow(group: THREE.Group) {
    const cap = this.cap * 2;
    const old = this.mesh;
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1);
    this.geo.setAttribute('iGlow', this.glow);
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.castShadow = old.castShadow; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    group.remove(old); group.add(m); old.dispose();
    this.mesh = m; this.cap = cap;
  }
  begin() { this.n = 0; }
  add(group: THREE.Group, m: THREE.Matrix4, col: THREE.Color, glow = 1) {
    if (this.n >= this.cap) this.grow(group);
    this.mesh.setMatrixAt(this.n, m); this.mesh.setColorAt(this.n, col); this.glow.setX(this.n, glow); this.n++;
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; this.glow.needsUpdate = true; }
}

/** two pools (near: detailed, far: simple) – instances are redistributed as the camera moves */
class LodPool {
  hi: Pool; lo: Pool;
  constructor(hiGeo: THREE.BufferGeometry, loGeo: THREE.BufferGeometry, mat: THREE.Material, cap: number, group: THREE.Group, shadows = true) {
    this.hi = new Pool(hiGeo, mat, cap, shadows); this.lo = new Pool(loGeo, mat, cap, shadows);
    group.add(this.hi.mesh, this.lo.mesh);
  }
}
interface Inst { pool: LodPool; m: THREE.Matrix4; col: THREE.Color; glow: number; x: number; z: number }
export const LOD_DIST: Record<string, number> = { niedrig: 140, mittel: 240, hoch: 380, ultra: 650 };

const TINT_CROPS = [0xa58f6a, 0x86b94e, 0x9bbf3c, 0xe0b84a]; // winter soil, spring, summer, autumn (harvest)

export class ObjectsView {
  group = new THREE.Group();
  private mat = glowMaterial();
  private pools = new Map<string, LodPool>();
  private trees: LodPool[] = [];
  private bInst: Inst[] = []; private tInst: Inst[] = [];
  private lodAt = new THREE.Vector3(1e9, 0, 0); private lodTimer = 0;
  lodDist = 380;
  private cVer = -1;
  private props = new Map<string, Pool>();
  private carPools: Pool[] = []; private walkPool!: Pool;
  private rotors: Pool;
  private rotorList: { x: number; y: number; z: number; rot: number; yaw: number }[] = [];
  private bVer = -1; private season = -1; private tVer = -1; private pVer = -1;
  hiddenId = -1; // building being moved/selected

  constructor(public c: City, public traffic: Traffic, public citizens: Citizens) {
    // trees: conifer, broadleaf, palm
    const tm = glowMaterial({ roughness: 0.85 });
    for (let sp = 0; sp < 5; sp++) this.trees.push(new LodPool(treeGeometry(sp, true), treeGeometry(sp, false), tm, 8192, this.group));
    // vehicles (7 car models + delivery truck) and pedestrians
    for (let m = 0; m < 8; m++) { const p = new Pool(vehicleGeometry(m), this.mat, m === 7 ? 96 : 160); this.carPools.push(p); this.group.add(p.mesh); }
    this.walkPool = new Pool(personGeometry(), this.mat, 256); this.group.add(this.walkPool.mesh);
    this.rotors = new Pool(rotorGeometry(), this.mat, 64);
    this.group.add(this.rotors.mesh);
  }

  private pool(key: string): LodPool {
    let p = this.pools.get(key);
    if (!p) { p = new LodPool(buildArchetype(key, true), buildArchetype(key, false), this.mat, 64, this.group); this.pools.set(key, p); }
    return p;
  }

  /** distribute building/tree instances between detailed and simple models */
  private assignLod(cam: THREE.Vector3) {
    this.lodAt.copy(cam); this.lodTimer = 0;
    const d2 = this.lodDist * this.lodDist, tree2 = (this.lodDist * 0.55) ** 2;
    for (const [list, pools, lim] of [[this.bInst, [...this.pools.values()], d2], [this.tInst, this.trees, tree2]] as [Inst[], LodPool[], number][]) {
      for (const p of pools) { p.hi.begin(); p.lo.begin(); }
      for (const it of list) {
        const dx = it.x - cam.x, dz = it.z - cam.z;
        (dx * dx + dz * dz < lim ? it.pool.hi : it.pool.lo).add(this.group, it.m, it.col, it.glow);
      }
      for (const p of pools) { p.hi.end(); p.lo.end(); }
    }
  }

  update(season: number, terrainVersion: number, time: number, dt: number, cam: THREE.Vector3) {
    const c = this.c;
    let dirty = false;
    if (this.bVer !== c.buildVersion || this.season !== season || this.tVer !== terrainVersion) { this.rebuildBuildings(season); dirty = true; }
    if (c.t.treesDirty || this.season !== season || this.tVer !== terrainVersion || this.cVer !== c.zonesVersion + c.buildVersion * 1e5) { this.cVer = c.zonesVersion + c.buildVersion * 1e5; this.rebuildTrees(season); c.t.treesDirty = false; dirty = true; }
    this.lodTimer += dt;
    if (dirty || (this.lodTimer > 0.4 && Math.hypot(cam.x - this.lodAt.x, cam.z - this.lodAt.z) > 25)) this.assignLod(cam);
    if (this.pVer !== c.propsVersion || this.tVer !== terrainVersion) this.rebuildProps();
    this.season = season; this.tVer = terrainVersion;
    this.updateCars(time);
    this.updateRotors(time);
    void dt;
  }

  private rebuildBuildings(season: number) {
    const c = this.c, t = c.t;
    this.bVer = c.buildVersion;
    this.bInst = [];
    this.rotorList = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const b of c.buildings) {
      if (!b || b.id === this.hiddenId) continue;
      const key = b.kind === 'svc' ? `s_${b.svc}_${b.variant % 3}` : zoneKey(b.type, b.level, b.variant);
      const cx = (b.x + b.w / 2) * CELL, cz = (b.z + b.d / 2) * CELL;
      const y = t.cellAvg(b.x, b.z);
      q.setFromAxisAngle(up, b.rot * Math.PI / 2);
      m.compose(v.set(cx, y, cz), q, s);
      let glow = 1;
      col.setRGB(1, 1, 1);
      if (b.kind === 'zone') {
        const h = hash01(b.seed, 3);
        col.setHSL(0.08 + h * 0.1, 0.12, 0.92 + h * 0.08);
        if (b.type === Zone.Farm && b.variant !== 1) col.set(TINT_CROPS[season]);
        if (b.abandoned) { col.setRGB(0.42, 0.4, 0.38); glow = 0; }
        else if (!b.powered) glow = 0;
      }
      this.bInst.push({ pool: this.pool(key), m: m.clone(), col: col.clone(), glow, x: cx, z: cz });
      if (b.kind === 'svc' && b.svc === 'wind') { const a = b.rot * Math.PI / 2; this.rotorList.push({ x: cx + Math.sin(a) * 1.75, y: y + 30.2, z: cz + Math.cos(a) * 1.75, rot: b.seed % 628 / 100, yaw: a }); }
    }
  }

  private rebuildTrees(season: number) {
    const c = this.c, t = c.t;
    this.tInst = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const broadCols = [[0x9a8670, 0xa89878], [0x7ed957, 0x98e06a], [0x4caf3c, 0x5fbf45], [0xf0962e, 0xd94f2b]][season];
    const conCol = season === 0 ? 0x6a8a68 : 0x2f7a45;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const n = t.trees[z * N + x]; if (!n) continue;
      const temp = t.temp[z * N + x];
      for (let k = 0; k < n; k++) {
        const hx = hash01(x, z, k * 3 + 1), hz = hash01(x, z, k * 3 + 2), hs = hash01(x, z, k * 3 + 3);
        const wx = (x + 0.15 + hx * 0.7) * CELL, wz = (z + 0.15 + hz * 0.7) * CELL;
        const sp = temp < 0.36 ? (hs < 0.85 ? 0 : 1) : temp > 0.74 && t.moist[z * N + x] < 0.55 ? (hs < 0.5 ? 2 : 1) : hs < 0.25 ? 0 : 1;
        const sc = 0.75 + hs * 0.6;
        q.setFromAxisAngle(up, hs * 6.28);
        m.compose(v.set(wx, t.heightAt(wx, wz) - 0.2, wz), q, s.set(sc, sc * (0.9 + hx * 0.25), sc));
        if (sp === 1) col.set(broadCols[hs < 0.5 ? 0 : 1]); else if (sp === 0) col.set(conCol); else col.set(season === 0 ? 0x7f9a5a : 0x5f9a3a);
        col.multiplyScalar(0.85 + hz * 0.3);
        this.tInst.push({ pool: this.trees[sp], m: m.clone(), col: col.clone(), glow: 0, x: wx, z: wz });
      }
    }
    // ground clutter: bushes and rocks on free land
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x;
      if (t.trees[i] || c.road[i] || c.bld[i] >= 0 || c.zone[i] || t.isWater(x, z)) continue;
      const r = hash01(x, z, 77);
      const rocky = t.slope(x, z) > 4 || t.temp[i] < 0.3;
      if (r > (rocky ? 0.06 : 0.035)) continue;
      const sp = rocky && r < 0.04 ? 4 : 3;
      const wx = (x + 0.2 + hash01(x, z, 78) * 0.6) * CELL, wz = (z + 0.2 + hash01(x, z, 79) * 0.6) * CELL, sc = 0.7 + hash01(x, z, 80) * 0.8;
      q.setFromAxisAngle(up, r * 90);
      m.compose(v.set(wx, t.heightAt(wx, wz), wz), q, s.set(sc, sc, sc));
      if (sp === 3) col.set(season === 0 ? 0x8a8f6a : season === 3 ? 0xc9a03a : 0x4caf3c); else col.setRGB(1, 1, 1);
      this.tInst.push({ pool: this.trees[sp], m: m.clone(), col: col.clone(), glow: 0, x: wx, z: wz });
    }
  }

  private rebuildProps() {
    const c = this.c, t = c.t;
    this.pVer = c.propsVersion;
    for (const p of this.props.values()) p.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const white = new THREE.Color(1, 1, 1);
    for (const p of c.props) {
      let pool = this.props.get(p.type);
      if (!pool) { pool = new Pool(propGeometry(p.type), this.mat, 128); this.props.set(p.type, pool); this.group.add(pool.mesh); }
      q.setFromAxisAngle(up, p.rot);
      m.compose(v.set(p.x, t.heightAt(p.x, p.z), p.z), q, s);
      pool.add(this.group, m, white, 1);
    }
    for (const p of this.props.values()) p.end();
  }

  private updateCars(time: number) {
    for (const p of this.carPools) p.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const car of this.traffic.cars) {
      q.setFromAxisAngle(up, car.yaw);
      s.setScalar(Math.max(0.001, car.scale));
      m.compose(v.set(car.x, car.y, car.z), q, s);
      col.set(car.color);
      this.carPools[Math.min(7, car.model)].add(this.group, m, col, car.park > 0 ? 0 : 1);
    }
    for (const p of this.carPools) p.end();
    // pedestrians – walking bob + slight sway
    const wp = this.walkPool; wp.begin();
    s.setScalar(1);
    for (const w of this.citizens.walkers) {
      const ci = this.citizens.list.get(w.cid);
      const ph = time * 9 * w.speed + w.cid;
      q.setFromAxisAngle(up, w.yaw + Math.sin(ph) * 0.06);
      m.compose(v.set(w.x, w.y + Math.abs(Math.sin(ph)) * 0.08, w.z), q, s);
      col.set(ci ? ci.shirt : 0xffffff);
      wp.add(this.group, m, col, 0);
    }
    wp.end();
  }

  private updateRotors(time: number) {
    const p = this.rotors; p.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), ax = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
    const white = new THREE.Color(1, 1, 1);
    for (const r of this.rotorList) { q.setFromAxisAngle(ax, r.rot + time * 1.3); qy.setFromAxisAngle(up, r.yaw); qy.multiply(q); m.compose(v.set(r.x, r.y, r.z), qy, s); p.add(this.group, m, white, 0); }
    p.end();
  }

  /** for previews */
  static archetype(b: Pick<Building, 'kind' | 'svc' | 'type' | 'level' | 'variant'>): THREE.BufferGeometry {
    return buildArchetype(b.kind === 'svc' ? `s_${b.svc}_0` : zoneKey(b.type, b.level, b.variant));
  }
}

/** vehicle models: 0 sedan, 1 hatchback, 2 SUV, 3 estate, 4 van, 5 pickup, 6 taxi, 7 delivery truck (white parts take the instance colour) */
export function vehicleGeometry(m: number): THREE.BufferGeometry {
  const g = new Geo(true), W = 0xffffff, GL = 0x22303f, T = 0x1a1a1a, CH = 0xd1d5db;
  const wheels = (len: number, w: number, r = 0.33) => { for (const z of [len / 2 - 0.85, -len / 2 + 0.85]) for (const x of [-w / 2, w / 2]) { g.box(x, 0, z, 0.28, r * 2, r * 2, T); g.box(x * 1.06, r * 0.55, z, 0.04, r * 0.9, r * 0.9, CH); } };
  const lights = (len: number, w: number, y: number) => {
    g.facadeQuad(0, 0, w, len, 0, -w / 2 + 0.12, -w / 2 + 0.45, y, y + 0.22, 0.02, 0xfff7d6, 1); g.facadeQuad(0, 0, w, len, 0, w / 2 - 0.45, w / 2 - 0.12, y, y + 0.22, 0.02, 0xfff7d6, 1);
    g.facadeQuad(0, 0, w, len, 2, -w / 2 + 0.12, -w / 2 + 0.45, y, y + 0.2, 0.02, 0xdc2626, 0.6); g.facadeQuad(0, 0, w, len, 2, w / 2 - 0.45, w / 2 - 0.12, y, y + 0.2, 0.02, 0xdc2626, 0.6);
  };
  const cabin = (len: number, w: number, y: number, h: number, zc: number) => { g.box(0, y, zc, w - 0.15, h, len, W); g.box(0, y + 0.05, zc, w - 0.1, h - 0.15, len - 0.2, GL); g.box(0, y + h, zc, w - 0.25, 0.05, len - 0.25, W); };
  switch (m) {
    case 0: g.box(0, 0.3, 0, 1.8, 0.7, 4.4, W); cabin(2.3, 1.8, 1.0, 0.62, -0.2); wheels(4.4, 1.8); lights(4.4, 1.8, 0.65); break;           // sedan
    case 1: g.box(0, 0.3, 0.1, 1.7, 0.7, 3.6, W); cabin(2.0, 1.7, 1.0, 0.68, -0.35); wheels(3.6, 1.7, 0.31); lights(3.6, 1.7, 0.65); break;   // hatchback
    case 2: g.box(0, 0.45, 0, 1.95, 0.9, 4.6, W); cabin(2.9, 1.95, 1.35, 0.75, -0.35); g.box(0, 2.13, -0.4, 1.5, 0.08, 2.2, 0x374151); wheels(4.6, 1.95, 0.42); lights(4.6, 1.95, 0.9); break; // SUV
    case 3: g.box(0, 0.3, 0, 1.8, 0.7, 4.7, W); cabin(3.3, 1.8, 1.0, 0.62, -0.5); g.box(0, 1.65, -0.5, 1.4, 0.06, 2.8, 0x6b7280); wheels(4.7, 1.8); lights(4.7, 1.8, 0.65); break; // estate
    case 4: g.box(0, 0.35, 0, 2.0, 2.0, 5.0, W); g.box(0, 1.35, 2.25, 1.95, 0.75, 0.55, GL); g.facadeQuad(0, 0, 2.0, 5.0, 1, -1.2, 1.6, 1.4, 2.0, 0.02, GL, 0.2); wheels(5.0, 2.0, 0.36); lights(5.0, 2.0, 0.75); break; // van
    case 5: g.box(0, 0.4, 0, 1.95, 0.8, 5.0, W); cabin(2.0, 1.95, 1.2, 0.72, 0.6); g.box(0, 1.2, -1.45, 1.95, 0.35, 2.1, W); g.box(0, 1.2, -1.45, 1.7, 0.36, 1.9, 0x3f3f46); wheels(5.0, 1.95, 0.4); lights(5.0, 1.95, 0.85); break; // pickup
    case 6: g.box(0, 0.3, 0, 1.8, 0.7, 4.4, 0xffd23f); cabin(2.3, 1.8, 1.0, 0.62, -0.2); g.box(0, 1.67, -0.2, 0.7, 0.28, 0.35, 0xfff3b0, { glow: 1 }); wheels(4.4, 1.8); lights(4.4, 1.8, 0.65); break; // taxi
    default: // delivery truck
      g.box(0, 0.5, 2.3, 2.2, 2.0, 1.8, 0x2563eb); g.box(0, 1.5, 2.4, 2.24, 0.8, 1.4, GL); g.box(0, 0.5, -0.9, 2.3, 2.8, 4.6, W);
      g.box(0, 3.3, -0.9, 2.3, 0.1, 4.6, 0xe63946); g.box(0, 0.3, 0.2, 2.0, 0.3, 7.6, 0x374151);
      for (const z of [2.4, -0.4, -2.4]) for (const x of [-1.0, 1.0]) g.box(x, 0, z, 0.35, 0.85, 0.85, T);
      g.facadeQuad(0, 3.2, 2.2, 1.8, 0, -0.9, -0.55, 0.8, 1.05, 0.02, 0xfff7d6, 1); g.facadeQuad(0, 3.2, 2.2, 1.8, 0, 0.55, 0.9, 0.8, 1.05, 0.02, 0xfff7d6, 1);
  }
  return g.build(false);
}

/** low-poly person (shirt is white → instance colour) */
export function personGeometry(): THREE.BufferGeometry {
  const g = new Geo(true);
  g.box(-0.13, 0, 0, 0.18, 0.85, 0.22, 0x2f3e56); g.box(0.13, 0, 0, 0.18, 0.85, 0.22, 0x2f3e56);   // legs
  g.box(0, 0.85, 0, 0.5, 0.65, 0.3, 0xffffff);                                                     // shirt
  g.box(-0.31, 0.95, 0, 0.12, 0.55, 0.16, 0xffffff); g.box(0.31, 0.95, 0, 0.12, 0.55, 0.16, 0xffffff); // arms
  g.blob(0, 1.5, 0, 0.17, 0.38, 0xf1c27d);                                                         // head
  g.box(0, 1.78, -0.02, 0.3, 0.1, 0.3, 0x4a3426);                                                  // hair
  g.box(-0.13, 0, 0.04, 0.2, 0.1, 0.3, 0x1f2937); g.box(0.13, 0, 0.04, 0.2, 0.1, 0.3, 0x1f2937);    // shoes
  return g.build(false);
}

/** tree species 0 conifer, 1 broadleaf, 2 palm – crowns white (tinted per instance) */
export function treeGeometry(sp: number, hi: boolean): THREE.BufferGeometry {
  const g = new Geo(hi);
  if (sp === 0) {
    g.cyl(0, 0, 0, 0.28, 2, 0x6b4a2f, 6);
    const tiers = hi ? 4 : 2;
    for (let k = 0; k < tiers; k++) { const t = k / tiers; g.cone(0, 1.2 + t * 5.2, 0, 2.3 * (1 - t * 0.7), 3.4 * (1 - t * 0.3), k % 2 ? 0xf2f2f2 : 0xffffff, hi ? 9 : 6); }
  } else if (sp === 1) {
    g.cyl(0, 0, 0, 0.32, 2.4, 0x7a5533, 6);
    if (hi) { g.box(0.5, 1.8, 0, 1.2, 0.18, 0.18, 0x7a5533); g.blob(0, 1.6, 0, 2.5, 3.6, 0xd6d6d6); g.blob(0.6, 3.1, 0.3, 1.9, 2.8, 0xffffff); g.blob(-0.9, 2.7, -0.4, 1.6, 2.3, 0xeeeeee); g.blob(0.3, 2.2, -1.1, 1.4, 2.0, 0xe2e2e2); }
    else g.blob(0, 1.6, 0, 2.6, 4.4, 0xf0f0f0);
  } else if (sp === 3) { // bush
    g.blob(0, 0, 0, 1.1, 1.3, 0xffffff); if (hi) { g.blob(0.7, 0, 0.3, 0.8, 1.0, 0xeeeeee); g.blob(-0.6, 0, -0.2, 0.7, 0.9, 0xe4e4e4); for (let k = 0; k < 4; k++) g.blob(Math.cos(k * 1.7) * 0.8, 0.8, Math.sin(k * 1.7) * 0.8, 0.14, 0.2, 0xff6b81); }
  } else if (sp === 4) { // rocks
    g.blob(0, -0.2, 0, 1.2, 1.3, 0x9a948a); if (hi) { g.blob(1.1, -0.2, 0.4, 0.6, 0.7, 0x8a847a); g.blob(-0.8, -0.2, -0.6, 0.5, 0.5, 0xa8a196); }
  } else {
    g.cyl(0, 0, 0, 0.24, 6.5, 0x9c7a52, hi ? 8 : 5, undefined, 0.16);
    if (hi) for (const y of [1.5, 3, 4.5]) g.cyl(0, y, 0, 0.27, 0.15, 0x7a5a3a, 8);
    const n = hi ? 8 : 5;
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; g.quad([0, 6.4, 0], [Math.cos(a) * 3.6, 5.0, Math.sin(a) * 3.6], [Math.cos(a + 0.35) * 3.3, 5.5, Math.sin(a + 0.35) * 3.3], [0, 6.7, 0], 0xffffff); g.quad([0, 6.7, 0], [Math.cos(a + 0.35) * 3.3, 5.5, Math.sin(a + 0.35) * 3.3], [Math.cos(a) * 3.6, 5.0, Math.sin(a) * 3.6], [0, 6.4, 0], 0xffffff); }
    if (hi) for (let k = 0; k < 3; k++) g.blob(Math.cos(k * 2) * 0.35, 6.0, Math.sin(k * 2) * 0.35, 0.22, 0.4, 0x8b5a2b);
  }
  return g.build(false);
}

export function propGeometry(type: string): THREE.BufferGeometry {
  const g = new Geo();
  switch (type) {
    case 'tree': g.cyl(0, 0, 0, 0.25, 2.2, 0x7a5533, 6); g.blob(0, 1.7, 0, 2.0, 3.2, 0x4caf3c); g.blob(0.5, 3.0, 0.2, 1.4, 2.2, 0x5fbf45); g.blob(-0.6, 2.6, -0.3, 1.2, 1.8, 0x3f9a35); g.cyl(0, 0, 0, 0.9, 0.25, 0x8d6e4f, 10, 0x6b4f35); break;
    case 'bench': for (let k = 0; k < 3; k++) g.box(0, 0.42, -0.15 + k * 0.16, 1.6, 0.06, 0.12, 0xb5763a); for (let k = 0; k < 2; k++) g.box(0, 0.6 + k * 0.17, -0.24, 1.6, 0.12, 0.05, 0xb5763a); for (const x of [-0.7, 0.7]) { g.box(x, 0, 0, 0.08, 0.42, 0.45, 0x374151); g.box(x, 0.42, -0.24, 0.08, 0.5, 0.06, 0x374151); } break;
    case 'lamp': g.box(0, 0, 0, 0.14, 4.2, 0.14, 0x1f2937); g.cyl(0, 4.1, 0, 0.32, 0.5, 0xfff3c4, 8); for (let i = 0; i < 1; i++) g.box(0, 4.15, 0, 0.5, 0.35, 0.5, 0xfff3c4, { glow: 1 }); break;
    case 'flowers': g.box(0, 0, 0, 2.4, 0.35, 1.2, 0x78716c); for (let i = 0; i < 10; i++) g.blob(-1 + (i % 5) * 0.5, 0.3, i < 5 ? -0.25 : 0.25, 0.25, 0.4, [0xef4444, 0xf59e0b, 0xec4899, 0xa855f7, 0xfde047][i % 5]); break;
    case 'fountain': g.cyl(0, 0, 0, 2.4, 0.65, 0xe7e1d6, 20, 0xe7e1d6); g.cyl(0, 0.2, 0, 2.1, 0.5, 0x37b5e0, 20, 0x4fc3ec); g.cyl(0, 0.6, 0, 0.35, 1.5, 0xe7e1d6, 10); g.cyl(0, 2.0, 0, 1.0, 0.3, 0xe7e1d6, 14, 0x7dd3fc); g.cyl(0, 2.3, 0, 0.2, 0.6, 0xe7e1d6, 8); g.cone(0, 2.6, 0, 0.35, 1.4, 0xe0f2fe, 10); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28; g.cone(Math.cos(a) * 0.95, 2.3, Math.sin(a) * 0.95, 0.12, 0.6, 0xe0f2fe, 6); } break;
    case 'statue': g.box(0, 0, 0, 1.6, 1.6, 1.6, 0xd6d3d1); g.box(0, 1.6, 0, 0.6, 1.4, 0.4, 0x92785a); g.blob(0, 3.0, 0, 0.3, 0.6, 0x92785a); g.box(0.45, 2.4, 0, 0.2, 0.9, 0.2, 0x92785a); break;
    case 'hedge': g.box(0, 0, 0, 3.6, 1.1, 0.8, 0x3f8f33); for (let k = 0; k < 5; k++) g.blob(-1.6 + k * 0.8, 0.8, 0, 0.5, 0.6, 0x4caf3c); break;
  }
  return g.build();
}

export { SVC };
