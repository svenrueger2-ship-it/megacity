// Phase 4/5 state: theme parks & zoos (venues), roller coasters, enclosures and animals.
// Daily simulation: ratings, visitor potential, staff, cleanliness, ride reliability, animal welfare,
// breeding, ageing, illness. Real-time behaviour (guests walking, trains, animals moving) lives in park/live.ts.

import { N, CELL, Road } from '../config';
import type { City, Building } from '../city/city';
import { SVC } from '../city/defs';
import { Coaster, TrackState, buildTrack, isClosed, pieceGeo, pieceRule, pieceCost, resample, simulate, stationStart, Built } from './coaster';
import { COASTER, PieceId, SPEC, Biome, ITEMS, ItemId, POND_SPECIES, STAFF, StaffId, animalName, THEMES } from './defs';

export interface Enclosure { id: number; name: string; x0: number; z0: number; x1: number; z1: number; biome: Biome; items: Record<ItemId, number>; clean: number; food: number }
export interface Animal {
  id: number; sp: string; encl: number; name: string; female: boolean; age: number; happy: number; health: number; sick: boolean; preg: number;
  /** satisfaction 0..100: Futter, Wasser, Gruppe, Platz, Lebensraum, Pflege, Beschäftigung */
  needs: number[];
}
export const ANIMAL_NEEDS = ['Futter', 'Wasser', 'Gruppe', 'Platz', 'Lebensraum', 'Pflege', 'Beschäftigung'];
export interface VenueCfg {
  gate: number; name: string; kind: 'park' | 'zoo'; ticket: number; staff: Record<StaffId, number>;
  clean: number; rating: number; potential: number;
  guestsToday: number; incToday: number; expToday: number;
  days: { g: number; i: number; e: number }[];
  thoughts: Record<string, number>;
}

const PARK_NAMES = ['Abenteuerland', 'Wunderwelt', 'Funkelpark', 'Sternenland', 'Fantasia', 'Erlebniswelt', 'Traumland'];
const ZOO_NAMES = ['Tierpark', 'Zoo', 'Wildpark', 'Tiergarten'];

export class Leisure {
  coasters: Coaster[] = [];
  enclosures: Enclosure[] = [];
  animals: Animal[] = [];
  venues: Record<number, VenueCfg> = {};
  nextId = 1;
  version = 1;          // geometry changes (renderer, venue graph)
  /** coaster track per cell: list of coaster ids with height range */
  track = new Map<number, { id: number; y0: number; y1: number; piece: number }[]>();
  encl = new Int16Array(N * N).fill(-1);
  /** cached built tracks */
  built = new Map<number, Built>();
  /** coaster currently being built */
  editing = -1;

  constructor(public c: City) {}

  // ------------------------------------------------------------------ persistence
  toJSON() { return { coasters: this.coasters, enclosures: this.enclosures, animals: this.animals, venues: this.venues, nextId: this.nextId }; }
  load(d: ReturnType<Leisure['toJSON']> | undefined) {
    if (!d) return;
    this.coasters = d.coasters || []; this.enclosures = d.enclosures || []; this.animals = d.animals || []; this.venues = d.venues || {}; this.nextId = d.nextId || 1;
    this.editing = -1;
    this.rebuildMaps();
  }
  rebuildMaps() {
    this.track.clear(); this.encl.fill(-1); this.built.clear();
    for (const co of this.coasters) this.indexCoaster(co);
    for (const e of this.enclosures) for (let z = e.z0; z <= e.z1; z++) for (let x = e.x0; x <= e.x1; x++) this.encl[z * N + x] = e.id;
    this.version++;
  }
  private indexCoaster(co: Coaster) {
    const b = buildTrack(co); this.built.set(co.id, b);
    for (const cl of b.cells) { const k = cl.z * N + cl.x; const l = this.track.get(k) || []; l.push({ id: co.id, y0: cl.y0, y1: cl.y1, piece: cl.piece }); this.track.set(k, l); }
  }
  private unindexCoaster(id: number) {
    for (const [k, l] of this.track) { const f = l.filter((e) => e.id !== id); if (f.length) this.track.set(k, f); else this.track.delete(k); }
    this.built.delete(id);
  }
  hasTrack(x: number, z: number) { return this.track.has(z * N + x); }
  coasterAt(x: number, z: number): Coaster | null { const l = this.track.get(z * N + x); return l ? this.coasters.find((c) => c.id === l[0].id) || null : null; }
  enclosureAt(x: number, z: number): Enclosure | null { if (x < 0 || z < 0 || x >= N || z >= N) return null; const id = this.encl[z * N + x]; return id >= 0 ? this.enclosures.find((e) => e.id === id) || null : null; }
  /** cell blocked for city building? */
  blocked(x: number, z: number) { return this.hasTrack(x, z) || this.encl[z * N + x] >= 0; }

