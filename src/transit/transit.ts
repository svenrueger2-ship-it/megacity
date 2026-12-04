// Phase 6: public transport. Lines (bus, tram, metro, train, ferry) connect stops; vehicles drive the
// route, stop, let citizens get on and off and earn fares. Buses share the road (and its jams), trams
// pass jams, trains close level crossings. Outside connections (rail/sea/air to the map edge) bring
// intercity trains, cruise ships and planes with tourists.

import { priOf } from '../city/traffic';
import { N, CELL, Road } from '../config';
import type { City, Building } from '../city/city';
import { SVC } from '../city/defs';
import type { Traffic } from '../city/traffic';
import { MODE, TMode, LINE_COLORS, CATCH } from './defs';

export interface Line {
  id: number; mode: TMode; name: string; color: number; stops: number[]; veh: number; fare: number; active: boolean;
  ridersToday: number; incToday: number; days: { r: number; i: number; e: number }[];
}
export interface Route { ok: boolean; reason: string; pts: Float32Array; cells: Int32Array; cum: Float32Array; total: number; stopS: number[] }
export interface Vehicle { line: number; s: number; v: number; dwell: number; next: number; pax: { cid: number; to: number }[]; x: number; z: number; yaw: number; wait: number; cellK: number }
interface Waiting { cid: number; to: number }
export interface Visitor { kind: 'train' | 'ship' | 'plane'; pts: Float32Array; cum: Float32Array; total: number; s: number; dir: 1 | -1; dwell: number; x: number; y: number; z: number; yaw: number; pitch: number; done: boolean; airport?: Building }
export interface Links { road: boolean; rail: Int32Array | null; sea: Int32Array | null; air: Building | null; railStation: Building | null; harbor: Building | null }

const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const center = (i: number): [number, number] => [((i % N) + 0.5) * CELL, (((i / N) | 0) + 0.5) * CELL];
const border = (i: number) => { const x = i % N, z = (i / N) | 0; return x === 0 || z === 0 || x === N - 1 || z === N - 1; };

export class Transit {
  lines: Line[] = [];
  nextId = 1;
  routes = new Map<number, Route>();
  vehicles: Vehicle[] = [];
  waiting = new Map<number, Waiting[][]>();
  visitors: Visitor[] = [];
  version = 1;
  /** trips started today by tracked citizens (modal split) */
  tripsToday = 0; transitToday = 0;
  onArrive: ((cid: number) => void) | null = null;
  private rkey = '';
  private linkKey = ''; private linkCache: Links | null = null;
  private visAcc = { train: 0, ship: 0, plane: 0 };

  constructor(public c: City, public traffic: Traffic | null = null) {}

  toJSON() { return { lines: this.lines, nextId: this.nextId }; }
  load(d?: ReturnType<Transit['toJSON']>) {
    this.lines = d?.lines || []; this.nextId = d?.nextId || 1;
    this.vehicles = []; this.waiting.clear(); this.visitors = []; this.routes.clear(); this.rkey = ''; this.version++;
  }

