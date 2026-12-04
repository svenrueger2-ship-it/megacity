// City state + player actions (roads, zones, services, props, bulldozer). Pure data, no rendering.

import { N, CELL, Zone, Road, ROADS, START_YEAR, WATER_LEVEL, PLOTS, PLOT_CELLS } from '../config';
import { Terrain } from '../world/terrain';
import { SVC, ZONE_COST, PROP, UNLOCK_ROAD, UNLOCK_ZONE, MONTHS, seasonOfMonth, LoanDef, plotPrice } from './defs';
import { Rng } from '../core/rng';
import { Leisure, isPath } from '../park/leisure';

/** attractions with a queue get one fixed entrance point that the park path must reach */
export function hasEntrance(svc: string): boolean { const k = SVC[svc]?.pk?.kind; return k === 'ride' || k === 'show' || k === 'zoohouse' || k === 'extra'; }
import { Weather } from './weather';
import { Transit } from '../transit/transit';

export interface Building {
  id: number; kind: 'zone' | 'svc';
  type: number;          // zone type (kind zone)
  svc: string;           // service id (kind svc)
  x: number; z: number; w: number; d: number; rot: number;
  level: number; occ: number; cap: number;
  powered: boolean; watered: boolean; happy: number;
  lowDays: number; abandoned: boolean; abandonDays: number;
  born: number; seed: number; variant: number;
  /** last computed explanation of the happiness value (transparent economy) */
  why: [string, number][];
  // phase 3
  /** gas station: refuels so far; parking garage: parked cars (tracked citizens) */
  uses?: number;
  garbage?: number; sewered?: boolean; edu?: number; wealth?: number; needs?: number[]; fill?: number;
  // phase 4/5: attraction settings (price, open/closed, statistics, reliability)
  pk?: { price: number; closed: boolean; riders: number; income: number; rel: number; down: number };
  /** park attractions: the one cell (outside the footprint) where the path must connect – entrance and exit */
  ent?: number;
}
export interface Prop { id: number; type: string; x: number; z: number; rot: number }
export interface Loan extends LoanDef { left: number; payment: number }
export interface Notice { id: number; day: number; text: string; kind: 'info' | 'good' | 'warn' | 'bad' }

export type Mode = 'sandbox' | 'karriere';

/** autopilot state: on/off, speed (0 slow, 1 normal, 2 fast), may buy land, grid anchor, centre, industry direction, log */
export interface AiState { on: boolean; speed: number; buy: boolean; ox: number; oz: number; cx: number; cz: number; ang: number; acts: number; log: { day: number; text: string }[]; bad: number[] }
export function newAi(): AiState { return { on: false, speed: 1, buy: true, ox: -1, oz: -1, cx: -1, cz: -1, ang: 0, acts: 0, log: [], bad: [] }; }

export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const; // rot 0..3: building faces +z, +x, -z, -x

export class City {
  t: Terrain;
  name = 'Neustadt';
  mode: Mode = 'karriere';
  road = new Uint8Array(N * N);
  zone = new Uint8Array(N * N);
  bld = new Int32Array(N * N).fill(-1);
  acc = new Uint8Array(N * N).fill(255);   // distance to a zoneable car road (cells)
  accDir = new Uint8Array(N * N);           // direction to the road (rot)
  buildings: (Building | null)[] = [];
  props: Prop[] = [];
  nextProp = 1;

  money = 70000;
  taxes = [0, 10, 10, 10, 10, 8, 10];          // per zone type (%)
  serviceBudget = 100;                      // % funding of services
  loans: Loan[] = [];
  day = 0;           // calendar days since 1.1.START_YEAR
  tod = 8;           // visible time of day (hours)
  milestone = 0;     // index of next milestone
  rng = new Rng(12345);
  notices: Notice[] = [];
  noticeId = 1;
  /** owned land plots (PLOTS × PLOTS) */
  owned = new Uint8Array(PLOTS * PLOTS);
  /** road deck height of tunnel cells */
  tunnelH = new Float32Array(N * N);
  /** active ordinances */
  policies: Record<string, boolean> = {};
  // economy (phase 3)
  priceIndex = 1; wageIndex = 1; inflation = 0.02; phase: 'normal' | 'boom' | 'crisis' = 'normal'; phaseMonths = 0;
  /** simulation panel: fixed season (-1 = follows the calendar) and stopped clock */
  seasonLock = -1; todLock = false;
  /** KI-Baumeister (autopilot) settings and memory */
  ai: AiState = newAi();
  /** traffic lights: 0 off, 1 fixed cycle, 2 adaptive (KI-Ampeln) */
  signalMode = 2;
  /** Stadtleben: passer-by density 0..2, random events, event messages */
  life: { dens: number; events: boolean; news: boolean } = { dens: 1, events: true, news: true };
  plotsVersion = 1;
  roadsVersion = 1;   // bumps when the road network changes (traffic re-routes)
  zonesVersion = 1;
  buildVersion = 1;   // bumps when buildings change (renderer)
  propsVersion = 1;

