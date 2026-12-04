// Instanced rendering of buildings (per archetype), trees (per species, seasonal colours),
// decorations, cars and animated wind-turbine rotors.

import * as THREE from 'three';
import { N, CELL, Zone } from '../config';
import { City, Building } from '../city/city';
import { Traffic, PUMP_X, PUMP_ISLAND, localToWorld } from '../city/traffic';
import { Citizens } from '../city/citizens';
import { CityLife, Icon, M_GARBAGE, M_POLICE, M_AMBULANCE, M_FIRE } from '../city/life';
import { Geo, glowMaterial, nightUniform, lightPoolMaterial, updateLightPool, beamGeometry } from './geo';
import { Particles, Birds, Blinkers } from './fx';
import { buildArchetype, rotorGeometry, zoneKey, spinnersOf, wheelGeometry, gondolaGeometry, carouselGeometry } from './archetypes';
import { hash01 } from '../core/rng';
import { SVC } from '../city/defs';
import { cupsGeometry, bumperCarGeometry, chairsGeometry, shipGeometry, dropRingGeometry, kartGeometry, riderBodyGeometry, riderHeadGeometry } from './parkModels';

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
  end() {
    const n = this.n, im = this.mesh.instanceMatrix, ic = this.mesh.instanceColor;
    this.mesh.count = n; this.mesh.visible = n > 0;
    // upload only the used part of the buffers
    im.clearUpdateRanges(); im.addUpdateRange(0, Math.max(1, n) * 16); im.needsUpdate = true;
    if (ic) { ic.clearUpdateRanges(); ic.addUpdateRange(0, Math.max(1, n) * 3); ic.needsUpdate = true; }
    this.glow.clearUpdateRanges(); this.glow.addUpdateRange(0, Math.max(1, n)); this.glow.needsUpdate = true;
  }
}

