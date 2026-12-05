// Traffic: residents drive between home, work and shops following the time of day (rush hours).
// Cars use A* over the road grid, occupy road cells and queue when a cell is full → real traffic jams.
// The average flow feeds back into the simulation (commerce/industry happiness).

import { N, CELL, ROADS, Zone } from '../config';
import { City, DIRS, Building } from './city';
import { Signals } from './signals';

/** body length of the vehicle models (m): long ones need wider turns */
export function vehicleLength(model: number): number { return model === 7 ? 7.6 : model === 10 ? 8.4 : model === 11 ? 7 : model === 9 ? 5.6 : model === 4 || model === 5 || model === 12 ? 5 : 4.5; }
/** long vehicles: share of the lane offset given up on tight turns, axle distance as a share of the length */
const TURN_IN = 0.8, AXLES = 0.35;

export interface Car {
  path: Int32Array; k: number; t: number; speed: number; maxSpeed: number; kind: number; color: number;
  x: number; y: number; z: number; yaw: number; wait: number; dest: number; alive: boolean;
  /** citizen driving (-1 = delivery truck), car model, parking phase */
  cid: number; model: number; park: number; lane: number; scale: number;
  /** emergency vehicle with blue lights: does not stop at red */
  prio?: boolean;
  /** waits invisibly at its start until there is room to pull out */
  hold?: boolean;
  /** drive-way / garage inside the start and the destination building: cars come out of and drive into buildings */
  from?: [number, number]; to?: [number, number];
  /** progress of pulling out (0..1) and of driving in after parking (0..1) */
  out?: number; into?: number; curb?: [number, number];
  /** detour via a gas station: pump slot, refuel timer and the rest of the trip */
  fuel?: { b: number; slot: number; t: number; yaw: number; next: Int32Array; nextTo?: [number, number]; done?: boolean };
}
/** pump lanes of a gas station (local x, cars stand along local z) and the island each one tanks at */
export const PUMP_X = [-5.2, 0, 5.2], PUMP_ISLAND = [-2.6, 2.6, 2.6];
/** local → world for a 2×2 building with rotation */
export function localToWorld(b: Building, lx: number, lz: number): [number, number] {
  const cx = (b.x + b.w / 2) * CELL, cz = (b.z + b.d / 2) * CELL, a = b.rot * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
  return [cx + lx * ca + lz * sa, cz - lx * sa + lz * ca];
}

class Heap {
  a: number[] = []; p: number[] = [];
  push(v: number, pr: number) { const a = this.a, p = this.p; a.push(v); p.push(pr); let i = a.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (p[j] <= p[i]) break; [a[i], a[j]] = [a[j], a[i]]; [p[i], p[j]] = [p[j], p[i]]; i = j; } }
  pop(): number { const a = this.a, p = this.p; const r = a[0]; const lv = a.pop()!, lp = p.pop()!; if (a.length) { a[0] = lv; p[0] = lp; let i = 0; for (;;) { const l = i * 2 + 1, rr = l + 1; let m = i; if (l < a.length && p[l] < p[m]) m = l; if (rr < a.length && p[rr] < p[m]) m = rr; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; [p[i], p[m]] = [p[m], p[i]]; i = m; } } return r; }
  get size() { return this.a.length; }
}