  // statistics (filled by sim)
  st = {
    pop: 0, workers: 0, jobs: 0, unemployment: 0, happy: 50,
    jobsBy: [0, 0, 0, 0, 0, 0], capBy: [0, 0, 0, 0, 0, 0],
    demand: [0, 0, 0, 0, 0, 0],
    powerCap: 0, powerUse: 0, waterCap: 0, waterUse: 0,
    incomeM: 0, expenseM: 0, incomeBy: { res: 0, com: 0, ind: 0, office: 0, farm: 0 }, expenseBy: { roads: 0, services: 0, loans: 0 },
    trafficFlow: 100, cars: 0, buildings: 0, tourism: 0,
    garbageProd: 0, garbageCap: 0, garbageUncollected: 0, landfillFill: 0, landfillCap: 0,
    sewage: 0, sewageCap: 0, healthCap: 0, health: 0,
    edu: [0, 0, 0, 0], classes: [0, 0, 0], needs: [0, 0, 0, 0, 0, 0, 0, 0],
    wage: 2400, landPrice: 120, realEstate: 100, tourists: 0, tourismIncome: 0, policyCost: 0,
    incomeLeisure: 0, incomeParks: 0, expenseParks: 0, transitRiders: 0, transitIncome: 0, transitCost: 0, transitShare: 0, attraction: 0, touristsBy: [0, 0, 0, 0] as number[],
    history: [] as { day: number; pop: number; money: number; happy: number }[],
  };

  /** theme parks, zoos, coasters, animals */
  lz: Leisure = new Leisure(this);
  /** weather & events */
  wx: Weather = new Weather(this);
  /** public transport lines & outside connections */
  tr: Transit = new Transit(this);

  constructor(t: Terrain) { this.t = t; }

