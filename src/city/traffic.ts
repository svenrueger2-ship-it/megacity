// Traffic: residents drive between home, work and shops following the time of day (rush hours).
// Cars use A* over the road grid, occupy road cells and queue when a cell is full → real traffic jams.
// The average flow feeds back into the simulation (commerce/industry happiness).

import { N, CELL, ROADS, Zone } from '../config';
import { City, DIRS, Building } from './city';

export interface Car {
  path: Int32Array; k: number; t: number; speed: number; maxSpeed: number; kind: number; color: number;
  x: number; y: number; z: number; yaw: number; wait: number; dest: number; alive: boolean;
}

class Heap {
  a: number[] = []; p: number[] = [];
  push(v: number, pr: number) { const a = this.a, p = this.p; a.push(v); p.push(pr); let i = a.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (p[j] <= p[i]) break; [a[i], a[j]] = [a[j], a[i]]; [p[i], p[j]] = [p[j], p[i]]; i = j; } }
  pop(): number { const a = this.a, p = this.p; const r = a[0]; const lv = a.pop()!, lp = p.pop()!; if (a.length) { a[0] = lv; p[0] = lp; let i = 0; for (;;) { const l = i * 2 + 1, rr = l + 1; let m = i; if (l < a.length && p[l] < p[m]) m = l; if (rr < a.length && p[rr] < p[m]) m = rr; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; [p[i], p[m]] = [p[m], p[i]]; i = m; } } return r; }
  get size() { return this.a.length; }
}

const CAR_COLORS = [0xe9ecef, 0x1f2937, 0xb91c1c, 0x1d4ed8, 0x9ca3af, 0x065f46, 0xf59e0b, 0x6b21a8, 0xf8fafc, 0x374151];

export class Traffic {
  cars: Car[] = [];
  occ = new Uint8Array(N * N);     // cars currently in each road cell
  load = new Float32Array(N * N);  // smoothed traffic volume per cell (for heat map + routing)
  maxCars = 350;
  private lists: { res: Building[]; work: Building[]; shop: Building[]; ind: Building[] } = { res: [], work: [], shop: [], ind: [] };
  private listVer = -1;
  private acc = new Map<number, number>();
  private gScore = new Float32Array(N * N);
  private came = new Int32Array(N * N);
  private stamp = new Uint32Array(N * N);
  private stampN = 1;
  private spawnAcc = 0;
  flowSamples = 0; flowSum = 100;
  failed = 0;

  constructor(public c: City) {}

  reset() { this.cars = []; this.occ.fill(0); this.load.fill(0); }

  private refreshLists() {
    if (this.listVer === this.c.buildVersion + this.c.roadsVersion * 1e7) return;
    this.listVer = this.c.buildVersion + this.c.roadsVersion * 1e7;
    const L = this.lists; L.res = []; L.work = []; L.shop = []; L.ind = [];
    this.acc.clear();
    for (const b of this.c.buildings) {
      if (!b || b.abandoned) continue;
      const a = this.accessRoad(b); if (a < 0) continue;
      this.acc.set(b.id, a);
      if (b.kind === 'svc') { if (b.cap > 0) L.work.push(b); continue; }
      if (b.type === Zone.Res) { if (b.occ > 0) L.res.push(b); }
      else { L.work.push(b); if (b.type === Zone.Com) L.shop.push(b); if (b.type === Zone.Ind) L.ind.push(b); }
    }
  }

  /** road cell in front of a building */
  accessRoad(b: Building): number {
    const c = this.c;
    for (let zz = b.z - 1; zz <= b.z + b.d; zz++) for (let xx = b.x - 1; xx <= b.x + b.w; xx++) {
      const edge = zz === b.z - 1 || zz === b.z + b.d || xx === b.x - 1 || xx === b.x + b.w;
      if (edge && c.isCarRoad(xx, zz) && !((zz === b.z - 1 || zz === b.z + b.d) && (xx === b.x - 1 || xx === b.x + b.w))) return zz * N + xx;
    }
    // walk along the access direction (zone depth up to 4)
    let x = b.x, z = b.z;
    for (let s = 0; s < 5; s++) {
      const i = z * N + x;
      if (c.acc[i] === 255) return -1;
      x += DIRS[c.accDir[i]][0]; z += DIRS[c.accDir[i]][1];
      if (!c.inside(x, z)) return -1;
      if (c.isCarRoad(x, z)) return z * N + x;
    }
    return -1;
  }

