// Real-time park life: guest AI (needs, interests, budget, decisions, queues), ride cycles, coaster trains
// and animal behaviour in their enclosures. Updated every frame with game time; money is booked live.

import { N, CELL, DAY_SECONDS } from '../config';
import type { City, Building } from '../city/city';
import { SVC } from '../city/defs';
import { venueGraph, flowField, VenueGraph, Target } from './venues';
import { buildTrack, resample, simulate, Lane, Coaster } from './coaster';
import { SPEC, GUEST_THOUGHTS, personName } from './defs';
import { Enclosure, VenueCfg } from './leisure';
import { Rng } from '../core/rng';

export interface Guest {
  id: number; venue: number; name: string; age: number; money: number; budget: number; spent: number;
  thrill: number; family: number; foodie: number; shopper: number; animals: number;
  hunger: number; thirst: number; tired: number; nausea: number; toilet: number; happy: number;
  fav: string; favScore: number; thoughts: string[]; visited: Record<string, number>;
  x: number; z: number; yaw: number; ox: number; oz: number; cell: number;
  target: Target | null; state: 'walk' | 'queue' | 'ride' | 'use' | 'watch' | 'leave' | 'gone'; timer: number;
  shirt: number; balloon: number; rides: number; w: number; act: string;
}
interface RideState { queue: number[]; riding: number[]; t: number; running: boolean; cycle: number; seats: number }
export interface Train { co: Coaster; lane: Lane; s: number; phase: 'load' | 'run'; t: number; riders: number[]; test: boolean }
export interface AnimalAgent { id: number; x: number; z: number; yaw: number; tx: number; tz: number; state: 'walk' | 'idle' | 'eat' | 'drink' | 'sleep' | 'swim' | 'play'; timer: number; hunger: number; thirst: number; moving: boolean }

const SHIRTS = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xec4899, 0x14b8a6, 0xf97316, 0xffffff, 0x1f2937, 0x84cc16, 0x0ea5e9];
const pick = <T>(r: Rng, a: T[]) => a[Math.floor(r.next() * a.length)];
const fmt = (s: string, n: string) => s.replace('%s', n);

/** fixed spots for enclosure furniture (world coordinates) – shared with the renderer */
export function itemSpots(e: Enclosure) {
  const X = (cx: number) => cx * CELL, w = e.x1 - e.x0 + 1, d = e.z1 - e.z0 + 1;
  return {
    feeder: [X(e.x0 + 0.9), X(e.z0 + 0.9)] as [number, number],
    water: [X(e.x1 + 0.1), X(e.z0 + 0.9)] as [number, number],
    shelter: [X(e.x1 - 0.2), X(e.z1 - 0.2)] as [number, number],
    toy: [X(e.x0 + w * 0.55), X(e.z0 + d * 0.5)] as [number, number],
    pond: [X(e.x0 + 1.6), X(e.z1 - 0.6)] as [number, number],
  };
}

export class ParkLive {
  guests: Guest[] = [];
  rides = new Map<string, RideState>();
  trains = new Map<number, Train>();
  agents = new Map<number, AnimalAgent>();
  private fields = new Map<string, Map<number, number>>();
  private gkey = '';
  graph: VenueGraph[] = [];
  private spawnAcc = new Map<number, number>();
  private rng = new Rng(4711);
  private nextId = 1;
  private lzVer = -1;

  constructor(public c: City) {}