  // ------------------------------------------------------------------ stops & routes
  isStop(b: Building | null | undefined, mode: TMode) { return !!b && b.kind === 'svc' && SVC[b.svc]?.tr?.mode === mode && SVC[b.svc].tr!.role === 'stop'; }
  hasDepot(mode: TMode) { const d = MODE[mode].depot; return !d || this.c.buildings.some((b) => b && b.svc === d); }
  /** grid cell where a vehicle of this mode halts for a stop */
  anchor(b: Building, mode: TMode): number {
    const c = this.c;
    if (mode === 'metro') return (b.z + (b.d >> 1)) * N + b.x + (b.w >> 1);
    if ((mode === 'bus' || mode === 'tram') && this.traffic) return this.traffic.accessRoadOf(b);
    for (let z = b.z - 1; z <= b.z + b.d; z++) for (let x = b.x - 1; x <= b.x + b.w; x++) {
      if (!c.inside(x, z) || (x >= b.x && x < b.x + b.w && z >= b.z && z < b.z + b.d)) continue;
      const i = z * N + x;
      if (mode === 'train' && (c.road[i] === Road.Rail || c.road[i] === Road.Crossing)) return i;
      if (mode === 'ferry' && c.t.isWater(x, z) && !c.road[i]) return i;
    }
    return -1;
  }
  /** BFS over a cell predicate */
  private bfs(from: number[], ok: (i: number) => boolean, goal: (i: number) => boolean, limit = 70000): Int32Array | null {
    const came = new Int32Array(N * N).fill(-2), q: number[] = [];
    for (const f of from) { came[f] = -1; q.push(f); }
    for (let h = 0; h < q.length && h < limit; h++) {
      const i = q[h];
      if (goal(i)) { const out: number[] = []; for (let v = i; v !== -1; v = came[v]) out.push(v); return Int32Array.from(out.reverse()); }
      const x = i % N, z = (i / N) | 0;
      for (const [dx, dz] of NB) { const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const j = nz * N + nx; if (came[j] === -2 && ok(j)) { came[j] = i; q.push(j); } }
    }
    return null;
  }
  private leg(mode: TMode, a: number, b: number): Int32Array | null {
    const c = this.c;
    if (a === b) return Int32Array.from([a]);
    if (mode === 'bus' || mode === 'tram') return this.traffic ? this.traffic.findPath(a, b) : null;
    if (mode === 'train') return this.bfs([a], (i) => c.road[i] === Road.Rail || c.road[i] === Road.Crossing, (i) => i === b);
    if (mode === 'ferry') return this.bfs([a], (i) => c.t.isWater(i % N, (i / N) | 0) && !c.road[i], (i) => i === b);
    // metro: straight underground
    const [ax, az] = [a % N, (a / N) | 0], [bx, bz] = [b % N, (b / N) | 0], n = Math.max(Math.abs(bx - ax), Math.abs(bz - az));
    const out: number[] = []; for (let k = 0; k <= n; k++) out.push(Math.round(az + (bz - az) * k / n) * N + Math.round(ax + (bx - ax) * k / n));
    return Int32Array.from(out);
  }
  route(l: Line): Route {
    const key = `${this.c.roadsVersion}/${this.c.buildVersion}/${this.version}`;
    if (key !== this.rkey) { this.routes.clear(); this.rkey = key; }
    let r = this.routes.get(l.id);
    if (r) return r;
    const fail = (reason: string): Route => ({ ok: false, reason, pts: new Float32Array(0), cells: new Int32Array(0), cum: new Float32Array(0), total: 0, stopS: [] });
    const stops = l.stops.map((id) => this.c.buildings[id]);
    if (stops.length < 2) r = fail('Mindestens 2 Haltestellen');
    else if (stops.some((b) => !this.isStop(b, l.mode))) r = fail('Eine Haltestelle wurde abgerissen');
    else {
      const anchors = stops.map((b) => this.anchor(b!, l.mode));
      if (anchors.some((a) => a < 0)) r = fail(l.mode === 'train' ? 'Bahnhof ohne Gleis' : l.mode === 'ferry' ? 'Hafen ohne Wasser' : 'Haltestelle ohne Straße');
      else {
        const cells: number[] = [], stopK: number[] = [];
        let bad = '';
        for (let k = 0; k < anchors.length && !bad; k++) {
          const p = this.leg(l.mode, anchors[k], anchors[(k + 1) % anchors.length]);
          if (!p) { bad = `Keine Verbindung von ${SVC[stops[k]!.svc].name} ${k + 1} zu ${(k + 1) % anchors.length + 1}`; break; }
          stopK.push(cells.length);
          for (let i = 0; i < p.length - 1; i++) cells.push(p[i]);
        }
        if (bad) r = fail(bad);
        else {
          const pts = new Float32Array(cells.length * 2 + 2), cum = new Float32Array(cells.length + 1);
          cells.forEach((i, k) => { const [x, z] = center(i); pts[k * 2] = x; pts[k * 2 + 1] = z; });
          pts[cells.length * 2] = pts[0]; pts[cells.length * 2 + 1] = pts[1];
          for (let k = 1; k <= cells.length; k++) cum[k] = cum[k - 1] + Math.hypot(pts[k * 2] - pts[k * 2 - 2], pts[k * 2 + 1] - pts[k * 2 - 1]);
          r = { ok: true, reason: '', pts, cells: Int32Array.from(cells), cum, total: cum[cells.length], stopS: stopK.map((k) => cum[k]) };
        }
      }
    }
    this.routes.set(l.id, r);
    return r;
  }