  /** A* over car roads; cost prefers fast and empty roads */
  findPath(from: number, to: number): Int32Array | null {
    if (from < 0 || to < 0 || from === to) return null;
    const c = this.c, g = this.gScore, came = this.came, st = this.stamp;
    const sn = ++this.stampN;
    const tx = to % N, tz = (to / N) | 0;
    const h = new Heap();
    g[from] = 0; st[from] = sn; came[from] = -1; h.push(from, 0);
    let it = 0;
    while (h.size && it++ < 40000) {
      const cur = h.pop();
      if (cur === to) break;
      const x = cur % N, z = (cur / N) | 0, gc = g[cur];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
        if (!c.isCarRoad(nx, nz)) continue;
        const ni = nz * N + nx, r = ROADS[c.road[ni]];
        const cost = gc + 13 / r.speed + Math.min(4, this.load[ni] / (r.capacity * 2));
        if (st[ni] === sn && g[ni] <= cost) continue;
        st[ni] = sn; g[ni] = cost; came[ni] = cur;
        h.push(ni, cost + (Math.abs(nx - tx) + Math.abs(nz - tz)) * 0.5);
      }
    }
    if (st[to] !== sn) return null;
    const out: number[] = [];
    for (let v = to; v !== -1; v = came[v]) { out.push(v); if (out.length > 4000) return null; }
    out.reverse();
    return Int32Array.from(out);
  }

  /** hourly trip intensity – morning & evening rush hours */
  static profile(h: number): number {
    const g = (m: number, s: number) => Math.exp(-((h - m) * (h - m)) / (2 * s * s));
    return 0.08 + 0.95 * g(7.6, 1.1) + 0.85 * g(17.3, 1.3) + 0.35 * g(12.5, 1.6) + 0.25 * g(20.5, 1.2);
  }

  private spawn() {
    const L = this.lists, c = this.c, rng = c.rng, h = c.tod;
    if (!L.res.length || !L.work.length) return;
    let a: Building, b: Building, kind = 0;
    const morning = h >= 4 && h < 11, evening = h >= 15 && h < 21;
    const r = rng.next();
    if (L.ind.length && L.shop.length && r < 0.12) { a = rng.pick(L.ind); b = rng.pick(L.shop); kind = 1; } // delivery truck
    else if (morning) { a = rng.pick(L.res); b = rng.pick(L.work); }
    else if (evening) { a = rng.pick(L.work); b = rng.pick(L.res); }
    else { a = rng.pick(L.res); b = L.shop.length && r < 0.7 ? rng.pick(L.shop) : rng.pick(L.work); if (rng.chance(0.5)) [a, b] = [b, a]; }
    const ra = this.acc.get(a.id)!, rb = this.acc.get(b.id)!;
    if (ra === rb) return;
    const p = this.findPath(ra, rb);
    if (!p || p.length < 2) { this.failed++; return; }
    const ms = kind === 1 ? 0.75 : 0.9 + rng.next() * 0.25;
    const car: Car = { path: p, k: 0, t: 0, speed: 0, maxSpeed: ms, kind, color: kind === 1 ? 0xf1f5f9 : rng.pick(CAR_COLORS),
      x: 0, y: 0, z: 0, yaw: 0, wait: 0, dest: b.id, alive: true };
    this.occ[p[0]]++;
    this.cars.push(car);
    this.place(car);
  }

  private center(i: number): [number, number] { return [((i % N) + 0.5) * CELL, (((i / N) | 0) + 0.5) * CELL]; }

  /** position on a smooth curve through cell centres (quadratic Bezier between edge midpoints) + right-hand lane offset */
  private place(car: Car) {
    const p = car.path, k = car.k, t = car.t;
    const c0 = this.center(p[Math.max(0, k - 1)]), c1 = this.center(p[k]), c2 = this.center(p[Math.min(p.length - 1, k + 1)]);
    const a0: [number, number] = k === 0 ? c1 : [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
    const a1: [number, number] = k === p.length - 1 ? c1 : [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2];
    const u = 1 - t;
    const x = u * u * a0[0] + 2 * u * t * c1[0] + t * t * a1[0];
    const z = u * u * a0[1] + 2 * u * t * c1[1] + t * t * a1[1];
    let tx = 2 * u * (c1[0] - a0[0]) + 2 * t * (a1[0] - c1[0]);
    let tz = 2 * u * (c1[1] - a0[1]) + 2 * t * (a1[1] - c1[1]);
    const len = Math.hypot(tx, tz) || 1; tx /= len; tz /= len;
    const r = this.c.road[p[k]];
    const lane = r === 3 ? 2.6 : r === 2 ? 2.4 : 1.6;
    car.x = x - tz * lane; car.z = z + tx * lane;
    car.yaw = Math.atan2(tx, tz);
    const ix = p[k] % N, iz = (p[k] / N) | 0;
    car.y = this.c.roadDeck(ix, iz) + 0.35;
  }

  /** dt: real seconds × game speed */
  update(dt: number) {
    const c = this.c;
    this.refreshLists();
    // traffic volume target follows population & rush hours
    const target = Math.min(this.maxCars, Math.round(Math.sqrt(c.st.pop) * 3.2 * Traffic.profile(c.tod) + c.st.pop * 0.012 * Traffic.profile(c.tod)));
    this.spawnAcc += dt * Math.max(0, target - this.cars.length) * 0.6;
    let tries = 0;
    while (this.spawnAcc >= 1 && tries++ < 8) { this.spawnAcc -= 1; this.spawn(); }
    if (this.spawnAcc > 4) this.spawnAcc = 4;

    let flow = 0, moving = 0;
    for (const car of this.cars) {
      const p = car.path;
      const cur = p[car.k];
      const r = ROADS[c.road[cur]];
      if (!r || !r.cars) { car.alive = false; continue; } // road was demolished
      const vmax = r.speed * car.maxSpeed;
      // queue if the next cell is full
      let blocked = false;
      if (car.t > 0.55 && car.k < p.length - 1) {
        const nx = p[car.k + 1], nr = ROADS[c.road[nx]];
        if (!nr || !nr.cars) { car.alive = false; continue; }
        if (this.occ[nx] >= nr.capacity) blocked = true;
      }
      const targetV = blocked ? 0 : vmax * (this.occ[cur] > r.capacity ? 0.5 : 1);
      car.speed += (targetV - car.speed) * Math.min(1, dt * 2.5);
      if (blocked) { car.wait += dt; if (car.wait > 40) car.alive = false; } else car.wait = 0;
      car.t += car.speed * dt / CELL;
      while (car.t >= 1) {
        if (car.k >= p.length - 1) { car.alive = false; break; }
        this.occ[cur] = Math.max(0, this.occ[cur] - 1);
        car.k++; car.t -= 1;
        this.occ[p[car.k]]++;
        this.load[p[car.k]] += 1;
        if (car.k >= p.length - 1 && car.t > 0.5) { car.alive = false; break; }
      }
      if (!car.alive) continue;
      this.place(car);
      flow += Math.min(1, car.speed / Math.max(1, vmax)); moving++;
    }
    // remove arrived / stuck cars
    if (this.cars.some((x) => !x.alive)) {
      for (const car of this.cars) if (!car.alive && car.k < car.path.length) this.occ[car.path[car.k]] = Math.max(0, this.occ[car.path[car.k]] - 1);
      this.cars = this.cars.filter((x) => x.alive);
    }
    // flow statistic (smoothed)
    if (moving > 0) { this.flowSum = this.flowSum * 0.98 + (flow / moving) * 0.02 * 100; }
    else this.flowSum = this.flowSum * 0.98 + 100 * 0.02;
    c.st.trafficFlow = Math.round(this.flowSum || 100);
    c.st.cars = this.cars.length;
    // decay volume map
    const dec = Math.pow(0.5, dt / 20);
    for (let i = 0; i < this.load.length; i++) if (this.load[i] > 0.01) this.load[i] *= dec; else this.load[i] = 0;
  }

  /** call after roads changed: cars on removed roads disappear */
  roadsChanged() {
    for (const car of this.cars) for (let k = car.k; k < car.path.length; k++) if (!this.c.isCarRoad(car.path[k] % N, (car.path[k] / N) | 0)) { car.alive = false; break; }
  }
}