/** two pools (near: detailed, far: simple) – instances are redistributed as the camera moves */
class LodPool {
  hi: Pool; lo: Pool; far: Pool | null = null;
  constructor(hiGeo: THREE.BufferGeometry, loGeo: THREE.BufferGeometry, mat: THREE.Material, cap: number, group: THREE.Group, shadows = true, farGeo?: THREE.BufferGeometry) {
    this.hi = new Pool(hiGeo, mat, cap, shadows); this.lo = new Pool(loGeo, mat, cap, shadows);
    group.add(this.hi.mesh, this.lo.mesh);
    if (farGeo) { this.far = new Pool(farGeo, mat, cap, false); group.add(this.far.mesh); }
  }
}
/** instance: world position (x, y, z) and bounding radius r for camera culling */
interface Inst { pool: LodPool; m: THREE.Matrix4; col: THREE.Color; glow: number; x: number; y: number; z: number; r: number }
const _UP = new THREE.Vector3(0, 1, 0);
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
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
  private carPools: Pool[] = []; private walkPools: Pool[] = []; private bikePools: Pool[] = [];
  /** gas station hoses, parking garage barrier arms; garages / stations seen in the last rebuild */
  /** headlight beams on the road at night */
  private beams: THREE.InstancedMesh; private beamMat = lightPoolMaterial(0.26);
  private hosePool: Pool; private armPool: Pool; private garages: Building[] = []; private armAng = new Map<number, number>();
  private rotors: Pool; private wheels: Pool; private gondolas: Pool; private carousels: Pool;
  private rotorList: { kind: string; x: number; y: number; z: number; rot: number; yaw: number; bid: number }[] = [];
  private parkPools: Record<string, Pool> = {};
  /** is a park ride currently running (set by the game from the live park simulation) */
  running: (b: Building) => boolean = () => true;
  /** shirt colours of the guests seated on a ride (set by the game) */
  riders: (b: Building) => number[] = () => [];
  private rBody!: Pool; private rHead!: Pool;
  // ---- animation & effects
  fx = new Particles(3000);
  sparks = new Particles(2500, true);
  private rockets: { x: number; y: number; z: number; vy: number; col: number; fuse: number }[] = [];
  blink = new Blinkers(800);
  /** moving lights: blue lights, hazard lights, beacons (rebuilt every frame) */
  dyn = new Blinkers(400);
  /** Stadtleben (ambient people, scenes) */
  life: CityLife | null = null;
  private dogPool!: Pool; private umbPool!: Pool;
  private icons: THREE.Sprite[] = []; private iconMats = new Map<Icon, THREE.SpriteMaterial>();
  birds: Birds;
  pointScale = 600;
  private clock = 0;
  private known = new Map<number, { key: string; x: number; z: number; y: number; w: number; d: number; h: number }>();
  private growing = new Map<number, { key: string; t0: number; dur: number; obj: THREE.Group; body: THREE.Mesh; scaffold: THREE.LineSegments; crane?: THREE.Mesh; x: number; z: number; y: number; w: number; d: number; h: number }>();
  private emitters: { x: number; y: number; z: number; kind: 'smoke' | 'steam' | 'water' | 'smoke2'; rate: number; acc: number }[] = [];
  private firstBuild = true;
  private topCache = new Map<string, { x: number; y: number; z: number; h: number }>();
  private craneGeo = craneGeometry();
  private scafMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true });
  private bVer = -1; private season = -1; private tVer = -1; private pVer = -1;
  hiddenId = -1; // building being moved/selected

  constructor(public c: City, public traffic: Traffic, public citizens: Citizens) {
    // trees: conifer, broadleaf, palm
    const tm = glowMaterial({ roughness: 0.85 }, 0.045);
    for (let sp = 0; sp < 5; sp++) this.trees.push(new LodPool(treeGeometry(sp, true), treeGeometry(sp, false), tm, 8192, this.group, true, treeFarGeometry(sp)));
    // vehicles (7 car models + delivery truck) and pedestrians
    for (let m = 0; m < 13; m++) { const p = new Pool(vehicleGeometry(m), this.mat, m >= 7 ? 16 : 160); this.carPools.push(p); this.group.add(p.mesh); }
    for (let k = 0; k < 3; k++) { const p = new Pool(personGeometry(k - 1), this.mat, 256); this.walkPools.push(p); this.group.add(p.mesh); }
    this.dogPool = new Pool(dogGeometry(), this.mat, 32); this.umbPool = new Pool(umbrellaGeometry(), this.mat, 64, false); this.group.add(this.dogPool.mesh, this.umbPool.mesh);
    for (let k = 0; k < 2; k++) { const p = new Pool(cyclistGeometry(k), this.mat, 96); this.bikePools.push(p); this.group.add(p.mesh); }
    const hg = new Geo(); hg.box(0, -0.045, 0.5, 0.09, 0.09, 1, 0x111827); this.hosePool = new Pool(hg.build(false), this.mat, 32, false);
    const ag = new Geo(); for (let k = 0; k < 6; k++) ag.box(0.25 + k * 0.48, -0.06, 0, 0.48, 0.12, 0.1, k % 2 ? 0xdc2626 : 0xf8fafc); this.armPool = new Pool(ag.build(false), this.mat, 16, false);
    this.group.add(this.hosePool.mesh, this.armPool.mesh);
    this.beams = new THREE.InstancedMesh(beamGeometry(), this.beamMat, 900); this.beams.count = 0; this.beams.frustumCulled = false; this.beams.renderOrder = 3;
    this.beams.onBeforeRender = () => updateLightPool(this.beamMat);
    this.group.add(this.beams);
    this.rotors = new Pool(rotorGeometry(), this.mat, 64);
    this.wheels = new Pool(wheelGeometry(), this.mat, 16); this.gondolas = new Pool(gondolaGeometry(), this.mat, 256); this.carousels = new Pool(carouselGeometry(), this.mat, 32);
    this.group.add(this.rotors.mesh, this.wheels.mesh, this.gondolas.mesh, this.carousels.mesh);
    this.rBody = new Pool(riderBodyGeometry(), this.mat, 1024); this.rHead = new Pool(riderHeadGeometry(), this.mat, 1024);
    this.group.add(this.rBody.mesh, this.rHead.mesh);
    for (const [k, geo, cap] of [['cups', cupsGeometry(), 16], ['bumper', bumperCarGeometry(), 96], ['chairs', chairsGeometry(), 16], ['ship', shipGeometry(), 16], ['drop', dropRingGeometry(), 16], ['karts', kartGeometry(), 96]] as [string, THREE.BufferGeometry, number][]) { const p = new Pool(geo, this.mat, cap); this.parkPools[k] = p; this.group.add(p.mesh); }
    this.birds = new Birds(6, [N * CELL / 2, N * CELL / 2], N * CELL * 0.35);
    this.group.add(this.fx.points, this.sparks.points, this.blink.points, this.dyn.points, this.birds.mesh);
  }

  private pool(key: string): LodPool {
    let p = this.pools.get(key);
    if (!p) { p = new LodPool(buildArchetype(key, true), buildArchetype(key, false), this.mat, 64, this.group); this.pools.set(key, p); }
    return p;
  }

  /** distribute building/tree instances between detailed, simple and (trees) very simple models;
   *  instances outside the (widened) camera view are skipped entirely */
  private assignLod(camera: THREE.Camera) {
    const cam = camera.position;
    this.lodAt.copy(cam); this.lodQ.copy(camera.quaternion); this.lodTimer = 0;
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_pm.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse));
    const margin = 30 + Math.max(0, cam.y) * 0.18;
    const d2 = this.lodDist * this.lodDist, tree2 = (this.lodDist * 0.55) ** 2, far2 = (this.lodDist * 1.7) ** 2;
    let shown = 0;
    for (const [list, pools, lim, flim] of [[this.bInst, [...this.pools.values()], d2, Infinity], [this.tInst, this.trees, tree2, far2]] as [Inst[], LodPool[], number, number][]) {
      for (const p of pools) { p.hi.begin(); p.lo.begin(); p.far?.begin(); }
      for (const it of list) {
        _sph.center.set(it.x, it.y, it.z); _sph.radius = it.r + margin;
        if (!_frustum.intersectsSphere(_sph)) continue;
        const dx = it.x - cam.x, dz = it.z - cam.z, dd = dx * dx + dz * dz;
        const p = dd < lim ? it.pool.hi : dd < flim || !it.pool.far ? it.pool.lo : it.pool.far;
        p.add(this.group, it.m, it.col, it.glow); shown++;
      }
      for (const p of pools) { p.hi.end(); p.lo.end(); p.far?.end(); }
    }
    this.shown = shown;
  }
  private lodQ = new THREE.Quaternion();
  shown = 0;

  update(season: number, terrainVersion: number, time: number, dt: number, camera: THREE.Camera) {
    const cam = camera.position;
    if (this.life) this.camDist = Math.hypot(cam.x - this.life.fx, cam.z - this.life.fz, cam.y);
    const c = this.c;
    let dirty = false;
    if (this.bVer !== c.buildVersion || this.season !== season || this.tVer !== terrainVersion) { this.rebuildBuildings(season); dirty = true; }
    if (c.t.treesDirty || this.season !== season || this.tVer !== terrainVersion || this.cVer !== c.zonesVersion + c.buildVersion * 1e5) { this.cVer = c.zonesVersion + c.buildVersion * 1e5; this.rebuildTrees(season); c.t.treesDirty = false; dirty = true; }
    this.lodTimer += dt;
    if (dirty || (this.lodTimer > 0.2 && (cam.distanceTo(this.lodAt) > 8 || Math.abs(camera.quaternion.dot(this.lodQ)) < 0.9996))) this.assignLod(camera);
    if (this.pVer !== c.propsVersion || this.tVer !== terrainVersion) this.rebuildProps();
    this.season = season; this.tVer = terrainVersion;
    this.updateCars(time);
    this.updateRotors(time);
    this.animate(time, dt, cam);
  }

  private rebuildBuildings(season: number) {
    const c = this.c, t = c.t;
    this.bVer = c.buildVersion;
    this.bInst = [];
    this.rotorList = []; this.emitters = []; this.garages = [];
    this.blink.begin();
    const seen = new Set<number>();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const b of c.buildings) {
      if (!b || b.id === this.hiddenId) continue;
      const key = b.kind === 'svc' ? `s_${b.svc}_${SVC[b.svc].pk ? b.variant % 8 : b.variant % 3}` : zoneKey(b.type, b.level, b.variant);
      const cx = (b.x + b.w / 2) * CELL, cz = (b.z + b.d / 2) * CELL;
      const y = t.cellAvg(b.x, b.z);
      seen.add(b.id);
      const top = this.topOf(key);
      const prev = this.known.get(b.id);
      if (!this.firstBuild && (!prev || prev.key !== key) && this.growing.size < 40 && !(b.kind === 'zone' && b.type === Zone.Farm && b.level === 0) && b.svc !== 'island') this.startGrow(b, key, cx, y, cz, top.h, !prev);
      this.known.set(b.id, { key, x: cx, z: cz, y, w: b.w, d: b.d, h: top.h });
      if (b.svc === 'parking') this.garages.push(b);
      if (this.growing.has(b.id)) continue;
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
      this.bInst.push({ pool: this.pool(key), m: m.clone(), col: col.clone(), glow, x: cx, y: y + top.h / 2, z: cz, r: Math.hypot(b.w, b.d) * CELL * 0.5 + top.h * 0.5 + 4 });
      const a = b.rot * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
      const L = (lx: number, ly: number, lz: number): [number, number, number] => [cx + lx * ca + lz * sa, y + ly, cz - lx * sa + lz * ca];
      for (const sp of spinnersOf(key)) { const [px, py, pz] = L(sp.x, sp.y, sp.z); this.rotorList.push({ kind: sp.kind, x: px, y: py, z: pz, rot: b.seed % 628 / 100, yaw: a, bid: b.id }); }
      // effects: chimney smoke, cooling-tower steam, fountains, aviation lights
      const working = !b.abandoned && b.powered;
      if (working && b.kind === 'zone' && b.type === Zone.Ind && top.h > 6) { const [px, py, pz] = L(top.x, top.y, top.z); this.emitters.push({ x: px, y: py + 0.4, z: pz, kind: b.level >= 2 ? 'smoke2' : 'smoke', rate: 1.2 + b.level * 0.6, acc: hash01(b.seed, 9) }); }
      if (b.kind === 'svc') {
        const sv = b.svc;
        if (sv === 'coal') { for (const [lx, lz] of [[5.5, -5.5], [5.5, 4.5]]) { const [px, py, pz] = L(lx, 12, lz); this.emitters.push({ x: px, y: py, z: pz, kind: 'steam', rate: 3.2, acc: 0 }); } const [px, py, pz] = L(-8.5, 30.5, -6.5); this.emitters.push({ x: px, y: py, z: pz, kind: 'smoke2', rate: 2.2, acc: 0 }); }
        if (sv === 'gas') { for (const [lx, lz, h] of [[6, -6, 26], [2, -7, 22]]) { const [px, py, pz] = L(lx, h + 0.3, lz); this.emitters.push({ x: px, y: py, z: pz, kind: 'smoke', rate: 1.6, acc: 0 }); } }
        if (sv === 'incinerator') { const [px, py, pz] = L(5.8, 28.5, -5.8); this.emitters.push({ x: px, y: py, z: pz, kind: 'smoke', rate: 2, acc: 0 }); }
        if (sv === 'plaza') { const sW = SVC.plaza.w * CELL, sD = SVC.plaza.d * CELL; const [px, py, pz] = L(sW / 4, 2.6, sD / 4); this.emitters.push({ x: px, y: py, z: pz, kind: 'water', rate: 14, acc: 0 }); }
        if (sv === 'wind') { const [px, py, pz] = L(0, 31.1, 0.2); this.blink.add(px, py, pz, 0xff2a2a, 2.4, 0); }
        if (sv === 'pool') { const [px, py, pz] = L(7, 7.2, -6); this.emitters.push({ x: px, y: py - 6.5, z: pz + 3, kind: 'water', rate: 4, acc: 0 }); }
      }
      if (top.h > 34) { const [px, py, pz] = L(top.x, top.y, top.z); this.blink.add(px, py + 0.6, pz, 0xff2a2a, 2.6, 0); }
      if (b.kind === 'zone' && b.type === Zone.Leisure && b.level === 3 && working) { const [px, py, pz] = L(0, top.h + 1, 0); this.blink.add(px, py, pz, [0xff4fd8, 0x4fd8ff, 0xffd84f][b.variant % 3], 3.2, 1); }
    }
    // demolished buildings → dust cloud
    if (!this.firstBuild) for (const [id, k] of this.known) if (!seen.has(id)) { this.known.delete(id); this.dust(k.x, k.y, k.z, k.w * CELL, k.d * CELL, Math.min(1.6, 0.5 + k.h / 25)); this.stopGrow(id); }
    for (const id of [...this.known.keys()]) if (!seen.has(id)) this.known.delete(id);
    this.firstBuild = false;
    this.blink.end();
  }

  /** highest point of an archetype (chimney tip / roof) in local coordinates */
  private topOf(key: string) {
    let r = this.topCache.get(key);
    if (!r) {
      const pa = this.pool(key).hi.geo.getAttribute('position') as THREE.BufferAttribute;
      let bi = 0; for (let i = 1; i < pa.count; i++) if (pa.getY(i) > pa.getY(bi)) bi = i;
      r = { x: pa.getX(bi), y: pa.getY(bi), z: pa.getZ(bi), h: pa.getY(bi) };
      this.topCache.set(key, r);
    }
    return r;
  }

  private startGrow(b: Building, key: string, cx: number, y: number, cz: number, h: number, fresh: boolean) {
    this.stopGrow(b.id);
    const obj = new THREE.Group(); obj.position.set(cx, y, cz); obj.rotation.y = b.rot * Math.PI / 2;
    const body = new THREE.Mesh(this.pool(key).hi.geo, this.mat); body.castShadow = true; body.receiveShadow = true; body.scale.y = 0.001;
    const W = b.w * CELL - 0.8, D = b.d * CELL - 0.8;
    const scaffold = new THREE.LineSegments(scaffoldGeometry(W, Math.max(3, h), D), this.scafMat.clone()); scaffold.scale.y = 0.001;
    obj.add(body, scaffold);
    let crane: THREE.Mesh | undefined;
    if (h > 14) { crane = new THREE.Mesh(this.craneGeo, this.mat); crane.position.set(W / 2 + 1.2, 0, -D / 2 + 1); crane.scale.setScalar(Math.max(0.8, (h + 8) / 30)); obj.add(crane); }
    this.group.add(obj);
    const dur = (fresh ? 2.4 : 1.6) + Math.min(3, h * 0.04);
    this.growing.set(b.id, { key, t0: this.clock, dur, obj, body, scaffold, crane, x: cx, z: cz, y, w: b.w, d: b.d, h });
    if (fresh) this.dust(cx, y, cz, b.w * CELL, b.d * CELL, 0.5);
  }
  private stopGrow(id: number) {
    const g = this.growing.get(id); if (!g) return;
    this.group.remove(g.obj); g.scaffold.geometry.dispose(); (g.scaffold.material as THREE.Material).dispose();
    this.growing.delete(id);
  }
  /** launch a small fireworks show around (x, z) – milestones, menu nights */
  fireworks(x: number, z: number, count = 6) {
    const cols = [0xff4d6d, 0x4dd2ff, 0xffd24d, 0x7cff6b, 0xc77dff, 0xff9f43];
    const g = this.c.t.heightAt(x, z);
    for (let k = 0; k < count; k++) this.rockets.push({ x: x + (Math.random() - 0.5) * 90, y: g + 2, z: z + (Math.random() - 0.5) * 90, vy: 48 + Math.random() * 18, col: cols[(Math.random() * cols.length) | 0], fuse: 1.3 + Math.random() * 0.9 + k * 0.35 });
  }
  /** dust cloud (construction start, demolition) */
  dust(x: number, y: number, z: number, w: number, d: number, k = 1) {
    const n = Math.round(14 + 26 * k);
    for (let i = 0; i < n; i++) {
      const px = x + (Math.random() - 0.5) * w, pz = z + (Math.random() - 0.5) * d;
      const sh = 0.55 + Math.random() * 0.25;
      this.fx.emit(px, y + Math.random() * 2 * k, pz, (px - x) * 0.4, 1 + Math.random() * 2.5 * k, (pz - z) * 0.4, 1.6 + Math.random() * 1.6 * k, 2.5 * k + 1, 7 * k + 4, _col.setRGB(sh * 0.95, sh * 0.88, sh * 0.76), 0.75, 0.4, 0.9);
    }
  }

  private animate(time: number, dt: number, cam: THREE.Vector3) {
    this.clock += dt;
    const night = nightUniform.value;
    // construction: building rises out of a scaffold, crane turns, sparks fly
    let done = false;
    for (const [id, g] of this.growing) {
      const t = Math.min(1, (this.clock - g.t0) / g.dur);
      const e = t < 1 ? 1 - Math.pow(1 - t, 3) : 1;
      g.body.scale.y = Math.max(0.001, e * (1 + Math.sin(t * Math.PI) * 0.04));
      g.scaffold.scale.y = Math.max(0.001, Math.min(1, t * 1.8));
      (g.scaffold.material as THREE.LineBasicMaterial).opacity = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) * 4);
      if (g.crane) { g.crane.rotation.y = Math.sin(this.clock * 0.6 + id) * 1.2; g.crane.visible = t < 0.95; }
      if (Math.random() < dt * 6 && t < 0.9) { const hy = g.y + g.h * e; this.fx.emit(g.x + (Math.random() - 0.5) * g.w * CELL * 0.7, hy, g.z + (Math.random() - 0.5) * g.d * CELL * 0.7, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.5, 0.5, 0.2, 0xffc94d, 1, 9, 0.2); }
      if (t >= 1) { this.stopGrow(id); done = true; }
    }
    if (done) this.bVer = -1; // re-instance finished buildings
    // emitters near the camera
    const lim2 = 700 * 700;
    for (const em of this.emitters) {
      const dx = em.x - cam.x, dz = em.z - cam.z; if (dx * dx + dz * dz > lim2) continue;
      em.acc += dt * em.rate;
      while (em.acc >= 1) {
        em.acc -= 1;
        const j = () => (Math.random() - 0.5);
        if (em.kind === 'smoke') { const s = 0.48 + Math.random() * 0.15; this.fx.emit(em.x + j() * 0.6, em.y, em.z + j() * 0.6, j() * 0.8, 2.2 + Math.random(), j() * 0.8, 5 + Math.random() * 3, 1.8, 9, _col.setRGB(s, s, s * 1.02), 0.55, -0.15, 0.25); }
        else if (em.kind === 'smoke2') { const s = 0.3 + Math.random() * 0.12; this.fx.emit(em.x + j(), em.y, em.z + j(), j(), 3 + Math.random(), j(), 6 + Math.random() * 3, 2.5, 13, _col.setRGB(s, s * 0.98, s * 0.95), 0.65, -0.1, 0.22); }
        else if (em.kind === 'steam') { const s = 0.92 + Math.random() * 0.08; this.fx.emit(em.x + j() * 4, em.y, em.z + j() * 4, j(), 3.5 + Math.random() * 1.5, j(), 4 + Math.random() * 3, 5, 16, _col.setRGB(s, s, s), 0.5, -0.2, 0.3); }
        else { const a = Math.random() * 6.28, r = Math.random() * 0.6; this.fx.emit(em.x, em.y, em.z, Math.cos(a) * r, 4.5 + Math.random() * 1.5, Math.sin(a) * r, 1.1, 0.35, 0.5, _col.setRGB(0.75, 0.9, 1), 0.85, 9.8, 0.05); }
      }
    }
    // fireworks: rockets with glowing trail, then a coloured burst
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.fuse -= dt; r.y += r.vy * dt; r.vy *= 1 - dt * 0.4;
      this.sparks.emit(r.x, r.y, r.z, (Math.random() - 0.5) * 0.6, -1, (Math.random() - 0.5) * 0.6, 0.45, 1.4, 0.3, 0xffd9a0, 0.8, 0, 0.5);
      if (r.fuse <= 0) {
        this.rockets.splice(i, 1);
        const n = 70, ring = Math.random() < 0.35;
        for (let k = 0; k < n; k++) {
          const a = Math.random() * 6.283, b = ring ? (Math.random() - 0.5) * 0.25 : Math.acos(2 * Math.random() - 1) - Math.PI / 2, sp = ring ? 16 : 9 + Math.random() * 8;
          const col = k % 7 === 0 ? 0xffffff : r.col;
          this.sparks.emit(r.x, r.y, r.z, Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp + 2, Math.sin(a) * Math.cos(b) * sp, 1.6 + Math.random() * 0.9, 3.2, 1.2, col, 1, 4.5, 1.1);
        }
      }
    }
    this.sparks.update(Math.min(dt, 0.1), 0.6, 0.6); this.sparks.mat.uniforms.uScale.value = this.pointScale;
    this.fx.update(Math.min(dt, 0.1), 1.6, 0.6);
    this.fx.mat.uniforms.uScale.value = this.pointScale; this.blink.mat.uniforms.uScale.value = this.pointScale;
    this.blink.update(time, night);
    this.birds.update(time, 1 - night, (x, z) => this.c.t.heightAt(x, z));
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
        this.tInst.push({ pool: this.trees[sp], m: m.clone(), col: col.clone(), glow: 0, x: wx, y: m.elements[13] + 3, z: wz, r: 6 });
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
      this.tInst.push({ pool: this.trees[sp], m: m.clone(), col: col.clone(), glow: 0, x: wx, y: m.elements[13] + 3, z: wz, r: 6 });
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
    const night = nightUniform.value > 0.2; let nb = 0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const car of this.traffic.cars) {
      q.setFromAxisAngle(up, car.yaw);
      s.setScalar(Math.max(0.001, car.scale));
      m.compose(v.set(car.x, car.y, car.z), q, s);
      col.set(car.color);
      this.carPools[Math.min(12, car.model)].add(this.group, m, col, car.park > 0 ? 0 : 1);
      if (night && nb < 900 && car.scale > 0.9 && !car.hold && car.park === 0) this.beams.setMatrixAt(nb++, m);
    }
    this.beams.count = nb; if (nb) this.beams.instanceMatrix.needsUpdate = true;
    // pedestrians (3-pose walk cycle) and cyclists (2 pedal poses)
    for (const p of this.walkPools) p.begin();
    for (const p of this.bikePools) p.begin();
    s.setScalar(1);
    for (const w of this.citizens.walkers) {
      const ci = this.citizens.list.get(w.cid);
      col.set(ci ? ci.shirt : 0xffffff);
      if (w.bike) {
        const ph = time * 2.2 * w.speed + w.cid;
        q.setFromAxisAngle(up, w.yaw);
        m.compose(v.set(w.x, w.y, w.z), q, s);
        this.bikePools[Math.sin(ph) > 0 ? 1 : 0].add(this.group, m, col, 0);
        continue;
      }
      const ph = time * 3.4 * w.speed + w.cid, sp = Math.sin(ph);
      q.setFromAxisAngle(up, w.yaw + sp * 0.04);
      m.compose(v.set(w.x, w.y + Math.abs(Math.cos(ph)) * 0.06, w.z), q, s);
      this.walkPools[sp > 0.4 ? 2 : sp < -0.4 ? 0 : 1].add(this.group, m, col, 0);
    }
    this.updateLife(time, m, q, s, v, up, col);
    // after the Stadtleben: standing scene vehicles and cars parked in garages go into the same pools
    for (const p of this.carPools) p.end();
    for (const p of this.walkPools) p.end();
    for (const p of this.bikePools) p.end();
  }

  /** gas stations (hose, running pump display) and parking garages (parked cars on the decks, barrier arm) */
  private updateMobility(time: number, m: THREE.Matrix4, q: THREE.Quaternion, s: THREE.Vector3, v: THREE.Vector3, up: THREE.Vector3, col: THREE.Color) {
    const t = this.c.t, hp = this.hosePool, ap = this.armPool, zA = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3(), q2 = new THREE.Quaternion();
    hp.begin(); ap.begin();
    const seg = (a: number[], b: number[]) => {
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = dir.length(); if (len < 0.01) return;
      q.setFromUnitVectors(zA, dir.multiplyScalar(1 / len)); s.set(1, 1, len); m.compose(v.set(a[0], a[1], a[2]), q, s); hp.add(this.group, m, col.set(0x111827), 0);
    };
    for (const car of this.traffic.cars) {
      const f = car.fuel; if (!f || f.done || car.into === undefined || car.into < 1) continue;
      const st = this.c.buildings[f.b]; if (!st) continue;
      const y = t.cellAvg(st.x, st.z), lx = PUMP_X[f.slot], ix = PUMP_ISLAND[f.slot], side = Math.sign(ix - lx);
      const [px, pz] = localToWorld(st, ix - side * 0.36, -0.9), [cx, cz] = localToWorld(st, lx + side * 1.02, -0.9), [mx, mz] = localToWorld(st, (ix + lx) / 2, -0.9);
      const P = [px, y + 0.78, pz], C = [cx, y + 0.82, cz], Mid = [mx, y + 0.45 + Math.sin(time * 3 + f.slot) * 0.03, mz];
      seg(P, Mid); seg(Mid, C);
      const [dx, dz] = localToWorld(st, ix - side * 0.33, -0.9);
      this.dyn.add(dx, y + 1.38, dz, 0x4ade80, 1.3, Math.sin(time * 9 + f.slot) > -0.2 ? 4 : 2);
    }
    s.set(1, 1, 1);
    const scale = this.citizens.scale, CC = [0xe9ecef, 0x1f2937, 0xb91c1c, 0x1d4ed8, 0x9ca3af, 0x065f46, 0xf59e0b, 0x374151, 0xf8fafc, 0x0ea5e9];
    for (const g of this.garages) {
      if (!this.c.buildings[g.id]) continue;
      const y = t.cellAvg(g.x, g.z), a = g.rot * Math.PI / 2, used = Math.min(60, (g.uses || 0) * scale), n = Math.round(used / 60 * 40);
      for (let k = 0; k < n; k++) {
        const deck = (k / 10) | 0, j = k % 10, row = j % 2, col5 = (j >> 1);
        const lx = -6.6 + col5 * 2.4, lz = row ? 4.6 : -4.6, [wx, wz] = localToWorld(g, lx, lz);
        q.setFromAxisAngle(up, a + (row ? 0 : Math.PI));
        m.compose(v.set(wx, y + 0.06 + deck * 3 + 0.01, wz), q, s);
        const h = hash01(g.seed + k, 5);
        this.carPools[Math.floor(h * 6)].add(this.group, m, col.set(CC[Math.floor(hash01(g.seed + k, 7) * CC.length)]), 0);
      }
      // barrier lifts while a car drives in or out
      const [gx, gz] = this.traffic.gateOf(g);
      let busy = false;
      for (const car of this.traffic.cars) {
        if ((car.into !== undefined && car.to && Math.abs(car.to[0] - gx) + Math.abs(car.to[1] - gz) < 0.5 && car.into > 0.15) || (car.out !== undefined && car.out < 0.9 && car.from && Math.abs(car.from[0] - gx) + Math.abs(car.from[1] - gz) < 0.5)) { busy = true; break; }
      }
      const cur = this.armAng.get(g.id) ?? 0, tgt = busy ? 1.35 : 0, nv = cur + (tgt - cur) * 0.12;
      this.armAng.set(g.id, nv);
      const [bx, bz] = localToWorld(g, 4.45, 7.95);
      q.setFromAxisAngle(up, a); q2.setFromAxisAngle(zA, nv); q.multiply(q2);
      m.compose(v.set(bx, y + 1.0, bz), q, s); ap.add(this.group, m, col.set(0xffffff), 0);
      const [lx2, lz2] = localToWorld(g, 7.7, 7.9);
      this.dyn.add(lx2, y + 2.2, lz2, used >= 59 ? 0xff2a2a : 0x22c55e, 1.6, 2);
    }
    hp.end(); ap.end();
  }

  /** Stadtleben: ambient people, dogs, umbrellas, scene vehicles, blue lights, icons, smoke */
  private updateLife(time: number, m: THREE.Matrix4, q: THREE.Quaternion, s: THREE.Vector3, v: THREE.Vector3, up: THREE.Vector3, col: THREE.Color) {
    const L = this.life, dyn = this.dyn;
    dyn.begin(); this.dogPool.begin(); this.umbPool.begin();
    let ic = 0;
    if (L) {
      const rain = this.c.wx.w.rain > 0.25;
      const umb = new THREE.Color(), U = [0x1f2937, 0xdc2626, 0x2563eb, 0x16a34a, 0xfacc15, 0x7c3aed];
      for (const p of L.peds) {
        const sc = Math.max(0.001, p.scale) * (p.kind === 2 ? 0.72 : 1);
        col.set(p.shirt);
        const moving = p.state === 0;
        const ph = time * (p.kind === 1 ? 7 : 3.4) * p.speed + p.ph, sp = moving ? Math.sin(ph) : 0;
        q.setFromAxisAngle(up, p.yaw + (moving ? sp * 0.04 : Math.sin(time * 1.3 + p.ph) * 0.08));
        s.setScalar(sc);
        m.compose(v.set(p.x, p.y + (moving ? Math.abs(Math.cos(ph)) * (p.kind === 1 ? 0.14 : 0.06) : 0), p.z), q, s);
        this.walkPools[sp > 0.4 ? 2 : sp < -0.4 ? 0 : 1].add(this.group, m, col, 0);
        if (rain && p.kind !== 1 && p.kind !== 2) { m.compose(v.set(p.x, p.y, p.z), q, s); this.umbPool.add(this.group, m, umb.set(U[p.id % U.length]), 0); }
        if (p.dog) { const d = p.dog; q.setFromAxisAngle(up, d.yaw); s.setScalar(Math.max(0.001, p.scale)); m.compose(v.set(d.x, d.y + (p.state === 0 ? Math.abs(Math.sin(ph * 1.4)) * 0.05 : 0), d.z), q, s); this.dogPool.add(this.group, m, col.set(d.col), 0); }
        if (p.state === 2 && p.bubble && p.scale > 0.9) this.icon(ic++, p.x, p.y + 2.3, p.z, 'chat');
      }
      s.setScalar(1);
      for (const st of L.standers()) {
        const bob = st.bob === 1 ? Math.abs(Math.sin(time * 4 + st.x)) * 0.05 : st.bob === 2 ? Math.abs(Math.sin(time * 6 + st.x * 3)) * 0.25 : 0;
        q.setFromAxisAngle(up, st.yaw + (st.bob ? Math.sin(time * 2 + st.z) * 0.15 : 0)); s.setScalar(st.scale);
        m.compose(v.set(st.x, st.y + bob, st.z), q, s);
        const pose = st.bob === 2 ? (Math.sin(time * 5 + st.x) > 0 ? 2 : 0) : 1;
        this.walkPools[pose].add(this.group, m, col.set(st.shirt), 0);
        if (rain && st.scale >= 1) this.umbPool.add(this.group, m, col.set(0x1f2937), 0);
      }
      s.setScalar(1);
      for (const sv of L.statics()) {
        q.setFromAxisAngle(up, sv.yaw); m.compose(v.set(sv.x, sv.y, sv.z), q, s);
        this.carPools[sv.model].add(this.group, m, col.set(sv.color), 1);
        this.vehLights(sv.model, sv.x, sv.y, sv.z, sv.yaw, sv.lights === 'hazard' ? 'hazard' : 'blue', time);
      }
      this.updateMobility(time, m, q, s, v, up, col);
      for (const car of this.traffic.cars) if (car.model >= 8 && car.model !== 12 && car.scale > 0.5) this.vehLights(car.model, car.x, car.y, car.z, car.yaw, car.model === M_GARBAGE ? 'orange' : 'blue', time);
      for (const sc2 of L.scenes) {
        for (const i of sc2.icons) this.icon(ic++, i.x, i.y + Math.sin(time * 2 + i.x) * 0.25, i.z, i.icon);
        if (sc2.smoke && Math.random() < 0.6) { const j = () => (Math.random() - 0.5) * 3; const g = 0.22 + Math.random() * 0.12; this.fx.emit(sc2.smoke.x + j(), sc2.smoke.y, sc2.smoke.z + j(), j() * 0.3, 3 + Math.random() * 2, j() * 0.3, 6 + Math.random() * 3, 3, 14, _col.setRGB(g, g, g), 0.7, -0.1, 0.25); if (Math.random() < 0.3) this.sparks.emit(sc2.smoke.x + j() * 0.5, sc2.smoke.y - 2, sc2.smoke.z + j() * 0.5, j() * 0.3, 2 + Math.random() * 2, j() * 0.3, 0.6, 1.2, 0.4, 0xff7a1a, 1, 1, 0.6); }
        if (sc2.type === 'snowball' && Math.random() < 0.08 && sc2.people.length > 1) { const a = sc2.people[(Math.random() * sc2.people.length) | 0], b = sc2.people[(Math.random() * sc2.people.length) | 0]; if (a !== b) this.sparks.emit(a.x, a.y + 1.4, a.z, (b.x - a.x) * 0.9, 3.5, (b.z - a.z) * 0.9, 0.35, 1.3, 1.1, 0xffffff, 1, 9.8, 0.05); }
      }
    }
    for (let k = ic; k < this.icons.length; k++) this.icons[k].visible = false;
    dyn.end(); this.dogPool.end(); this.umbPool.end();
    dyn.mat.uniforms.uScale.value = this.pointScale; dyn.update(time, nightUniform.value);
  }
  private vehLights(model: number, x: number, y: number, z: number, yaw: number, kind: 'blue' | 'hazard' | 'orange', time: number) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
    if (kind === 'hazard') { for (const [a, b] of [[2.1, 0.8], [2.1, -0.8], [-2.1, 0.8], [-2.1, -0.8]]) this.dyn.add(x + fx * a + rx * b, y + 0.75, z + fz * a + rz * b, 0xffa31a, 1.6, 3); return; }
    if (kind === 'orange') { this.dyn.add(x + fx * 2.3, y + 3.0, z + fz * 2.3, 0xff9500, 2.2, 3); return; }
    const top = model === M_POLICE ? 1.75 : model === M_AMBULANCE ? 2.55 : 2.6, fwd = model === M_FIRE ? 2.6 : model === M_AMBULANCE ? 1.6 : -0.2;
    const on = Math.sin(time * 14) > 0;
    this.dyn.add(x + fx * fwd + rx * 0.45, y + top, z + fz * fwd + rz * 0.45, on ? 0x2a6bff : 0x0a1a66, on ? 2.6 : 1.2, 4);
    this.dyn.add(x + fx * fwd - rx * 0.45, y + top, z + fz * fwd - rz * 0.45, on ? 0x0a1a66 : 0x2a6bff, on ? 1.2 : 2.6, 4);
    void M_POLICE;
  }
  private icon(k: number, x: number, y: number, z: number, kind: Icon) {
    let sp = this.icons[k];
    if (!sp) { sp = new THREE.Sprite(this.iconMat(kind)); sp.renderOrder = 8; this.icons.push(sp); this.group.add(sp); }
    sp.material = this.iconMat(kind);
    sp.visible = true; sp.position.set(x, y, z);
    const sc = Math.max(1.6, Math.min(9, this.camDist * 0.012));
    sp.scale.set(sc, sc, 1);
  }
  camDist = 200;
  private iconMat(kind: Icon): THREE.SpriteMaterial {
    let mt = this.iconMats.get(kind);
    if (mt) return mt;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const bg = { chat: '#ffffff', music: '#a855f7', heart: '#f43f5e', alert: '#f59e0b', ice: '#f9a8d4', snow: '#7dd3fc' }[kind];
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(33, 30, 25, 0, Math.PI * 2); g.fill();
    g.fillStyle = bg; g.beginPath(); g.arc(32, 28, 24, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(22, 46); g.lineTo(18, 60); g.lineTo(34, 50); g.fill();
    g.fillStyle = kind === 'chat' ? '#334155' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 30px sans-serif';
    g.fillText({ chat: '…', music: '♪', heart: '♥', alert: '!', ice: '🍦', snow: '❄' }[kind], 32, kind === 'chat' ? 22 : 29);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    mt = new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false, transparent: true, fog: false, toneMapped: false });
    this.iconMats.set(kind, mt); return mt;
  }

  private updateRotors(time: number) {
    const p = this.rotors; p.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), ax = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
    const white = new THREE.Color(1, 1, 1);
    this.wheels.begin(); this.gondolas.begin(); this.carousels.begin(); this.rBody.begin(); this.rHead.begin();
    for (const pp of Object.values(this.parkPools)) pp.begin();
    const PC = [0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xa855f7, 0xf97316];
    const half = new THREE.Vector3(0.5, 0.5, 0.5), gs = new THREE.Vector3(0.75, 0.75, 0.75), gq = new THREE.Quaternion(), gc = new THREE.Color();
    const GC = [0xe63946, 0xffd166, 0x06d6a0, 0x118ab2, 0xf97316, 0xa855f7];
    for (const r of this.rotorList) {
      if (r.kind === 'rotor') { q.setFromAxisAngle(ax, r.rot + time * 1.3); qy.setFromAxisAngle(up, r.yaw); qy.multiply(q); m.compose(v.set(r.x, r.y, r.z), qy, s); p.add(this.group, m, white, 0); }
      else if (r.kind === 'wheel') {
        const ang = r.rot + time * 0.12;
        q.setFromAxisAngle(ax, ang); qy.setFromAxisAngle(up, r.yaw); qy.multiply(q); m.compose(v.set(r.x, r.y, r.z), qy, half); this.wheels.add(this.group, m, white, 1);
        gq.setFromAxisAngle(up, r.yaw);
        const ca = Math.cos(r.yaw), sa = Math.sin(r.yaw);
        for (let k = 0; k < 12; k++) {
          const a = ang + k / 12 * Math.PI * 2, lx = Math.cos(a) * 4.2, ly = Math.sin(a) * 4.2;
          m.compose(v.set(r.x + lx * ca, r.y + ly, r.z - lx * sa), gq, gs); this.gondolas.add(this.group, m, gc.set(GC[k % 6]), 1);
        }
        const b = this.c.buildings[r.bid], rid = b?.pk ? this.riders(b) : [];
        for (let k = 0; k < rid.length && k < 24; k++) {
          const a = ang + (k >> 1) / 12 * Math.PI * 2, lx = Math.cos(a) * 4.2, ly = Math.sin(a) * 4.2, off = (k % 2 ? 0.22 : -0.22) * 0.75;
          this.seat(v.set(r.x + (lx + off) * ca, r.y + ly - 1.05 * 0.75, r.z - (lx + off) * sa), gq, rid[k], 0.75);
        }
      } else if (r.kind === 'carousel') {
        const b = this.c.buildings[r.bid]; const on = !b || !b.svc || !SVC[b.svc].pk || this.running(b); r.rot += on ? 0.9 / 60 : 0; q.setFromAxisAngle(up, r.rot + (on ? time * 0.9 : 0)); m.compose(v.set(r.x, r.y, r.z), q, s); this.carousels.add(this.group, m, white, 1);
        const rid = b?.pk ? this.riders(b) : [];
        for (let k = 0; k < rid.length && k < 8; k++) { const a = k / 8 * Math.PI * 2; this.seatAt(m, q, Math.cos(a) * 2.5, 0.6 + (k % 2) * 0.35 + 0.42, Math.sin(a) * 2.5, rid[k]); }
      }
      else this.parkSpin(r, time, PC);
    }
    p.end(); this.wheels.end(); this.gondolas.end(); this.carousels.end(); this.rBody.end(); this.rHead.end();
    for (const pp of Object.values(this.parkPools)) pp.end();
  }
  /** animated park rides: spinning cups, swinging ship, drop tower, chair swing, bumper cars, go-karts */
  private parkSpin(r: { kind: string; x: number; y: number; z: number; rot: number; yaw: number; bid: number }, time: number, PC: number[]) {
    const b = this.c.buildings[r.bid]; if (!b) return;
    const on = this.running(b) && !(b.pk?.down);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(1, 1, 1);
    const st = (this.rideClock.get(r.bid) || 0) + (on ? 1 / 60 : 0); this.rideClock.set(r.bid, st);
    const ca = Math.cos(r.yaw), sa = Math.sin(r.yaw);
    const L = (lx: number, lz: number) => v.set(r.x + lx * ca + lz * sa, r.y, r.z - lx * sa + lz * ca);
    const pool = this.parkPools[r.kind], rid = this.riders(b);
    if (r.kind === 'cups') {
      q.setFromAxisAngle(up, st * 1.4); m.compose(v.set(r.x, r.y, r.z), q, s); pool.add(this.group, m, col, 1);
      for (let k = 0; k < rid.length && k < 18; k++) { const c = k % 6, a = c / 6 * Math.PI * 2, o = (Math.floor(k / 6) - 1) * 0.42; this.seatAt(m, q, Math.cos(a) * 3.4 - Math.sin(a) * o, 0.75, Math.sin(a) * 3.4 + Math.cos(a) * o, rid[k]); }
    }
    else if (r.kind === 'chairs') {
      q.setFromAxisAngle(up, st * 1.6); const lift = on ? 0 : -3.2, sy = on ? 1 : 0.55; m.compose(v.set(r.x, r.y + lift, r.z), q, s.set(1, sy, 1)); pool.add(this.group, m, col, 1);
      const mq = new THREE.Matrix4().compose(v.set(r.x, r.y + lift, r.z), q, s.set(1, 1, 1));
      for (let k = 0; k < rid.length && k < 16; k++) { const a = k / 16 * Math.PI * 2; this.seatAt(mq, q, Math.cos(a) * 6.2, -5.2 * sy - 0.05, Math.sin(a) * 6.2, rid[k], Math.PI / 2 - a); }
    }
    else if (r.kind === 'ship') {
      const ang = on ? Math.sin(st * 1.3) * Math.min(1.25, 0.3 + st * 0.05) : 0; q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), ang); qy.setFromAxisAngle(up, r.yaw); qy.multiply(q); m.compose(v.set(r.x, r.y, r.z), qy, s); pool.add(this.group, m, col, 1);
      for (let k = 0; k < rid.length && k < 21; k++) { const c = k % 7, row = Math.floor(k / 7) - 1; this.seatAt(m, qy, -4.5 + c * 1.5, -9.25 + Math.pow(Math.abs(-4.5 + c * 1.5) / 6, 2) * 2.2, row * 1.1, rid[k], Math.PI / 2 * (row >= 0 ? 1 : -1)); }
    }
    else if (r.kind === 'drop') {
      const ph = (st % 10) / 10; const h = !on ? 1.5 : ph < 0.55 ? 1.5 + 40 * (ph / 0.55) : ph < 0.65 ? 41.5 : ph < 0.75 ? 41.5 - 40 * ((ph - 0.65) / 0.1) ** 2 : 1.5; m.compose(v.set(r.x, r.y + h, r.z), q.identity(), s); pool.add(this.group, m, col, 1);
      for (let k = 0; k < rid.length && k < 12; k++) { const a = k / 12 * Math.PI * 2; this.seatAt(m, q, Math.cos(a) * 3.95, -0.55, Math.sin(a) * 3.95, rid[k], Math.PI / 2 - a); }
    }
    else if (r.kind === 'bumper') {
      for (let k = 0; k < 6; k++) {
        const t = st * 0.7 + k * 1.7, lx = Math.sin(t * 1.3 + k) * 8.5, lz = Math.sin(t * 0.9 + k * 2.1) * 4.2;
        const dx = Math.cos(t * 1.3 + k) * 1.3 * 8.5, dz = Math.cos(t * 0.9 + k * 2.1) * 0.9 * 4.2;
        q.setFromAxisAngle(up, Math.atan2(dx, dz) + r.yaw); m.compose(L(lx, lz), q, s); pool.add(this.group, m, col.set(PC[k % 6]), 1);
        if (k < rid.length) this.seatAt(m, q, 0, 0.42, -0.5, rid[k]);
      }
    } else if (r.kind === 'karts') {
      const bs = SVC[b.svc], rx = (bs.w * CELL) / 2 - 3, rz = (bs.d * CELL) / 2 - 3;
      for (let k = 0; k < 5; k++) {
        const a = st * (0.45 + k * 0.03) + k * 1.25;
        const lx = Math.cos(a) * rx * (0.95 - (k % 2) * 0.12), lz = Math.sin(a) * rz * (0.95 - (k % 2) * 0.12);
        q.setFromAxisAngle(up, Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz) + r.yaw); m.compose(L(lx, lz), q, s); pool.add(this.group, m, col.set(PC[k % 6]), 1);
        if (k < rid.length) this.seatAt(m, q, 0, 0.42, -0.25, rid[k]);
      }
    }
  }
  private rideClock = new Map<number, number>();
  private _sm = new THREE.Matrix4(); private _sv = new THREE.Vector3(); private _sq = new THREE.Quaternion(); private _sq2 = new THREE.Quaternion(); private _sc = new THREE.Color(); private _one = new THREE.Vector3(1, 1, 1);
  /** passenger on a seat given in the local space of a moving ride part (m = part matrix without scale, q = its rotation) */
  private seatAt(m: THREE.Matrix4, q: THREE.Quaternion, lx: number, ly: number, lz: number, shirt: number, face = 0) {
    this._sv.set(lx, ly, lz).applyMatrix4(m);
    this._sq.copy(q); if (face) this._sq.multiply(this._sq2.setFromAxisAngle(_UP, face));
    this.seat(this._sv, this._sq, shirt, 1);
  }
  private seat(p: THREE.Vector3, q: THREE.Quaternion, shirt: number, sc: number) {
    this._sm.compose(p, q, this._one.setScalar(sc));
    this.rBody.add(this.group, this._sm, this._sc.set(shirt), 0); this.rHead.add(this.group, this._sm, this._sc.set(0xffffff), 0);
    this._one.setScalar(1);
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
    case 8: // police: white with blue stripe and light bar
      g.box(0, 0.3, 0, 1.85, 0.7, 4.6, W); cabin(2.4, 1.85, 1.0, 0.62, -0.2); g.box(0, 0.62, 0, 1.88, 0.18, 4.4, 0x1d4ed8); g.box(0, 1.65, -0.2, 1.2, 0.16, 0.4, 0x1e3a8a, { glow: 0.6 }); wheels(4.6, 1.85); lights(4.6, 1.85, 0.65); break;
    case 9: // ambulance: high white van, red stripe, blue lights
      g.box(0, 0.35, 0, 2.1, 2.2, 5.6, W); g.box(0, 1.35, 2.5, 2.05, 0.75, 0.6, GL); g.box(0, 1.1, -0.3, 2.13, 0.3, 4.6, 0xdc2626); g.box(0, 1.6, -0.6, 0.3, 0.7, 0.05, 0xdc2626); g.box(0, 2.55, 1.6, 1.4, 0.16, 0.35, 0x1e3a8a, { glow: 0.6 }); wheels(5.6, 2.1, 0.38); lights(5.6, 2.1, 0.8); break;
    case 10: // fire truck: red, ladder on top
      g.box(0, 0.5, 2.4, 2.3, 2.2, 2.0, 0xdc2626); g.box(0, 1.6, 3.25, 2.25, 0.8, 0.3, GL); g.box(0, 0.5, -1.0, 2.4, 2.1, 5.2, 0xdc2626); g.box(0, 1.2, -1.0, 2.42, 0.18, 5.2, 0xf1f5f9);
      g.box(0, 2.6, -0.8, 0.9, 0.18, 6.6, 0xd1d5db); for (let k = 0; k < 9; k++) g.box(0, 2.78, -3.8 + k * 0.75, 0.9, 0.06, 0.08, 0x9ca3af); g.box(0, 2.7, 2.6, 1.5, 0.16, 0.35, 0x1e3a8a, { glow: 0.6 });
      for (const z of [2.6, -0.6, -2.6]) for (const x of [-1.05, 1.05]) g.box(x, 0, z, 0.35, 0.9, 0.9, T); break;
    case 11: // garbage truck: orange
      g.box(0, 0.5, 2.4, 2.2, 2.0, 1.8, 0xf97316); g.box(0, 1.5, 2.6, 2.24, 0.8, 1.4, GL); g.box(0, 0.5, -0.9, 2.3, 2.6, 4.6, 0xfb923c); g.box(0, 0.4, -3.35, 2.2, 2.3, 0.4, 0x475569); g.box(0, 3.1, 2.2, 0.5, 0.2, 0.4, 0xff9500, { glow: 0.8 });
      for (const z of [2.4, -0.4, -2.4]) for (const x of [-1.0, 1.0]) g.box(x, 0, z, 0.35, 0.85, 0.85, T); break;
    case 12: // ice cream van: pastel with a cone on the roof
      g.box(0, 0.35, 0, 2.0, 2.1, 5.0, 0xfdf2f8); g.box(0, 1.35, 2.25, 1.95, 0.75, 0.55, GL); g.box(0, 0.6, 0, 2.03, 0.35, 5.0, 0xf472b6); g.box(1.02, 1.2, -0.6, 0.04, 0.8, 2.0, 0x22303f); g.box(1.25, 1.95, -0.6, 0.5, 0.06, 2.2, 0xf9a8d4);
      g.cone(0, 2.45, -0.6, 0.35, 0.9, 0xd9a066, 8); g.blob(0, 3.2, -0.6, 0.42, 0.5, 0xfbcfe8); wheels(5.0, 2.0, 0.36); lights(5.0, 2.0, 0.75); break;
    default: // delivery truck
      g.box(0, 0.5, 2.3, 2.2, 2.0, 1.8, 0x2563eb); g.box(0, 1.5, 2.4, 2.24, 0.8, 1.4, GL); g.box(0, 0.5, -0.9, 2.3, 2.8, 4.6, W);
      g.box(0, 3.3, -0.9, 2.3, 0.1, 4.6, 0xe63946); g.box(0, 0.3, 0.2, 2.0, 0.3, 7.6, 0x374151);
      for (const z of [2.4, -0.4, -2.4]) for (const x of [-1.0, 1.0]) g.box(x, 0, z, 0.35, 0.85, 0.85, T);
      g.facadeQuad(0, 3.2, 2.2, 1.8, 0, -0.9, -0.55, 0.8, 1.05, 0.02, 0xfff7d6, 1); g.facadeQuad(0, 3.2, 2.2, 1.8, 0, 0.55, 0.9, 0.8, 1.05, 0.02, 0xfff7d6, 1);
  }
  return g.build(false);
}

