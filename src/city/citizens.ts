// Citizens with a daily life: every tracked citizen has a name, age, home, workplace and a schedule.
// They drive or walk to work, go shopping or to the park and come home in the evening.
// Long trips use a car (Traffic), short trips are walked on the sidewalk (pedestrians).
// For big cities one tracked citizen stands for several residents.

import { N, CELL, Zone } from '../config';
import { City, Building, DIRS } from './city';
import { Traffic, Car } from './traffic';
import { Rng } from '../core/rng';
import { jobFor } from './names';

const FIRST_M = ['Lukas', 'Leon', 'Finn', 'Jonas', 'Paul', 'Elias', 'Ben', 'Noah', 'Felix', 'Max', 'Emil', 'Henry', 'Anton', 'Moritz', 'David', 'Tim', 'Jan', 'Tom', 'Erik', 'Malte', 'Ole', 'Sven', 'Stefan', 'Thomas', 'Michael', 'Andreas', 'Klaus', 'Peter', 'Jürgen', 'Mehmet', 'Luca', 'Mattis', 'Karl', 'Simon', 'Niklas'];
const FIRST_F = ['Mia', 'Emma', 'Hannah', 'Sofia', 'Lina', 'Emilia', 'Marie', 'Lea', 'Clara', 'Ella', 'Lena', 'Anna', 'Laura', 'Sarah', 'Julia', 'Lisa', 'Nina', 'Paula', 'Frieda', 'Ida', 'Sabine', 'Petra', 'Claudia', 'Monika', 'Ayşe', 'Elif', 'Greta', 'Mila', 'Luisa', 'Johanna', 'Carla', 'Jana', 'Kim', 'Ronja', 'Svenja'];
const LAST = ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Schwarz', 'Braun', 'Zimmermann', 'Krüger', 'Hartmann', 'Lange', 'Werner', 'Krause', 'Lehmann', 'Köhler', 'Maier', 'Huber', 'Kaya', 'Yilmaz', 'Nowak', 'Berger', 'Vogel', 'Frank', 'Roth', 'Sommer', 'Winter', 'Brandt', 'Lorenz', 'Kühn'];

export type Activity = 'home' | 'work' | 'shop' | 'park' | 'school' | 'travel';
export interface Citizen {
  id: number; name: string; age: number; home: number; work: number; job: string;
  kind: 'worker' | 'student' | 'senior' | 'kid';
  at: Activity; goal: Activity; dest: number;
  leave: number; back: number;          // hour the citizen leaves for work / returns
  nextAct: number;                      // absolute hour of the next decision
  car: number;                          // car model (0..6) or -1 (no car)
  color: number; shirt: number;
  agent: 'car' | 'walk' | 'transit' | null;
  arriveAt: number;                     // off-screen trips (no car, far away)
  log: string[];
  /** tank level 0..1 – nearly empty: the next car trip goes via a gas station */
  fuel?: number;
  /** parking garage where the car stands while its owner is at work / shopping */
  parked?: number;
}
export interface Walker {
  cid: number; path: Int32Array; k: number; t: number; x: number; y: number; z: number; yaw: number; speed: number; side: number; alive: boolean; bike?: boolean;
  /** front doors of the start and destination building; phase 0 = stepping out, 1 = on the way, 2 = going in */
  pre?: [number, number]; post?: [number, number]; ph?: number; from?: [number, number];
}

const SHIRTS = [0xe63946, 0x1d7cd6, 0x2a9d47, 0xf4a261, 0x8e44ad, 0xffd166, 0x06d6a0, 0xef476f, 0x118ab2, 0xf8fafc, 0x334155, 0xff8fab];
const CAR_COLS = [0xe9ecef, 0x1f2937, 0xb91c1c, 0x1d4ed8, 0x9ca3af, 0x065f46, 0xf59e0b, 0x6b21a8, 0xf8fafc, 0x374151, 0x0ea5e9, 0x7c2d12];
export const CAR_MODELS = ['Limousine', 'Kleinwagen', 'SUV', 'Kombi', 'Transporter', 'Pickup', 'Taxi'];

