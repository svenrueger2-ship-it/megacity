// Stadtleben: everything that makes the streets feel alive around the camera.
//  - ambient pedestrians (walkers, joggers, dog walkers, kids, seniors) who stroll the sidewalks, stop at shop windows
//    and chat when they meet someone,
//  - ambient cars that fill the roads in view (they obey traffic lights and queue like every other car),
//  - small scripted scenes: street musicians with an audience, fender benders with a police car, ambulance calls,
//    small fires with the fire brigade, garbage trucks in the morning, ice cream vans in summer, wedding convoys,
//    snowball fights in winter.
// Only the area around the camera is populated, so the cost stays bounded in huge cities.

import { N, CELL, ROADS, Zone } from '../config';
import type { City, Building } from './city';
import { DIRS } from './city';
import { Traffic, Car } from './traffic';
import { Rng } from '../core/rng';

export interface Ped {
  id: number; x: number; y: number; z: number; yaw: number;
  cell: number; next: number; prev: number; t: number; speed: number; off: number;
  shirt: number; kind: 0 | 1 | 2 | 3 | 4; // walker, jogger, kid, dog walker, senior
  state: 0 | 1 | 2;                        // moving, idle (shop window), chatting
  timer: number; scale: number; fade: number; ttl: number; alive: boolean; ph: number;
  dog?: { x: number; y: number; z: number; yaw: number; col: number };
  bubble?: number;                         // icon above the head while chatting
  /** stepping out of / into a front door (people come from and go into buildings instead of popping up) */
  door?: [number, number]; doorIn?: boolean;
}
/** a person standing still (audience, drivers, paramedics …) */
export interface Stander { x: number; y: number; z: number; yaw: number; shirt: number; scale: number; bob?: number }
/** a vehicle parked for a scene */
export interface StaticVeh { model: number; color: number; x: number; y: number; z: number; yaw: number; lights?: 'blue' | 'hazard' | 'orange' }
export type Icon = 'chat' | 'music' | 'heart' | 'alert' | 'ice' | 'snow';
export interface Scene {
  id: number; type: 'busker' | 'accident' | 'ambulance' | 'fire' | 'icecream' | 'snowball' | 'wedding';
  x: number; z: number; cell: number; t: number; dur: number; phase: number;
  people: Stander[]; vehicles: StaticVeh[]; icons: { x: number; y: number; z: number; icon: Icon }[];
  car: Car | null; blockAdd: number; smoke?: { x: number; y: number; z: number }; home: number; cars?: Car[];
}
export interface LifeNews { day: number; tod: number; text: string; x: number; z: number }
export interface LifeSettings { dens: number; events: boolean; news: boolean }
export const DENS_NAMES = ['Wenig', 'Normal', 'Viel'];

const SHIRTS = [0xe63946, 0x1d7cd6, 0x2a9d47, 0xf4a261, 0x8e44ad, 0xffd166, 0x06d6a0, 0xef476f, 0x118ab2, 0xf8fafc, 0x334155, 0xff8fab, 0x7c3aed, 0x0f766e, 0x9a3412, 0x64748b];
const CAR_COLS = [0xe9ecef, 0x1f2937, 0xb91c1c, 0x1d4ed8, 0x9ca3af, 0x065f46, 0xf59e0b, 0x6b21a8, 0xf8fafc, 0x374151, 0x0ea5e9, 0x7c2d12, 0x9ca3af, 0x111827];
const DOGS = [0x8b5a2b, 0x1f1f1f, 0xd6b98c, 0xf5f5f4, 0x6b4423];
/** vehicle models beyond the 7 citizen cars + delivery truck */
export const M_POLICE = 8, M_AMBULANCE = 9, M_FIRE = 10, M_GARBAGE = 11, M_ICECREAM = 12;
export const LIFE_CAP: Record<string, [number, number]> = { niedrig: [110, 45], mittel: [200, 80], hoch: [340, 130], ultra: [520, 200] };

export class CityLife {
  peds: Ped[] = [];
  private carAcc = 0; private pedAcc = 0;
  scenes: Scene[] = [];
  news: LifeNews[] = [];
  /** ambient cars currently driving */
  cars: Car[] = [];
  /** special vehicles driving to / from a scene (police, ambulance …) */
  special: Car[] = [];
  /** set by the game: toast for big events */
  onNews: ((text: string, kind: 'info' | 'warn' | 'good') => void) | null = null;
  quality = 'hoch';
  private rng = new Rng(4242);
  private nextId = 1;
  private walk: number[] = []; private drive: number[] = [];
  private viewX = -1; private viewZ = -1; private viewR = 0; private viewAcc = 99; private viewVer = -1;
  private chatAcc = 0; private sceneAcc = 0; private lastBig = -999; private time = 0;
  /** focus of the camera in world units */
  fx = 0; fz = 0; R = 160;

  constructor(public c: City, public traffic: Traffic) {}

  get settings(): LifeSettings { return this.c.life; }

  reset() {
    for (const s of this.scenes) this.endScene(s, true);
    for (const car of this.cars) car.alive = false;
    this.peds = []; this.scenes = []; this.cars = []; this.special = [];
  }