  // ------------------------------------------------------------------ coasters
  stationPlan(type: string, cx: number, cz: number, dir: number): { ok: boolean; reason: string; cost: number; start: TrackState; cells: [number, number][] } {
    const c = this.c, T = COASTER[type];
    const cells: [number, number][] = [];
    for (let k = 0; k < 3; k++) cells.push([cx + [0, 1, 0, -1][dir] * k, cz + [1, 0, -1, 0][dir] * k]);
    let avg = 0; for (const [x, z] of cells) avg += c.inside(x, z) ? c.t.cellAvg(x, z) : 0; avg /= 3;
    const start = stationStart(cx, cz, dir, avg);
    const cost = c.price(T.stationCost);
    const res = { ok: false, reason: '', cost, start, cells };
    if (!c.sandbox && c.peakPop < T.unlock) { res.reason = `${T.name} ab ${T.unlock} Einwohnern`; return res; }
    for (const [x, z] of cells) {
      if (!c.inside(x, z)) { res.reason = 'Außerhalb der Karte'; return res; }
      if (!c.ownedCell(x, z)) { res.reason = 'Grundstück gehört dir nicht'; return res; }
      if (c.road[z * N + x] || c.bld[z * N + x] >= 0 || this.blocked(x, z)) { res.reason = 'Platz ist belegt'; return res; }
      if (c.t.isWater(x, z) || c.t.slope(x, z) > 5) { res.reason = 'Station braucht ebenen Boden'; return res; }
    }
    // the path is connected later at the marked station entrance
    if (!c.canAfford(cost)) { res.reason = 'Nicht genug Geld'; return res; }
    res.ok = true; return res;
  }
  startCoaster(type: string, cx: number, cz: number, dir: number, theme: number): Coaster | null {
    const p = this.stationPlan(type, cx, cz, dir); if (!p.ok) return null;
    const c = this.c;
    for (const [x, z] of p.cells) { c.zone[z * N + x] = 0; c.t.trees[z * N + x] = 0; }
    c.t.treesDirty = true; c.zonesVersion++;
    const n = this.coasters.filter((k) => k.type === type).length + 1;
    const co: Coaster = { id: this.nextId++, name: `${COASTER[type].name} ${n}`, type, theme, start: p.start, pieces: [], chain: [], closed: false, open: false, price: Math.round(5 + COASTER_TYPES_PRICE[type]), boost: 100, stats: null, riders: 0, income: 0, built: c.day, down: 0, rel: 100 };
    this.coasters.push(co); this.indexCoaster(co); this.editing = co.id;
    c.spend(p.cost); this.version++;
    return co;
  }
  /** entrance of a coaster station: the cell beside the middle station tile on the platform side
   *  (the other side if only that one has a path) */
  stationEntrance(co: Coaster): { cell: number; alt: number } {
    const st = co.start, [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][st.dir];
    const cx = Math.floor((st.x + fx * CELL / 2) / CELL) + fx, cz = Math.floor((st.z + fz * CELL / 2) / CELL) + fz;
    const lx = fz, lz = -fx;
    const L = (cz + lz) * N + cx + lx, R = (cz - lz) * N + cx - lx;
    const okL = this.c.inside(cx + lx, cz + lz) && isPath(this.c.road[L]), okR = this.c.inside(cx - lx, cz - lz) && isPath(this.c.road[R]);
    return !okL && okR ? { cell: R, alt: L } : { cell: L, alt: R };
  }
  /** checks a piece before appending: '' = ok */
  piecePlan(co: Coaster, id: PieceId, chain: boolean): { reason: string; cost: number } {
    const c = this.c;
    const b = this.built.get(co.id)!, s = b.states[b.states.length - 1];
    const cost = c.price(pieceCost(co.type, id) * (chain ? 1.4 : 1));
    if (co.closed) return { reason: 'Strecke ist schon geschlossen', cost };
    const rule = pieceRule(co.type, id, s); if (rule) return { reason: rule, cost };
    if (chain && (s.slope < 0 || (id === 'down' && s.slope <= 0) || id === 'loop' || id === 'cork')) return { reason: 'Kettenlift nur bergauf oder flach', cost };
    const pg = pieceGeo(id, s, chain); if (!pg) return { reason: 'Unbekanntes Teil', cost };
    // sample heights
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i <= 16; i++) { const p = pg.pos(i / 16); lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    if (hi - (this.c.t.heightAt(s.x, s.z)) > 75) return { reason: 'Zu hoch (max. 75 m)', cost };
    for (const [x, z] of pg.cells) {
      if (!c.inside(x, z)) return { reason: 'Außerhalb der Karte', cost };
      if (!c.ownedCell(x, z)) return { reason: 'Grundstück gehört dir nicht', cost };
      const ground = c.t.cellMax(x, z);
      if (lo < ground + 0.6 && !c.t.isWater(x, z)) return { reason: 'Strecke steckt im Boden – vorher Steigung einbauen', cost };
      if (c.bld[z * N + x] >= 0 && !(lo > ground + 22)) return { reason: 'Gebäude im Weg', cost };
      const r = c.road[z * N + x];
      if (r && !(isPath(r) ? lo > ground + 3.2 : lo > ground + 6)) return { reason: isPath(r) ? 'Über Wegen mind. 3 m Höhe' : 'Über Straßen mind. 6 m Höhe', cost };
      if (this.encl[z * N + x] >= 0) return { reason: 'Gehege im Weg', cost };
      const l = this.track.get(z * N + x) || [];
      for (const e of l) {
        if (e.id === co.id && e.piece >= co.pieces.length) continue;  // the piece we connect to
        if (e.id === co.id && e.piece === 0 && this.closesAt(pg.end, co)) continue; // closing into the station
        if (lo < e.y1 + 4.2 && hi > e.y0 - 4.2) return { reason: 'Kollision mit einer Strecke', cost };
      }
    }
    if (!c.canAfford(cost)) return { reason: 'Nicht genug Geld', cost };
    return { reason: '', cost };
  }
  private closesAt(e: TrackState, co: Coaster) { const s = co.start; return e.dir === s.dir && Math.hypot(e.x - s.x, e.z - s.z) < 0.6 && Math.abs(e.y - s.y) < 0.7; }
  appendPiece(co: Coaster, id: PieceId, chain: boolean): string {
    const p = this.piecePlan(co, id, chain); if (p.reason) return p.reason;
    this.unindexCoaster(co.id);
    co.pieces.push(id); co.chain.push(chain);
    co.closed = isClosed(co);
    this.indexCoaster(co); this.c.spend(p.cost);
    co.stats = this.test(co);
    this.version++;
    return '';
  }
  removeLast(co: Coaster): boolean {
    if (!co.pieces.length) return false;
    this.unindexCoaster(co.id);
    const id = co.pieces.pop()!; const ch = co.chain.pop();
    co.closed = false; co.open = false;
    this.indexCoaster(co);
    if (!this.c.sandbox) this.c.money += Math.round(pieceCost(co.type, id) * (ch ? 1.4 : 1) * 0.75);
    co.stats = co.pieces.length ? this.test(co) : null;
    this.version++;
    return true;
  }
  test(co: Coaster) { const lane = resample(buildTrack(co)); return simulate(co, lane, co.closed); }
  deleteCoaster(co: Coaster) {
    this.unindexCoaster(co.id);
    this.coasters = this.coasters.filter((k) => k !== co);
    if (!this.c.sandbox) this.c.money += Math.round((COASTER[co.type].stationCost + co.pieces.reduce((s, p) => s + pieceCost(co.type, p), 0)) * 0.4);
    if (this.editing === co.id) this.editing = -1;
    this.version++;
  }
  endOf(co: Coaster): TrackState { const b = this.built.get(co.id); return b ? b.states[b.states.length - 1] : co.start; }