/** something on the road other cars must keep distance to (cars, buses, trams) */
export interface RoadBody { x: number; z: number; yaw: number; len: number; wid: number; ref: object; pri: number }
/** nearest point (distance along A's heading from A's centre) of B's rectangle inside A's driving strip, or Infinity */
export function stripAhead(ax: number, az: number, ayaw: number, awid: number, bx: number, bz: number, byaw: number, blen: number, bwid: number, look: number): number {
  const hx = Math.sin(ayaw), hz = Math.cos(ayaw), dx = bx - ax, dz = bz - az;
  const f0 = dx * hx + dz * hz;
  if (f0 < -blen || f0 > look + blen) return Infinity;
  const l0 = dx * hz - dz * hx;
  if (Math.abs(l0) > awid / 2 + 0.35 + (blen + bwid) / 2) return Infinity;
  const ox = Math.sin(byaw), oz = Math.cos(byaw);
  const fa = ox * hx + oz * hz, la = ox * hz - oz * hx, fs = oz * hx - ox * hz, ls = oz * hz + ox * hx;
  const hw = awid / 2 + 0.35, L = blen / 2, W = bwid / 2;
  const cf = [0, 0, 0, 0], cl = [0, 0, 0, 0], S = [[L, W], [L, -W], [-L, -W], [-L, W]];
  for (let i = 0; i < 4; i++) { cf[i] = f0 + fa * S[i][0] + fs * S[i][1]; cl[i] = l0 + la * S[i][0] + ls * S[i][1]; }
  let m = Infinity;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) & 3;
    if (Math.abs(cl[i]) <= hw && cf[i] < m) m = cf[i];
    for (const edge of [hw, -hw]) {
      const d = cl[j] - cl[i];
      if (d === 0) continue;
      const u = (edge - cl[i]) / d;
      if (u > 0 && u < 1) { const f = cf[i] + (cf[j] - cf[i]) * u; if (f < m) m = f; }
    }
  }
  if (m === Infinity) {
    // our strip may pass straight through B without touching a corner/edge crossing (B wider than the strip): centre test
    return Infinity;
  }
  return m > look ? Infinity : m;
}
let PRI = 1;
const PRI_OF = new WeakMap<object, number>();
export function priOf(o: object): number { let p = PRI_OF.get(o); if (p === undefined) PRI_OF.set(o, p = PRI++); return p; }
const BUCKET = 16, BN = Math.ceil((N * CELL) / BUCKET);
/** vehicle length in metres by car model */
/** where a vehicle stops before the next cell (stop line), as fraction of the current cell – long vehicles stop earlier */
export function stopT(car: Car): number { return Math.max(0.3, (CELL - 0.5 - carLength(car) / 2) / CELL); }
export function carWidth(car: Car): number { return car.kind === 1 || car.model === 7 || (car.model >= 9 && car.model <= 11) ? 2.4 : 2.0; }
export function carLength(car: Car): number { return car.kind === 1 || car.model === 7 ? 7.2 : car.model >= 10 && car.model <= 11 ? 8.5 : car.model === 4 || car.model === 9 ? 5.4 : 4.5; }

const CAR_COLORS = [0xe9ecef, 0x1f2937, 0xb91c1c, 0x1d4ed8, 0x9ca3af, 0x065f46, 0xf59e0b, 0x6b21a8, 0xf8fafc, 0x374151];

export class Traffic {
  cars: Car[] = [];
  occ = new Uint8Array(N * N);     // cars currently in each road cell
  load = new Float32Array(N * N);  // smoothed traffic volume per cell (for heat map + routing)
  /** smoothed seconds of real jam (stuck, not waiting at a red light) per road cell: shops and factories suffer from jams at their door */
  jam = new Float32Array(N * N);
  maxCars = 350;
  private lists: { res: Building[]; work: Building[]; shop: Building[]; ind: Building[]; fuel: Building[]; parking: Building[] } = { res: [], work: [], shop: [], ind: [], fuel: [], parking: [] };
  /** cars at (or on their way to) the pumps of each gas station */
  pumps = new Map<number, (Car | null)[]>();
  onRefuel: ((car: Car, station: Building) => void) | null = null;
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
  /** drive-ways in use right now (one car at a time comes out or goes in) */
  private doorBusy = new Map<string, Car>();
  private dkey(p: [number, number]) { return Math.round(p[0] / 3) + ',' + Math.round(p[1] / 3); }
  private takeDoor(p: [number, number], car: Car): boolean {
    const k = this.dkey(p), o = this.doorBusy.get(k);
    if (o && o !== car && o.alive && ((o.out !== undefined && o.out < 1) || o.into !== undefined)) return false;
    this.doorBusy.set(k, car); return true;
  }
  private bodies: RoadBody[] = [];
  private grid = new Map<number, RoadBody[]>();
  private carBody = new Map<Car, RoadBody>();