  // ------------------------------------------------------------------ helpers
  idx(x: number, z: number) { return z * N + x; }
  inside(x: number, z: number) { return x >= 0 && z >= 0 && x < N && z < N; }
  isCarRoad(x: number, z: number) { if (!this.inside(x, z)) return false; const r = this.road[z * N + x]; return r > 0 && ROADS[r].cars; }
  get sandbox() { return this.mode === 'sandbox'; }
  get month() { return Math.floor(this.day / 30) % 12; }
  get year() { return START_YEAR + Math.floor(this.day / 360); }
  get season() { return this.seasonLock >= 0 ? this.seasonLock : seasonOfMonth(this.month); }
  dateString() { return `${(this.day % 30) + 1}. ${MONTHS[this.month]} ${this.year}`; }
  canAfford(c: number) { return this.sandbox || this.money >= c; }
  /** building costs follow inflation */
  price(c: number) { return Math.round(c * this.priceIndex); }
  policy(id: string) { return !!this.policies[id]; }
  // ------------------------------------------------------------------ land plots
  plotOf(x: number, z: number) { return Math.floor(z / PLOT_CELLS) * PLOTS + Math.floor(x / PLOT_CELLS); }
  ownedCell(x: number, z: number) { return this.sandbox || (this.inside(x, z) && this.owned[this.plotOf(x, z)] === 1); }
  ownedCount() { let n = 0; for (const o of this.owned) n += o; return n; }
  plotNeighbourOwned(p: number) { const px = p % PLOTS, pz = (p / PLOTS) | 0; return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => { const x = px + dx, z = pz + dz; return x >= 0 && z >= 0 && x < PLOTS && z < PLOTS && this.owned[z * PLOTS + x]; }); }
  nextPlotPrice() { return plotPrice(this.ownedCount(), this.priceIndex); }
  buyPlot(p: number): string {
    if (this.sandbox) return 'Sandbox: alle Grundstücke gehören dir';
    if (this.owned[p]) return 'Gehört dir schon';
    if (!this.plotNeighbourOwned(p)) return 'Nur Grundstücke neben deinem Gebiet';
    const price = this.nextPlotPrice();
    if (this.money < price) return 'Nicht genug Geld';
    this.money -= price; this.owned[p] = 1; this.plotsVersion++;
    this.notify(`Grundstück gekauft für ${price.toLocaleString('de-DE')} €`, 'good');
    return '';
  }
  sellPlot(p: number): string {
    if (this.sandbox || !this.owned[p]) return 'Gehört dir nicht';
    if (this.ownedCount() <= 1) return 'Das letzte Grundstück kann nicht verkauft werden';
    const x0 = (p % PLOTS) * PLOT_CELLS, z0 = ((p / PLOTS) | 0) * PLOT_CELLS;
    for (let z = z0; z < z0 + PLOT_CELLS; z++) for (let x = x0; x < x0 + PLOT_CELLS; x++) if (this.road[z * N + x] || this.bld[z * N + x] >= 0 || this.zone[z * N + x]) return 'Nur leere Grundstücke können verkauft werden';
    this.owned[p] = 0; this.plotsVersion++;
    const back = Math.round(plotPrice(this.ownedCount(), this.priceIndex) * 0.5);
    this.money += back;
    this.notify(`Grundstück verkauft für ${back.toLocaleString('de-DE')} €`, 'info');
    return '';
  }
  /** start: own the 2×2 plots around a position */
  claimStart(cx: number, cz: number) {
    this.owned.fill(0);
    const px = Math.min(PLOTS - 2, Math.max(0, Math.round(cx / PLOT_CELLS) - 1)), pz = Math.min(PLOTS - 2, Math.max(0, Math.round(cz / PLOT_CELLS) - 1));
    for (let z = pz; z < pz + 2; z++) for (let x = px; x < px + 2; x++) this.owned[z * PLOTS + x] = 1;
    this.plotsVersion++;
  }
  spend(c: number) { if (!this.sandbox) this.money -= c; }
  notify(text: string, kind: Notice['kind'] = 'info') {
    this.notices.push({ id: this.noticeId++, day: this.day, text, kind });
    if (this.notices.length > 60) this.notices.shift();
  }
  roadUnlocked(r: number) { return this.sandbox || this.st.pop >= (UNLOCK_ROAD[r] || 0) || this.reachedPop(UNLOCK_ROAD[r] || 0); }
  zoneUnlocked(z: number) { return this.sandbox || this.reachedPop(UNLOCK_ZONE[z] || 0); }
  svcUnlocked(id: string) { return this.sandbox || this.reachedPop(SVC[id].unlock); }
  /** milestones are permanent: once reached, the unlock stays even if the population drops */
  peakPop = 0;
  reachedPop(p: number) { return this.peakPop >= p; }

  building(x: number, z: number): Building | null { const id = this.bld[z * N + x]; return id >= 0 ? this.buildings[id] : null; }

  // ------------------------------------------------------------------ access field (zone depth)
  computeAccess() {
    this.acc.fill(255);
    const q: number[] = [];
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x;
      if (this.road[i]) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
        if (!this.inside(nx, nz)) continue;
        const r = this.road[nz * N + nx];
        if (r && ROADS[r].zoneable) { this.acc[i] = 1; this.accDir[i] = d; q.push(i); break; }
      }
    }
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % N, z = (i / N) | 0, dist = this.acc[i];
      if (dist >= 4) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
        if (!this.inside(nx, nz)) continue;
        const j = nz * N + nx;
        if (this.road[j] || this.acc[j] <= dist + 1 || this.t.isWater(nx, nz)) continue;
        this.acc[j] = dist + 1; this.accDir[j] = (d + 2) % 4; q.push(j);
      }
    }
  }

  // ------------------------------------------------------------------ roads
  /** cells of a straight road from a to b (dominant axis) */
  roadLine(x0: number, z0: number, x1: number, z1: number): [number, number][] {
    const cells: [number, number][] = [];
    if (Math.abs(x1 - x0) >= Math.abs(z1 - z0)) { const s = Math.sign(x1 - x0) || 1; for (let x = x0; x !== x1 + s; x += s) cells.push([x, z0]); }
    else { const s = Math.sign(z1 - z0) || 1; for (let z = z0; z !== z1 + s; z += s) cells.push([x0, z]); }
    return cells.filter(([x, z]) => this.inside(x, z));
  }
  /** checks and cost of a road line; returns reason if impossible */
  roadPlan(cells: [number, number][], type: number): { cost: number; ok: boolean; reason: string; bridge: number } {
    let cost = 0, bridge = 0, run = 0, reason = '';
    if (!this.roadUnlocked(type)) return { cost: 0, ok: false, reason: `Freigeschaltet ab ${UNLOCK_ROAD[type]} Einwohnern`, bridge: 0 };
    for (const [x, z] of cells) {
      const i = z * N + x, cur = this.road[i];
      const b = this.building(x, z);
      if (!this.ownedCell(x, z)) { reason = 'Grundstück gehört dir nicht – erst kaufen'; break; }
      if (b && b.kind === 'svc') { reason = 'Gebäude im Weg'; break; }
      if (this.lz.encl[i] >= 0) { reason = 'Gehege im Weg'; break; }
      const tr = this.lz.track.get(i);
      if (tr && type !== Road.Tunnel && tr.some((e) => e.y0 < this.t.cellMax(x, z) + (isPath(type) ? 3.2 : 6))) { reason = 'Achterbahn im Weg (zu niedrig)'; break; }
      if (type === Road.Rail && cur && cur !== Road.Rail && cur !== Road.Crossing && !(cur === Road.Street || cur === Road.Avenue)) { reason = cur === Road.Highway ? 'Gleise können keine Schnellstraße kreuzen – Brücke über Wasser oder andere Route' : `Gleise können ${ROADS[cur].name} nicht kreuzen`; break; }
      if (type !== Road.Rail && (cur === Road.Rail || cur === Road.Crossing)) {
        if (type === Road.Street || type === Road.Avenue) { if (cur === Road.Rail) cost += ROADS[Road.Crossing].cost; continue; }
        reason = `${ROADS[type].name} kann keine Gleise kreuzen – nur Straße oder Allee (Bahnübergang)`; break;
      }
      if (type === Road.Rail && (cur === Road.Street || cur === Road.Avenue)) { if (this.t.isWater(x, z)) { reason = 'Bahnübergang nicht auf Brücken'; break; } cost += ROADS[Road.Crossing].cost; continue; }
      if (type === Road.Tunnel) {
        if (this.t.isWater(x, z)) { reason = 'Tunnel nicht unter Wasser'; break; }
        if (b) { reason = 'Gebäude im Weg'; break; }
        if (cur !== type) cost += ROADS[type].cost;
        continue;
      }
      if (this.t.isWater(x, z)) { bridge++; run++; if (run > 14) { reason = 'Brücke zu lang (max. 14 Felder)'; break; } }
      else run = 0;
      if (cur === type) continue;
      const c = ROADS[type].cost * (this.t.isWater(x, z) ? 3 : 1) - (cur ? ROADS[cur].cost * 0.5 : 0);
      cost += Math.max(0, c);
      if (this.t.slope(x, z) > 14 && !this.t.isWater(x, z)) { reason = 'Zu steil – Gelände erst glätten'; break; }
    }
    cost = this.price(cost);
    if (type === Road.Tunnel && !reason && cells.length < 3) reason = 'Tunnel braucht mindestens 3 Felder';
    if (!reason && !this.canAfford(cost)) reason = 'Nicht genug Geld';
    return { cost: Math.round(cost), ok: !reason, reason, bridge };
  }
  buildRoad(cells: [number, number][], type: number): boolean {
    const p = this.roadPlan(cells, type);
    if (!p.ok) return false;
    if (type === Road.Tunnel) { // straight underground line between the two portals, terrain untouched
      const [ax, az] = cells[0], [bx, bz] = cells[cells.length - 1];
      const ha = this.t.cellAvg(ax, az), hb = this.t.cellAvg(bx, bz);
      cells.forEach(([x, z], k) => { const i = z * N + x; this.road[i] = type; this.zone[i] = 0; this.tunnelH[i] = ha + (hb - ha) * (k / Math.max(1, cells.length - 1)); });
      this.spend(p.cost); this.roadsVersion++; this.zonesVersion++; this.computeAccess();
      return true;
    }
    for (const [x, z] of cells) {
      const i = z * N + x;
      const b = this.building(x, z);
      if (b) this.removeBuilding(b);
      const cur = this.road[i];
      // rails crossing streets become level crossings
      if ((type === Road.Rail && (cur === Road.Street || cur === Road.Avenue || cur === Road.Crossing)) || (type !== Road.Rail && (cur === Road.Rail || cur === Road.Crossing))) { this.road[i] = Road.Crossing; this.zone[i] = 0; continue; }
      this.road[i] = type; this.zone[i] = 0; this.t.trees[i] = 0;
      // gentle grading: pull the 4 corners towards their mean so roads do not look broken
      if (!this.t.isWater(x, z)) {
        const avg = this.t.cellAvg(x, z);
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const vi = (z + dz) * (N + 1) + x + dx; this.t.h[vi] = this.t.h[vi] * 0.5 + avg * 0.5;
        }
        this.t.markDirty(Math.max(0, x - 1), Math.max(0, z - 1), Math.min(N - 1, x + 1), Math.min(N - 1, z + 1));
      }
    }
    this.t.treesDirty = true;
    this.spend(p.cost);
    this.roadsVersion++; this.zonesVersion++;
    this.computeAccess();
    return true;
  }
  /** visual + traffic height of the road surface at a cell (bridges float above water) */
  roadDeck(x: number, z: number): number {
    if (this.road[z * N + x] === Road.Tunnel) return this.tunnelH[z * N + x];
    if (this.t.isWater(x, z)) {
      // bridge deck: height of the nearest land ends, at least 3 m above water
      return Math.max(WATER_LEVEL + 3.2, this.bridgeEnds(x, z));
    }
    return this.t.cellAvg(x, z);
  }
  private bridgeEnds(x: number, z: number): number {
    let m = WATER_LEVEL;
    for (let d = 0; d < 4; d++) {
      let cx = x, cz = z;
      for (let k = 0; k < 16; k++) {
        cx += DIRS[d][0]; cz += DIRS[d][1];
        if (!this.inside(cx, cz) || !this.road[cz * N + cx]) break;
        if (!this.t.isWater(cx, cz)) { m = Math.max(m, this.t.cellAvg(cx, cz)); break; }
      }
    }
    return m + 0.3;
  }

  // ------------------------------------------------------------------ zones
  zoneRect(x0: number, z0: number, x1: number, z1: number, type: number): { cells: number; cost: number; reason: string } {
    if (type && !this.zoneUnlocked(type)) return { cells: 0, cost: 0, reason: `Freigeschaltet ab ${UNLOCK_ZONE[type]} Einwohnern` };
    const xa = Math.max(0, Math.min(x0, x1)), xb = Math.min(N - 1, Math.max(x0, x1));
    const za = Math.max(0, Math.min(z0, z1)), zb = Math.min(N - 1, Math.max(z0, z1));
    let cells = 0;
    for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) if (this.zoneable(x, z, type)) cells++;
    const cost = type ? this.price(cells * ZONE_COST) : 0;
    return { cells, cost, reason: cells === 0 ? (type ? 'Zonen nur bis 4 Felder neben Straßen' : '') : this.canAfford(cost) ? '' : 'Nicht genug Geld' };
  }
  zoneable(x: number, z: number, type: number): boolean {
    const i = z * N + x;
    if (this.road[i] || this.t.isWater(x, z) || !this.ownedCell(x, z) || this.lz.blocked(x, z)) return false;
    const b = this.building(x, z);
    if (b && b.kind === 'svc') return false;
    if (this.zone[i] === type) return false;
    return type === 0 ? this.zone[i] !== 0 : this.acc[i] <= 4;
  }
  applyZone(x0: number, z0: number, x1: number, z1: number, type: number): number {
    const p = this.zoneRect(x0, z0, x1, z1, type);
    if (p.reason && p.cells === 0) return 0;
    if (p.reason) return 0;
    let n = 0;
    const xa = Math.max(0, Math.min(x0, x1)), xb = Math.min(N - 1, Math.max(x0, x1));
    const za = Math.max(0, Math.min(z0, z1)), zb = Math.min(N - 1, Math.max(z0, z1));
    for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) {
      if (!this.zoneable(x, z, type)) continue;
      const b = this.building(x, z);
      if (b) this.removeBuilding(b);
      this.zone[z * N + x] = type; n++;
    }
    this.spend(p.cost);
    this.zonesVersion++;
    return n;
  }

  // ------------------------------------------------------------------ service buildings
  svcPlan(id: string, x: number, z: number, rot: number): { ok: boolean; reason: string; cost: number; x: number; z: number; w: number; d: number; rot: number; ent: number } {
    const s = SVC[id];
    const w = rot % 2 ? s.d : s.w, d = rot % 2 ? s.w : s.d;
    const bx = x - Math.floor((w - 1) / 2), bz = z - Math.floor((d - 1) / 2);
    const res = { ok: false, reason: '', cost: this.price(s.cost), x: bx, z: bz, w, d, rot, ent: hasEntrance(id) ? this.pickEntrance(bx, bz, w, d, rot) : -1 };
    if (!this.svcUnlocked(id)) { res.reason = `Freigeschaltet ab ${s.unlock} Einwohnern`; return res; }
    let minH = 1e9, maxH = -1e9, road = false, water = false, path = false, rail = false;
    for (let zz = bz; zz < bz + d; zz++) for (let xx = bx; xx < bx + w; xx++) {
      if (!this.inside(xx, zz)) { res.reason = 'Außerhalb der Karte'; return res; }
      if (!this.ownedCell(xx, zz)) { res.reason = 'Grundstück gehört dir nicht – erst kaufen'; return res; }
      const i = zz * N + xx;
      if (this.road[i]) { res.reason = 'Straße im Weg'; return res; }
      if (this.lz.blocked(xx, zz)) { res.reason = 'Gehege oder Achterbahn im Weg'; return res; }
      const b = this.building(xx, zz); if (b && b.kind === 'svc') { res.reason = 'Gebäude im Weg'; return res; }
      if (this.t.isWater(xx, zz)) { res.reason = 'Nicht auf Wasser'; return res; }
      minH = Math.min(minH, this.t.cellMin(xx, zz)); maxH = Math.max(maxH, this.t.cellMax(xx, zz));
    }
    // perimeter: road / water adjacency
    for (let zz = bz - 1; zz <= bz + d; zz++) for (let xx = bx - 1; xx <= bx + w; xx++) {
      const edge = zz === bz - 1 || zz === bz + d || xx === bx - 1 || xx === bx + w;
      const corner = (zz === bz - 1 || zz === bz + d) && (xx === bx - 1 || xx === bx + w);
      if (!edge || corner || !this.inside(xx, zz)) continue;
      if (this.isCarRoad(xx, zz)) road = true;
      if (isPath(this.road[zz * N + xx])) path = true;
      if (this.road[zz * N + xx] === Road.Rail) rail = true;
      if (this.t.isWater(xx, zz)) water = true;
    }
    if (maxH - minH > 10) { res.reason = 'Gelände zu steil'; return res; }
    if (s.needsRoad && !road) { res.reason = 'Braucht Anschluss an eine Straße'; return res; }
    if (s.needsPath && !path && !hasEntrance(id)) { res.reason = 'Braucht Anschluss an einen Parkweg (Fußweg)'; return res; }
    if (s.pk?.kind === 'extra' && !path && !road && !hasEntrance(id)) { res.reason = 'Braucht eine Straße oder einen Fußweg'; return res; }
    if (s.needsWater && !water) { res.reason = 'Muss direkt am Ufer stehen'; return res; }
    if (s.needsRail && !rail) { res.reason = 'Muss direkt an einem Bahngleis liegen'; return res; }
    if (!this.canAfford(res.cost)) { res.reason = 'Nicht genug Geld'; return res; }
    res.ok = true; return res;
  }
  placeService(id: string, x: number, z: number, rot: number, theme = 0): Building | null {
    const p = this.svcPlan(id, x, z, rot);
    if (!p.ok) return null;
    // face the road automatically if the chosen rotation has none in front
    let avg = 0;
    for (let zz = p.z; zz < p.z + p.d; zz++) for (let xx = p.x; xx < p.x + p.w; xx++) {
      const b = this.building(xx, zz); if (b) this.removeBuilding(b);
      avg += this.t.cellAvg(xx, zz); this.zone[zz * N + xx] = 0; this.t.trees[zz * N + xx] = 0;
    }
    avg /= p.w * p.d;
    for (let zz = p.z; zz <= p.z + p.d; zz++) for (let xx = p.x; xx <= p.x + p.w; xx++) this.t.h[zz * (N + 1) + xx] = avg;
    this.t.markDirty(Math.max(0, p.x - 1), Math.max(0, p.z - 1), Math.min(N - 1, p.x + p.w), Math.min(N - 1, p.z + p.d));
    this.t.treesDirty = true;
    // gas station / parking garage: the drive-in side (local +z) always faces the street
    if ((id === 'fuel' || id === 'parking') && p.w === p.d) p.rot = this.faceRoad(p.x, p.z, p.w, p.d, p.rot);
    const b = this.addBuilding({ kind: 'svc', type: 0, svc: id, x: p.x, z: p.z, w: p.w, d: p.d, rot: p.rot, level: 1, cap: SVC[id].jobs });
    b.occ = b.cap;
    if (SVC[id].pk) { b.variant = theme; b.pk = { price: SVC[id].pk!.price, closed: false, riders: 0, income: 0, rel: 100, down: 0 }; }
    if (p.ent >= 0) b.ent = p.ent;
    this.spend(p.cost);
    return b;
  }

  /** rotation (0..3) whose front side touches a car road – the given one if it already does */
  faceRoad(x: number, z: number, w: number, d: number, rot: number): number {
    for (const r of [rot, rot + 1, rot + 3, rot + 2]) {
      const r4 = ((r % 4) + 4) % 4;
      for (let i = 0; i < (r4 % 2 ? d : w); i++) {
        const [cx, cz] = r4 === 0 ? [x + i, z + d] : r4 === 2 ? [x + i, z - 1] : r4 === 1 ? [x + w, z + i] : [x - 1, z + i];
        if (this.inside(cx, cz) && this.isCarRoad(cx, cz)) return r4;
      }
    }
    return rot;
  }
  /** all cells around a footprint where an entrance can sit: front side (centre outwards) first, then right, left, back */
  entranceCells(x: number, z: number, w: number, d: number, rot: number): number[] {
    const out: number[] = [];
    const side = (r: number) => {
      const r4 = ((r % 4) + 4) % 4, cells: [number, number][] = [];
      if (r4 === 0) for (let i = 0; i < w; i++) cells.push([x + i, z + d]);
      else if (r4 === 2) for (let i = 0; i < w; i++) cells.push([x + w - 1 - i, z - 1]);
      else if (r4 === 1) for (let i = 0; i < d; i++) cells.push([x + w, z + d - 1 - i]);
      else for (let i = 0; i < d; i++) cells.push([x - 1, z + i]);
      const mid = (cells.length - 1) / 2;
      const order = cells.map((c, i) => [c, Math.abs(i - mid) + i * 0.001] as const).sort((a, b) => a[1] - b[1]);
      for (const [[cx, cz]] of order) if (this.inside(cx, cz)) out.push(cz * N + cx);
    };
    side(rot); side(rot + 1); side(rot + 3); side(rot + 2);
    return out;
  }
  /** entrance for a new attraction: an existing path cell (front preferred), otherwise the middle of the front side */
  pickEntrance(x: number, z: number, w: number, d: number, rot: number): number {
    const cells = this.entranceCells(x, z, w, d, rot);
    return cells.find((i) => isPath(this.road[i])) ?? cells[0] ?? -1;
  }
  /** entrance cell of an attraction (older saves get one assigned once) */
  entranceOf(b: Building): number {
    if (!hasEntrance(b.svc)) return -1;
    if (b.ent === undefined || b.ent < 0) b.ent = this.pickEntrance(b.x, b.z, b.w, b.d, b.rot);
    return b.ent;
  }
  /** move the entrance to the next possible spot (path spots first) */
  cycleEntrance(b: Building): number {
    const cells = this.entranceCells(b.x, b.z, b.w, b.d, b.rot);
    const ordered = [...cells.filter((i) => isPath(this.road[i])), ...cells.filter((i) => !isPath(this.road[i]))];
    const k = ordered.indexOf(this.entranceOf(b));
    b.ent = ordered[(k + 1) % ordered.length]; this.buildVersion++;
    return b.ent;
  }
  entranceConnected(b: Building): boolean { const e = this.entranceOf(b); return e >= 0 && isPath(this.road[e]); }

  /** roundabout: ring of 8 road cells around a green island */
  roundaboutPlan(cx: number, cz: number, type: number): { cells: [number, number][]; cost: number; reason: string } {
    const cells: [number, number][] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) cells.push([cx + dx, cz + dz]);
    if (!this.inside(cx - 1, cz - 1) || !this.inside(cx + 1, cz + 1)) return { cells, cost: 0, reason: 'Außerhalb der Karte' };
    const ib = this.building(cx, cz);
    if (this.road[cz * N + cx] && !(ib && ib.svc === 'island')) { /* replacing a junction is fine */ }
    if (this.t.isWater(cx, cz) || (ib && ib.kind === 'svc' && ib.svc !== 'island')) return { cells, cost: 0, reason: 'Mitte nicht frei' };
    const plan = this.roadPlan(cells, type);
    const cost = plan.cost + this.price(SVC.island.cost);
    return { cells, cost, reason: plan.ok ? (this.canAfford(cost) ? '' : 'Nicht genug Geld') : plan.reason };
  }
  placeRoundabout(cx: number, cz: number, type: number): boolean {
    const p = this.roundaboutPlan(cx, cz, type);
    if (p.reason) return false;
    this.buildRoad(p.cells, type);
    const i = cz * N + cx;
    if (this.road[i]) { this.road[i] = 0; this.roadsVersion++; }
    const ib = this.building(cx, cz); if (ib) this.removeBuilding(ib);
    this.zone[i] = 0;
    this.addBuilding({ kind: 'svc', type: 0, svc: 'island', x: cx, z: cz, w: 1, d: 1, rot: 0, level: 1, cap: 0 });
    this.spend(this.price(SVC.island.cost));
    this.computeAccess();
    return true;
  }

  addBuilding(o: Pick<Building, 'kind' | 'type' | 'svc' | 'x' | 'z' | 'w' | 'd' | 'rot' | 'level' | 'cap'>): Building {
    let id = this.buildings.indexOf(null);
    if (id < 0) { id = this.buildings.length; this.buildings.push(null); }
    const b: Building = { id, ...o, occ: 0, powered: true, watered: true, happy: 60, lowDays: 0, abandoned: false, abandonDays: 0, born: this.day,
      seed: this.rng.int(0, 1e9), variant: this.rng.int(0, 7), why: [] };
    this.buildings[id] = b;
    for (let zz = b.z; zz < b.z + b.d; zz++) for (let xx = b.x; xx < b.x + b.w; xx++) this.bld[zz * N + xx] = id;
    this.buildVersion++;
    return b;
  }
  removeBuilding(b: Building) {
    for (let zz = b.z; zz < b.z + b.d; zz++) for (let xx = b.x; xx < b.x + b.w; xx++) if (this.bld[zz * N + xx] === b.id) this.bld[zz * N + xx] = -1;
    this.buildings[b.id] = null;
    this.buildVersion++;
  }

  // ------------------------------------------------------------------ props (free placement)
  placeProp(type: string, wx: number, wz: number, rot: number): boolean {
    const p = PROP[type]; if (!p || !this.canAfford(this.price(p.cost))) return false;
    const cx = Math.floor(wx / CELL), cz = Math.floor(wz / CELL);
    if (!this.inside(cx, cz) || this.t.isWater(cx, cz) || !this.ownedCell(cx, cz)) return false;
    const b = this.building(cx, cz); if (b && b.kind === 'zone' && b.type !== Zone.Farm) return false;
    if (this.road[cz * N + cx] && type !== 'lamp') return false;
    this.props.push({ id: this.nextProp++, type, x: wx, z: wz, rot });
    this.spend(this.price(p.cost)); this.propsVersion++;
    return true;
  }

  /** nearest decoration within r metres of a world position */
  propNear(wx: number, wz: number, r = 2.5): Prop | null {
    let best: Prop | null = null, bd = r * r;
    for (const p of this.props) { const d = (p.x - wx) ** 2 + (p.z - wz) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  }
  removeProp(p: Prop): string {
    this.props = this.props.filter((q) => q !== p); this.propsVersion++;
    if (!this.sandbox) this.money += Math.round(PROP[p.type].cost * 0.5);
    return PROP[p.type].name + ' entfernt';
  }

  // ------------------------------------------------------------------ bulldozer
  bulldozeCell(x: number, z: number): string {
    if (!this.inside(x, z) || !this.ownedCell(x, z)) return '';
    const i = z * N + x;
    const b = this.building(x, z);
    if (b) {
      if (b.kind === 'svc') { const s = SVC[b.svc]; if (!this.sandbox) this.money += Math.round(s.cost * 0.4); this.removeBuilding(b); return s.name + ' abgerissen'; }
      this.removeBuilding(b); return 'Gebäude abgerissen';
    }
    const co = this.lz.coasterAt(x, z);
    if (co) { this.lz.deleteCoaster(co); return co.name + ' abgerissen'; }
    const en = this.lz.enclosureAt(x, z);
    if (en) { const err = this.lz.deleteEnclosure(en); if (err) { this.notify(`${en.name}: ${err}`, 'warn'); return ''; } return en.name + ' abgerissen'; }
    if (this.road[i]) {
      const r = ROADS[this.road[i]];
      if (!this.sandbox) this.money += Math.round(r.cost * 0.5);
      this.road[i] = 0; this.roadsVersion++; this.zonesVersion++; this.computeAccess();
      // buildings losing access are abandoned by sim
      return r.name + ' abgerissen';
    }
    // props in this cell
    const before = this.props.length;
    this.props = this.props.filter((p) => Math.floor(p.x / CELL) !== x || Math.floor(p.z / CELL) !== z);
    if (this.props.length !== before) { this.propsVersion++; return 'Deko entfernt'; }
    if (this.t.trees[i]) { this.t.trees[i] = 0; this.t.treesDirty = true; return 'Bäume gefällt'; }
    return '';
  }
}