  // ------------------------------------------------------------------ lines
  createLine(mode: TMode, stops: number[]): Line {
    const n = this.lines.filter((l) => l.mode === mode).length + 1;
    const l: Line = { id: this.nextId++, mode, name: `${MODE[mode].line} ${n}`, color: LINE_COLORS[(this.lines.length + (mode === 'bus' ? 0 : 3)) % LINE_COLORS.length], stops, veh: Math.min(3, Math.max(1, Math.ceil(stops.length / 2))), fare: MODE[mode].fare, active: true, ridersToday: 0, incToday: 0, days: [] };
    this.lines.push(l); this.version++;
    return l;
  }
  deleteLine(l: Line) {
    for (const v of this.vehicles.filter((x) => x.line === l.id)) for (const p of v.pax) this.onArrive?.(p.cid);
    for (const st of this.waiting.get(l.id) || []) for (const w of st) this.onArrive?.(w.cid);
    this.lines = this.lines.filter((x) => x !== l); this.waiting.delete(l.id); this.vehicles = this.vehicles.filter((v) => v.line !== l.id); this.version++;
  }
  lineState(l: Line): string {
    if (!l.active) return 'pausiert';
    const r = this.route(l); if (!r.ok) return r.reason;
    if (!this.hasDepot(l.mode)) return `Braucht ${SVC[MODE[l.mode].depot!].name}`;
    if (l.veh <= 0) return 'Keine Fahrzeuge';
    return '';
  }
  linesAt(b: Building) { return this.lines.filter((l) => l.stops.includes(b.id)); }
  waitingAt(b: Building) { let n = 0; for (const l of this.linesAt(b)) l.stops.forEach((id, k) => { if (id === b.id) n += this.waiting.get(l.id)?.[k]?.length || 0; }); return n; }

  /** best line for a trip between two buildings (walking ≤ CATCH cells to both stops) */
  trip(from: Building, to: Building): { line: Line; a: number; b: number } | null {
    let best: { line: Line; a: number; b: number } | null = null, bd = 1e9;
    const d = (b: Building, s: Building) => Math.abs(b.x - s.x) + Math.abs(b.z - s.z);
    for (const l of this.lines) {
      if (this.lineState(l)) continue;
      let a = -1, b = -1, da = 1e9, db = 1e9;
      l.stops.forEach((id, k) => { const s = this.c.buildings[id]; if (!s) return; const r = Math.min(CATCH + 2, SVC[s.svc].radius); const x = d(from, s), y = d(to, s); if (x <= r && x < da) { da = x; a = k; } if (y <= r && y < db) { db = y; b = k; } });
      if (a < 0 || b < 0 || a === b) continue;
      const score = da + db - (MODE[l.mode].speed / 10);
      if (score < bd) { bd = score; best = { line: l, a, b }; }
    }
    return best;
  }
  wait(t: { line: Line; a: number; b: number }, cid: number) {
    let w = this.waiting.get(t.line.id);
    if (!w || w.length !== t.line.stops.length) { w = t.line.stops.map(() => []); this.waiting.set(t.line.id, w); }
    w[t.a].push({ cid, to: t.b });
    this.transitToday++;
  }
  /** citizen gave up / was handled elsewhere */
  forget(cid: number) {
    for (const w of this.waiting.values()) for (const st of w) { const i = st.findIndex((x) => x.cid === cid); if (i >= 0) st.splice(i, 1); }
    for (const v of this.vehicles) { const i = v.pax.findIndex((x) => x.cid === cid); if (i >= 0) v.pax.splice(i, 1); }
  }