  /** junction cells (3+ car-road neighbours) and the movements (from → to cell) currently inside each */
  junc = new Uint8Array(N * N); private juncVer = -1;
  /** junction movements of buses and trams (filled by the transit system every frame) */
  extJ = new Map<number, [number, number][]>();
  private jUse = new Map<number, [number, number][]>();
  private slow = new Uint8Array(N * N); private slowList: number[] = [];
  refreshJunctions() {
    if (this.juncVer === this.c.roadsVersion) return;
    this.juncVer = this.c.roadsVersion; this.junc.fill(0);
    const c = this.c;
    for (let i = 0; i < N * N; i++) {
      const x = i % N, z = (i / N) | 0;
      if (!c.isCarRoad(x, z)) continue;
      let n = 0; for (const [dx, dz] of DIRS) if (c.isCarRoad(x + dx, z + dz)) n++;
      if (n >= 3) this.junc[i] = 1;
    }
  }
  private movement(car: Car, at: number): [number, number] {
    const p = car.path, k = p.indexOf(at, Math.max(0, car.k - 1));
    return [p[Math.max(0, k - 1)], p[Math.min(p.length - 1, k + 1)]];
  }
  /** may a car doing movement m enter junction j? Only together with cars from the same side or straight oncoming traffic */
  juncFree(j: number, m: [number, number]): boolean {
    const list = [...(this.jUse.get(j) || []), ...(this.extJ.get(j) || [])]; if (!list.length) return true;
    const straight = m[0] + m[1] === 2 * j;
    for (const o of list) {
      if (o[0] === m[0]) continue;                                                     // following through
      if (straight && o[0] + o[1] === 2 * j && o[0] === m[1] && o[1] === m[0]) continue; // straight oncoming
      return false;
    }
    return true;
  }
  private jAdd(j: number, m: [number, number]) { let a = this.jUse.get(j); if (!a) this.jUse.set(j, a = []); a.push(m); }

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
      const b = { x: car.x, z: car.z, yaw: car.yaw, len: carLength(car), wid: carWidth(car), ref: car as object, pri: car.prio ? -priOf(car) : priOf(car) };
      this.carBody.set(car, b); add(b);
    }
    for (const b of this.extern) add(b);
  }
  /** put a car that just appeared into the index right away (so the next one sees it) */
  private addBody(car: Car) {
    const b = { x: car.x, z: car.z, yaw: car.yaw, len: carLength(car), wid: carWidth(car), ref: car as object, pri: car.prio ? -priOf(car) : priOf(car) };
    this.carBody.set(car, b);
    const k = Math.floor(b.x / BUCKET) * BN + Math.floor(b.z / BUCKET);
    let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(b);
  }
  /** no other vehicle in the lane around a car's spot (to pull out without driving into somebody) */
  private roomAt(car: Car, px = car.x, pz = car.z, pyaw = car.yaw): boolean {
    const bx = Math.floor(px / BUCKET), bz = Math.floor(pz / BUCKET), hx = Math.sin(pyaw), hz = Math.cos(pyaw);
    for (let ix = bx - 1; ix <= bx + 1; ix++) for (let iz = bz - 1; iz <= bz + 1; iz++) {
      const a = this.grid.get(ix * BN + iz); if (!a) continue;
      for (const o of a) {
        if (o.ref === car) continue;
        const dx = o.x - px, dz = o.z - pz, lat = Math.abs(dx * hz - dz * hx), f = Math.abs(dx * hx + dz * hz);
        if ((lat < 2.6 && f < (carLength(car) + o.len) / 2 + 1.5) || Math.hypot(dx, dz) < (carLength(car) + o.len) / 2 + 0.5) return false;
      }
    }
    return true;
  }
  /** free distance (metres, bumper to bumper) in front of a vehicle at (x, z) heading yaw.
   *  Every vehicle whose outline reaches into our driving strip counts – the car ahead in the lane as well as
   *  anything crossing or turning in front at a junction. If two vehicles are in each other's way, a fixed priority
   *  decides who goes first (emergency vehicles first), so nobody blocks forever and nobody drives into anybody. */
  gapAhead(x: number, z: number, yaw: number, len: number, self: object, look = 34, wait = 0, wid = 2.1): number {
    const selfPri = (self as Car).prio ? -priOf(self) : priOf(self);
    let gap = Infinity;
    const bx = Math.floor(x / BUCKET), bz = Math.floor(z / BUCKET), R = Math.ceil(look / BUCKET);
    for (let ix = bx - R; ix <= bx + R; ix++) for (let iz = bz - R; iz <= bz + R; iz++) {
      const a = this.grid.get(ix * BN + iz); if (!a) continue;
      for (const o of a) {
        if (o.ref === self) continue;
        const f = stripAhead(x, z, yaw, wid, o.x, o.z, o.yaw, o.len, o.wid, look + len / 2);
        if (f === Infinity || f < 0) continue;                         // not in our way (or behind our centre)
        const same = Math.cos(o.yaw - yaw) > 0.55;
        if (!same) {
          if (wait > 20) continue;                                     // emergency exit from rare gridlocks
          // are we just as much in its way? the one closer to the meeting point goes first, on a tie the priority decides
          const back = stripAhead(o.x, o.z, o.yaw, o.wid, x, z, yaw, len, wid, o.len / 2 + 12);
          if (back !== Infinity && back >= 0) {
            const mine = f - len / 2, its = back - o.len / 2;
            // never drive on when its outline is right in front of our bumper – only decide early, while there is room
            if (mine > 2.5 && (mine < its - 0.8 || (Math.abs(mine - its) <= 0.8 && o.pri > selfPri))) continue;
          }
        }
        const g = f - len / 2;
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
    const L = this.lists; L.res = []; L.work = []; L.shop = []; L.ind = []; L.fuel = []; L.parking = [];
    this.acc.clear();
    for (const b of this.c.buildings) {
      if (!b || b.abandoned) continue;
      const a = this.accessRoad(b); if (a < 0) continue;
      this.acc.set(b.id, a);
      if (b.kind === 'svc') { if (b.svc === 'fuel') L.fuel.push(b); else if (b.svc === 'parking') L.parking.push(b); if (b.cap > 0) L.work.push(b); continue; }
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

  // ------------------------------------------------------------------ gas stations & parking garages
  /** where a car stands at pump lane k (world x, z and heading) */
  pumpSpot(b: Building, k: number): [number, number, number] { const [x, z] = localToWorld(b, PUMP_X[k], 0.4); return [x, z, b.rot * Math.PI / 2]; }
  private freePump(b: Building): number {
    let sl = this.pumps.get(b.id); if (!sl) this.pumps.set(b.id, sl = [null, null, null]);
    for (let k = 0; k < sl.length; k++) { const o = sl[k]; if (!o || !o.alive || !o.fuel || o.fuel.b !== b.id || o.fuel.done) { sl[k] = null; return k; } }
    return -1;
  }
  /** a detour via the nearest gas station with a free pump (from road cell a to road cell b), or null */
  planFuel(a: number, b: number): { st: Building; slot: number; p1: Int32Array; p2: Int32Array } | null {
    this.refreshLists();
    const ax = a % N, az = (a / N) | 0, bx = b % N, bz = (b / N) | 0;
    const cand = this.lists.fuel.map((st) => { const r = this.acc.get(st.id)!; const rx = r % N, rz = (r / N) | 0; return { st, r, d: Math.abs(rx - ax) + Math.abs(rz - az) + Math.abs(rx - bx) + Math.abs(rz - bz) }; })
      .filter((o) => o.r !== a && o.r !== b && o.d < 110).sort((p, q) => p.d - q.d);
    for (const o of cand.slice(0, 3)) {
      const slot = this.freePump(o.st); if (slot < 0) continue;
      const p1 = this.findPath(a, o.r), p2 = p1 && this.findPath(o.r, b);
      if (p1 && p2 && p1.length >= 2 && p2.length >= 2) return { st: o.st, slot, p1, p2 };
    }
    return null;
  }
  /** start a trip with a stop at the pumps; the rest of the trip follows after tanking */
  startFuelTrip(plan: { st: Building; slot: number; p1: Int32Array; p2: Int32Array }, o: { cid: number; model: number; color: number; dest: number; from?: [number, number]; to?: [number, number] }): Car {
    const [x, z, yaw] = this.pumpSpot(plan.st, plan.slot);
    const car = this.startCar(plan.p1, { ...o, to: [x, z] });
    car.fuel = { b: plan.st.id, slot: plan.slot, t: 0, yaw, next: plan.p2, nextTo: o.to };
    this.pumps.get(plan.st.id)![plan.slot] = car;
    return car;
  }
  private leavePump(car: Car) {
    const f = car.fuel!; f.done = true;
    const st = this.c.buildings[f.b];
    if (st) { st.uses = (st.uses || 0) + 1; this.onRefuel?.(car, st); }
    const sl = this.pumps.get(f.b); if (sl && sl[f.slot] === car) sl[f.slot] = null;
    car.path = f.next; car.k = 0; car.t = 0; car.park = 0; car.into = undefined; car.curb = undefined; car.lane = 0; car.speed = 0; car.wait = 0;
    car.from = [car.x, car.z]; car.to = f.nextTo; car.out = 0; car.hold = true;
    this.occ[car.path[0]]++;
  }
  /** a parking garage near a destination with a free space (scale: residents per tracked citizen) */
  parkingFor(dest: Building, scale: number): Building | null {
    this.refreshLists();
    const dx = dest.x + dest.w / 2, dz = dest.z + dest.d / 2;
    let best: Building | null = null, bd = 1e9;
    for (const g of this.lists.parking) {
      const d = Math.max(Math.abs(g.x + 1 - dx), Math.abs(g.z + 1 - dz));
      if (d > 7.5 || d >= bd || ((g.uses || 0) + 1) * scale > 60) continue;
      best = g; bd = d;
    }
    return best;
  }
  /** the gate of a parking garage (cars drive in and out here) */
  gateOf(g: Building): [number, number] { return localToWorld(g, 6.1, 5.2); }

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
    this.startCar(p, { cid: -1, model: 7, color: rng.pick([0xf1f5f9, 0xffd166, 0xe63946, 0x2a9d8f]), dest: b.id, kind, from: this.doorOf(a, ra, 2.6), to: this.doorOf(b, rb, 2.6) });
  }

  /** a car starts driving along a path (citizen cars: model 0..6, truck: model 7) */
  /** a point just inside building b on the side that faces road cell `road` (drive-way / front door) */
  doorOf(b: Building, road: number, inset = 1.8): [number, number] {
    const rx = (road % N) + 0.5, rz = ((road / N) | 0) + 0.5;
    const ex = Math.min(b.x + b.w, Math.max(b.x, rx)), ez = Math.min(b.z + b.d, Math.max(b.z, rz));
    const nx = rx < b.x ? 1 : rx > b.x + b.w ? -1 : 0, nz = nx ? 0 : rz < b.z ? 1 : rz > b.z + b.d ? -1 : 0;
    const ins = Math.min(inset, (nx ? b.w : b.d) * CELL * 0.45);
    return [ex * CELL + nx * ins, ez * CELL + nz * ins];
  }
  startCar(p: Int32Array, o: { cid: number; model: number; color: number; dest: number; kind?: number; from?: [number, number]; to?: [number, number] }) {
    const kind = o.kind ?? 0;
    const car: Car = { path: p, k: 0, t: 0, speed: 0, maxSpeed: kind === 1 ? 0.75 : 0.85 + this.c.rng.next() * 0.3, kind, color: o.color,
      x: 0, y: 0, z: 0, yaw: 0, wait: 0, dest: o.dest, alive: true, cid: o.cid, model: o.model, park: 0, lane: 0, scale: 1, from: o.from, to: o.to };
    this.occ[p[0]]++;
    this.cars.push(car);
    this.place(car);
    if (o.from) { car.hold = true; car.scale = 0; car.out = 0; }            // waits in the garage until the street is free
    else if (!this.roomAt(car)) { car.hold = true; car.scale = 0; } else this.addBody(car);
    return car;
  }

  private center(i: number): [number, number] { return [((i % N) + 0.5) * CELL, (((i / N) | 0) + 0.5) * CELL]; }

  /** point + direction on the smooth curve through cell centres (quadratic Bezier between edge midpoints), with the
   *  right-hand lane offset. Long vehicles swing wide on turns towards their own lane side. */
  private curvePt(car: Car, k: number, t: number, vl: number): [number, number, number, number] {
    const p = car.path;
    const c0 = this.center(p[Math.max(0, k - 1)]), c1 = this.center(p[k]), c2 = this.center(p[Math.min(p.length - 1, k + 1)]);
    const a0: [number, number] = k === 0 ? c1 : [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
    const a1: [number, number] = k === p.length - 1 ? c1 : [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2];
    const u = 1 - t;
    const x = u * u * a0[0] + 2 * u * t * c1[0] + t * t * a1[0];
    const z = u * u * a0[1] + 2 * u * t * c1[1] + t * t * a1[1];
    let tx = 2 * u * (c1[0] - a0[0]) + 2 * t * (a1[0] - c1[0]);
    let tz = 2 * u * (c1[1] - a0[1]) + 2 * t * (a1[1] - c1[1]);
    let len = Math.hypot(tx, tz);
    if (len < 1e-6) { tx = c2[0] - c1[0]; tz = c2[1] - c1[1]; len = Math.hypot(tx, tz) || 1; } // start of the trip: face the next cell
    tx /= len; tz /= len;
    const r = this.c.road[p[k]];
    let lane = (r === 3 ? 2.6 : r === 2 ? 2.4 : 1.6) + car.lane;
    if (vl > 5.2 && k > 0 && k < p.length - 1) {
      const cross = (c1[0] - a0[0]) * (a1[1] - c1[1]) - (c1[1] - a0[1]) * (a1[0] - c1[0]);
      if (cross > 1e-6) lane *= 1 - TURN_IN * Math.min(1, (vl - 4.4) / 3.6) * Math.sin(Math.PI * t);
    }
    return [x - tz * lane, z + tx * lane, tx, tz];
  }
  /** curve point `d` metres ahead (negative: behind) of (k, t), following the path across cells */
  private along(car: Car, d: number, vl: number): [number, number, number, number] {
    const p = car.path; let k = car.k, t = car.t + d / CELL;
    while (t > 1 && k < p.length - 1) { t -= 1; k++; }
    while (t < 0 && k > 0) { t += 1; k--; }
    return this.curvePt(car, k, Math.max(0, Math.min(1, t)), vl);
  }

  /** places a vehicle on its path. Long vehicles are steered by their axles: front and rear axle both stay on the
   *  lane and the body lies between them – the rear follows inside the curve instead of swinging out over the kerb */
  private place(car: Car) {
    const p = car.path, k = car.k;
    const vl = vehicleLength(car.model);
    if (vl > 5.2) {
      const wb = vl * AXLES;
      const f = this.along(car, wb, vl), b = this.along(car, -wb, vl);
      let dx = f[0] - b[0], dz = f[1] - b[1]; const dl = Math.hypot(dx, dz);
      if (dl > 0.3) { dx /= dl; dz /= dl; car.x = (f[0] + b[0]) / 2; car.z = (f[1] + b[1]) / 2; car.yaw = Math.atan2(dx, dz); }
      else { const q = this.curvePt(car, k, car.t, vl); car.x = q[0]; car.z = q[1]; car.yaw = Math.atan2(q[2], q[3]); }
    } else {
      const q = this.curvePt(car, k, car.t, vl);
      car.x = q[0]; car.z = q[1]; car.yaw = Math.atan2(q[2], q[3]);
    }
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
    this.refreshJunctions(); this.jUse.clear();
    // a vehicle occupies a junction while any part of it is inside (long trucks reach in from the cells around it)
    for (const i of this.slowList) this.slow[i] = 0;
    this.slowList.length = 0;
    for (const car of this.cars) {
      if (car.hold || car.park > 0) continue;
      const p = car.path, k = car.k, half = carLength(car) / 2;
      if (car.speed < 1.5 && this.slow[p[k]] < 255) { if (!this.slow[p[k]]) this.slowList.push(p[k]); this.slow[p[k]]++; }
      if (this.junc[p[k]]) this.jAdd(p[k], [p[Math.max(0, k - 1)], p[Math.min(p.length - 1, k + 1)]]);
      if (k + 1 < p.length && this.junc[p[k + 1]] && car.t > stopT(car) + 0.02) this.jAdd(p[k + 1], [p[k], p[Math.min(p.length - 1, k + 2)]]);
      if (k >= 1 && this.junc[p[k - 1]] && car.t * CELL < half + 0.4) this.jAdd(p[k - 1], [p[Math.max(0, k - 2)], p[k]]);
    }
    let flow = 0, moving = 0;
    for (const car of this.cars) {
      const p = car.path;
      const cur = p[car.k];
      if (car.park > 0) { // pull over to the curb, then turn into the drive-way / garage of the destination
        car.park += dt;
        if (car.to && car.into !== undefined) {
          const [ax, az] = car.curb!, [bx, bz] = car.to, d = Math.hypot(bx - ax, bz - az) || 1;
          car.into = Math.min(1, car.into + dt * 3.2 / d);
          const e = car.into * car.into * (3 - 2 * car.into);
          car.x = ax + (bx - ax) * e; car.z = az + (bz - az) * e;
          const want = Math.atan2(bx - ax, bz - az); let dy = want - car.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; car.yaw += dy * Math.min(1, dt * 4);
          car.y = this.c.t.heightAt(car.x, car.z) + 0.12;
          if (car.into >= 1) {
            const f = car.fuel;
            if (f && !f.done) { // at the pump: line up with the lane, tank, drive on to the real destination
              f.t += dt;
              let dy2 = f.yaw - car.yaw; while (dy2 > Math.PI) dy2 -= Math.PI * 2; while (dy2 < -Math.PI) dy2 += Math.PI * 2;
              if (Math.abs(dy2) > Math.PI / 2) { dy2 += dy2 > 0 ? -Math.PI : Math.PI; }
              car.yaw += dy2 * Math.min(1, dt * 3);
              if (f.t > 5.5 || !this.c.buildings[f.b]) this.leavePump(car);
              continue;
            }
            car.alive = false; this.onArrive?.(car);
          }
          continue;
        }
        car.lane = Math.min(1.7, car.lane + dt * 1.2); car.speed = Math.max(0, car.speed - dt * 6);
        car.t = Math.min(0.92, car.t + car.speed * dt / CELL);
        this.place(car);
        if (car.to && car.park > 1.4 && car.speed < 1 && this.takeDoor(car.to, car)) { car.into = 0; car.curb = [car.x, car.z]; continue; }
        if (car.to && car.park > 12) { car.alive = false; this.onArrive?.(car); continue; } // never waits forever
        if (!car.to) {
          if (car.park > 3) car.scale = Math.max(0, 1 - (car.park - 3) * 2.5);
          if (car.park > 3.4) { car.alive = false; this.onArrive?.(car); continue; }
        }
        continue;
      }
      if (car.hold) {
        if (car.fuel?.done && car.out === 0) { // after tanking: wait at the pump until the lane is free
          const sx = car.x, sz = car.z, sy = car.yaw; this.place(car); const ok = this.roomAt(car) && this.takeDoor(car.from!, car); car.x = sx; car.z = sz; car.yaw = sy; car.y = this.c.t.heightAt(sx, sz) + 0.12;
          if (ok) { car.hold = false; this.addBody(car); } else { car.wait += dt; if (car.wait > 30) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } continue; }
        } else
        if (this.roomAt(car) && (!car.from || this.takeDoor(car.from, car))) { car.hold = false; car.scale = 1; this.addBody(car); }
        else { car.wait += dt; if (car.wait > 30) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } continue; }
      }
      if (car.out !== undefined && car.out < 1 && car.from) { // pulling out of the drive-way into the lane
        const sx = car.x, sz = car.z, sy = car.yaw;
        if (car.out === 0) { this.place(car); car.curb = [car.x, car.z]; car.x = sx; car.z = sz; car.yaw = sy; }
        const [ax, az] = car.from, [bx, bz] = car.curb!, d = Math.hypot(bx - ax, bz - az) || 1;
        // the spot in the lane must stay free; otherwise wait in the drive-way
        const pk = this.place(car), lyaw = car.yaw; void pk;
        if (car.out < 0.35 || this.roomAt(car, bx, bz, lyaw)) car.out = Math.min(1, car.out + dt * 3.2 / d);
        const e = car.out * car.out * (3 - 2 * car.out);
        car.x = ax + (bx - ax) * e; car.z = az + (bz - az) * e;
        const pathYaw = (this.place(car), car.yaw);
        const toward = Math.atan2(bx - ax, bz - az);
        let dy = pathYaw - toward; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        const w = Math.max(0, (car.out - 0.45) / 0.55);
        car.x = ax + (bx - ax) * e; car.z = az + (bz - az) * e; car.yaw = toward + dy * w;
        car.y = this.c.t.heightAt(car.x, car.z) + 0.12;
        void sx; void sz; void sy;
        const cb = this.carBody.get(car); if (cb) { cb.x = car.x; cb.z = car.z; cb.yaw = car.yaw; }
        if (car.out >= 1) { car.out = undefined; car.speed = 3; this.place(car); }
        continue;
      }
      const r = ROADS[c.road[cur]];
      if (!r || !r.cars) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); continue; } // road was demolished
      const vmax = r.speed * car.maxSpeed * 1.6 * this.speedFactor; // time compression: commutes take about an in-game hour
      // queue if the next cell is full
      let blocked = false, red = false;
      const tStop = stopT(car), committed = car.t > tStop + 0.04;
      if (car.t > tStop - 0.35 && car.k < p.length - 1) {
        const nx = p[car.k + 1], nr = ROADS[c.road[nx]];
        if (!nr || !nr.cars) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); continue; }
        // queue when the next cell is full – but never wait forever (prevents gridlock at junctions)
        if ((this.occ[nx] >= nr.capacity && car.wait < (car.prio ? 0.8 : 4)) || this.block[nx]) blocked = true;
        // junction ahead: enter only if no crossing or turning traffic is inside (no crashes in the middle)
        if (!blocked && !committed && this.junc[nx] && car.wait < 25) {
          const exit = p[Math.min(p.length - 1, car.k + 2)];
          // … and never block the box: only go if the road behind the junction is not standing still
          if (!this.juncFree(nx, [cur, exit]) || (exit !== nx && !this.junc[exit] && this.slow[exit] > 0)) blocked = true;
        }
      }
      // traffic light in front: brake early, stop exactly at the line; on yellow only if there is still room to brake
      if (lights && !blocked && !car.prio && car.t > 0.2 && car.k < p.length - 1) {
        const nx = p[car.k + 1];
        if (sg.at[nx] >= 0) {
          const st = sg.state(nx, Math.abs(nx - cur) === 1 ? 0 : 1);
          if ((st === 2 && !committed) || (st === 1 && car.t < tStop - 0.25)) { red = true; blocked = true; }
        }
      }
      // keep distance to the vehicle in front (no driving into each other, queues with real gaps)
      const len = carLength(car);
      const gap = this.gapAhead(car.x, car.z, car.yaw, len, car, 34, car.wait, carWidth(car));
      let targetV = blocked ? 0 : vmax * (this.occ[cur] > r.capacity ? 0.5 : 1);
      if (gap < Infinity) targetV = Math.min(targetV, Math.max(0, gap - 1.8) * 1.6);
      car.speed += (targetV - car.speed) * Math.min(1, dt * 2.5);
      if (gap < 2.2) car.speed = Math.min(car.speed, Math.max(0, gap - 1.0) * 2);
      const held = !blocked && gap < 4 && car.speed < 0.4;
      if (red) { if (car.wait === 0) sg.stops++; sg.waitSum += dt; }
      if (blocked && !red) this.jam[p[car.k]] += dt;
      if (blocked) { car.wait += dt; if (car.wait > 25 && !red && !car.prio && !this.block[p[Math.min(p.length - 1, car.k + 1)]]) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } }
      else if (held) { car.wait += dt; if (car.wait > 60) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); } }
      else car.wait = Math.max(0, car.wait - dt * 2);
      car.t += Math.min(car.speed * dt, Math.max(0, gap - 1.0)) / CELL;
      if (blocked && !committed && car.t > tStop) { car.t = tStop; car.speed = 0; }
      while (car.t >= 1) {
        if (car.k >= p.length - 1) { car.t = 0.6; car.park = 0.001; this.occ[cur] = Math.max(0, this.occ[cur] - 1); break; }
        this.occ[cur] = Math.max(0, this.occ[cur] - 1);
        car.k++; car.t -= 1;
        this.occ[p[car.k]]++;
        if (this.junc[p[car.k]]) this.jAdd(p[car.k], [p[car.k - 1], p[Math.min(p.length - 1, car.k + 1)]]);
        this.load[p[car.k]] += 1;
        if (car.k >= p.length - 1 && car.t > 0.5) { car.park = 0.001; this.occ[p[car.k]] = Math.max(0, this.occ[p[car.k]] - 1); break; }
      }
      if (!car.alive) continue;
      this.place(car);
      const cb = this.carBody.get(car); if (cb) { cb.x = car.x; cb.z = car.z; cb.yaw = car.yaw; }
      // flow: share of cars not stuck in a queue. Slowing down for curves and junctions, pulling out or waiting at a red
      // light is normal traffic – only a car that has been standing in a queue for a while counts as jam
      if (!red) { flow += blocked && car.wait > 1.5 ? 0 : Math.max(0.65, Math.min(1, car.speed / Math.max(1, vmax))); moving++; }
    }
    // remove arrived / stuck cars
    if (this.cars.some((x) => !x.alive)) {
      for (const car of this.cars) if (!car.alive && !car.park && car.k < car.path.length) this.occ[car.path[car.k]] = Math.max(0, this.occ[car.path[car.k]] - 1);
      this.cars = this.cars.filter((x) => x.alive);
    }
    // flow statistic (smoothed)
    // a handful of cars pulling out or turning in is no traffic jam: with few cars the value leans towards free flow
    if (moving > 0) { const n = Math.max(8, moving); this.flowSum = this.flowSum * 0.98 + ((flow + (n - moving)) / n) * 0.02 * 100; }
    else this.flowSum = this.flowSum * 0.98 + 100 * 0.02;
    c.st.trafficFlow = Math.round(this.flowSum || 100);
    c.st.cars = this.cars.length;
    // decay volume map
    const dec = Math.pow(0.5, dt / 20);
    for (let i = 0; i < this.load.length; i++) if (this.load[i] > 0.01) this.load[i] *= dec; else this.load[i] = 0;
    for (let i = 0; i < this.jam.length; i++) if (this.jam[i] > 0.01) this.jam[i] *= dec; else this.jam[i] = 0;
  }

  /** call after roads changed: cars on removed roads disappear */
  roadsChanged() {
    for (const car of this.cars) for (let k = car.k; k < car.path.length; k++) if (!this.c.isCarRoad(car.path[k] % N, (car.path[k] / N) | 0)) { car.alive = false; if (car.cid >= 0) this.onArrive?.(car); break; }
  }
}