  // ------------------------------------------------------------------ view window
  private refreshView(fx: number, fz: number, dist: number) {
    const R = Math.max(110, Math.min(340, dist * 1.05));
    const cx = Math.floor(fx / CELL), cz = Math.floor(fz / CELL), r = Math.ceil(R / CELL);
    const ver = this.c.roadsVersion;
    if (this.viewAcc < 1 && Math.abs(cx - this.viewX) < 3 && Math.abs(cz - this.viewZ) < 3 && Math.abs(r - this.viewR) < 2 && ver === this.viewVer) return;
    this.viewAcc = 0; this.viewX = cx; this.viewZ = cz; this.viewR = r; this.viewVer = ver;
    this.walk = []; this.drive = [];
    const c = this.c;
    for (let z = Math.max(1, cz - r); z <= Math.min(N - 2, cz + r); z++) for (let x = Math.max(1, cx - r); x <= Math.min(N - 2, cx + r); x++) {
      const i = z * N + x, rt = c.road[i]; if (!rt) continue;
      if ((x - cx) ** 2 + (z - cz) ** 2 > r * r) continue;
      const d = ROADS[rt]; if (!d) continue;
      if (d.walk && rt !== 9) this.walk.push(i);
      if (d.cars && rt !== 5 && rt !== 9) this.drive.push(i);
    }
  }
  private inView(x: number, z: number, k = 1) { return (x - this.fx) ** 2 + (z - this.fz) ** 2 < (this.R * k) ** 2; }

  private hourPeds(h: number) { // people outside by time of day
    const g = (m: number, s: number) => Math.exp(-((h - m) ** 2) / (2 * s * s));
    return Math.min(1.1, 0.1 + 0.55 * g(8, 1.5) + 0.9 * g(13, 3) + 0.75 * g(18.5, 2) + 0.25 * g(21.5, 1.2));
  }

  // ------------------------------------------------------------------ main update
  /** dt: real seconds, gdt: game-scaled seconds; (fx, fz) camera focus, dist camera distance */
  update(dt: number, gdt: number, fx: number, fz: number, dist: number) {
    const c = this.c;
    this.time += dt;
    this.fx = fx; this.fz = fz; this.R = Math.max(110, Math.min(340, dist * 1.05));
    this.viewAcc += dt;
    this.refreshView(fx, fz, dist);
    const pdt = Math.min(gdt, dt * 2.5); // people never sprint at turbo speed
    const pop = c.st?.pop || 0;
    const [capP, capC] = LIFE_CAP[this.quality] || LIFE_CAP.hoch;
    const dm = [0.45, 1, 1.7][this.settings.dens] ?? 1;
    const outdoor = c.wx.outdoor();
    // --- pedestrians
    const pdens = Math.min(1.8, 0.12 + pop / 9000) * this.hourPeds(c.tod) * Math.max(0.35, outdoor) * dm;
    const wantP = pop < 30 ? 0 : Math.min(Math.round(capP * Math.min(1.6, dm)), Math.round(this.walk.length * pdens * 0.9));
    let alive = 0; for (const p of this.peds) if (p.fade >= 0) alive++;
    this.pedAcc += dt;
    for (let k = 0; k < 2 && alive < wantP && this.walk.length && this.pedAcc > 0.12; k++) { this.spawnPed(); alive++; this.pedAcc = 0; }
    if (alive > wantP + 8) { for (const p of this.peds) if (p.fade >= 0 && p.state === 0 && this.rng.chance(0.03)) p.fade = -1; }
    this.updatePeds(pdt, dt);
    // --- ambient cars
    const cdens = Math.min(0.55, 0.04 + pop / 50000) * Math.max(0.22, Traffic.profile(c.tod)) * dm;
    const wantC = pop < 30 ? 0 : Math.min(Math.round(capC * Math.min(1.5, dm)), Math.round(this.drive.length * cdens));
    this.cars = this.cars.filter((car) => car.alive);
    for (const car of this.cars) {
      if (car.scale < 1 && car.park === 0 && !car.hold && !car.from) car.scale = Math.min(1, car.scale + dt * 2.5);
      if (!this.inView(car.x, car.z, 1.45) && car.park === 0) car.alive = false; // left the view: gone
    }
    // one car at a time pulls out of a drive-way (no sudden crowd)
    this.carAcc += dt;
    if (this.carAcc > 0.45 && this.cars.length < wantC && this.drive.length > 4) { this.carAcc = 0; this.spawnCar(); }
    this.traffic.maxCars = 350 + this.cars.length;
    // --- scenes
    this.updateScenes(gdt, dt);
    this.sceneAcc += dt;
    if (this.sceneAcc > 2.5) { this.sceneAcc = 0; if (pop >= 120) this.maybeScene(); }
  }