export class Citizens {
  list = new Map<number, Citizen>();
  walkers: Walker[] = [];
  clock = 0;                 // absolute hours (advances with the visible day)
  private nextId = 1;
  private rng = new Rng(777);
  private syncAcc = 99;
  private lastTod = -1;
  maxTracked = 700;
  maxWalkers = 260;
  /** residents per tracked citizen */
  scale = 1;

  constructor(public c: City, public traffic: Traffic) {
    traffic.onArrive = (car) => this.arrived(car.cid, car.dest);
    traffic.onRefuel = (car) => {
      c.money += 3 * Math.min(20, this.scale); // fuel tax
      const ci = this.list.get(car.cid); if (!ci) return;
      ci.fuel = 1; this.note(ci, 'hat getankt');
    };
    c.tr.onArrive = (cid) => { const ci = this.list.get(cid); if (ci && ci.at === 'travel') { ci.arriveAt = 0; this.arrived(cid, ci.dest); } };
    c.tr.scale = () => this.scale;
  }

  private name(f: boolean) { return `${this.rng.pick(f ? FIRST_F : FIRST_M)} ${this.rng.pick(LAST)}`; }

  /** keep the tracked population in line with the residential buildings */
  private sync() {
    const c = this.c;
    const homes: Building[] = [], jobs: Building[] = [];
    let pop = 0;
    for (const b of c.buildings) {
      if (!b || b.abandoned) continue;
      if (b.kind === 'zone' && b.type === Zone.Res) { if (b.occ > 0) { homes.push(b); pop += b.occ; } }
      else if (b.cap > 0) jobs.push(b);
    }
    this.scale = Math.max(1, pop / this.maxTracked);
    const want = new Map<number, number>();
    for (const h of homes) want.set(h.id, Math.max(1, Math.round(h.occ / this.scale)));
    // remove citizens whose home is gone or over-full
    const have = new Map<number, number>();
    for (const ci of this.list.values()) {
      const w = want.get(ci.home) || 0, n = (have.get(ci.home) || 0) + 1;
      if (n > w) { this.remove(ci); continue; }
      have.set(ci.home, n);
      if (ci.work >= 0 && !c.buildings[ci.work]) ci.work = -1;
    }
    // move in
    for (const h of homes) {
      let n = have.get(h.id) || 0;
      const w = want.get(h.id)!;
      while (n < w && this.list.size < this.maxTracked) { this.add(h, jobs); n++; }
    }
    // unemployed workers look for a job
    // parked cars per garage follow the tracked citizens (self-healing after loading / removed citizens)
    const parked = new Map<number, number>();
    for (const ci of this.list.values()) if (ci.parked !== undefined) { if (c.buildings[ci.parked]?.svc === 'parking') parked.set(ci.parked, (parked.get(ci.parked) || 0) + 1); else ci.parked = undefined; }
    for (const b of c.buildings) if (b && b.svc === 'parking') b.uses = parked.get(b.id) || 0;
    for (const ci of this.list.values()) if (ci.kind === 'worker' && ci.work < 0 && jobs.length && this.rng.chance(0.3)) this.assignJob(ci, jobs);
  }

  private add(home: Building, jobs: Building[]) {
    const r = this.rng, f = r.chance(0.5);
    const roll = r.next();
    const kind: Citizen['kind'] = roll < 0.14 ? 'kid' : roll < 0.27 ? 'student' : roll < 0.4 ? 'senior' : 'worker';
    const age = kind === 'kid' ? r.int(6, 15) : kind === 'student' ? r.int(16, 25) : kind === 'senior' ? r.int(66, 92) : r.int(19, 65);
    const ci: Citizen = {
      id: this.nextId++, name: this.name(f), age, home: home.id, work: -1, job: kind === 'kid' ? 'Schüler:in' : kind === 'student' ? 'Student:in' : kind === 'senior' ? 'Rentner:in' : 'arbeitssuchend',
      kind, at: 'home', goal: 'home', dest: home.id,
      leave: 5.8 + r.next() * 3.2, back: 15 + r.next() * 4.2, nextAct: 0,
      car: kind === 'kid' ? -1 : r.chance(kind === 'senior' ? 0.45 : 0.72) ? (r.chance(0.04) ? 6 : r.int(0, 5)) : -1,
      color: r.pick(CAR_COLS), shirt: r.pick(SHIRTS), agent: null, arriveAt: 0, log: [], fuel: 0.15 + r.next() * 0.85,
    };
    if (kind === 'worker' && jobs.length) this.assignJob(ci, jobs);
    ci.nextAct = this.clock + r.next() * 2;
    this.list.set(ci.id, ci);
  }
  private assignJob(ci: Citizen, jobs: Building[]) {
    const b = this.rng.pick(jobs);
    ci.work = b.id;
    ci.job = jobFor(b, this.rng.next());
  }
  private remove(ci: Citizen) {
    this.list.delete(ci.id);
    for (const w of this.walkers) if (w.cid === ci.id) w.alive = false;
    for (const car of this.traffic.cars) if (car.cid === ci.id) car.cid = -1;
  }

