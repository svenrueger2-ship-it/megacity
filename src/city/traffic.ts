// Traffic: residents drive between home, work and shops following the time of day (rush hours).
// Cars use A* over the road grid, occupy road cells and queue when a cell is full → real traffic jams.
// The average flow feeds back into the simulation (commerce/industry happiness).

import { N, CELL, ROADS, Zone } from '../config';
import { City, DIRS, Building } from './city';
import { Signals } from './signals';

export interface Car {
  path: Int32Array; k: number; t: number; speed: number; maxSpeed: number; kind: number; color: number;
  x: number; y: number; z: number; yaw: number; wait: number; dest: number; alive: boolean;
  /** citizen driving (-1 = delivery truck), car model, parking phase */
  cid: number; model: number; park: number; lane: number; scale: number;
  /** emergency vehicle with blue lights: does not stop at red */
  prio?: boolean;
  /** waits invisibly at its start until there is room to pull out */
  hold?: boolean;
}

class Heap {
  a: number[] = []; p: number[] = [];
  push(v: number, pr: number) { const a = this.a, p = this.p; a.push(v); p.push(pr); let i = a.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (p[j] <= p[i]) break; [a[i], a[j]] = [a[j], a[i]]; [p[i], p[j]] = [p[j], p[i]]; i = j; } }
  pop(): number { const a = this.a, p = this.p; const r = a[0]; const lv = a.pop()!, lp = p.pop()!; if (a.length) { a[0] = lv; p[0] = lp; let i = 0; for (;;) { const l = i * 2 + 1, rr = l + 1; let m = i; if (l < a.length && p[l] < p[m]) m = l; if (rr < a.length && p[rr] < p[m]) m = rr; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; [p[i], p[m]] = [p[m], p[i]]; i = m; } } return r; }
  get size() { return this.a.length; }
}