  // ------------------------------------------------------------------ pedestrians
  private pickKind(): Ped['kind'] {
    const h = this.c.tod, r = this.rng.next();
    const kid = (h > 7 && h < 8.6) || (h > 13 && h < 17.5) ? 0.22 : h > 20 || h < 7 ? 0 : 0.08;
    const jog = (h > 6 && h < 8.5) || (h > 17.5 && h < 21) ? 0.16 : 0.04;
    const dog = (h > 6 && h < 9.5) || (h > 18.5 && h < 22.5) ? 0.18 : 0.07;
    const sen = h > 9 && h < 17 ? 0.2 : 0.05;
    if (r < kid) return 2; if (r < kid + jog) return 1; if (r < kid + jog + dog) return 3; if (r < kid + jog + dog + sen) return 4; return 0;
  }
  private sideOff(cell: number, side: number) {
    const rt = this.c.road[cell];
    const o = rt === 4 ? 0.5 : rt === 6 ? 1.4 : rt === 7 ? 0.8 + this.rng.next() * 2.4 : rt === 2 ? 3.6 : 3.2;
    return (o + (rt === 7 || rt === 4 ? 0 : (this.rng.next() - 0.5) * 0.45)) * side;
  }
  private spawnPed() {
    const r = this.rng, cell = r.pick(this.walk);
    const kind = this.pickKind();
    const p: Ped = {
      id: this.nextId++, x: 0, y: 0, z: 0, yaw: 0, cell, next: -1, prev: -1, t: r.next(), speed: 0, off: 0,
      shirt: r.pick(SHIRTS), kind, state: 0, timer: 0, scale: 0, fade: 1, ttl: 40 + r.next() * 90, alive: true, ph: r.next() * 10,
    };
    p.speed = kind === 1 ? 3.6 + r.next() * 1.4 : kind === 2 ? 1.6 + r.next() * 1.2 : kind === 4 ? 0.95 + r.next() * 0.4 : 1.25 + r.next() * 0.55;
    const d = this.doorNear(cell);
    if (!d) return;                                   // nobody appears out of thin air: only from a house door
    p.next = this.nextCell(p);
    if (p.next < 0) return;
    { // sidewalk on the side of the door
      const cx = ((cell % N) + 0.5) * CELL, cz = (((cell / N) | 0) + 0.5) * CELL;
      const dx = ((p.next % N) + 0.5) * CELL - cx, dz = (((p.next / N) | 0) + 0.5) * CELL - cz;
      const sd = -dz * (d.door[0] - cx) + dx * (d.door[1] - cz);
      p.off = this.sideOff(cell, sd >= 0 ? 1 : -1);
    }
    if (kind === 3) p.dog = { x: 0, y: 0, z: 0, yaw: 0, col: r.pick(DOGS) };
    p.scale = 1; p.fade = 0; p.t = 0.5;
    this.place(p, true);
    const spot: [number, number] = [p.x, p.z];
    p.x = d.door[0]; p.z = d.door[1]; p.door = spot; p.doorIn = false;
    if (p.dog) { p.dog.x = p.x; p.dog.z = p.z; }
    this.peds.push(p);
  }
  /** drive-way of a building next to a road cell */
  private carDoor(cell: number): [number, number] | null {
    const c = this.c, x = cell % N, z = (cell / N) | 0;
    for (let d = 0; d < 4; d++) {
      const j = (z + DIRS[d][1]) * N + x + DIRS[d][0], bid = c.bld[j];
      if (bid >= 0 && !c.road[j]) { const b = c.buildings[bid]; if (b && !b.abandoned) return this.traffic.doorOf(b, cell, 2.2); }
    }
    return null;
  }
  /** a front door next to a sidewalk cell: building on one of the four sides, and on which side of the walk it is */
  private doorNear(cell: number): { door: [number, number]; side: number } | null {
    const c = this.c, x = cell % N, z = (cell / N) | 0, list: number[] = [];
    for (let d = 0; d < 4; d++) { const j = (z + DIRS[d][1]) * N + x + DIRS[d][0], bid = c.bld[j]; if (bid >= 0 && !c.road[j]) list.push(bid); }
    if (!list.length) return null;
    const b = c.buildings[this.rng.pick(list)]; if (!b || b.abandoned) return null;
    const door = this.traffic.doorOf(b, cell, 0.9);
    // which sidewalk: positive offset is to the left of the walking direction – pick it later from the door position
    const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL;
    void cx; void cz;
    return { door, side: 1 };
  }
  private walkable(i: number) { const rt = this.c.road[i]; return rt > 0 && ROADS[rt]?.walk && rt !== 9; }
  private nextCell(p: Ped): number {
    const x = p.cell % N, z = (p.cell / N) | 0, opts: number[] = [];
    let straight = -1;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d][0], nz = z + DIRS[d][1]; if (nx < 1 || nz < 1 || nx >= N - 1 || nz >= N - 1) continue;
      const ni = nz * N + nx; if (!this.walkable(ni) || ni === p.prev) continue;
      opts.push(ni);
      if (p.prev >= 0 && ni - p.cell === p.cell - p.prev) straight = ni;
    }
    if (!opts.length) return p.prev >= 0 && this.walkable(p.prev) ? p.prev : -1;
    if (straight >= 0 && this.rng.chance(0.62)) return straight;
    return this.rng.pick(opts);
  }
  private place(p: Ped, snap = false) {
    const c = this.c, i0 = p.cell, i1 = p.next < 0 ? p.cell : p.next;
    const x0 = ((i0 % N) + 0.5) * CELL, z0 = (((i0 / N) | 0) + 0.5) * CELL, x1 = ((i1 % N) + 0.5) * CELL, z1 = (((i1 / N) | 0) + 0.5) * CELL;
    let dx = x1 - x0, dz = z1 - z0; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const tx = x0 + (x1 - x0) * p.t - dz * p.off, tz = z0 + (z1 - z0) * p.t + dx * p.off;
    if (snap || (tx - p.x) ** 2 + (tz - p.z) ** 2 > 9) { p.x = tx; p.z = tz; }
    else { p.x += (tx - p.x) * 0.35; p.z += (tz - p.z) * 0.35; }
    if (p.state === 0) { const want = Math.atan2(dx, dz); let d = want - p.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; p.yaw += snap ? d : d * 0.25; }
    const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL), ci = cz * N + cx;
    p.y = (c.road[ci] && c.t.isWater(cx, cz) ? c.roadDeck(cx, cz) : c.t.heightAt(p.x, p.z)) + 0.15;
  }
  private updatePeds(dt: number, real: number) {
    const r = this.rng;
    for (const p of this.peds) {
      if (!p.alive) continue;
      // through a front door: out onto the sidewalk, or home again
      if (p.door) {
        const [tx, tz] = p.door, dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz), st = Math.max(0.9, p.speed * 0.8) * dt;
        if (l > 0.05) p.yaw = Math.atan2(dx, dz);
        if (l <= st) { p.x = tx; p.z = tz; p.door = undefined; if (p.doorIn) { p.alive = false; continue; } }
        else { p.x += dx / l * st; p.z += dz / l * st; }
        const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
        p.y = (this.c.road[cz * N + cx] && this.c.t.isWater(cx, cz) ? this.c.roadDeck(cx, cz) : this.c.t.heightAt(p.x, p.z)) + 0.15;
        if (p.dog) this.dogFollow(p, dt, false);
        continue;
      }
      p.ttl -= dt;
      if (!this.inView(p.x, p.z, 1.35)) { p.alive = false; continue; }   // far outside the picture: nobody sees it go
      if (p.ttl < 0 && p.fade === 0) p.fade = -1;                         // time to go home: next door on the way
      if (!this.walkable(p.cell)) { p.alive = false; continue; }
      if (p.state !== 0) {
        p.timer -= dt;
        if (p.state === 2 && r.chance(real * 0.7)) p.bubble = p.bubble ? 0 : 1;
        if (p.timer <= 0) { p.state = 0; p.bubble = 0; }
        if (p.dog) this.dogFollow(p, dt, true);
        continue;
      }
      p.t += p.speed * dt / CELL;
      while (p.t >= 1 && !p.door) {
        p.t -= 1; p.prev = p.cell; p.cell = p.next;
        if (p.fade < 0) { const d = this.doorNear(p.cell); if (d && p.state === 0) { p.door = d.door; p.doorIn = true; p.bubble = 0; break; } }
        const n = this.nextCell(p); if (n < 0) { p.fade = -1; p.ttl = -1; p.next = p.prev; break; }
        p.next = n;
        // side changes at crossings now and then (the sidewalk on the other side)
        if (this.c.road[p.cell] !== this.c.road[p.prev] || r.chance(0.08)) p.off = this.sideOff(p.cell, r.chance(0.5) ? 1 : -1) || p.off;
        // window shopping in front of shops / restaurants
        if (p.kind !== 1 && r.chance(this.nearShop(p.cell) ? 0.16 : 0.03)) { p.state = 1; p.timer = 2 + r.next() * 5; p.yaw += p.off > 0 ? -Math.PI / 2 : Math.PI / 2; }
      }
      if (p.door) continue;
      this.place(p);
      if (p.dog) this.dogFollow(p, dt, false);
    }
    if (this.peds.some((p) => !p.alive)) this.peds = this.peds.filter((p) => p.alive);
    // people who meet stop for a chat
    this.chatAcc += real;
    if (this.chatAcc > 0.5 && this.peds.length > 1) {
      this.chatAcc = 0;
      for (let k = 0; k < 8; k++) {
        const a = r.pick(this.peds); if (a.state !== 0 || a.kind === 1 || a.fade !== 0) continue;
        for (const b of this.peds) {
          if (b === a || b.state !== 0 || b.kind === 1 || b.fade !== 0) continue;
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          if (d2 > 6.5 || d2 < 0.2) continue;
          if (!r.chance(a.kind === 2 && b.kind === 2 ? 0.5 : 0.3)) break;
          const t = 4 + r.next() * 9;
          a.state = b.state = 2; a.timer = b.timer = t; a.bubble = 1; b.bubble = 0;
          a.yaw = Math.atan2(dx, dz); b.yaw = Math.atan2(-dx, -dz);
          const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, d = Math.sqrt(d2) || 1;
          a.x = mx - dx / d * 0.55; a.z = mz - dz / d * 0.55; b.x = mx + dx / d * 0.55; b.z = mz + dz / d * 0.55;
          break;
        }
      }
    }
  }
  private nearShop(cell: number) {
    const c = this.c, x = cell % N, z = (cell / N) | 0;
    for (let d = 0; d < 4; d++) { const b = c.building(x + DIRS[d][0], z + DIRS[d][1]); if (b && b.kind === 'zone' && (b.type === Zone.Com || b.type === Zone.Leisure)) return true; }
    return false;
  }
  private dogFollow(p: Ped, dt: number, still: boolean) {
    const d = p.dog!, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const tx = p.x - fx * (still ? 0.9 : 1.4) + fz * 0.45, tz = p.z - fz * (still ? 0.9 : 1.4) - fx * 0.45;
    const k = Math.min(1, dt * 6);
    const ox = d.x, oz = d.z;
    if ((tx - d.x) ** 2 + (tz - d.z) ** 2 > 16) { d.x = tx; d.z = tz; } else { d.x += (tx - d.x) * k; d.z += (tz - d.z) * k; }
    if ((d.x - ox) ** 2 + (d.z - oz) ** 2 > 1e-4) d.yaw = Math.atan2(d.x - ox, d.z - oz);
    d.y = this.c.t.heightAt(d.x, d.z) + 0.15;
    if (p.y - d.y > 1) d.y = p.y; // bridges
  }

  // ------------------------------------------------------------------ ambient cars
  private carModel(): number {
    const r = this.rng.next(), night = this.c.tod > 21 || this.c.tod < 5;
    if (r < (night ? 0.22 : 0.06)) return 6;
    if (r < 0.14) return 4;
    if (r < 0.2) return 5;
    return this.rng.pick([0, 0, 1, 1, 2, 2, 3]);
  }
  private spawnCar(model = -1, color = -1, from = -1, to = -1, maxSpeed = 0): Car | null {
    const r = this.rng;
    // start in a drive-way next to the road and (if there is one) end in one
    let a = from, fromDoor: [number, number] | undefined;
    for (let k = 0; k < 8 && !fromDoor; k++) { const cand = from >= 0 ? from : r.pick(this.drive); const d = this.carDoor(cand); if (d) { a = cand; fromDoor = d; } else if (from >= 0) break; }
    if (a < 0 || (!fromDoor && this.inView(((a % N) + 0.5) * CELL, (((a / N) | 0) + 0.5) * CELL, 1.0))) return null;
    let b = to;
    if (b < 0) for (let k = 0; k < 6; k++) { const cand = r.pick(this.drive); const d = Math.abs(cand % N - a % N) + Math.abs(((cand / N) | 0) - ((a / N) | 0)); if (d >= 6) { b = cand; break; } }
    if (b < 0 || a === b) return null;
    if (this.traffic.occ[a] >= (ROADS[this.c.road[a]]?.capacity || 1)) return null;
    const path = this.traffic.findPath(a, b, false, 5000); if (!path || path.length < 3) return null;
    const m = model >= 0 ? model : this.carModel();
    const o = { cid: -2, model: m, color: color >= 0 ? color : m === 6 ? 0xffffff : r.pick(CAR_COLS), dest: -1, from: fromDoor, to: this.carDoor(b) ?? undefined };
    // now and then a passing car stops at a gas station on the way
    const plan = model < 0 && m <= 6 && r.chance(0.14) ? this.traffic.planFuel(a, b) : null;
    const car = plan ? this.traffic.startFuelTrip(plan, o) : this.traffic.startCar(path, o);
    if (maxSpeed) car.maxSpeed = maxSpeed;
    if (model < 0) this.cars.push(car);
    return car;
  }

  // ------------------------------------------------------------------ scenes
  private findBuilding(pred: (b: Building) => boolean, near = true): Building | null {
    const c = this.c, r = this.rng;
    for (let k = 0; k < 60; k++) {
      const b = c.buildings[r.int(0, c.buildings.length - 1)];
      if (!b || b.abandoned || !pred(b)) continue;
      if (near && !this.inView((b.x + b.w / 2) * CELL, (b.z + b.d / 2) * CELL, 0.8)) continue;
      return b;
    }
    return null;
  }
  private nearestSvc(svc: string[], x: number, z: number): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.c.buildings) if (b && b.kind === 'svc' && svc.includes(b.svc) && b.powered !== false) { const d = ((b.x + b.w / 2) * CELL - x) ** 2 + ((b.z + b.d / 2) * CELL - z) ** 2; if (d < bd) { bd = d; best = b; } }
    return best;
  }
  private h(x: number, z: number) { return this.c.t.heightAt(x, z) + 0.15; }
  private news1(text: string, x: number, z: number, kind: 'info' | 'warn' | 'good' = 'info', toast = true) {
    const c = this.c;
    this.news.unshift({ day: c.day, tod: c.tod, text, x, z });
    if (this.news.length > 10) this.news.pop();
    if (toast && this.settings.news) this.onNews?.(text, kind);
  }
  private newScene(type: Scene['type'], x: number, z: number, cell: number, dur: number): Scene {
    const s: Scene = { id: this.nextId++, type, x, z, cell, t: 0, dur, phase: 0, people: [], vehicles: [], icons: [], car: null, blockAdd: 0, home: -1 };
    this.scenes.push(s); return s;
  }
  private count(type: Scene['type']) { let n = 0; for (const s of this.scenes) if (s.type === type) n++; return n; }

  private maybeScene() {
    const c = this.c, r = this.rng, h = c.tod, wx = c.wx;
    const nice = wx.outdoor() > 0.9, big = this.time - this.lastBig > 70;
    if (this.scenes.length >= 6) return;
    const roll = r.next();
    // calm scenes (no events toggle needed: they are just people doing things)
    if (roll < 0.25 && h > 10 && h < 21.5 && nice && this.count('busker') < 2) this.busker();
    else if (roll < 0.4 && c.season === 2 && wx.cur.temp > 19 && h > 12 && h < 19.5 && this.count('icecream') < 1) this.iceCream();
    else if (roll < 0.52 && c.season === 0 && wx.snowCover > 0.25 && h > 9 && h < 17 && this.count('snowball') < 1) this.snowball();
    else if (roll < 0.62 && h > 5.5 && h < 10.5) this.garbage();
    if (!this.settings.events || !big) return;
    const r2 = r.next();
    const busy = this.traffic.cars.length;
    if (r2 < Math.min(0.12, 0.02 + busy * 0.0004)) this.accident();
    else if (r2 < 0.2) this.ambulance();
    else if (r2 < 0.23) this.fire();
    else if (r2 < 0.27 && h > 11 && h < 17.5 && nice && c.day % 7 >= 5) this.wedding();
  }

  private busker() {
    const c = this.c, r = this.rng;
    let x = 0, z = 0, ok = false;
    // pedestrian zones first, then squares and parks
    for (let k = 0; k < 30 && !ok; k++) { const i = r.pick(this.walk); if (i !== undefined && c.road[i] === 7) { x = ((i % N) + 0.5) * CELL; z = (((i / N) | 0) + 0.5) * CELL; ok = true; } }
    // sidewalk in front of a shop: on the side of the shop
    for (let k = 0; k < 40 && !ok; k++) {
      const i = r.pick(this.walk); if (i === undefined || (c.road[i] !== 1 && c.road[i] !== 2)) continue;
      const ix = i % N, iz = (i / N) | 0;
      for (let d = 0; d < 4 && !ok; d++) {
        const b = c.building(ix + DIRS[d][0], iz + DIRS[d][1]);
        if (!b || b.kind !== 'zone' || (b.type !== Zone.Com && b.type !== Zone.Leisure)) continue;
        const o = c.road[i] === 2 ? 3.6 : 3.2;
        x = (ix + 0.5) * CELL + DIRS[d][0] * o; z = (iz + 0.5) * CELL + DIRS[d][1] * o; ok = true;
      }
    }
    if (!ok) { const b = this.findBuilding((b) => b.kind === 'svc' && (b.svc === 'plaza' || b.svc === 'park')); if (b) { x = (b.x + 0.4) * CELL; z = (b.z + b.d / 2) * CELL; ok = true; } }
    if (!ok) return;
    const s = this.newScene('busker', x, z, -1, 50 + r.next() * 50);
    const y = this.h(x, z);
    s.people.push({ x, y, z, yaw: r.next() * 6.28, shirt: r.pick([0x1f2937, 0x7c2d12, 0x6d28d9]), scale: 1, bob: 1 });
    const n = 3 + r.int(0, 5);
    for (let k = 0; k < n; k++) {
      const a = s.people[0].yaw + (k / n - 0.5) * 2.6, d = 2.4 + r.next() * 1.1;
      const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      s.people.push({ x: px, y: this.h(px, pz), z: pz, yaw: Math.atan2(x - px, z - pz), shirt: r.pick(SHIRTS), scale: r.chance(0.25) ? 0.72 : 1 });
    }
    s.people[0].yaw = Math.atan2(s.people[2].x - x, s.people[2].z - z);
    s.icons.push({ x, y: y + 2.6, z, icon: 'music' });
  }
  private iceCream() {
    const c = this.c, r = this.rng;
    const b = this.findBuilding((b) => b.kind === 'svc' && ['park', 'plaza', 'pool', 'sport', 'playground'].includes(b.svc));
    if (!b) return;
    const a = this.traffic.accessRoadOf(b); if (a < 0) return;
    const x = ((a % N) + 0.5) * CELL, z = (((a / N) | 0) + 0.5) * CELL;
    const s = this.newScene('icecream', x, z, a, 60 + r.next() * 40);
    // van parked at the curb, facing along the road
    const ax = a % N, az = (a / N) | 0, alongX = c.isCarRoad(ax + 1, az) || c.isCarRoad(ax - 1, az);
    const yaw = alongX ? Math.PI / 2 : 0, px = alongX ? 0 : 1, pz = alongX ? 1 : 0;
    const bx = (b.x + b.w / 2) * CELL, bz = (b.z + b.d / 2) * CELL, sg = (bx - x) * px + (bz - z) * pz > 0 ? 1 : -1;
    const vx = x + px * sg * 2.1, vz = z + pz * sg * 2.1;
    s.vehicles.push({ model: M_ICECREAM, color: 0xffffff, x: vx, y: this.h(vx, vz) - 0.13, z: vz, yaw });
    const n = 3 + r.int(0, 4);
    for (let k = 0; k < n; k++) {
      const qx = vx + px * sg * (1.8 + 0) + (alongX ? 1 : 0) * (k * 0.9 - 0.6), qz = vz + pz * sg * 1.8 + (alongX ? 0 : 1) * (k * 0.9 - 0.6);
      s.people.push({ x: qx, y: this.h(qx, qz), z: qz, yaw: Math.atan2(vx - qx, vz - qz), shirt: r.pick(SHIRTS), scale: r.chance(0.6) ? 0.72 : 1 });
    }
    s.icons.push({ x: vx, y: this.h(vx, vz) + 3.6, z: vz, icon: 'ice' });
    this.news1('Ein Eiswagen hält am Park – die Kinder stehen Schlange', vx, vz, 'info', false);
  }
  private snowball() {
    const r = this.rng;
    const b = this.findBuilding((b) => b.kind === 'svc' && ['park', 'plaza', 'sport', 'playground', 'school'].includes(b.svc));
    if (!b) return;
    const x = (b.x + b.w / 2) * CELL + (r.next() - 0.5) * CELL, z = (b.z + b.d / 2) * CELL + (r.next() - 0.5) * CELL;
    const s = this.newScene('snowball', x, z, -1, 40 + r.next() * 30);
    const n = 4 + r.int(0, 4);
    for (let k = 0; k < n; k++) { const a = k / n * 6.28, d = 2.5 + r.next() * 2; const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; s.people.push({ x: px, y: this.h(px, pz), z: pz, yaw: Math.atan2(x - px, z - pz), shirt: r.pick(SHIRTS), scale: 0.72, bob: 2 }); }
    s.icons.push({ x, y: this.h(x, z) + 3, z, icon: 'snow' });
  }
  private garbage() {
    if (this.special.some((v) => v.model === M_GARBAGE && v.alive) || this.drive.length < 10) return;
    const car = this.spawnCar(M_GARBAGE, 0xffffff, -1, -1, 0.32);
    if (car) this.special.push(car);
  }
  private accident() {
    const c = this.c, r = this.rng;
    const cand = this.traffic.cars.filter((v) => v.park === 0 && v.alive && v.model <= 6 && v.k >= 2 && v.k < v.path.length - 3 && v.speed > 1.5 && this.inView(v.x, v.z, 0.7) && (c.road[v.path[v.k]] === 1 || c.road[v.path[v.k]] === 2) && this.traffic.signals.at[v.path[v.k]] < 0);
    if (!cand.length) return;
    const v = r.pick(cand), cell = v.path[v.k];
    // the car stops – a second one ran into it
    v.alive = false; if (v.cid >= 0) this.traffic.onArrive?.(v);
    const s = this.newScene('accident', v.x, v.z, cell, 999);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    s.vehicles.push({ model: v.model, color: v.color, x: v.x, y: v.y, z: v.z, yaw: v.yaw + 0.12, lights: 'hazard' });
    const bx = v.x - fx * 4.6 + fz * 0.25, bz = v.z - fz * 4.6 - fx * 0.25;
    s.vehicles.push({ model: this.carModel() % 6, color: r.pick(CAR_COLS), x: bx, y: this.h(bx, bz) - 0.13, z: bz, yaw: v.yaw - 0.2, lights: 'hazard' });
    // the two drivers argue at the side of the road
    for (const [k, d] of [[-1.6, 1], [-3.0, -1]] as [number, number][]) {
      const px = v.x + fx * k + fz * -2.9, pz = v.z + fz * k - fx * -2.9;
      s.people.push({ x: px, y: this.h(px, pz), z: pz, yaw: Math.atan2(fx * d, fz * d), shirt: r.pick(SHIRTS), scale: 1 });
    }
    s.icons.push({ x: v.x, y: v.y + 3.2, z: v.z, icon: 'alert' });
    const cap = ROADS[c.road[cell]]?.capacity || 3; s.blockAdd = cap; this.traffic.occ[cell] += cap;
    this.lastBig = this.time;
    const pol = this.nearestSvc(['police'], v.x, v.z);
    if (pol) {
      const a = this.traffic.accessRoadOf(pol), path = a >= 0 ? this.traffic.findPath(a, v.path[Math.max(0, v.k - 1)]) : null;
      if (path && path.length >= 2) { s.car = this.traffic.startCar(path, { cid: -3, model: M_POLICE, color: 0xffffff, dest: -1, from: this.traffic.doorOf(pol, path[0], 3) }); s.car.maxSpeed = 1.25; s.car.prio = true; s.home = pol.id; this.special.push(s.car); }
    }
    s.dur = s.car ? 999 : 35;
    this.news1(s.car ? 'Blechschaden! Zwei Autos sind aufeinander gefahren – die Polizei ist unterwegs' : 'Blechschaden! Ohne Polizeiwache in der Nähe regeln die Fahrer den Unfall selbst', v.x, v.z, 'warn');
  }
  private ambulance() {
    const r = this.rng;
    const b = this.findBuilding((b) => b.kind === 'zone' && b.type === Zone.Res && b.occ > 0);
    if (!b) return;
    const hos = this.nearestSvc(['hospital', 'clinic'], (b.x + b.w / 2) * CELL, (b.z + b.d / 2) * CELL); if (!hos) return;
    const a = this.traffic.accessRoadOf(hos), t = this.traffic.accessRoadOf(b); if (a < 0 || t < 0 || a === t) return;
    const path = this.traffic.findPath(a, t); if (!path || path.length < 3) return;
    const x = ((t % N) + 0.5) * CELL, z = (((t / N) | 0) + 0.5) * CELL;
    const s = this.newScene('ambulance', x, z, t, 999);
    s.car = this.traffic.startCar(path, { cid: -3, model: M_AMBULANCE, color: 0xffffff, dest: -1, from: this.traffic.doorOf(hos, path[0], 3) }); s.car.maxSpeed = 1.3; s.car.prio = true; s.home = hos.id; this.special.push(s.car);
    s.smoke = undefined; this.lastBig = this.time;
    this.news1(`Rettungseinsatz: Ein Krankenwagen fährt mit Blaulicht vom ${hos.svc === 'hospital' ? 'Krankenhaus' : 'Ärztehaus'} los`, x, z, 'info');
    void r;
  }
  private fire() {
    const b = this.findBuilding((b) => b.kind === 'zone' && (b.type === Zone.Res || b.type === Zone.Com || b.type === Zone.Ind) && b.occ > 0);
    if (!b) return;
    const bx = (b.x + b.w / 2) * CELL, bz = (b.z + b.d / 2) * CELL;
    const st = this.nearestSvc(['fire'], bx, bz);
    const t = this.traffic.accessRoadOf(b); if (t < 0) return;
    const s = this.newScene('fire', ((t % N) + 0.5) * CELL, (((t / N) | 0) + 0.5) * CELL, t, st ? 999 : 30);
    s.smoke = { x: bx, y: this.c.t.cellAvg(b.x, b.z) + 4 + b.level * 5, z: bz };
    if (st) {
      const a = this.traffic.accessRoadOf(st), path = a >= 0 && a !== t ? this.traffic.findPath(a, t) : null;
      if (path && path.length >= 2) { s.car = this.traffic.startCar(path, { cid: -3, model: M_FIRE, color: 0xffffff, dest: -1, from: this.traffic.doorOf(st, path[0], 3) }); s.car.maxSpeed = 1.2; s.car.prio = true; s.home = st.id; this.special.push(s.car); }
      else s.dur = 30;
    }
    this.lastBig = this.time;
    this.news1(s.car ? 'Rauch über der Stadt! Ein Kleinbrand – die Feuerwehr rückt aus' : 'Rauch über der Stadt! Ein Kleinbrand – ohne Feuerwehr löschen die Nachbarn selbst', bx, bz, 'warn');
  }
  private wedding() {
    const r = this.rng;
    if (this.drive.length < 20) return;
    const a = r.pick(this.drive);
    let b = -1; for (let k = 0; k < 10; k++) { const cand = r.pick(this.drive); if (Math.abs(cand % N - a % N) + Math.abs(((cand / N) | 0) - ((a / N) | 0)) > 12) { b = cand; break; } }
    if (b < 0) return;
    const path = this.traffic.findPath(a, b); if (!path || path.length < 8) return;
    const s = this.newScene('wedding', ((a % N) + 0.5) * CELL, (((a / N) | 0) + 0.5) * CELL, a, 120);
    s.cars = []; s.phase = 0;
    // the cars start one after another (handled in updateScenes)
    (s as Scene & { path?: Int32Array }).path = path;
    this.lastBig = this.time;
    this.news1('Hupkonzert! Ein Hochzeitskorso fährt durch die Stadt', s.x, s.z, 'good');
  }

  private updateScenes(gdt: number, dt: number) {
    const sdt = Math.min(gdt, dt * 3);
    for (const s of this.scenes) {
      s.t += sdt;
      if (s.type === 'busker' || s.type === 'snowball') {
        if (s.type === 'snowball') for (const p of s.people) { p.yaw += Math.sin(this.time * 2 + p.x) * 0.02; }
        if (s.t > s.dur) this.endScene(s);
      } else if (s.type === 'icecream') { if (s.t > s.dur) this.endScene(s); }
      else if (s.type === 'wedding') {
        const path = (s as Scene & { path?: Int32Array }).path!;
        if (s.phase < 5 && s.t > s.phase * 1.3) {
          if (this.traffic.occ[path[0]] < 3) {
            const car = this.traffic.startCar(path, { cid: -3, model: s.phase === 0 ? 0 : this.rng.pick([0, 3, 2]), color: s.phase === 0 ? 0xf8fafc : this.rng.pick([0xf8fafc, 0x1f2937, 0xe9ecef]), dest: -1 });
            car.scale = 0.02; s.cars!.push(car); this.special.push(car);
          }
          s.phase++;
        }
        const lead = s.cars!.find((v) => v.alive);
        s.icons = lead ? [{ x: lead.x, y: lead.y + 3, z: lead.z, icon: 'heart' }] : [];
        for (const v of s.cars!) if (v.scale < 1 && v.park === 0) v.scale = Math.min(1, v.scale + dt * 2.5);
        if (s.t > 8 && !lead) this.endScene(s);
        if (s.t > s.dur) this.endScene(s);
      } else this.updateCall(s, sdt);
    }
    if (this.scenes.some((s) => s.dur < 0)) this.scenes = this.scenes.filter((s) => s.dur >= 0);
    // special vehicles: grow in, garbage truck crawls, drop the dead ones
    for (const v of this.special) if (v.scale < 1 && v.park === 0 && !v.hold && !v.from) v.scale = Math.min(1, v.scale + dt * 2.5);
    if (this.special.some((v) => !v.alive)) this.special = this.special.filter((v) => v.alive);
  }
  /** police / ambulance / fire brigade: drive there, work on site, drive home */
  private updateCall(s: Scene, dt: number) {
    const car = s.car;
    if (s.phase === 0) {
      if (car && car.alive && car.park > 1.2) {
        // arrived: park at the curb with blue lights, crew gets out
        car.alive = false;
        const m = car.model;
        s.vehicles.push({ model: m, color: 0xffffff, x: car.x, y: car.y, z: car.z, yaw: car.yaw, lights: 'blue' });
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        const crew = m === M_FIRE ? 3 : 2, col = m === M_POLICE ? 0x1e3a8a : m === M_FIRE ? 0x1f2937 : 0xf8fafc;
        for (let k = 0; k < crew; k++) { const px = car.x + fz * 2.6 + fx * (k * 1.1 - 1), pz = car.z - fx * 2.6 + fz * (k * 1.1 - 1); s.people.push({ x: px, y: this.h(px, pz), z: pz, yaw: Math.atan2(-fz, fx), shirt: col, scale: 1 }); }
        s.phase = 1; s.t = 0; s.dur = s.type === 'accident' ? 22 : s.type === 'fire' ? 26 : 16;
      } else if (!car || !car.alive) { s.phase = 1; s.t = 0; s.dur = Math.min(s.dur, 25); } // no car / car gone: the people sort it out themselves
      else if (s.t > 90) { s.phase = 1; s.t = 0; s.dur = 1; } // stuck in traffic for too long
      return;
    }
    if (s.type === 'fire' && s.smoke && s.t > s.dur * 0.7) s.smoke = undefined; // fire is out
    if (s.t < s.dur) return;
    // done: the crew leaves, the damaged cars drive off
    const home = this.c.buildings[s.home];
    for (const v of s.vehicles) {
      const cell = Math.floor(v.z / CELL) * N + Math.floor(v.x / CELL);
      if (v.lights === 'blue' && home) {
        const a = this.traffic.accessRoadOf(home), path = a >= 0 && this.c.isCarRoad(cell % N, (cell / N) | 0) ? this.traffic.findPath(cell, a) : null;
        if (path && path.length >= 2) { const back = this.traffic.startCar(path, { cid: -3, model: v.model, color: 0xffffff, dest: -1, to: this.traffic.doorOf(home, a, 3) }); back.maxSpeed = 1; this.special.push(back); }
      } else if (v.lights === 'hazard' && this.c.isCarRoad(cell % N, (cell / N) | 0)) {
        const car = this.spawnCar(v.model, v.color, cell); if (car) car.scale = 1;
      }
    }
    if (s.type === 'accident') this.news1('Unfallstelle geräumt – der Verkehr läuft wieder', s.x, s.z, 'good', false);
    else if (s.type === 'fire') this.news1('Feuer gelöscht – niemand wurde verletzt', s.x, s.z, 'good', false);
    else if (s.type === 'ambulance') this.news1('Der Krankenwagen bringt eine Patientin ins Krankenhaus', s.x, s.z, 'info', false);
    this.endScene(s);
  }
  private endScene(s: Scene, silent = false) {
    if (s.blockAdd && s.cell >= 0) { this.traffic.occ[s.cell] = Math.max(0, this.traffic.occ[s.cell] - s.blockAdd); s.blockAdd = 0; }
    if (silent && s.car) s.car.alive = false;
    s.dur = -1;
  }

  /** all vehicles parked for scenes (for rendering) */
  statics(): StaticVeh[] { const out: StaticVeh[] = []; for (const s of this.scenes) for (const v of s.vehicles) out.push(v); return out; }
  standers(): Stander[] { const out: Stander[] = []; for (const s of this.scenes) for (const p of s.people) out.push(p); return out; }
}