  private refreshGraph() {
    const vg = venueGraph(this.c);
    const key = `${this.c.roadsVersion}/${this.c.buildVersion}/${this.c.lz.version}`;
    if (key === this.gkey) return;
    this.gkey = key; this.graph = vg.list; this.fields.clear();
    // guests whose venue or target vanished: re-plan
    for (const g of this.guests) {
      const v = this.graph[g.venue];
      if (!v || !v.cellSet.has(g.cell)) { g.state = 'gone'; continue; }
      if (g.target && !v.targets.some((t) => t.key === g.target!.key)) { g.target = null; g.state = 'walk'; }
      else if (g.target) g.target = v.targets.find((t) => t.key === g.target!.key)!;
    }
    // trains
    for (const co of this.c.lz.coasters) {
      const tr = this.trains.get(co.id);
      if (!co.closed) { this.trains.delete(co.id); continue; }
      if (!tr || tr.co !== co || this.lzVer !== this.c.lz.version) {
        const lane = resample(buildTrack(co)); simulate(co, lane, true);
        this.trains.set(co.id, { co, lane, s: 0, phase: 'load', t: 0, riders: tr?.riders || [], test: tr?.test || false });
      }
    }
    for (const id of [...this.trains.keys()]) if (!this.c.lz.coasters.some((k) => k.id === id)) this.trains.delete(id);
    this.lzVer = this.c.lz.version;
  }
  private field(v: VenueGraph, t: Target) {
    const k = v.idx + ':' + t.key;
    let f = this.fields.get(k); if (!f) { f = flowField(v, t); this.fields.set(k, f); }
    return f;
  }
  cfg(v: VenueGraph): VenueCfg { return this.c.lz.venueFor(v.gate); }

  // ------------------------------------------------------------------ main update (game seconds)
  update(gdt: number, tod: number) {
    if (gdt <= 0) return;
    this.refreshGraph();
    const open = tod > 8 && tod < 22.5;
    // spawn guests
    let total = this.guests.length;
    for (const v of this.graph) {
      if (v.entry < 0 || !v.targets.length) continue;
      const cfg = this.cfg(v);
      const D = cfg.potential; if (D <= 0) continue;
      const perDay = Math.min(D, 14), w = D / perDay;
      let acc = (this.spawnAcc.get(v.idx) || 0) + (open ? perDay * gdt / DAY_SECONDS * 2.2 : 0);
      const here = this.guests.filter((g) => g.venue === v.idx).length;
      while (acc >= 1) { acc -= 1; if (here < 170 && total < 300) { this.spawn(v, cfg, w); total++; } }
      this.spawnAcc.set(v.idx, acc);
    }
    // rides
    for (const v of this.graph) for (const t of v.targets) if (t.b && ['ride', 'show', 'zoohouse', 'extra'].includes(t.kind)) this.rideTick(v, t, gdt);
    for (const tr of this.trains.values()) this.trainTick(tr, gdt);
    // guests
    for (const g of this.guests) this.guestTick(g, gdt, tod);
    if (this.guests.some((g) => g.state === 'gone')) this.guests = this.guests.filter((g) => g.state !== 'gone');
    // animals
    this.animalsTick(gdt, tod);
  }

  private spawn(v: VenueGraph, cfg: VenueCfg, w: number) {
    const r = this.rng, age = r.next() < 0.28 ? 6 + Math.floor(r.next() * 10) : r.next() < 0.85 ? 18 + Math.floor(r.next() * 40) : 60 + Math.floor(r.next() * 20);
    const budget = Math.round(25 + r.next() * 90 * (age < 16 ? 0.5 : 1));
    if (budget < cfg.ticket) { cfg.thoughts['Eintritt zu teuer'] = (cfg.thoughts['Eintritt zu teuer'] || 0) + 1; return; }
    const [sx, sz] = v.spawn;
    const g: Guest = { id: this.nextId++, venue: v.idx, name: personName(() => r.next()), age, budget, money: budget - cfg.ticket, spent: cfg.ticket,
      thrill: age < 12 ? r.next() * 0.4 : age > 60 ? r.next() * 0.3 : r.next(), family: age < 14 || age > 55 ? 0.6 + r.next() * 0.4 : r.next() * 0.6,
      foodie: r.next(), shopper: r.next(), animals: 0.3 + r.next() * 0.7,
      hunger: r.next() * 40, thirst: r.next() * 40, tired: r.next() * 15, nausea: 0, toilet: r.next() * 30, happy: 65,
      fav: '', favScore: 0, thoughts: [], visited: {}, x: sx, z: sz, yaw: 0, ox: (r.next() - 0.5) * 3, oz: (r.next() - 0.5) * 3, cell: v.entry,
      target: null, state: 'walk', timer: 0, shirt: pick(r, SHIRTS), balloon: 0, rides: 0, w, act: 'Betritt den Park' };
    this.guests.push(g);
    cfg.guestsToday += w;
    this.c.lz.earn(cfg, cfg.ticket * w);
  }
  private think(g: Guest, key: keyof typeof GUEST_THOUGHTS, name = '') {
    const s = fmt(pick(this.rng, GUEST_THOUGHTS[key]), name);
    if (g.thoughts[0] === s) return;
    g.thoughts.unshift(s); if (g.thoughts.length > 6) g.thoughts.pop();
    const v = this.graph[g.venue]; if (v) { const cfg = this.cfg(v); cfg.thoughts[key] = (cfg.thoughts[key] || 0) + 1; }
  }