  private hourOfDay(h: number) { return ((h % 24) + 24) % 24; }
  private note(ci: Citizen, t: string) {
    const h = this.hourOfDay(this.clock), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    ci.log.unshift(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${t}`);
    if (ci.log.length > 6) ci.log.pop();
  }

  /** decide what to do next */
  private think(ci: Citizen) {
    const c = this.c, h = this.hourOfDay(this.clock), r = this.rng;
    const pickB = (pred: (b: Building) => boolean): Building | null => {
      for (let k = 0; k < 12; k++) { const b = c.buildings[r.int(0, c.buildings.length - 1)]; if (b && !b.abandoned && pred(b)) return b; }
      return null;
    };
    const shop = () => pickB((b) => b.kind === 'zone' && b.type === Zone.Com);
    const park = () => pickB((b) => b.kind === 'svc' && (b.svc === 'park' || b.svc === 'plaza' || b.svc === 'sport'));
    const school = () => pickB((b) => b.kind === 'svc' && b.svc === 'school');
    let goal: Activity | null = null, dest: Building | null = null;
    const atHome = ci.at === 'home';
    if (ci.kind === 'worker' && ci.work >= 0) {
      if (atHome && h >= ci.leave && h < ci.leave + 2.5) { goal = 'work'; dest = c.buildings[ci.work]; }
      else if (ci.at === 'work' && h >= ci.back) {
        if (r.chance(0.3)) { goal = 'shop'; dest = shop(); }
        if (!dest) { goal = 'home'; dest = c.buildings[ci.home]; }
      } else if (atHome && h >= 19 && h < 21.5 && r.chance(0.12)) { goal = r.chance(0.5) ? 'park' : 'shop'; dest = goal === 'park' ? park() : shop(); }
    } else if (ci.kind === 'kid' || ci.kind === 'student') {
      if (atHome && h >= 7 && h < 8.5) { goal = 'school'; dest = school(); }
      else if (ci.at === 'school' && h >= 13.5) { goal = r.chance(0.35) ? 'park' : 'home'; dest = goal === 'park' ? park() : c.buildings[ci.home]; }
      else if (atHome && h >= 15 && h < 18 && r.chance(0.15)) { goal = 'park'; dest = park(); }
    } else { // seniors, job seekers
      if (atHome && h >= 9 && h < 17 && r.chance(0.18)) { goal = r.chance(0.55) ? 'shop' : 'park'; dest = goal === 'shop' ? shop() : park(); }
    }
    // everyone away from home returns at night
    if (!goal && !atHome && (h >= 21 || h < 5 || (ci.at !== 'work' && ci.at !== 'school' && r.chance(0.25)))) { goal = 'home'; dest = c.buildings[ci.home]; }
    if (goal && dest && dest.id !== this.currentBuilding(ci)) this.travel(ci, goal, dest);
    ci.nextAct = this.clock + 0.35 + r.next() * 0.5;
  }
  private currentBuilding(ci: Citizen) { return ci.dest; }

  private travel(ci: Citizen, goal: Activity, dest: Building) {
    const c = this.c, from = c.buildings[ci.dest] || c.buildings[ci.home];
    if (!from) return;
    // the car of this citizen stands in a parking garage: it is picked up there (or fetched later)
    const pg = ci.parked !== undefined ? c.buildings[ci.parked] : undefined;
    if (ci.parked !== undefined) { ci.parked = undefined; if (pg) pg.uses = Math.max(0, (pg.uses || 0) - 1); }
    let a = this.traffic.accessRoadOf(from), b = this.traffic.accessRoadOf(dest);
    const label: Record<Activity, string> = { work: 'zur Arbeit', home: 'nach Hause', shop: 'einkaufen', park: 'in den Park', school: 'zur Schule', travel: '' };
    if (a < 0 || b < 0 || a === b) { ci.at = goal; ci.dest = dest.id; this.note(ci, `geht ${label[goal]}`); return; }
    const dist = Math.abs((a % N) - (b % N)) + Math.abs(((a / N) | 0) - ((b / N) | 0));
    // public transport: stops near home and destination on the same line
    const T = this.c.tr; T.tripsToday++;
    if (dist > 5) {
      const tp = T.trip(from, dest);
      if (tp) {
        const p = ci.car < 0 ? 0.9 : 0.12 + Math.max(0, (80 - this.c.st.trafficFlow) / 100) * 0.9 + this.c.wx.transitBonus() + (tp.line.fare < 1.5 ? 0.1 : tp.line.fare > 3.5 ? -0.1 : 0);
        if (this.rng.chance(p)) {
          T.wait(tp, ci.id);
          ci.goal = goal; ci.at = 'travel'; ci.dest = dest.id; ci.agent = 'transit'; ci.arriveAt = this.clock + 5;
          this.note(ci, `nimmt die ${tp.line.name} ${label[goal]}`); return;
        }
      }
    }
    const drive = ci.car >= 0 && dist > 5;
    const bike = !drive && dist > 7;
    // by car: start at the parking garage, park in a garage near the destination
    let fromDoor = this.traffic.doorOf(from, a), toDoor = this.traffic.doorOf(dest, b), garage: Building | null = null;
    if (drive) {
      if (pg && pg.svc === 'parking') { const ga = this.traffic.accessRoadOf(pg); if (ga >= 0 && ga !== b) { a = ga; fromDoor = this.traffic.gateOf(pg); } }
      if (goal !== 'home' && dest.svc !== 'parking') {
        const g = this.traffic.parkingFor(dest, this.scale), gb = g ? this.traffic.accessRoadOf(g) : -1;
        if (g && gb >= 0 && gb !== a) { garage = g; b = gb; toDoor = this.traffic.gateOf(g); }
      }
    }
    const path = this.traffic.findPath(a, b, !drive);
    if (bike && (!path || this.walkers.length >= this.maxWalkers || dist > 70)) { // too far to walk: bike/bus "off-screen"
      ci.goal = goal; ci.at = 'travel'; ci.dest = dest.id; ci.agent = null; ci.arriveAt = this.clock + 0.4 + dist * 0.06;
      this.note(ci, `fährt mit dem Rad ${label[goal]}`); return;
    }
    if (!path) { ci.at = goal; ci.dest = dest.id; return; }
    ci.goal = goal; ci.at = 'travel'; ci.dest = dest.id;
    if (drive && this.traffic.cars.length < this.traffic.maxCars) {
      const o = { cid: ci.id, model: ci.car, color: ci.color, dest: dest.id, from: fromDoor, to: toDoor };
      ci.fuel = (ci.fuel ?? 1) - 0.04 - path.length * 0.0012;
      const plan = ci.fuel < 0.22 ? this.traffic.planFuel(a, b) : null;
      if (plan) { this.traffic.startFuelTrip(plan, o); this.note(ci, 'Tank fast leer – fährt erst zur Tankstelle'); }
      else {
        this.traffic.startCar(path, o);
        if (ci.fuel < -0.3) { ci.fuel = 1; this.note(ci, 'hat außerhalb der Stadt getankt (keine Tankstelle erreichbar)'); }
      }
      if (garage) { ci.parked = garage.id; garage.uses = (garage.uses || 0) + 1; }
      ci.agent = 'car'; this.note(ci, `fährt ${label[goal]}${garage ? ' (parkt im Parkhaus)' : ''}`);
    } else if (!drive && this.walkers.length < this.maxWalkers) {
      // step out of the front door onto the sidewalk on the building's side, and in at the destination
      const pre = this.traffic.doorOf(from, a, 0.9), post = this.traffic.doorOf(dest, b, 0.9);
      const ax = ((a % N) + 0.5) * CELL, az = (((a / N) | 0) + 0.5) * CELL, n1 = path[Math.min(1, path.length - 1)];
      const ddx = ((n1 % N) + 0.5) * CELL - ax, ddz = (((n1 / N) | 0) + 0.5) * CELL - az;
      const sd = -ddz * (pre[0] - ax) + ddx * (pre[1] - az);
      const side = Math.abs(sd) > 0.01 ? Math.sign(sd) : this.rng.chance(0.5) ? 1 : -1;
      this.walkers.push({ cid: ci.id, path, k: 0, t: 0, x: pre[0], y: 0, z: pre[1], yaw: 0, speed: bike ? 6 + this.rng.next() * 2 : 2.2 + this.rng.next() * 0.8, side, alive: true, bike, pre, post, ph: 0 });
      ci.agent = 'walk'; this.note(ci, bike ? `radelt ${label[goal]}` : `läuft ${label[goal]}`);
    } else { // no free agent slot: arrives "off-screen"
      ci.at = goal; this.note(ci, `ist ${label[goal]} unterwegs`);
    }
  }

  private arrived(cid: number, dest: number) {
    const ci = this.list.get(cid); if (!ci) return;
    ci.agent = null; ci.at = ci.goal; ci.dest = dest;
    const where: Record<Activity, string> = { work: 'ist bei der Arbeit', home: 'ist zu Hause', shop: 'kauft ein', park: 'entspannt im Park', school: 'ist in der Schule', travel: '' };
    this.note(ci, where[ci.goal]);
  }

  update(dt: number, tod: number) {
    // absolute clock follows the visible time of day
    if (this.lastTod < 0) this.clock = Math.max(this.clock, tod);
    else { let d = tod - this.lastTod; if (d < 0) d += 24; if (d < 6) this.clock += d; }
    this.lastTod = tod;
    this.syncAcc += dt;
    if (this.syncAcc > 3) { this.syncAcc = 0; this.sync(); }
    let n = 0;
    for (const ci of this.list.values()) {
      if (ci.at === 'travel') { if ((!ci.agent || ci.agent === 'transit') && ci.arriveAt && this.clock >= ci.arriveAt) { ci.arriveAt = 0; if (ci.agent === 'transit') this.c.tr.forget(ci.id); this.arrived(ci.id, ci.dest); } continue; }
      if (this.clock < ci.nextAct) continue;
      this.think(ci);
      if (++n > 40) break; // spread the work over frames
    }
    this.updateWalkers(dt);
  }

  /** where a walker joins the sidewalk at the start of the path */
  private walkerSpot(w: Walker): [number, number] {
    const i0 = w.path[0], i1 = w.path[Math.min(1, w.path.length - 1)];
    const x0 = ((i0 % N) + 0.5) * CELL, z0 = (((i0 / N) | 0) + 0.5) * CELL, x1 = ((i1 % N) + 0.5) * CELL, z1 = (((i1 / N) | 0) + 0.5) * CELL;
    let dx = x1 - x0, dz = z1 - z0; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const rt = this.c.road[i0];
    const off = (rt === 4 ? 0.55 : rt === 6 ? (w.bike ? 0.9 : 1.5) : rt === 7 ? 2.6 : w.bike ? 2.5 : 3.25) * w.side;
    return [x0 - dz * off, z0 + dx * off];
  }
  private updateWalkers(dt: number) {
    const t = this.c.t;
    for (const w of this.walkers) {
      if (!w.alive) continue;
      // through the door: out to the sidewalk / in from it (the building hides the rest)
      if (w.ph === 0 || w.ph === 2) {
        const tgt = w.ph === 0 ? this.walkerSpot(w) : w.post!;
        const dx = tgt[0] - w.x, dz = tgt[1] - w.z, l = Math.hypot(dx, dz), st = w.speed * (w.bike ? 0.45 : 0.8) * dt;
        if (l > 0.05) w.yaw = Math.atan2(dx, dz);
        if (l <= st) {
          w.x = tgt[0]; w.z = tgt[1];
          if (w.ph === 0) w.ph = 1; else { w.alive = false; this.arrived(w.cid, this.list.get(w.cid)?.dest ?? -1); continue; }
        } else { w.x += dx / l * st; w.z += dz / l * st; }
        w.y = t.heightAt(w.x, w.z) + 0.15;
        continue;
      }
      w.t += w.speed * dt / CELL;
      while (w.t >= 1) {
        w.t -= 1; w.k++;
        if (w.k >= w.path.length - 1) {
          if (w.post) { w.ph = 2; w.k = w.path.length - 2; w.t = 1; break; }
          w.alive = false; this.arrived(w.cid, this.list.get(w.cid)?.dest ?? -1); break;
        }
      }
      if (!w.alive || w.ph === 2) continue;
      const i0 = w.path[w.k], i1 = w.path[Math.min(w.k + 1, w.path.length - 1)];
      const x0 = ((i0 % N) + 0.5) * CELL, z0 = (((i0 / N) | 0) + 0.5) * CELL, x1 = ((i1 % N) + 0.5) * CELL, z1 = (((i1 / N) | 0) + 0.5) * CELL;
      let dx = x1 - x0, dz = z1 - z0; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const rt = this.c.road[i0];
      const off = (rt === 4 ? 0.55 : rt === 6 ? (w.bike ? 0.9 : 1.5) : rt === 7 ? 2.6 : w.bike ? 2.5 : 3.25) * w.side; // sidewalk / lane
      w.x = x0 + (x1 - x0) * w.t - dz * off; w.z = z0 + (z1 - z0) * w.t + dx * off;
      w.yaw = Math.atan2(dx, dz);
      const cx = i0 % N, cz = (i0 / N) | 0;
      w.y = (this.c.road[i0] && t.isWater(cx, cz) ? this.c.roadDeck(cx, cz) : t.heightAt(w.x, w.z)) + 0.15;
    }
    if (this.walkers.some((w) => !w.alive)) this.walkers = this.walkers.filter((w) => w.alive);
  }

  /** citizen whose car or body is closest to a world position */
  nearest(x: number, z: number, r = 5): Citizen | null {
    let best: Citizen | null = null, bd = r * r;
    for (const w of this.walkers) { const d = (w.x - x) ** 2 + (w.z - z) ** 2; if (d < bd) { bd = d; best = this.list.get(w.cid) || null; } }
    for (const car of this.traffic.cars) { if (car.cid < 0) continue; const d = (car.x - x) ** 2 + (car.z - z) ** 2; if (d < bd) { bd = d; best = this.list.get(car.cid) || null; } }
    return best;
  }
  /** current world position of a citizen (if visible) */
  position(cid: number): { x: number; y: number; z: number } | null {
    for (const w of this.walkers) if (w.cid === cid) return w;
    for (const car of this.traffic.cars) if (car.cid === cid) return car;
    return null;
  }
  statusText(ci: Citizen): string {
    const label: Record<Activity, string> = { work: 'bei der Arbeit', home: 'zu Hause', shop: 'beim Einkaufen', park: 'im Park', school: 'in der Schule', travel: 'unterwegs' };
    if (ci.at === 'travel') { const to: Record<Activity, string> = { work: 'zur Arbeit', home: 'nach Hause', shop: 'zum Einkaufen', park: 'in den Park', school: 'zur Schule', travel: '' }; return ci.agent === 'transit' ? `Mit Bus & Bahn ${to[ci.goal]}` : `${ci.agent === 'car' ? 'Fährt' : ci.agent === 'walk' ? (this.walkers.find((w) => w.cid === ci.id)?.bike ? 'Radelt' : 'Läuft') : 'Radelt'} ${to[ci.goal]}`; }
    return label[ci.at];
  }
  reset() { this.list.clear(); this.walkers = []; }
}

export { DIRS };
export type { Car };