  // ------------------------------------------------------------------ enclosures
  enclosurePlan(x0: number, z0: number, x1: number, z1: number): { ok: boolean; reason: string; cost: number; cells: number } {
    const c = this.c;
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
    const w = xb - xa + 1, d = zb - za + 1, cells = w * d;
    const cost = c.price(cells * 60 + (w + d) * 2 * 260);
    const res = { ok: false, reason: '', cost, cells };
    if (w < 3 || d < 3) { res.reason = 'Mindestens 3 × 3 Felder'; return res; }
    if (w > 16 || d > 16) { res.reason = 'Höchstens 16 × 16 Felder'; return res; }
    let path = false;
    for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) {
      if (!c.inside(x, z)) { res.reason = 'Außerhalb der Karte'; return res; }
      if (!c.ownedCell(x, z)) { res.reason = 'Grundstück gehört dir nicht'; return res; }
      const i = z * N + x;
      if (c.road[i] || c.bld[i] >= 0 || this.blocked(x, z)) { res.reason = 'Fläche nicht frei (Straßen, Gebäude, Strecken)'; return res; }
      if (c.t.isWater(x, z)) { res.reason = 'Nicht auf Wasser – Teiche gibt es als Ausstattung'; return res; }
      if (c.t.slope(x, z) > 9) { res.reason = 'Zu steil'; return res; }
    }
    for (let z = za - 1; z <= zb + 1; z++) for (let x = xa - 1; x <= xb + 1; x++) if (c.inside(x, z) && (x < xa || x > xb || z < za || z > zb) && isPath(c.road[z * N + x])) path = true;
    if (!path) { res.reason = 'Ein Besucherweg muss am Gehege entlangführen'; return res; }
    if (!c.canAfford(cost)) { res.reason = 'Nicht genug Geld'; return res; }
    res.ok = true; return res;
  }
  createEnclosure(x0: number, z0: number, x1: number, z1: number, biome: Biome): Enclosure | null {
    const p = this.enclosurePlan(x0, z0, x1, z1); if (!p.ok) return null;
    const c = this.c;
    const e: Enclosure = { id: this.nextId++, name: `Gehege ${this.enclosures.length + 1}`, x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), biome,
      items: { feeder: 0, water: 0, shelter: 0, toy: 0, pond: 0 }, clean: 100, food: 0 };
    for (let z = e.z0; z <= e.z1; z++) for (let x = e.x0; x <= e.x1; x++) {
      const i = z * N + x; this.encl[i] = e.id; c.zone[i] = 0;
      // biome planting: forests and jungles get trees, deserts and arctic none
      c.t.trees[i] = biome === 'wald' || biome === 'dschungel' ? ((x * 7 + z * 13) % 3 === 0 ? 2 : 0) : biome === 'savanne' ? ((x * 5 + z * 11) % 7 === 0 ? 1 : 0) : 0;
    }
    c.t.treesDirty = true; c.zonesVersion++;
    this.enclosures.push(e); c.spend(p.cost); this.version++;
    return e;
  }
  deleteEnclosure(e: Enclosure): string {
    const n = this.animals.filter((a) => a.encl === e.id).length;
    if (n) return `Erst die ${n} Tiere abgeben`;
    for (let z = e.z0; z <= e.z1; z++) for (let x = e.x0; x <= e.x1; x++) this.encl[z * N + x] = -1;
    this.enclosures = this.enclosures.filter((x) => x !== e); this.version++;
    return '';
  }
  addItem(e: Enclosure, it: ItemId): string {
    const def = ITEMS.find((i) => i.id === it)!, cost = this.c.price(def.cost);
    if (e.items[it] >= 3) return 'Höchstens 3 davon';
    if (!this.c.canAfford(cost)) return 'Nicht genug Geld';
    this.c.spend(cost); e.items[it]++; if (it === 'feeder' && e.food < 50) e.food = 80; this.version++;
    return '';
  }
  buyAnimal(e: Enclosure, sp: string, female?: boolean): string {
    const s = SPEC[sp], c = this.c, cost = c.price(s.price);
    if (!c.sandbox && c.peakPop < s.unlock) return `Ab ${s.unlock} Einwohnern`;
    if (!c.canAfford(cost)) return 'Nicht genug Geld';
    const others = this.animals.filter((a) => a.encl === e.id);
    if (others.length >= 40) return 'Gehege ist voll';
    const preds = (x: string) => SPEC[x].food === 'fleisch';
    if (others.some((a) => a.sp !== sp && (preds(a.sp) || s.food === 'fleisch'))) return 'Raubtiere nur mit der eigenen Art halten';
    const r = () => c.rng.next();
    const same = others.filter((a) => a.sp === sp);
    const fem = female ?? (same.length ? same.filter((a) => a.female).length <= same.length / 2 : r() < 0.5);
    this.animals.push({ id: this.nextId++, sp, encl: e.id, name: animalName(r), female: fem, age: Math.round((s.adult + r() * s.life * 0.3) * 360), happy: 60, health: 100, sick: false, preg: 0, needs: [70, 70, 70, 70, 70, 70, 70] });
    c.spend(cost); this.version++;
    return '';
  }
  sellAnimal(a: Animal) {
    this.animals = this.animals.filter((x) => x !== a);
    if (!this.c.sandbox) this.c.money += Math.round(SPEC[a.sp].price * 0.5 * (a.health / 100));
    this.version++;
  }

  // ------------------------------------------------------------------ venues
  venueFor(gate: Building): VenueCfg {
    let v = this.venues[gate.id];
    if (!v) {
      const kind = SVC[gate.svc].pk!.venue === 'zoo' ? 'zoo' : 'park';
      const names = kind === 'zoo' ? ZOO_NAMES : PARK_NAMES;
      v = this.venues[gate.id] = { gate: gate.id, kind, name: kind === 'zoo' ? `${names[gate.seed % names.length]} ${this.c.name}` : `${this.c.name}er ${names[gate.seed % names.length]}`,
        ticket: SVC[gate.svc].pk!.price, staff: { mechanic: 0, janitor: 0, keeper: 0, vet: 0 }, clean: 100, rating: 0, potential: 0, guestsToday: 0, incToday: 0, expToday: 0, days: [], thoughts: {} };
    }
    return v;
  }
  /** credit guest spending */
  earn(v: VenueCfg, amount: number) { if (!this.c.sandbox) this.c.money += amount; v.incToday += amount; }

  // ------------------------------------------------------------------ daily simulation
  /** graph data supplied by the live view: what each venue contains */
  day(contents: Map<number, { rides: Building[]; coasters: Coaster[]; encl: Enclosure[]; shops: Building[]; vets: number }>) {
    const c = this.c, st = c.st, season = c.season;
    let inc30 = 0, exp30 = 0;
    // remove venues whose gate vanished
    for (const k of Object.keys(this.venues)) { const b = c.buildings[+k]; if (!b || !SVC[b.svc]?.pk || SVC[b.svc].pk!.kind !== 'gate') delete this.venues[+k]; }
    const keeperCap = new Map<number, number>(); // enclosure id → keeper ratio
    const vetCap = new Map<number, number>();
    for (const [gid, ct] of contents) {
      const gate = c.buildings[gid]; if (!gate) continue;
      const v = this.venueFor(gate);
      const n = this.animals.filter((a) => ct.encl.some((e) => e.id === a.encl)).length;
      const ratio = n ? Math.min(1, v.staff.keeper * 10 / n) : 1;
      for (const e of ct.encl) { keeperCap.set(e.id, ratio); vetCap.set(e.id, ct.vets > 0 ? v.staff.vet * 2 : 0); }
    }
    const food = this.animalDay(keeperCap, vetCap);
    for (const [gid, ct] of contents) {
      const gate = c.buildings[gid]; if (!gate) continue;
      const v = this.venueFor(gate);
      // --- staff costs
      let wages = 0; for (const s of STAFF) wages += v.staff[s.id] * s.wage;
      let exp = wages / 30 * c.priceIndex;
      // --- coaster upkeep
      for (const co of ct.coasters) exp += (COASTER[co.type].stationCost * 0.004 + co.pieces.length * COASTER[co.type].pieceCost * 0.0012) * c.priceIndex;
      // --- animals: food bill
      const zooAnimals = this.animals.filter((a) => ct.encl.some((e) => e.id === a.encl));
      for (const e of ct.encl) exp += food.get(e.id) || 0;
      // --- reliability & breakdowns
      const rides: { name: string; o: { rel?: number; down?: number } }[] = [...ct.coasters.map((co) => ({ name: co.name, o: co })), ...ct.rides.map((b) => ({ name: SVC[b.svc].name, o: b.pk ||= defaultPk(b) }))];
      const mechRatio = rides.length ? Math.min(1, v.staff.mechanic * 6 / rides.length) : 1;
      for (const r of rides) {
        const o = r.o as { rel: number; down: number };
        o.rel = Math.max(20, Math.min(100, (o.rel ?? 100) - 0.6 + mechRatio * 0.9));
        if (o.down > 0) o.down = Math.max(0, o.down - (0.5 + mechRatio));
        else if (c.rng.chance((1 - o.rel / 100) * 0.03)) { o.down = 3; c.notify(`Panne: ${r.name} in ${v.name} steht still${mechRatio < 1 ? ' – stelle Mechaniker ein' : ''}`, 'warn'); }
      }
      // --- cleanliness
      const jan = v.staff.janitor * 40;
      v.clean = Math.max(0, Math.min(100, v.clean + (jan >= v.guestsToday ? 6 : -Math.min(8, (v.guestsToday - jan) / 12))));
      // --- rating
      const exc = [...ct.coasters.filter((k) => k.open && k.stats?.ok).map((k) => k.stats!.excitement * 1.3), ...ct.rides.filter((b) => SVC[b.svc].pk!.excitement).map((b) => SVC[b.svc].pk!.excitement!)].sort((a, b) => b - a);
      const top = exc.slice(0, 6).reduce((s, x, i) => s + x * (1 - i * 0.12), 0);
      let animalVal = 0; for (const a of zooAnimals) animalVal += SPEC[a.sp].appeal * (0.3 + a.happy / 140);
      const themed = [...ct.rides, ...ct.shops].filter((b) => b.variant > 0).length + ct.coasters.filter((k) => k.theme > 0).length;
      const total = ct.rides.length + ct.shops.length + ct.coasters.length;
      const amen = Math.min(1, ct.shops.length / Math.max(1, Math.ceil((ct.rides.length + ct.coasters.length + ct.encl.length) / 3)));
      let rating = top * 3.2 + Math.min(40, animalVal * 0.9) + (total ? themed / total * 10 : 0) + amen * 10 + (v.clean - 50) * 0.15;
      rating = Math.max(0, Math.min(100, rating));
      v.rating += (rating - v.rating) * 0.15;
      // --- visitor potential (guests per day)
      const value = 6 + v.rating * 0.35;               // what guests think the entry is worth (€)
      const priceF = Math.max(0.15, Math.min(1.4, 1.35 - (v.ticket - value) / Math.max(8, value)));
      const seasonF = [0.45, 1.0, 1.35, 0.85][season] * (v.kind === 'zoo' ? 1.05 : 1);
      const phaseF = (c.phase === 'crisis' ? 0.75 : c.phase === 'boom' ? 1.15 : 1) * c.wx.outdoor();
      v.potential = total + ct.encl.length ? Math.round((st.pop * 0.015 + st.tourists * 0.25 + 20) * (v.rating / 55) * priceF * seasonF * phaseF) : 0;
      // --- bookkeeping
      if (!c.sandbox) c.money -= exp;
      v.expToday += exp;
      v.days.push({ g: Math.round(v.guestsToday), i: Math.round(v.incToday), e: Math.round(v.expToday) });
      if (v.days.length > 30) v.days.shift();
      v.guestsToday = 0; v.incToday = 0; v.expToday = 0;
      for (const d of v.days) { inc30 += d.i; exp30 += d.e; }
    }
    st.incomeParks = Math.round(inc30); st.expenseParks = Math.round(exp30);
  }

  private animalDay(keeperCap: Map<number, number>, vetCap: Map<number, number>): Map<number, number> {
    const c = this.c;
    const dead: Animal[] = [], born: Animal[] = [];
    const bill = new Map<number, number>();
    for (const e of this.enclosures) {
      let foodCost = 0;
      const list = this.animals.filter((a) => a.encl === e.id);
      const ratio = keeperCap.get(e.id) ?? 0;
      const area = (e.x1 - e.x0 + 1) * (e.z1 - e.z0 + 1);
      // food stock & cleanliness depend on keepers
      if (e.items.feeder > 0) e.food = Math.max(0, Math.min(100, e.food + ratio * 70 - list.length * 3 / e.items.feeder));
      else e.food = 0;
      e.clean = Math.max(0, Math.min(100, e.clean + ratio * 30 - list.length * 2.2));
      if (!list.length) continue;
      void 0;
      let need = 0; for (const a of list) need += SPEC[a.sp].space;
      const space = Math.min(1, area / need);
      let vets = vetCap.get(e.id) ?? 0;
      for (const a of list) {
        const s = SPEC[a.sp];
        const same = list.filter((x) => x.sp === a.sp).length;
        const habitat = (e.biome === s.biome ? 1 : 0.35) * (POND_SPECIES.includes(s.id) && !e.items.pond ? 0.55 : 1);
        const social = same < s.group[0] ? 0.35 + 0.65 * (same - 1) / Math.max(1, s.group[0] - 1) : same > s.group[1] ? 0.6 : 1;
        const food = e.items.feeder ? Math.min(1, e.food / 35) : 0;
        const water = e.items.water ? 1 : e.items.pond ? 0.75 : 0;
        const care = e.clean / 100;
        const fun = Math.min(1, 0.55 + e.items.toy * 0.3 + (e.items.shelter ? 0.15 : 0));
        a.needs = [food, water, social, space, habitat, care, fun].map((x) => Math.round(x * 100));
        const target = 100 * (0.18 * food + 0.12 * water + 0.15 * social + 0.17 * space + 0.18 * habitat + 0.1 * care + 0.1 * fun) * (a.sick ? 0.75 : 1);
        a.happy += (target - a.happy) * 0.2;
        if (e.items.feeder) { foodCost += s.foodCost * (ratio > 0 ? 1 : 0.3); bill.set(e.id, foodCost * c.priceIndex); }
        // health
        if (!a.sick && (care < 0.35 || food < 0.3 || a.happy < 30) && c.rng.chance(0.02)) { a.sick = true; c.notify(`${s.name} ${a.name} ist krank – ${vets ? 'wird behandelt' : 'baue eine Tierklinik und stelle Tierärzt:innen ein'}`, 'warn'); }
        if (a.sick) {
          if (vets > 0) { vets--; a.sick = false; a.health = Math.min(100, a.health + 25); }
          else a.health -= 3;
        } else a.health = Math.min(100, a.health + 0.6);
        // ageing, death
        a.age++;
        if (a.health <= 0) { dead.push(a); c.notify(`${s.name} ${a.name} ist an einer Krankheit gestorben`, 'bad'); continue; }
        if (a.age > s.life * 360 && c.rng.chance(0.004)) { dead.push(a); c.notify(`${s.name} ${a.name} ist im hohen Alter von ${Math.floor(a.age / 360)} Jahren gestorben`, 'info'); continue; }
        // breeding
        if (a.preg > 0) {
          a.preg--;
          if (a.preg === 0) {
            const n = s.model === 'meerkat' || s.model === 'penguin' || s.model === 'goat' ? 2 : 1;
            for (let k = 0; k < n; k++) born.push({ id: this.nextId++, sp: a.sp, encl: e.id, name: animalName(() => c.rng.next()), female: c.rng.chance(0.5), age: 0, happy: a.happy, health: 100, sick: false, preg: 0, needs: a.needs.slice() });
            c.notify(`Nachwuchs! ${n > 1 ? 'Zwei' : 'Ein'} kleine${n > 1 ? '' : 's'} ${n > 1 ? s.plural : s.name} in ${e.name}`, 'good');
          }
        } else if (a.female && a.age > s.adult * 360 && a.happy > 62 && space > 0.8 && same < s.group[1] * 1.4
          && list.some((m) => m.sp === a.sp && !m.female && m.age > s.adult * 360) && c.rng.chance(s.breed / 30)) a.preg = 90;
      }
    }
    if (dead.length) this.animals = this.animals.filter((a) => !dead.includes(a));
    if (born.length) this.animals.push(...born);
    if (dead.length || born.length) this.version++;
    return bill;
  }
}

const COASTER_TYPES_PRICE: Record<string, number> = { family: 0, wood: 2, steel: 3, launch: 5 };
export function isPath(r: number) { return r === Road.Path || r === Road.Pedestrian; }
export function defaultPk(b: Building) { return { price: SVC[b.svc].pk?.price ?? 0, closed: false, riders: 0, income: 0, rel: 100, down: 0 }; }
export const themeName = (i: number) => THEMES[i]?.name || THEMES[0].name;
void CELL;