  // ------------------------------------------------------------------ decisions
  private ratingOf(t: Target): { e: number; i: number; n: number; price: number; seats: number; ok: boolean } {
    if (t.co) { const s = t.co.stats; return { e: s ? s.excitement : 0, i: s ? s.intensity : 0, n: s ? s.nausea : 0, price: t.co.price, seats: 24, ok: !!(t.co.open && s?.ok && !t.co.down) }; }
    const pk = SVC[t.b!.svc].pk!, b = t.b!;
    return { e: (pk.excitement || 0) + (b.variant ? 0.5 : 0), i: pk.intensity || 0, n: pk.nausea || 0, price: b.pk?.price ?? pk.price, seats: pk.seats || 10, ok: !(b.pk?.closed || (b.pk?.down || 0) > 0) };
  }
  private choose(g: Guest, v: VenueGraph, tod: number) {
    if (tod > 22.5 || g.tired > 92 || g.happy < 12 || (g.money < 2 && g.hunger < 80)) { this.leave(g, v, g.tired > 92 ? 'tired' : g.money < 2 ? 'broke' : 'nothing'); return; }
    const maxI = g.age < 12 ? 4 : g.age > 60 ? 3.5 : 2.5 + g.thrill * 7;
    let best: Target | null = null, bs = 4;
    const lz = this.c.lz;
    for (const t of v.targets) {
      const d = this.field(v, t).get(g.cell); if (d === undefined) continue;
      const seen = g.visited[t.key] || 0;
      let s = -1e9;
      const kind = t.kind;
      if (kind === 'toilet') s = g.toilet > 55 ? 60 + g.toilet : -1;
      else if (kind === 'food' || kind === 'drink') {
        const pk = SVC[t.b!.svc].pk!, price = t.b!.pk?.price ?? pk.price;
        if (g.money < price || t.b!.pk?.closed) continue;
        s = Math.max((pk.hunger || 0) > 0 && g.hunger > 45 ? g.hunger * (1 + g.foodie * 0.4) * (pk.hunger! / 60) : 0, (pk.thirst || 0) > 0 && g.thirst > 45 ? g.thirst * (pk.thirst! / 60) : 0);
        if (t.b!.svc === 'restaurant' && g.tired > 60) s += g.tired * 0.6;
        s -= Math.max(0, price - (pk.price * 1.6)) * 3;
      } else if (kind === 'shop') { const price = t.b!.pk?.price ?? 12; s = g.money > price * 2.5 && !seen ? 10 + g.shopper * 25 : -1; }
      else if (kind === 'encl') {
        const an = lz.animals.filter((a) => a.encl === t.e!.id);
        if (!an.length) continue;
        const ap = Math.max(...an.map((a) => SPEC[a.sp].appeal)) * (0.6 + Math.min(1, an.length / 4) * 0.4);
        s = ap * 6 * g.animals * Math.pow(0.35, seen);
      } else if (kind === 'vet') continue;
      else {
        const r = this.ratingOf(t);
        if (!r.ok) continue;
        if (r.i > maxI + 0.5) { if (!seen && this.rng.chance(0.05)) this.think(g, 'intense', t.name); continue; }
        if (g.nausea > 45 && r.n > 3) continue;
        if (g.money < r.price) continue;
        const value = 1 + r.e * 1.3;
        s = r.e * 9 * (0.55 + (kind === 'coaster' ? g.thrill : g.family) * 0.7) * Math.pow(0.4, seen) - Math.max(0, r.price - value) * 6;
        const rs = t.co ? this.trains.get(t.co.id)?.riders.length || 0 : this.rides.get(t.key)?.queue.length || 0;
        s -= rs / Math.max(1, r.seats) * 6;
        if (r.price > value * 1.8 && this.rng.chance(0.05)) this.think(g, 'expensive', t.name);
      }
      s -= d * 0.45;
      s += this.rng.next() * 8;
      if (s > bs) { bs = s; best = t; }
    }
    if (!best) {
      if (g.hunger > 70 && !v.targets.some((t) => t.kind === 'food')) this.think(g, 'hungry');
      else if (g.thirst > 70 && !v.targets.some((t) => t.kind === 'drink')) this.think(g, 'thirsty');
      else if (g.toilet > 80) this.think(g, 'toilet');
      if (this.rng.chance(0.4)) { this.leave(g, v, 'nothing'); return; }
      g.target = v.targets[Math.floor(this.rng.next() * v.targets.length)] || null; g.act = 'Schlendert umher';
      return;
    }
    g.target = best; g.act = `Geht zu: ${best.name}`;
  }
  private leave(g: Guest, v: VenueGraph, why: 'tired' | 'broke' | 'nothing') {
    if (g.state === 'leave') return;
    this.think(g, why);
    g.state = 'leave'; g.act = 'Geht nach Hause';
    g.target = { key: 'gate', kind: 'food', name: 'Ausgang', access: [v.entry], x: v.spawn[0], z: v.spawn[1] };
    const s = g.happy; const cfg = this.cfg(v); cfg.thoughts['_happy'] = ((cfg.thoughts['_happy'] || 60) * 0.95 + s * 0.05);
  }