/** low-poly person (shirt is white → instance colour) */
/** pedestrian in one of three walk-cycle poses (-1, 0, 1): legs and arms swing */
export function personGeometry(pose = 0): THREE.BufferGeometry {
  const g = new Geo(true);
  const limb = (x: number, top: number, len: number, w: number, d: number, ang: number, col: number) => {
    // box hanging from a pivot at height top, rotated around x by ang (forward = +z)
    const s = Math.sin(ang), c = Math.cos(ang);
    const P = (dx: number, dy: number, dz: number) => [x + dx, top + dy * c - dz * s, dy * s + dz * c];
    const a = P(-w / 2, -len, -d / 2), b = P(w / 2, -len, -d / 2), cc = P(w / 2, -len, d / 2), dd = P(-w / 2, -len, d / 2);
    const e = P(-w / 2, 0, -d / 2), f = P(w / 2, 0, -d / 2), gg = P(w / 2, 0, d / 2), h = P(-w / 2, 0, d / 2);
    g.quad(dd, cc, gg, h, col); g.quad(b, a, e, f, col); g.quad(cc, b, f, gg, col); g.quad(a, dd, h, e, col); g.quad(a, b, cc, dd, col);
  };
  const sw = pose * 0.45;
  limb(-0.13, 0.85, 0.85, 0.18, 0.22, sw, 0x2f3e56); limb(0.13, 0.85, 0.85, 0.18, 0.22, -sw, 0x2f3e56);   // legs
  g.box(0, 0.85, 0, 0.5, 0.65, 0.3, 0xffffff);                                                         // shirt
  limb(-0.31, 1.5, 0.55, 0.12, 0.16, -sw * 0.8, 0xffffff); limb(0.31, 1.5, 0.55, 0.12, 0.16, sw * 0.8, 0xffffff); // arms
  g.blob(0, 1.5, 0, 0.17, 0.38, 0xf1c27d);                                                             // head
  g.box(0, 1.78, -0.02, 0.3, 0.1, 0.3, 0x4a3426);                                                      // hair
  return g.build(false);
}
/** small dog (coat = instance colour) */
export function dogGeometry(): THREE.BufferGeometry {
  const g = new Geo(true), W = 0xffffff;
  g.box(0, 0.28, 0, 0.26, 0.26, 0.62, W); g.box(0, 0.42, 0.36, 0.22, 0.22, 0.24, W); g.box(0, 0.4, 0.52, 0.12, 0.1, 0.12, 0x2b2b2b);
  for (const [x, z] of [[-0.09, 0.22], [0.09, 0.22], [-0.09, -0.22], [0.09, -0.22]]) g.box(x, 0, z, 0.07, 0.28, 0.07, W);
  g.box(0, 0.44, -0.36, 0.05, 0.05, 0.22, W); g.box(-0.08, 0.6, 0.34, 0.05, 0.1, 0.05, W); g.box(0.08, 0.6, 0.34, 0.05, 0.1, 0.05, W);
  return g.build(false);
}
/** open umbrella held above a pedestrian (canopy = instance colour) */
export function umbrellaGeometry(): THREE.BufferGeometry {
  const g = new Geo(true);
  g.box(0.3, 1.3, 0.1, 0.03, 1.05, 0.03, 0x1f2937);
  g.cone(0.3, 2.15, 0.1, 0.75, 0.32, 0xffffff, 8);
  return g.build(false);
}
/** cyclist (rider shirt takes the instance colour), two pedal poses */
export function cyclistGeometry(pose = 0): THREE.BufferGeometry {
  const g = new Geo(true), F = 0x1f2937;
  const wheel = (z: number) => { for (let k = 0; k < 10; k++) { const a0 = k / 10 * Math.PI * 2, a1 = (k + 1) / 10 * Math.PI * 2, r = 0.34; g.quad([-0.03, 0.36 + Math.sin(a0) * r, z + Math.cos(a0) * r], [0.03, 0.36 + Math.sin(a0) * r, z + Math.cos(a0) * r], [0.03, 0.36 + Math.sin(a1) * r, z + Math.cos(a1) * r], [-0.03, 0.36 + Math.sin(a1) * r, z + Math.cos(a1) * r], 0x111111); } };
  wheel(0.55); wheel(-0.55);
  g.box(0, 0.5, 0, 0.06, 0.06, 0.9, 0x0e7490); g.box(0, 0.36, -0.2, 0.06, 0.5, 0.06, 0x0e7490); g.box(0, 0.36, 0.45, 0.06, 0.65, 0.06, 0x0e7490);
  g.box(0, 0.95, 0.42, 0.5, 0.05, 0.05, F); g.box(0, 0.86, -0.22, 0.18, 0.06, 0.28, F);
  const p = pose ? 0.16 : -0.16;
  g.box(-0.12, 0.42 + p, -0.05, 0.14, 0.5, 0.16, 0x2f3e56); g.box(0.12, 0.42 - p, -0.05, 0.14, 0.5, 0.16, 0x2f3e56);
  g.box(0, 0.9, -0.12, 0.44, 0.6, 0.28, 0xffffff);
  g.box(-0.24, 1.0, 0.18, 0.1, 0.1, 0.5, 0xffffff); g.box(0.24, 1.0, 0.18, 0.1, 0.1, 0.5, 0xffffff);
  g.blob(0, 1.5, -0.04, 0.17, 0.36, 0xf1c27d); g.box(0, 1.78, -0.06, 0.34, 0.14, 0.38, [0xe63946, 0x1d7cd6][pose]);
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

/** distant trees: a handful of triangles, no trunk, no shadows */
export function treeFarGeometry(sp: number): THREE.BufferGeometry {
  const g = new Geo(false);
  if (sp === 0) g.cyl(0, 0.6, 0, 2.2, 6.4, 0xf4f4f4, 5, 0xf4f4f4, 0);
  else if (sp === 1) g.diamond(0, 1.2, 0, 2.6, 2.4, 2.2, 0xf0f0f0, 5);
  else if (sp === 2) { g.cyl(0, 0, 0, 0.25, 6.2, 0x9c7a52, 3, undefined, 0.16); g.diamond(0, 5.9, 0, 3.4, 0.5, 0.6, 0xffffff, 5); }
  else if (sp === 3) g.diamond(0, 0, 0, 1.3, 0.2, 1.1, 0xffffff, 4);
  else g.diamond(0, -0.2, 0, 1.3, 0.2, 1.0, 0x9a948a, 4);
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

const _col = new THREE.Color();
/** scaffold lines: poles and a ring every 3 m */
function scaffoldGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const v: number[] = [], x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  const L = (a: number[], b: number[]) => v.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  const nx = Math.max(1, Math.round(w / 3)), nz = Math.max(1, Math.round(d / 3));
  for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx; L([x, 0, z0], [x, h, z0]); L([x, 0, z1], [x, h, z1]); }
  for (let i = 1; i < nz; i++) { const z = z0 + (z1 - z0) * i / nz; L([x0, 0, z], [x0, h, z]); L([x1, 0, z], [x1, h, z]); }
  for (let y = 0; y <= h + 0.01; y += 3) { L([x0, y, z0], [x1, y, z0]); L([x1, y, z0], [x1, y, z1]); L([x1, y, z1], [x0, y, z1]); L([x0, y, z1], [x0, y, z0]); }
  for (let i = 0; i < nx; i++) { const xa = x0 + (x1 - x0) * i / nx, xb = x0 + (x1 - x0) * (i + 1) / nx; for (let y = 0; y + 3 <= h; y += 3) { L([xa, y, z1], [xb, y + 3, z1]); L([xa, y, z0], [xb, y + 3, z0]); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
}
/** tower crane (local origin = mast foot), jib along +x */
function craneGeometry(): THREE.BufferGeometry {
  const g = new Geo(), Y = 0xfacc15;
  g.box(0, 0, 0, 1.6, 0.6, 1.6, 0x6b7280);
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) g.box(x, 0.6, z, 0.12, 24, 0.12, Y);
  for (let y = 1.5; y < 24; y += 2) { g.box(0, y, -0.45, 0.9, 0.08, 0.08, Y); g.box(0, y, 0.45, 0.9, 0.08, 0.08, Y); g.box(-0.45, y, 0, 0.08, 0.08, 0.9, Y); g.box(0.45, y, 0, 0.08, 0.08, 0.9, Y); }
  g.box(0, 24.6, 0, 1.4, 1.4, 1.2, 0xf1f5f9, { glow: 0.6 });
  g.box(6, 26, 0, 16, 0.6, 0.8, Y); g.box(-4.5, 26, 0, 5, 0.6, 0.8, Y); g.box(-6, 25.2, 0, 2, 1.4, 1.2, 0x6b7280);
  g.pyramid(0, 26.6, 0, 0.8, 0.8, 3, Y);
  g.box(9, 18, 0, 0.04, 8, 0.04, 0x1f2937); g.box(9, 17.4, 0, 0.8, 0.6, 0.8, 0x374151);
  return g.build(false);
}