  // ------------------------------------------------------------------ outside connections
  links(): Links {
    const c = this.c, key = `${c.roadsVersion}/${c.buildVersion}`;
    if (this.linkCache && key === this.linkKey) return this.linkCache;
    this.linkKey = key;
    let road = false;
    for (let k = 0; k < N && !road; k++) for (const i of [k, (N - 1) * N + k, k * N, k * N + N - 1]) if (c.road[i] && c.isCarRoad(i % N, (i / N) | 0)) { road = true; break; }
    let rail: Int32Array | null = null, sea: Int32Array | null = null, railStation: Building | null = null, harbor: Building | null = null;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'svc') continue;
      if (!rail && b.svc === 'trainstation') { const a = this.anchor(b, 'train'); if (a >= 0) { const p = this.bfs([a], (i) => c.road[i] === Road.Rail || c.road[i] === Road.Crossing, border); if (p) { rail = p.reverse(); railStation = b; } } }
      if (!sea && b.svc === 'harbor') { const a = this.anchor(b, 'ferry'); if (a >= 0) { const p = this.bfs([a], (i) => c.t.isWater(i % N, (i / N) | 0) && !c.road[i], border); if (p) { sea = p.reverse(); harbor = b; } } }
    }
    const air = c.buildings.find((b) => b && b.svc === 'airport') || null;
    this.linkCache = { road, rail, sea, air, railStation, harbor };
    return this.linkCache;
  }
  /** tourism multiplier from outside connections */
  connectionFactor(): number { const L = this.links(); return 0.55 + (L.road ? 0.45 : 0) + (L.rail ? 0.5 : 0) + (L.sea ? 0.35 : 0) + (L.air ? 0.9 : 0); }

  // ------------------------------------------------------------------ simulation
  update(dt: number) {
    if (dt <= 0) return;
    const c = this.c, tr = this.traffic;
    if (tr) { tr.block.fill(0); tr.extern = []; tr.extJ.clear(); tr.refreshJunctions(); }
    // keep vehicle count per line
    for (const l of this.lines) {
      const r = this.route(l), ok = !this.lineState(l);
      const mine = this.vehicles.filter((v) => v.line === l.id);
      if (!ok) { for (const v of mine) { for (const p of v.pax) this.onArrive?.(p.cid); this.releaseCell(v); } this.vehicles = this.vehicles.filter((v) => v.line !== l.id); continue; }
      for (let k = mine.length; k < l.veh; k++) this.vehicles.push({ line: l.id, s: (r.total * k) / Math.max(1, l.veh), v: 0, dwell: 0, next: 0, pax: [], x: 0, z: 0, yaw: 0, wait: 0, cellK: -1 });
      if (mine.length > l.veh) { const drop = mine.slice(l.veh); for (const v of drop) { for (const p of v.pax) this.onArrive?.(p.cid); this.releaseCell(v); } this.vehicles = this.vehicles.filter((v) => !drop.includes(v)); }
    }
    for (const v of this.vehicles) {
      const l = this.lines.find((x) => x.id === v.line)!, r = this.route(l), M = MODE[l.mode];
      if (!r.ok || !r.total) continue;
      if (v.next >= r.stopS.length || v.cellK < 0) { // (re)initialise: next stop ahead of s
        v.next = r.stopS.findIndex((s) => s >= v.s - 0.01); if (v.next < 0) v.next = 0;
      }
      if (v.dwell > 0) {
        v.dwell -= dt; if (v.dwell <= 0) v.next = (v.next + 1) % r.stopS.length; this.place(v, r, l);
        if (tr && l.mode === 'bus') this.busJunctions(v, r);
        if (tr && (l.mode === 'bus' || l.mode === 'tram')) tr.extern.push({ x: v.x, z: v.z, yaw: v.yaw, len: l.mode === 'bus' ? 11 : 23.6, wid: 2.6, ref: v, pri: priOf(v) });
        continue;
      }
      let vmax = M.speed * (l.mode === 'bus' ? (tr?.speedFactor ?? 1) : l.mode === 'tram' ? Math.max(0.75, tr?.speedFactor ?? 1) : 1) * 1.6;
      // bus: queue in traffic like a car
      const k = this.kAt(r, v.s), cell = r.cells[k];
      let stopAt = Infinity;
      if (l.mode === 'bus' && tr) {
        const nk = (k + 1) % r.cells.length, nx = r.cells[nk];
        const frac = (v.s - r.cum[k]) / Math.max(0.01, r.cum[k + 1] - r.cum[k]);
        const nnx = r.cells[(k + 2) % r.cells.length];
        const jBlocked = nx !== cell && tr.junc[nx] && frac < 0.27 && !tr.juncFree(nx, [cell, nnx]) && v.wait < 25;
        if (jBlocked) stopAt = r.cum[k] + 0.27 * (r.cum[k + 1] - r.cum[k]) - v.s;
        if ((frac > 0.55 && nx !== cell && ((tr.occ[nx] >= 3 && v.wait < 4) || tr.block[nx])) || jBlocked) { vmax = 0; v.wait += dt; } else v.wait = Math.max(0, v.wait - dt);
        this.busJunctions(v, r);
        if (k !== v.cellK) { this.releaseCell(v); tr.occ[cell]++; tr.load[cell] += 1; v.cellK = k; }
      } else v.cellK = k;
      // brake for the next stop
      const target = r.stopS[v.next];
      let dist = target - v.s; if (dist < -0.01) dist += r.total;
      vmax = Math.min(vmax, Math.max(2, Math.sqrt(2 * 2.2 * Math.max(0, dist)) + 1));
      // buses and trams keep distance to cars in front of them
      let gap = Infinity;
      const len = l.mode === 'bus' ? 11 : l.mode === 'tram' ? 23.6 : 0;
      if (tr && len) { gap = tr.gapAhead(v.x, v.z, v.yaw, len, v, 34, v.wait, 2.6); if (gap < Infinity) vmax = Math.min(vmax, Math.max(0, gap - 2) * 1.5); }
      v.v += (vmax - v.v) * Math.min(1, dt * 2);
      const step = Math.min(v.v * dt, Math.max(0, gap - 1.2), Math.max(0, stopAt));
      if (len && gap < 3 && v.v < 0.4) v.wait += dt;
      if (step >= dist) { v.s = target; v.v = 0; this.exchange(v, l); }
      else { v.s += step; if (v.s >= r.total) v.s -= r.total; }
      // trains close level crossings around them
      if (l.mode === 'train' && tr) for (let o = -2; o <= 3; o++) { const ci = r.cells[(k + o + r.cells.length) % r.cells.length]; if (c.road[ci] === Road.Crossing) tr.block[ci] = 1; }
      this.place(v, r, l);
      if (tr && len) tr.extern.push({ x: v.x, z: v.z, yaw: v.yaw, len, wid: 2.6, ref: v, pri: priOf(v) });
    }
    this.visitorsTick(dt);
  }
  /** a bus occupies the junction it is in (and the one its nose / tail reaches into) */
  private busJunctions(v: Vehicle, r: Route) {
    const tr = this.traffic!, n = r.cells.length, k = this.kAt(r, v.s), cell = r.cells[k];
    const frac = (v.s - r.cum[k]) / Math.max(0.01, r.cum[k + 1] - r.cum[k]);
    const at = (o: number) => r.cells[((k + o) % n + n) % n];
    const addJ = (j: number, m: [number, number]) => { let a = tr.extJ.get(j); if (!a) tr.extJ.set(j, a = []); a.push(m); };
    if (tr.junc[cell]) addJ(cell, [at(-1), at(1)]);
    if (at(1) !== cell && tr.junc[at(1)] && frac >= 0.27) addJ(at(1), [cell, at(2)]);
    if (tr.junc[at(-1)] && frac < 0.7) addJ(at(-1), [at(-2), cell]);
  }
  private releaseCell(v: Vehicle) {
    const l = this.lines.find((x) => x.id === v.line); if (!l || l.mode !== 'bus' || !this.traffic || v.cellK < 0) return;
    const r = this.route(l); const cell = r.cells[v.cellK]; if (cell !== undefined) this.traffic.occ[cell] = Math.max(0, this.traffic.occ[cell] - 1);
    v.cellK = -1;
  }
  private kAt(r: Route, s: number) { let lo = 0, hi = r.cells.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.cum[m] <= s) lo = m; else hi = m - 1; } return lo; }
  private place(v: Vehicle, r: Route, l: Line) {
    const k = this.kAt(r, v.s), t = (v.s - r.cum[k]) / Math.max(0.01, r.cum[k + 1] - r.cum[k]);
    const x0 = r.pts[k * 2], z0 = r.pts[k * 2 + 1], x1 = r.pts[k * 2 + 2], z1 = r.pts[k * 2 + 3];
    let dx = x1 - x0, dz = z1 - z0; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const lane = l.mode === 'bus' ? 1.7 : l.mode === 'tram' ? 1.1 : 0;
    v.x = x0 + (x1 - x0) * t - dz * lane; v.z = z0 + (z1 - z0) * t + dx * lane;
    const yaw = Math.atan2(dx, dz); let d = yaw - v.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; v.yaw += d * 0.25;
  }
  /** passengers get off and on at the stop v.next */
  private exchange(v: Vehicle, l: Line) {
    const j = v.next, M = MODE[l.mode], scale = this.scale();
    const off = v.pax.filter((p) => p.to === j);
    v.pax = v.pax.filter((p) => p.to !== j);
    for (const p of off) this.onArrive?.(p.cid);
    const w = this.waiting.get(l.id)?.[j] || [];
    const free = Math.max(0, Math.floor(M.cap / Math.max(1, scale)) - v.pax.length);
    const on = w.splice(0, free);
    for (const p of on) { v.pax.push(p); l.ridersToday += scale; const fare = l.fare * scale; l.incToday += fare; if (!this.c.sandbox) this.c.money += fare; }
    v.dwell = 3 + Math.min(6, (off.length + on.length) * 0.3);
  }
  /** residents per tracked citizen (set by the game) */
  scale = () => 1;

  /** daily costs & statistics */
  day() {
    const c = this.c, st = c.st;
    let r30 = 0, i30 = 0, e30 = 0;
    for (const l of this.lines) {
      const ok = !this.lineState(l);
      const e = ok ? l.veh * MODE[l.mode].upkeep / 30 * c.priceIndex : 0;
      if (!c.sandbox) c.money -= e;
      l.days.push({ r: Math.round(l.ridersToday), i: Math.round(l.incToday), e: Math.round(e) }); if (l.days.length > 30) l.days.shift();
      l.ridersToday = 0; l.incToday = 0;
      for (const d of l.days) { r30 += d.r; i30 += d.i; e30 += d.e; }
    }
    st.transitRiders = r30; st.transitIncome = i30; st.transitCost = e30;
    st.transitShare = this.tripsToday > 0 ? Math.round(this.transitToday / this.tripsToday * 100) : st.transitShare || 0;
    if (this.tripsToday > 20) { this.tripsToday *= 0.5; this.transitToday *= 0.5; }
  }

  // ------------------------------------------------------------------ visitors (intercity trains, cruise ships, planes)
  private mkPath(cells: Int32Array): { pts: Float32Array; cum: Float32Array; total: number } {
    const pts = new Float32Array(cells.length * 2), cum = new Float32Array(cells.length);
    cells.forEach((i, k) => { const [x, z] = center(i); pts[k * 2] = x; pts[k * 2 + 1] = z; if (k) cum[k] = cum[k - 1] + Math.hypot(x - pts[k * 2 - 2], z - pts[k * 2 - 1]); });
    return { pts, cum, total: cum[cells.length - 1] || 0 };
  }
  private visitorsTick(dt: number) {
    const L = this.links(), tod = this.c.tod;
    const day = tod > 5 && tod < 23.5;
    if (L.rail && L.rail.length > 3 && (this.visAcc.train += dt) > 45 && day && !this.visitors.some((v) => v.kind === 'train')) { this.visAcc.train = 0; this.visitors.push({ kind: 'train', ...this.mkPath(L.rail), s: 0, dir: 1, dwell: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, done: false }); }
    if (L.sea && L.sea.length > 3 && (this.visAcc.ship += dt) > 80 && !this.visitors.some((v) => v.kind === 'ship')) { this.visAcc.ship = 0; this.visitors.push({ kind: 'ship', ...this.mkPath(L.sea), s: 0, dir: 1, dwell: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, done: false }); }
    if (L.air && (this.visAcc.plane += dt) > (this.c.wx.cur.type === 'nebel' ? 90 : 38) && this.visitors.filter((v) => v.kind === 'plane').length < 2) { this.visAcc.plane = 0; this.visitors.push(this.planePath(L.air)); }
    const tr = this.traffic;
    for (const v of this.visitors) {
      if (v.dwell > 0) { v.dwell -= dt; if (v.dwell <= 0) v.dir = -1; continue; }
      const sp = v.kind === 'train' ? 30 : v.kind === 'ship' ? 7 : 0;
      if (v.kind === 'plane') { this.planeTick(v, dt); continue; }
      const toEnd = v.dir > 0 ? v.total - v.s : v.s;
      const speed = Math.min(sp, Math.max(3, Math.sqrt(2 * 1.5 * toEnd)));
      v.s += v.dir * speed * dt;
      if (v.dir > 0 && v.s >= v.total) { v.s = v.total; v.dwell = v.kind === 'train' ? 10 : 25; }
      if (v.dir < 0 && v.s <= 0) v.done = true;
      this.placeVisitor(v);
      if (v.kind === 'train' && tr) { const k = this.kIdx(v); for (let o = -2; o <= 3; o++) { const i = this.cellOf(v, k + o); if (i >= 0 && this.c.road[i] === Road.Crossing) tr.block[i] = 1; } }
    }
    if (this.visitors.some((v) => v.done)) this.visitors = this.visitors.filter((v) => !v.done);
  }
  private kIdx(v: Visitor) { let k = 0; while (k < v.cum.length - 2 && v.cum[k + 1] < v.s) k++; return k; }
  private cellOf(v: Visitor, k: number) { if (k < 0 || k * 2 + 1 >= v.pts.length) return -1; return Math.floor(v.pts[k * 2 + 1] / CELL) * N + Math.floor(v.pts[k * 2] / CELL); }
  private placeVisitor(v: Visitor) {
    const k = this.kIdx(v), t = Math.max(0, Math.min(1, (v.s - v.cum[k]) / Math.max(0.01, v.cum[k + 1] - v.cum[k])));
    const x0 = v.pts[k * 2], z0 = v.pts[k * 2 + 1], x1 = v.pts[k * 2 + 2] ?? x0, z1 = v.pts[k * 2 + 3] ?? z0;
    v.x = x0 + (x1 - x0) * t; v.z = z0 + (z1 - z0) * t;
    const yaw = Math.atan2(x1 - x0, z1 - z0) + (v.dir < 0 ? Math.PI : 0); let d = yaw - v.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; v.yaw += d * 0.15;
  }
  /** scripted flight: approach from the map edge, land, taxi, wait, take off */
  private planePath(a: Building): Visitor {
    const yaw = a.rot * Math.PI / 2, ax = Math.cos(yaw), az = -Math.sin(yaw), sx = Math.sin(yaw), sz = Math.cos(yaw);
    const Ll = SVC.airport.w * CELL, Dl = SVC.airport.d * CELL;
    const cx = (a.x + a.w / 2) * CELL + sx * Dl * 0.22, cz = (a.z + a.d / 2) * CELL + sz * Dl * 0.22;
    const pts: number[] = [];
    const P = (u: number, h: number) => [cx + ax * (u - Ll / 2), h, cz + az * (u - Ll / 2)];
    const L = Ll, far = 1400;
    // approach, touchdown, rollout, back to terminal, takeoff, climb
    for (const [u, h] of [[-far, 260], [-far * 0.5, 120], [-60, 14], [L * 0.12, 0.6], [L * 0.8, 0.6], [L * 0.5, 0.6], [L * 0.12, 0.6], [L * 0.9, 0.6], [L + 240, 60], [L + far, 300]] as [number, number][]) pts.push(...P(u, h));
    const p3 = new Float32Array(pts), cum = new Float32Array(p3.length / 3);
    for (let k = 1; k < cum.length; k++) cum[k] = cum[k - 1] + Math.hypot(p3[k * 3] - p3[k * 3 - 3], p3[k * 3 + 2] - p3[k * 3 - 1]);
    return { kind: 'plane', pts: p3, cum, total: cum[cum.length - 1], s: 0, dir: 1, dwell: 0, x: p3[0], y: p3[1], z: p3[2], yaw: 0, pitch: 0, done: false, airport: a };
  }
  private planeTick(v: Visitor, dt: number) {
    const n = v.cum.length;
    let k = 0; while (k < n - 2 && v.cum[k + 1] < v.s) k++;
    // speeds per leg: approach fast, roll out slow, taxi slow, take off fast
    const legSpeed = [70, 55, 45, 28, 8, 8, 32, 50, 75][k] ?? 70;
    if (k === 5 && !v.pitch) { v.dwell = 14; v.pitch = 1; v.dir = 1; return; } // at the terminal
    v.s += legSpeed * dt;
    if (v.s >= v.total) { v.done = true; return; }
    const t = Math.max(0, Math.min(1, (v.s - v.cum[k]) / Math.max(0.01, v.cum[k + 1] - v.cum[k])));
    const a = k * 3, b = a + 3;
    v.x = v.pts[a] + (v.pts[b] - v.pts[a]) * t; v.z = v.pts[a + 2] + (v.pts[b + 2] - v.pts[a + 2]) * t;
    const gy = this.c.t.heightAt(v.x, v.z);
    v.y = Math.max(gy + 0.6, (v.airport ? this.c.t.cellAvg(v.airport.x, v.airport.z) : gy) + v.pts[a + 1] + (v.pts[b + 1] - v.pts[a + 1]) * t);
    const dx = v.pts[b] - v.pts[a], dz = v.pts[b + 2] - v.pts[a + 2];
    if (Math.hypot(dx, dz) > 0.1) v.yaw = Math.atan2(dx, dz);
    (v as Visitor & { climb?: number }).climb = Math.atan2(v.pts[b + 1] - v.pts[a + 1], Math.hypot(dx, dz) || 1);
  }
  /** stops near a cell (coverage overlay) */
  coverage(): Float32Array {
    const f = new Float32Array(N * N);
    const served = new Set<number>(); for (const l of this.lines) if (!this.lineState(l)) for (const id of l.stops) served.add(id);
    for (const id of served) {
      const b = this.c.buildings[id]; if (!b) continue; const r = SVC[b.svc].radius;
      for (let z = Math.max(0, b.z - r); z <= Math.min(N - 1, b.z + r); z++) for (let x = Math.max(0, b.x - r); x <= Math.min(N - 1, b.x + r); x++) { const d = Math.abs(x - b.x) + Math.abs(z - b.z); if (d <= r) f[z * N + x] = Math.max(f[z * N + x], 1 - d / (r + 1)); }
    }
    return f;
  }
}