  // ------------------------------------------------------------------ guest tick
  private guestTick(g: Guest, dt: number, tod: number) {
    const v = this.graph[g.venue]; if (!v) { g.state = 'gone'; return; }
    const cfg = this.cfg(v);
    g.hunger = Math.min(100, g.hunger + dt * 0.55); g.thirst = Math.min(100, g.thirst + dt * 0.7); g.toilet = Math.min(100, g.toilet + dt * 0.45);
    g.tired = Math.min(100, g.tired + dt * (g.state === 'walk' || g.state === 'leave' ? 0.22 : 0.1)); g.nausea = Math.max(0, g.nausea - dt * 0.6);
    if (g.hunger > 85 || g.thirst > 85 || g.toilet > 90) g.happy -= dt * 0.25;
    if (cfg.clean < 40) { g.happy -= dt * 0.05; if (this.rng.chance(dt * 0.002)) this.think(g, 'dirty'); }
    g.happy = Math.max(0, Math.min(100, g.happy));
    if (g.state === 'ride' || g.state === 'queue') return;
    if (g.state === 'use' || g.state === 'watch') { g.timer -= dt; if (g.timer <= 0) { g.state = 'walk'; g.target = null; } return; }
    if (!g.target) { this.choose(g, v, tod); if (!g.target) return; }
    // walk along the flow field
    const f = g.target.key === 'gate' ? this.gateField(v) : this.field(v, g.target);
    const d = f.get(g.cell);
    if (d === undefined) { g.target = null; return; }
    const cx = g.cell % N, cz = (g.cell / N) | 0;
    if (d === 0) {
      // arrived next to the target: step to the edge, then interact
      const tx = g.target.x, tz = g.target.z;
      const ex = (cx + 0.5) * CELL + Math.max(-3, Math.min(3, tx - (cx + 0.5) * CELL)), ez = (cz + 0.5) * CELL + Math.max(-3, Math.min(3, tz - (cz + 0.5) * CELL));
      if (this.stepTo(g, ex, ez, dt * 2.4)) this.arrive(g, v, cfg);
      return;
    }
    let next = -1, nd = d;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (cz + dz) * N + cx + dx; const dj = f.get(j); if (dj !== undefined && dj < nd) { nd = dj; next = j; } }
    if (next < 0) { g.target = null; return; }
    const nx = (next % N + 0.5) * CELL + g.ox, nz = (((next / N) | 0) + 0.5) * CELL + g.oz;
    if (this.stepTo(g, nx, nz, dt * 2.4)) g.cell = next;
  }
  private gateFields = new Map<number, Map<number, number>>();
  private gateField(v: VenueGraph) {
    const k = v.idx * 1e6 + v.cells.length;
    let f = this.gateFields.get(k);
    if (!f) { f = flowField(v, { key: 'gate', kind: 'food', name: '', access: [v.entry], x: 0, z: 0 }); this.gateFields.set(k, f); }
    return f;
  }
  private stepTo(g: Guest, x: number, z: number, step: number): boolean {
    const dx = x - g.x, dz = z - g.z, l = Math.hypot(dx, dz);
    if (l < 0.3) return true;
    g.yaw = Math.atan2(dx, dz);
    const k = Math.min(1, step / l); g.x += dx * k; g.z += dz * k;
    return l <= step;
  }
  private arrive(g: Guest, v: VenueGraph, cfg: VenueCfg) {
    const t = g.target!;
    if (t.key === 'gate') { g.state = 'gone'; return; }
    g.visited[t.key] = (g.visited[t.key] || 0) + 1;
    const lz = this.c.lz;
    const pay = (price: number, b?: Building, co?: Coaster) => {
      g.money -= price; g.spent += price; lz.earn(cfg, price * g.w);
      if (b) { b.pk ||= { price, closed: false, riders: 0, income: 0, rel: 100, down: 0 }; b.pk.income += price * g.w; b.pk.riders += g.w; }
      if (co) { co.income += price * g.w; co.riders += g.w; }
    };
    if (t.kind === 'toilet') { g.toilet = 0; g.state = 'use'; g.timer = 3; g.act = 'Auf der Toilette'; return; }
    if (t.kind === 'food' || t.kind === 'drink') {
      const pk = SVC[t.b!.svc].pk!, price = t.b!.pk?.price ?? pk.price;
      if (g.money < price) { this.think(g, 'expensive', t.name); g.target = null; return; }
      pay(price, t.b);
      g.hunger = Math.max(0, g.hunger - (pk.hunger || 0)); g.thirst = Math.max(0, g.thirst - (pk.thirst || 0));
      if (t.b!.svc === 'restaurant') g.tired = Math.max(0, g.tired - 30);
      g.happy = Math.min(100, g.happy + 3); g.state = 'use'; g.timer = t.b!.svc === 'restaurant' ? 12 : 4; g.act = pk.kind === 'food' ? 'Isst etwas' : 'Trinkt etwas';
      return;
    }
    if (t.kind === 'shop') { const price = t.b!.pk?.price ?? 12; if (g.money >= price) { pay(price, t.b); g.balloon = SHIRTS[(g.id * 7) % SHIRTS.length]; g.happy = Math.min(100, g.happy + 4); } g.state = 'use'; g.timer = 4; g.act = 'Kauft ein Souvenir'; return; }
    if (t.kind === 'encl') {
      const an = lz.animals.filter((a) => a.encl === t.e!.id);
      if (an.length) {
        const sp = SPEC[an[0].sp], h = an.reduce((s, a) => s + a.happy, 0) / an.length;
        g.happy = Math.min(100, g.happy + sp.appeal * (h / 100) * 1.4 - (h < 40 ? 4 : 0));
        this.think(g, h < 40 ? 'sadAnimals' : 'animals', sp.plural);
        if (sp.appeal * h > g.favScore) { g.favScore = sp.appeal * h; g.fav = sp.plural; }
      }
      g.state = 'watch'; g.timer = 6 + this.rng.next() * 6; g.act = `Beobachtet ${t.name}`; g.yaw = Math.atan2(t.x - g.x, t.z - g.z);
      return;
    }
    // rides, shows, zoo houses, coasters → queue
    const r = this.ratingOf(t);
    if (!r.ok || g.money < r.price) { g.target = null; return; }
    if (t.co) { const tr = this.trains.get(t.co.id); if (!tr) { g.target = null; return; } tr.riders.push(g.id); }
    else { const rs = this.rideState(t); rs.queue.push(g.id); }
    g.state = 'queue'; g.act = `Wartet: ${t.name}`;
  }
  private rideState(t: Target): RideState {
    let rs = this.rides.get(t.key);
    if (!rs) { const pk = SVC[t.b!.svc].pk!; rs = { queue: [], riding: [], t: 0, running: false, cycle: pk.cycle || 8, seats: pk.seats || 10 }; this.rides.set(t.key, rs); }
    return rs;
  }
  private byId = (id: number) => this.guests.find((g) => g.id === id);
  /** guest finished an attraction */
  private finish(g: Guest, t: Target, r: { e: number; i: number; n: number }) {
    g.state = 'walk'; g.target = null; g.rides++;
    const maxI = g.age < 12 ? 4 : g.age > 60 ? 3.5 : 2.5 + g.thrill * 7;
    const fun = r.e * 3.2 - Math.max(0, r.i - maxI) * 6 + (t.b?.variant || t.co?.theme ? 2 : 0);
    g.happy = Math.max(0, Math.min(100, g.happy + fun));
    g.nausea = Math.min(100, g.nausea + r.n * 5);
    g.tired = Math.min(100, g.tired + 2);
    if (g.nausea > 70) this.think(g, 'sick'); else this.think(g, fun > 18 ? 'great' : 'ok', t.name);
    if (fun > g.favScore) { g.favScore = fun; g.fav = t.name; }
    if ((t.b?.variant || t.co?.theme) && this.rng.chance(0.15)) this.think(g, 'theme');
  }
  private rideTick(v: VenueGraph, t: Target, dt: number) {
    const rs = this.rideState(t);
    const r = this.ratingOf(t);
    rs.t += dt;
    if (rs.running) {
      if (rs.t >= rs.cycle) { rs.running = false; rs.t = 0; for (const id of rs.riding) { const g = this.byId(id); if (g) this.finish(g, t, r); } rs.riding = []; }
      return;
    }
    if (!r.ok) { for (const id of rs.queue) { const g = this.byId(id); if (g) { g.state = 'walk'; g.target = null; } } rs.queue = []; return; }
    if (rs.queue.length && rs.t > 2.5) {
      const cfg = this.cfg(v);
      const board = rs.queue.splice(0, rs.seats);
      for (const id of board) { const g = this.byId(id); if (!g) continue; if (g.money < r.price) { g.state = 'walk'; g.target = null; continue; } g.money -= r.price; g.spent += r.price; this.c.lz.earn(cfg, r.price * g.w); const pk = (t.b!.pk ||= { price: r.price, closed: false, riders: 0, income: 0, rel: 100, down: 0 }); pk.income += r.price * g.w; pk.riders += g.w; g.state = 'ride'; g.act = `Fährt: ${t.name}`; rs.riding.push(id); }
      rs.running = rs.riding.length > 0; rs.t = 0;
    }
  }
  /** is a flat ride currently running (renderer) */
  running(b: Building) { for (const [k, rs] of this.rides) if (k === 'b' + b.id) return rs.running; return false; }

  // ------------------------------------------------------------------ coaster trains
  private trainTick(tr: Train, dt: number) {
    const co = tr.co, L = tr.lane, n = L.p.length;
    if (tr.phase === 'load') {
      tr.t += dt;
      const ok = (co.open && co.stats?.ok && !co.down) || tr.test;
      if (!ok) { for (const id of tr.riders) { const g = this.byId(id); if (g) { g.state = 'walk'; g.target = null; } } tr.riders = []; return; }
      if (tr.t > 8 && (tr.riders.length || tr.test || tr.t > 30)) {
        tr.phase = 'run'; tr.s = 0;
        const cap = 24, aboard = tr.riders.splice(0, cap);
        const v = this.graph.find((g) => g.contents.coasters.includes(co));
        for (const id of aboard) {
          const g = this.byId(id); if (!g) continue;
          if (g.money < co.price) { g.state = 'walk'; g.target = null; continue; }
          g.money -= co.price; g.spent += co.price; if (v) this.c.lz.earn(this.cfg(v), co.price * g.w); co.income += co.price * g.w; co.riders += g.w;
          g.state = 'ride'; g.act = `Fährt: ${co.name}`;
        }
        (tr as Train & { aboard?: number[] }).aboard = aboard;
      }
      return;
    }
    const i = Math.min(n - 1, Math.floor(tr.s / L.total * n));
    tr.s += Math.max(1.2, L.v[i] || 1.2) * dt;
    if (tr.s >= L.total) {
      tr.phase = 'load'; tr.t = 0; tr.s = 0; tr.test = false;
      const aboard = (tr as Train & { aboard?: number[] }).aboard || [];
      const st = co.stats;
      for (const id of aboard) { const g = this.byId(id); if (g && st) this.finish(g, { key: 'c' + co.id, kind: 'coaster', name: co.name, co, access: [], x: 0, z: 0 }, { e: st.excitement, i: st.intensity, n: st.nausea }); }
      (tr as Train & { aboard?: number[] }).aboard = [];
    }
  }
  testRun(co: Coaster) { this.refreshGraph(); const tr = this.trains.get(co.id); if (tr) tr.test = true; }

  // ------------------------------------------------------------------ animals
  private animalsTick(dt: number, tod: number) {
    const lz = this.c.lz, night = tod < 6 || tod > 21.5;
    const alive = new Set<number>();
    for (const a of lz.animals) {
      alive.add(a.id);
      const e = lz.enclosures.find((x) => x.id === a.encl); if (!e) continue;
      const s = SPEC[a.sp], spots = itemSpots(e);
      let ag = this.agents.get(a.id);
      const rnd = () => [(e.x0 + 0.5 + this.rng.next() * (e.x1 - e.x0)) * CELL, (e.z0 + 0.5 + this.rng.next() * (e.z1 - e.z0)) * CELL] as [number, number];
      if (!ag) { const [x, z] = rnd(); ag = { id: a.id, x, z, yaw: this.rng.next() * 6.28, tx: x, tz: z, state: 'idle', timer: this.rng.next() * 3, hunger: this.rng.next() * 50, thirst: this.rng.next() * 50, moving: false }; this.agents.set(a.id, ag); }
      ag.hunger = Math.min(100, ag.hunger + dt * 0.6); ag.thirst = Math.min(100, ag.thirst + dt * 0.75);
      const speed = s.speed * (a.age < s.adult * 360 * 0.3 ? 0.8 : 1) * (a.sick ? 0.5 : 1);
      if (ag.state === 'walk') {
        const dx = ag.tx - ag.x, dz = ag.tz - ag.z, l = Math.hypot(dx, dz);
        ag.moving = l > 0.2;
        if (l < 0.3) { ag.state = ag.timer > 0 ? ag.state : 'idle'; this.arriveAnimal(ag, e, night); }
        else { ag.yaw = Math.atan2(dx, dz); const k = Math.min(1, speed * dt / l); ag.x += dx * k; ag.z += dz * k; }
        continue;
      }
      ag.moving = false;
      ag.timer -= dt;
      if (ag.timer > 0) continue;
      // decide
      if (night && ag.state !== 'sleep') { const [x, z] = e.items.shelter ? spots.shelter : rnd(); this.go(ag, x + (this.rng.next() - 0.5) * 5, z + (this.rng.next() - 0.5) * 5, 'sleep'); continue; }
      if (night) { ag.timer = 5; continue; }
      if (ag.hunger > 60 && e.items.feeder && e.food > 3) { const [x, z] = spots.feeder; this.go(ag, x + (this.rng.next() - 0.5) * 4, z + (this.rng.next() - 0.5) * 4, 'eat'); continue; }
      if (ag.thirst > 60 && (e.items.water || e.items.pond)) { const [x, z] = e.items.water ? spots.water : spots.pond; this.go(ag, x + (this.rng.next() - 0.5) * 3, z + (this.rng.next() - 0.5) * 3, 'drink'); continue; }
      if (e.items.pond && ['hippo', 'croc', 'penguin', 'polar', 'flamingo', 'bear'].includes(s.id) && this.rng.chance(0.3)) { const [x, z] = spots.pond; this.go(ag, x + (this.rng.next() - 0.5) * 6, z + (this.rng.next() - 0.5) * 6, 'swim'); continue; }
      if (e.items.toy && this.rng.chance(0.2)) { const [x, z] = spots.toy; this.go(ag, x + (this.rng.next() - 0.5) * 3, z + (this.rng.next() - 0.5) * 3, 'play'); continue; }
      const [x, z] = rnd(); this.go(ag, x, z, 'idle');
    }
    for (const id of [...this.agents.keys()]) if (!alive.has(id)) this.agents.delete(id);
  }
  private go(ag: AnimalAgent, x: number, z: number, then: AnimalAgent['state']) { ag.tx = x; ag.tz = z; ag.state = 'walk'; (ag as AnimalAgent & { then?: string }).then = then; ag.timer = 0; }
  private arriveAnimal(ag: AnimalAgent, e: Enclosure, night: boolean) {
    const then = (ag as AnimalAgent & { then?: AnimalAgent['state'] }).then || 'idle';
    ag.state = then;
    if (then === 'eat') { ag.timer = 6; ag.hunger = 0; e.food = Math.max(0, e.food - 0.3); }
    else if (then === 'drink') { ag.timer = 4; ag.thirst = 0; }
    else if (then === 'sleep') ag.timer = night ? 20 : 4;
    else if (then === 'swim') ag.timer = 8;
    else if (then === 'play') ag.timer = 6;
    else ag.timer = 2 + this.rng.next() * 5;
  }
  /** status line for the animal inspector */
  animalStatus(id: number): string {
    const ag = this.agents.get(id); if (!ag) return 'Ruht';
    return ag.state === 'walk' ? ({ eat: 'Geht zum Futter', drink: 'Geht trinken', sleep: 'Sucht einen Schlafplatz', swim: 'Geht baden', play: 'Will spielen', idle: 'Streift umher', walk: 'Läuft' } as Record<string, string>)[(ag as AnimalAgent & { then?: string }).then || 'idle']
      : ({ idle: 'Schaut sich um', eat: 'Frisst', drink: 'Trinkt', sleep: 'Schläft', swim: 'Badet', play: 'Spielt' } as Record<string, string>)[ag.state];
  }
  nearestGuest(x: number, z: number, r: number): Guest | null {
    let best: Guest | null = null, bd = r * r;
    for (const g of this.guests) { if (g.state === 'ride') continue; const d = (g.x - x) ** 2 + (g.z - z) ** 2; if (d < bd) { bd = d; best = g; } }
    return best;
  }
  nearestAnimal(x: number, z: number, r: number): number {
    let best = -1, bd = r * r;
    for (const ag of this.agents.values()) { const d = (ag.x - x) ** 2 + (ag.z - z) ** 2; if (d < bd) { bd = d; best = ag.id; } }
    return best;
  }
}