/** something on the road other cars must keep distance to (cars, buses, trams) */
export interface RoadBody { x: number; z: number; yaw: number; len: number; ref: object; pri: number }
let PRI = 1;
const PRI_OF = new WeakMap<object, number>();
export function priOf(o: object): number { let p = PRI_OF.get(o); if (p === undefined) PRI_OF.set(o, p = PRI++); return p; }
const BUCKET = 16, BN = Math.ceil((N * CELL) / BUCKET);
/** vehicle length in metres by car model */
export function carLength(car: Car): number { return car.kind === 1 || car.model === 7 ? 7.2 : car.model >= 10 && car.model <= 11 ? 8.5 : car.model === 4 || car.model === 9 ? 5.4 : 4.5; }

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
  onArrive: ((car: Car) => void) | null = null;
  /** cells closed for cars (level crossing with an approaching train) */
  block = new Uint8Array(N * N);
  /** weather speed factor */
  speedFactor = 1;
  /** buses and trams registered by the transit system (positions of the last frame) */
  extern: RoadBody[] = [];
  private bodies: RoadBody[] = [];
  private grid = new Map<number, RoadBody[]>();
  private carBody = new Map<Car, RoadBody>();

  /** spatial index of everything driving on roads, rebuilt every update */
  private index() {
    this.grid.clear(); this.bodies.length = 0; this.carBody.clear();
    const add = (b: RoadBody) => {
      const k = Math.floor(b.x / BUCKET) * BN + Math.floor(b.z / BUCKET);
      let a = this.grid.get(k); if (!a) this.grid.set(k, a = []);
      a.push(b); this.bodies.push(b);
    };
    for (const car of this.cars) {
      if (!car.alive || car.hold || (car.park > 0.6) || car.scale < 0.9) continue;
      const b = { x: car.x, z: car.z, yaw: car.yaw, len: carLength(car), ref: car as object, pri: car.prio ? -priOf(car) : priOf(car) };
      this.carBody.set(car, b); add(b);
    }
    for (const b of this.extern) add(b);
  }
  /** put a car that just appeared into the index right away (so the next one sees it) */
  private addBody(car: Car) {
    const b = { x: car.x, z: car.z, yaw: car.yaw, len: carLength(car), ref: car as object, pri: car.prio ? -priOf(car) : priOf(car) };
    this.carBody.set(car, b);
    const k = Math.floor(b.x / BUCKET) * BN + Math.floor(b.z / BUCKET);
    let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(b);
  }
  /** no other vehicle in the lane around a car's spot (to pull out without driving into somebody) */
  private roomAt(car: Car): boolean {
    const bx = Math.floor(car.x / BUCKET), bz = Math.floor(car.z / BUCKET), hx = Math.sin(car.yaw), hz = Math.cos(car.yaw);
    for (let ix = bx - 1; ix <= bx + 1; ix++) for (let iz = bz - 1; iz <= bz + 1; iz++) {
      const a = this.grid.get(ix * BN + iz); if (!a) continue;
      for (const o of a) {
        if (o.ref === car) continue;
        const dx = o.x - car.x, dz = o.z - car.z, lat = Math.abs(dx * hz - dz * hx), f = Math.abs(dx * hx + dz * hz);
        if (lat < 2.4 && f < (carLength(car) + o.len) / 2 + 1.5) return false;
      }
    }
    return true;
  }
  /** free distance (metres, bumper to bumper) in front of a vehicle at (x, z) heading yaw.
   *  Same-lane vehicles ahead count fully; vehicles crossing right in front (junctions) count unless we waited long. */
  gapAhead(x: number, z: number, yaw: number, len: number, self: object, look = 34, wait = 0): number {
    const selfPri = (self as Car).prio ? -priOf(self) : priOf(self);
    const hx = Math.sin(yaw), hz = Math.cos(yaw);
    let gap = Infinity;
    const bx = Math.floor(x / BUCKET), bz = Math.floor(z / BUCKET), R = Math.ceil(look / BUCKET);
    for (let ix = bx - R; ix <= bx + R; ix++) for (let iz = bz - R; iz <= bz + R; iz++) {
      const a = this.grid.get(ix * BN + iz); if (!a) continue;
      for (const o of a) {
        if (o.ref === self) continue;
        const dx = o.x - x, dz = o.z - z, f = dx * hx + dz * hz;
        if (f <= 0.01 || f > look + o.len) continue;
        const lat = Math.abs(dx * hz - dz * hx), hd = Math.cos(o.yaw - yaw);
        let g = Infinity;
        if (hd > 0.55 && lat < 1.7) g = f - (len + o.len) / 2;                     // same lane, same direction
        else if (hd > -0.9 && hd <= 0.55 && lat < 2.6 && f < len / 2 + 5 && wait < 6) {               // crossing in front
          // if we are just as much in its way, only one of the two waits (fixed priority, emergency vehicles first)
          const ox = Math.sin(o.yaw), oz = Math.cos(o.yaw), f2 = -dx * ox - dz * oz, lat2 = Math.abs(-dx * oz + dz * ox);
          const mutual = f2 > 0.01 && lat2 < 2.6 && f2 < o.len / 2 + 5;
          if (!mutual || o.pri < selfPri) g = f - len / 2 - 1.6;
        }
        if (g < gap) gap = g;
      }
    }
    return gap;
  }

  /** traffic lights at junctions */
  signals: Signals;
  constructor(public c: City) { this.signals = new Signals(c); }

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

  /** cached access road of a building */
  accessRoadOf(b: Building): number { this.refreshLists(); const a = this.acc.get(b.id); return a === undefined ? this.accessRoad(b) : a; }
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
  findPath(from: number, to: number, walk = false, maxIt = 40000): Int32Array | null {
    if (from < 0 || to < 0 || from === to) return null;
    const c = this.c, g = this.gScore, came = this.came, st = this.stamp;
    const sn = ++this.stampN;
    const tx = to % N, tz = (to / N) | 0;
    const h = new Heap();
    g[from] = 0; st[from] = sn; came[from] = -1; h.push(from, 0);
    let it = 0;
    while (h.size && it++ < maxIt) {
      const cur = h.pop();
      if (cur === to) break;
      const x = cur % N, z = (cur / N) | 0, gc = g[cur];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
        if (!c.inside(nx, nz)) continue;
        const ni = nz * N + nx, rt = c.road[ni];
        if (walk ? (!rt || rt === 3 || rt === 5) : !c.isCarRoad(nx, nz)) continue;
        const r = ROADS[rt];
        const cost = walk ? gc + 1 : gc + 13 / r.speed + Math.min(4, this.load[ni] / (r.capacity * 2));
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
    // citizens drive themselves (Citizens); here only delivery trucks between industry and shops
    if (!L.ind.length || !L.shop.length) return;
    const a: Building = rng.pick(L.ind), b: Building = rng.pick(L.shop), kind = 1; void h;
    const ra = this.acc.get(a.id)!, rb = this.acc.get(b.id)!;
    if (ra === rb) return;
    const p = this.findPath(ra, rb);
    if (!p || p.length < 2) { this.failed++; return; }
    this.startCar(p, { cid: -1, model: 7, color: rng.pick([0xf1f5f9, 0xffd166, 0xe63946, 0x2a9d8f]), dest: b.id, kind });
  }

  /** a car starts driving along a path (citizen cars: model 0..6, truck: model 7) */
  startCar(p: Int32Array, o: { cid: number; model: number; color: number; dest: number; kind?: number }) {
    const kind = o.kind ?? 0;
    const car: Car = { path: p, k: 0, t: 0, speed: 0, maxSpeed: kind === 1 ? 0.75 : 0.85 + this.c.rng.next() * 0.3, kind, color: o.color,
      x: 0, y: 0, z: 0, yaw: 0, wait: 0, dest: o.dest, alive: true, cid: o.cid, model: o.model, park: 0, lane: 0, scale: 1 };
    this.occ[p[0]]++;
    this.cars.push(car);
    this.place(car);
    if (!this.roomAt(car)) { car.hold = true; car.scale = 0; } else this.addBody(car);
    return car;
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
    const lane = (r === 3 ? 2.6 : r === 2 ? 2.4 : 1.6) + car.lane;
    car.x = x - tz * lane; car.z = z + tx * lane;
    car.yaw = Math.atan2(tx, tz);
    const ix = p[k] % N, iz = (p[k] / N) | 0;
    car.y = (this.c.t.isWater(ix, iz) || this.c.road[iz * N + ix] === 5 ? this.c.roadDeck(ix, iz) : this.c.t.heightAt(car.x, car.z) + 0.1) + 0.02;
  }

  /** dt: real seconds × game speed */
  update(dt: number) {
    const c = this.c;
    this.refreshLists();
    // traffic volume target follows population & rush hours
    const trucks = this.cars.reduce((s, x) => s + (x.kind === 1 ? 1 : 0), 0);
    const target = Math.min(60, Math.round(Math.sqrt(c.st.pop) * 0.5 * Traffic.profile(c.tod)));
    this.spawnAcc += dt * Math.max(0, target - trucks) * 0.3;
    let tries = 0;
    while (this.spawnAcc >= 1 && tries++ < 8) { this.spawnAcc -= 1; this.spawn(); }
    if (this.spawnAcc > 4) this.spawnAcc = 4;

    const sg = this.signals, lights = c.signalMode > 0;
    if (lights) {
      sg.refresh();
      // KI-Ampeln: every light sees the cars queueing in front of it (and the ones just behind them)
      const q = sg.queue;
      for (const car of this.cars) {
        if (car.park > 0) continue;
        const p = car.path;
        for (let a = 1; a <= 2; a++) {
          if (car.k + a >= p.length) break;
          const ji = sg.at[p[car.k + a]]; if (ji < 0) continue;
          const from = p[car.k + a - 1], to = p[car.k + a];
          const axis = Math.abs(to - from) === 1 ? 0 : 1;
          q[ji * 2 + axis] += (a === 1 ? 1 : 0.5) + Math.min(2, car.wait * 0.2);
          break;
        }
      }
      sg.update(dt);
    }
    this.index();
    let flow = 0, moving = 0;
    for (const car of this.cars) {
      const p = car.path;
      const cur = p[car.k];
      if (car.park > 0) { // parking at the curb, then the driver goes inside
        car.park += dt; car.lane = Math.min(1.7, car.lane + dt * 1.2); car.speed = Math.max(0, car.speed - dt * 6);
        car.t = Math.min(0.92, car.t + car.speed * dt / CELL);
        if (car.park > 3) car.scale = Math.max(0, 1 - (car.park - 3) * 2.5);
        if (car.park > 3.4) { car.alive = false; this.onArrive?.(car); continue; }
        this.place(car); continue;
      }
      if (car.hold) {
        if (this.roomAt(car)) { car.hold = false; car.scale = 1; this.addBody(car); }
        else { car.wait += dt; if (car.wait > 30) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } continue; }
      }
      const r = ROADS[c.road[cur]];
      if (!r || !r.cars) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); continue; } // road was demolished
      const vmax = r.speed * car.maxSpeed * 1.6 * this.speedFactor; // time compression: commutes take about an in-game hour
      // queue if the next cell is full
      let blocked = false, red = false;
      if (car.t > 0.55 && car.k < p.length - 1) {
        const nx = p[car.k + 1], nr = ROADS[c.road[nx]];
        if (!nr || !nr.cars) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); continue; }
        // queue when the next cell is full – but never wait forever (prevents gridlock at junctions)
        if ((this.occ[nx] >= nr.capacity && car.wait < 4) || this.block[nx]) blocked = true;
      }
      // traffic light in front: brake early, stop exactly at the line; on yellow only if there is still room to brake
      if (lights && !blocked && !car.prio && car.t > 0.2 && car.k < p.length - 1) {
        const nx = p[car.k + 1];
        if (sg.at[nx] >= 0) {
          const st = sg.state(nx, Math.abs(nx - cur) === 1 ? 0 : 1);
          if ((st === 2 && car.t < 0.86) || (st === 1 && car.t < 0.6)) { red = true; blocked = true; }
        }
      }
      // keep distance to the vehicle in front (no driving into each other, queues with real gaps)
      const len = carLength(car);
      const gap = this.gapAhead(car.x, car.z, car.yaw, len, car, 34, car.wait);
      let targetV = blocked ? 0 : vmax * (this.occ[cur] > r.capacity ? 0.5 : 1);
      if (gap < Infinity) targetV = Math.min(targetV, Math.max(0, gap - 1.8) * 1.6);
      car.speed += (targetV - car.speed) * Math.min(1, dt * 2.5);
      if (gap < 2.2) car.speed = Math.min(car.speed, Math.max(0, gap - 1.0) * 2);
      const held = !blocked && gap < 4 && car.speed < 0.4;
      if (red) { if (car.wait === 0) sg.stops++; sg.waitSum += dt; }
      if (blocked) { car.wait += dt; if (car.wait > 25 && !red && !this.block[p[Math.min(p.length - 1, car.k + 1)]]) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } }
      else if (held) { car.wait += dt; if (car.wait > 60) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } }
      else car.wait = Math.max(0, car.wait - dt * 2);
      car.t += Math.min(car.speed * dt, Math.max(0, gap - 1.0)) / CELL;
      if (red && car.t > 0.84) { car.t = 0.84; car.speed = 0; }
      while (car.t >= 1) {
        if (car.k >= p.length - 1) { car.t = 0.6; car.park = 0.001; this.occ[cur] = Math.max(0, this.occ[cur] - 1); break; }
        this.occ[cur] = Math.max(0, this.occ[cur] - 1);
        car.k++; car.t -= 1;
        this.occ[p[car.k]]++;
        this.load[p[car.k]] += 1;
        if (car.k >= p.length - 1 && car.t > 0.5) { car.park = 0.001; this.occ[p[car.k]] = Math.max(0, this.occ[p[car.k]] - 1); break; }
      }
      if (!car.alive) continue;
      this.place(car);
      const cb = this.carBody.get(car); if (cb) { cb.x = car.x; cb.z = car.z; cb.yaw = car.yaw; }
      if (!red) { flow += Math.min(1, car.speed / Math.max(1, vmax)); moving++; } // waiting at a red light is orderly, not a jam
    }
    // remove arrived / stuck cars
    if (this.cars.some((x) => !x.alive)) {
      for (const car of this.cars) if (!car.alive && !car.park && car.k < car.path.length) this.occ[car.path[car.k]] = Math.max(0, this.occ[car.path[car.k]] - 1);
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
    for (const car of this.cars) for (let k = car.k; k < car.path.length; k++) if (!this.c.isCarRoad(car.path[k] % N, (car.path[k] / N) | 0)) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); break; }
  }
}
