// KI-Baumeister: an optional autopilot that grows the city on its own – street blocks on a grid,
// zones by demand, power/water/sewage/garbage, services where coverage is missing and some parks for beauty.
// It uses exactly the same build rules and costs as the player (career mode: keeps a money reserve).

import { N, CELL, Zone, Road, ROADS, PLOTS, PLOT_CELLS } from '../config';
import { SVC } from '../city/defs';
import type { City } from '../city/city';
import type { Game } from './game';

const B = 7; // block pitch: road every 7 cells → 6×6 interior, every cell within 3 of a road

type Fld = 'police' | 'fire' | 'health' | 'school' | 'highschool' | 'university';

export class AiBuilder {
  private wait = 0;
  /** no room left for new blocks in the owned land */
  private stuck = false;
  /** stats are only recomputed by the next sim day: one utility per day, otherwise it would build duplicates */
  private utilDone = false;
  /** a needed service is too expensive: no new blocks / decorations until the money is there */
  private saving = false;
  /** at most one new street block per day, whatever the speed */
  private blockDone = false;
  private toastAt = 0;
  constructor(private g: Game) {}
  private get c(): City { return this.g.c; }

  /** called once per simulated day */
  day() {
    const c = this.c, a = c.ai;
    if (!a.on || this.g.menuMode) return;
    if (c.day % 90 === 0) a.bad.length = 0;
    if (!c.sandbox && c.day % 30 === 0) this.taxes();
    if (--this.wait > 0) return;
    const acts = a.speed === 0 ? 1 : a.speed === 1 ? 1 : 3;
    this.wait = a.speed === 0 ? 3 : 1;
    let roads = false, svc = false;
    this.utilDone = false; this.blockDone = false;
    for (let k = 0; k < acts; k++) {
      const r = this.act();
      if (!r) break;
      if (r === 'road') roads = true; else svc = true;
    }
    if (roads) this.g.traffic.roadsChanged();
    if (roads || svc) { this.g.sim.updateFields(true); this.g.ev.tick(); }
  }

  // ------------------------------------------------------------------ money
  private reserve(): number { const c = this.c; return c.sandbox ? -Infinity : Math.max(3000, c.st.expenseM * 0.5); }
  private afford(cost: number): boolean { const c = this.c; return c.sandbox || c.money - cost >= this.reserve(); }

  private say(text: string, big = false) {
    const c = this.c, a = c.ai;
    a.acts++;
    a.log.unshift({ day: c.day, text }); if (a.log.length > 14) a.log.length = 14;
    const now = performance.now();
    if (big && now - this.toastAt > 6000) { this.toastAt = now; this.g.ev.toast('KI-Baumeister: ' + text, 'info'); }
  }

  /** one building step, highest priority first. Returns what changed, or '' when there was nothing to do / no money */
  private act(): '' | 'road' | 'svc' {
    if (!this.anchor()) return '';
    const c = this.c;
    if (c.money < 0 && !c.sandbox) return '';
    this.saving = false;
    const r = this.utilities() || this.services();
    if (r) return r;
    if (this.saving) {
      // still let the town grow when people are queueing for homes – that is what pays for the service
      const free = this.freeLots();
      if (c.st.demand[Zone.Res] > 35 && free[Zone.Res] < 8) return this.zoneMore();
      return '';
    }
    return this.zoneMore() || this.beautify() || this.buyLand();
  }

  /** career: gentle tax steering – raise taxes when the city runs into debt, lower them again when rich */
  private taxes() {
    const c = this.c, st = c.st, T = c.taxes;
    const flow = st.incomeM - st.expenseM;
    if (c.money < 5000 && flow < 0) { let ch = false; for (let z = 1; z < T.length; z++) if (T[z] < 13) { T[z]++; ch = true; } if (ch) this.say('Steuern um 1 % erhöht – die Stadtkasse ist knapp', true); }
    else if (c.money > 60000 && flow > 0) { let ch = false; for (let z = 1; z < T.length; z++) if (T[z] > 9) { T[z]--; ch = true; } if (ch) this.say('Steuern um 1 % gesenkt – die Kasse ist gut gefüllt'); }
  }

  // ------------------------------------------------------------------ anchor: where the AI city grid sits
  private anchor(): boolean {
    const c = this.c, a = c.ai;
    if (a.ox >= 0) return true;
    // existing city: centroid of zone buildings or roads, snapped to the nearest car road
    let sx = 0, sz = 0, n = 0;
    for (const b of c.buildings) if (b && b.kind === 'zone') { sx += b.x; sz += b.z; n++; }
    if (!n) for (let i = 0; i < N * N; i++) if (c.isCarRoad(i % N, (i / N) | 0) && c.ownedCell(i % N, (i / N) | 0)) { sx += i % N; sz += (i / N) | 0; n++; }
    if (n) {
      const mx = sx / n, mz = sz / n;
      let best = -1, bd = 1e9;
      for (let i = 0; i < N * N; i++) { const x = i % N, z = (i / N) | 0; if (!c.isCarRoad(x, z)) continue; const d = Math.hypot(x - mx, z - mz); if (d < bd) { bd = d; best = i; } }
      if (best >= 0) { const x = best % N, z = (best / N) | 0; a.ox = x % B; a.oz = z % B; a.cx = x; a.cz = z; a.ang = c.rng.next() * Math.PI * 2; return true; }
    }
    // empty map: centre of the owned land (career) or the camera (sandbox), then the flattest dry block nearby
    let cx: number, cz: number;
    if (c.sandbox) { cx = Math.floor(this.g.cam.target.x / CELL); cz = Math.floor(this.g.cam.target.z / CELL); }
    else { let px = 0, pz = 0, k = 0; for (let p = 0; p < PLOTS * PLOTS; p++) if (c.owned[p]) { px += (p % PLOTS + 0.5) * PLOT_CELLS; pz += (Math.floor(p / PLOTS) + 0.5) * PLOT_CELLS; k++; } cx = k ? Math.round(px / k) : N / 2; cz = k ? Math.round(pz / k) : N / 2; }
    let best: [number, number] | null = null, bs = 1e9;
    for (let z = cz - 30; z <= cz + 30; z += 2) for (let x = cx - 30; x <= cx + 30; x += 2) {
      const s = this.blockScore(x, z); if (s < 0) continue;
      const v = s + Math.hypot(x - cx, z - cz) * 0.4;
      if (v < bs) { bs = v; best = [x, z]; }
    }
    if (!best) return false;
    a.ox = ((best[0] % B) + B) % B; a.oz = ((best[1] % B) + B) % B; a.cx = best[0] + 3; a.cz = best[1] + 3; a.ang = c.rng.next() * Math.PI * 2;
    return true;
  }
  /** roughness of the block whose corner is (x0,z0); -1 when not usable */
  private blockScore(x0: number, z0: number): number {
    const c = this.c, t = c.t;
    if (x0 < 1 || z0 < 1 || x0 + B > N - 2 || z0 + B > N - 2) return -1;
    let s = 0;
    for (let z = z0; z <= z0 + B; z++) for (let x = x0; x <= x0 + B; x++) {
      if (t.isWater(x, z) || !c.ownedCell(x, z) || c.lz.blocked(x, z)) return -1;
      const sl = t.slope(x, z); if (sl > 12) return -1;
      s += sl;
    }
    return s / ((B + 1) * (B + 1));
  }

  // ------------------------------------------------------------------ growth: new street blocks + zones
  private freeLots(): number[] {
    const c = this.c, free = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < N * N; i++) { const z = c.zone[i]; if (z && c.bld[i] < 0 && c.acc[i] <= 4) free[z]++; }
    return free;
  }
  private zoneMore(): '' | 'road' | 'svc' {
    const c = this.c, d = c.st.demand, free = this.freeLots();
    const types = [Zone.Res, Zone.Com, Zone.Ind, Zone.Office, Zone.Leisure].filter((t) => c.zoneUnlocked(t));
    // demand that is not yet met by empty zoned lots
    const want = types.filter((t) => d[t] > 8 && free[t] < 10 + c.st.pop / 60);
    if (!want.length && c.st.pop > 0) return '';
    if (!c.st.pop && free[Zone.Res] > 40) return '';
    if (this.blockDone) return '';
    if (!this.newBlock()) return '';
    this.blockDone = true;
    return 'road';
  }

  private newBlock(): boolean {
    const c = this.c, a = c.ai;
    const cands: { i: number; j: number; s: number }[] = [];
    const ci = Math.floor((a.cx - a.ox) / B), cj = Math.floor((a.cz - a.oz) / B);
    const anyRoad = c.ai.acts > 0 || this.hasCarRoad();
    for (let j = cj - 14; j <= cj + 14; j++) for (let i = ci - 14; i <= ci + 14; i++) {
      if (a.bad.includes(j * 64 + i)) continue;
      const x0 = a.ox + i * B, z0 = a.oz + j * B;
      if (x0 < 1 || z0 < 1 || x0 + B > N - 2 || z0 + B > N - 2) continue;
      const p = this.perimeter(x0, z0);
      let road = 0; for (const [x, z] of p) if (c.isCarRoad(x, z)) road++;
      if (road === p.length) continue; // already a block
      if (anyRoad && road === 0) continue; // must connect to the network
      const s = this.blockScore(x0, z0); if (s < 0) { if (s < 0 && Math.hypot(i - ci, j - cj) < 6) a.bad.push(j * 64 + i); continue; }
      cands.push({ i, j, s: Math.hypot(i - ci, j - cj) * 2 + s * 0.6 - road / p.length * 2 + c.rng.next() * 1.5 });
    }
    cands.sort((p, q) => p.s - q.s);
    this.stuck = cands.length === 0;
    for (const { i, j } of cands.slice(0, 6)) {
      const r = this.buildBlock(i, j);
      if (r === 'ok') return true;
      if (r === 'money') return false;
      a.bad.push(j * 64 + i); if (a.bad.length > 300) a.bad.splice(0, 100);
    }
    return false;
  }
  private hasCarRoad(): boolean { const c = this.c; for (let i = 0; i < N * N; i++) if (c.road[i] && ROADS[c.road[i]].cars) return true; return false; }
  private perimeter(x0: number, z0: number): [number, number][] {
    const p: [number, number][] = [];
    for (let k = 0; k < B; k++) p.push([x0 + k, z0], [x0 + B, z0 + k], [x0 + B - k, z0 + B], [x0, z0 + B - k]);
    return p;
  }

  private buildBlock(i: number, j: number): 'ok' | 'bad' | 'money' {
    const c = this.c, a = c.ai, x0 = a.ox + i * B, z0 = a.oz + j * B;
    // four edges; avenue on every third grid line (when unlocked), only fill the cells that are still empty
    const lineType = (k: number) => (((k % 3) + 3) % 3 === 0 && c.roadUnlocked(Road.Avenue) && c.st.pop > 300 ? Road.Avenue : Road.Street);
    const edges: [[number, number][], number][] = [
      [c.roadLine(x0, z0, x0 + B, z0), lineType(j)], [c.roadLine(x0, z0 + B, x0 + B, z0 + B), lineType(j + 1)],
      [c.roadLine(x0, z0, x0, z0 + B), lineType(i)], [c.roadLine(x0 + B, z0, x0 + B, z0 + B), lineType(i + 1)],
    ];
    const runs: [[number, number][], number][] = [];
    let cost = 0;
    for (const [cells, ty] of edges) {
      let run: [number, number][] = [];
      const flush = () => { if (run.length) { runs.push([run, ty]); run = []; } };
      for (const [x, z] of cells) {
        const r = c.road[z * N + x];
        if (r && r !== Road.Rail) { flush(); continue; }
        if (c.bld[z * N + x] >= 0) return 'bad';
        run.push([x, z]);
      }
      flush();
    }
    for (const [run, ty] of runs) { const p = c.roadPlan(run, ty); if (!p.ok && p.reason !== 'Nicht genug Geld') return 'bad'; cost += p.cost; }
    const zone = this.pickZone(i, j);
    const zoneCost = zone > 0 ? 36 * 10 * c.priceIndex : zone < 0 ? 6000 : 0;
    // keep an emergency buffer for power, water, garbage and services before opening new quarters
    const buffer = c.sandbox ? 0 : Math.min(25000, 6000 + c.st.pop * 10);
    if (!this.afford(cost + zoneCost + buffer)) return 'money';
    for (const [run, ty] of runs) c.buildRoad(run, ty);
    // interior
    if (zone < 0) this.parkBlock(x0, z0);
    else if (zone > 0) this.zoneFree(x0 + 1, z0 + 1, x0 + B - 1, z0 + B - 1, zone);
    const names: Record<number, string> = { [Zone.Res]: 'Wohnviertel', [Zone.Com]: 'Geschäftsviertel', [Zone.Ind]: 'Gewerbegebiet', [Zone.Office]: 'Büroviertel', [Zone.Leisure]: 'Freizeitviertel' };
    this.say(zone < 0 ? 'Neuer Stadtpark angelegt' : `Neues ${names[zone] || 'Viertel'} erschlossen`, true);
    return 'ok';
  }
  /** zone only cells that are still free (never overwrites the player's zones or buildings) */
  private zoneFree(x0: number, z0: number, x1: number, z1: number, type: number) {
    const c = this.c;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x;
      if (c.zone[i] || c.bld[i] >= 0 || c.road[i] || c.t.slope(x, z) > 6) continue;
      c.applyZone(x, z, x, z, type);
    }
  }
  /** zone type for a new block: demand plus a simple city layout (industry on one side, shops and offices in the centre) */
  private pickZone(i: number, j: number): number {
    const c = this.c, a = c.ai, d = c.st.demand;
    const ci = (a.cx - a.ox) / B - 0.5, cj = (a.cz - a.oz) / B - 0.5;
    const dist = Math.hypot(i - ci, j - cj), ang = Math.atan2(j - cj, i - ci);
    const side = Math.cos(ang - a.ang); // 1 = industrial side
    const blocks = a.acts;
    // every ~9th block (not the first ones) becomes a park
    if (blocks > 4 && c.rng.next() < 0.11 && dist > 1) return -1;
    if (c.st.pop === 0 && blocks < 2) return Zone.Res;
    const w: [number, number][] = [];
    // keep a healthy mix: homes need jobs and shops
    const cnt = [0, 0, 0, 0, 0, 0, 0]; let tot = 0;
    for (let k = 0; k < N * N; k++) { const zt = c.zone[k]; if (zt) { cnt[zt]++; tot++; } }
    const target: Record<number, number> = { [Zone.Res]: 0.55, [Zone.Com]: 0.15, [Zone.Ind]: 0.2, [Zone.Office]: c.zoneUnlocked(Zone.Office) ? 0.1 : 0, [Zone.Leisure]: c.zoneUnlocked(Zone.Leisure) ? 0.04 : 0 };
    const add = (t: number, v: number) => { if (c.zoneUnlocked(t)) w.push([t, v + c.rng.next() * 14 - (tot ? (cnt[t] / tot - target[t]) * 160 : 0)]); };
    add(Zone.Res, d[Zone.Res] + 10 - Math.max(0, side) * 25);
    add(Zone.Com, d[Zone.Com] + (dist < 2.5 ? 18 : 0) - 5);
    add(Zone.Ind, d[Zone.Ind] + side * 35 - (dist < 2 ? 60 : 0) + (dist > 3 ? 10 : 0) - 10);
    add(Zone.Office, d[Zone.Office] + (dist < 2.5 ? 22 : -10));
    add(Zone.Leisure, d[Zone.Leisure] - 20);
    w.sort((p, q) => q[1] - p[1]);
    return w.length ? w[0][0] : Zone.Res;
  }
  private parkBlock(x0: number, z0: number) {
    const c = this.c;
    c.placeService('plaza', x0 + 3, z0 + 3, 0);
    for (const [x, z] of [[1, 1], [5, 1], [1, 5], [5, 5]]) c.placeService('park', x0 + x, z0 + z, 0);
    for (const [ty, x, z] of [['fountain', 3, 1.5], ['bench', 2.2, 5.6], ['bench', 4.8, 5.6], ['flowers', 1.5, 3], ['flowers', 5.5, 3], ['tree', 2, 2.2], ['tree', 5, 4.8]] as [string, number, number][])
      c.placeProp(ty, (x0 + x) * CELL + CELL / 2, (z0 + z) * CELL + CELL / 2, c.rng.int(0, 3));
  }

  // ------------------------------------------------------------------ utilities
  private unserved(): { power: number; water: number; zones: number } {
    let power = 0, water = 0, zones = 0;
    for (const b of this.c.buildings) if (b && b.kind === 'zone' && !b.abandoned) { zones++; if (!b.powered) power++; if (!b.watered) water++; }
    return { power, water, zones };
  }
  private utilities(): '' | 'svc' | 'road' {
    const c = this.c, st = c.st, u = this.unserved();
    if (this.utilDone) return '';
    let zoned = 0; for (let i = 0; i < N * N; i++) if (c.zone[i]) { zoned++; if (zoned > 4) break; }
    if (!zoned) return '';
    const r = this.utilities2(st, u);
    if (r) this.utilDone = true;
    return r;
  }
  private utilities2(st: City['st'], u: { power: number; water: number }): '' | 'svc' {
    const c = this.c;
    // power
    // nominal power without weather swings (wind and sun vary from day to day)
    let nominal = 0;
    for (const b of c.buildings) if (b && b.kind === 'svc') { const sd = SVC[b.svc]; if (sd.effect === 'power') nominal += sd.amount * (sd.id === 'solar' ? (c.season === 0 ? 0.5 : 0.8) : sd.id === 'wind' ? 0.8 : 1); if (sd.power) nominal += sd.power; }
    if (nominal === 0 || u.power > 2 || st.powerUse > nominal * 0.85) {
      if (c.st.pop > 2500 && c.svcUnlocked('gas') && this.afford(c.price(SVC.gas.cost)) && this.place('gas', 'edge', true)) { this.say('Gaskraftwerk gebaut (70 MW)', true); return 'svc'; }
      if (c.st.pop > 400 && c.svcUnlocked('solar') && this.afford(c.price(SVC.solar.cost)) && this.place('solar', 'edge', true)) { this.say('Solarpark gebaut (18 MW)', true); return 'svc'; }
      let n = 0; for (let k = 0, m = st.powerCap === 0 ? 2 : u.power > 3 ? 2 : 1; k < m; k++) if (this.afford(c.price(SVC.wind.cost)) && this.place('wind', 'high')) n++;
      if (n) { this.say(n > 1 ? `${n} Windräder aufgestellt` : 'Windrad aufgestellt', true); return 'svc'; }
    }
    // water
    if (st.waterCap === 0 || u.water > 0 || st.waterUse > st.waterCap * 0.82) {
      if (st.pop > 800 && c.svcUnlocked('waterworks') && this.afford(c.price(SVC.waterworks.cost)) && this.place('waterworks', 'shore', true)) { this.say('Wasserwerk am Ufer gebaut', true); return 'svc'; }
      if (this.afford(c.price(SVC.pump.cost)) && this.place('pump', 'shore')) { this.say('Wasserpumpe am Ufer gebaut', true); return 'svc'; }
      let n = 0; for (let k = 0, m = u.water > 3 ? 2 : 1; k < m; k++) if (this.afford(c.price(SVC.tower.cost)) && this.place('tower', 'edge')) n++;
      if (n) { this.say(n > 1 ? `${n} Wassertürme gebaut` : 'Wasserturm gebaut', true); return 'svc'; }
    }
    // sewage
    if (st.pop >= 300 && c.svcUnlocked('sewage') && st.sewage > st.sewageCap * 0.85) {
      if (!this.afford(c.price(SVC.sewage.cost))) this.saving = true;
      else if (this.place('sewage', 'shore', true)) { this.say('Kläranlage am Ufer gebaut', true); return 'svc'; }
    }
    // garbage
    const full = st.landfillCap > 0 && st.landfillFill > st.landfillCap * 0.85;
    const gid = st.pop > 1500 && c.svcUnlocked('recycling') ? 'recycling' : 'landfill';
    if (st.pop >= 300 && st.garbageUncollected > 0 && st.garbageProd <= st.garbageCap * 0.85 && !full) {
      // capacity is fine, but some quarters are outside the collection radius
      const tgt = this.uncovered(this.g.sim.f.garbage);
      if (tgt && !this.afford(c.price(SVC[gid].cost))) this.saving = true;
      else if (tgt && this.place(gid, 'near', true, tgt[0], tgt[1])) { this.say(gid === 'landfill' ? 'Mülldeponie für entlegene Viertel gebaut' : 'Recyclinghof für entlegene Viertel gebaut', true); return 'svc'; }
    }
    if (st.pop >= 60 && (st.garbageProd > st.garbageCap * 0.85 || full)) {
      if (st.pop > 1500 && c.svcUnlocked('recycling') && this.afford(c.price(SVC.recycling.cost)) && this.place('recycling', 'edge', true)) { this.say('Recyclinghof gebaut', true); return 'svc'; }
      if (this.afford(c.price(SVC.landfill.cost)) && this.place('landfill', 'edge', true)) { this.say('Mülldeponie am Stadtrand gebaut', true); return 'svc'; }
    }
    return '';
  }

  // ------------------------------------------------------------------ services where coverage is missing
  private services(): '' | 'svc' {
    const c = this.c, st = c.st, f = this.g.sim.f;
    const list: [string, Fld, number, string][] = [
      ['school', 'school', 250, 'Grundschule'], ['clinic', 'health', 250, 'Klinik'], ['police', 'police', 100, 'Polizeiwache'], ['fire', 'fire', 150, 'Feuerwache'], ['highschool', 'highschool', 900, 'Gymnasium'], ['university', 'university', 6000, 'Universität'],
    ];
    for (const [id, fld, pop, name] of list) {
      if (st.pop < pop || !c.svcUnlocked(id)) continue;
      // small towns cannot pay for a station in every corner
      if (c.buildings.filter((b) => b && b.svc === id).length >= 1 + Math.floor(st.pop / 1200)) continue;
      const tgt = this.uncovered(f[fld] as Float32Array);
      if (!tgt) continue;
      // needed but too expensive right now: save money instead of opening new blocks
      if (!this.afford(c.price(SVC[id].cost))) { this.saving = true; return ''; }
      if (this.place(id, 'near', false, tgt[0], tgt[1])) { this.g.sim.updateFields(true); this.say(`${name} gebaut – mehr Zufriedenheit im Viertel`, true); return 'svc'; }
    }
    // little parks when the town lacks leisure (cheap, raise happiness and land value)
    if (st.pop >= 120 && st.needs[3] < 35 && this.afford(c.price(SVC.park.cost) * 2)) { const r = this.smallPark(); if (r) return r; }
    // hospital capacity
    if (st.pop > 1500 && st.healthCap < st.pop && c.svcUnlocked('hospital') && this.afford(c.price(SVC.hospital.cost))) {
      const a = c.ai; if (this.place('hospital', 'near', true, a.cx, a.cz)) { this.say('Krankenhaus gebaut', true); return 'svc'; }
    }
    if (st.pop > 500 && c.svcUnlocked('snowplow') && !c.buildings.some((b) => b && b.svc === 'snowplow') && this.afford(c.price(SVC.snowplow.cost))) {
      const a = c.ai; if (this.place('snowplow', 'near', true, a.cx, a.cz)) { this.say('Winterdienst eingerichtet', false); return 'svc'; }
    }
    return '';
  }
  /** an inhabited zone building (preferably near the centre) outside the coverage of a service */
  private uncovered(field: Float32Array): [number, number] | null {
    const c = this.c, a = c.ai;
    let best: [number, number] | null = null, bd = 1e9, n = 0, all = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone' || b.abandoned || b.occ <= 0) continue;
      all++;
      if (field[b.z * N + b.x] >= 0.3) continue;
      n++;
      const d = Math.hypot(b.x - a.cx, b.z - a.cz);
      if (d < bd) { bd = d; best = [b.x, b.z]; }
    }
    return n >= Math.max(6, all * 0.15) ? best : null;
  }

  // ------------------------------------------------------------------ placement
  /** footprint cells are free: no road, no building, nothing of the player's zones that is already built */
  private freeFoot(id: string, x: number, z: number, rot: number): boolean {
    const c = this.c, s = SVC[id], w = rot % 2 ? s.d : s.w, d = rot % 2 ? s.w : s.d;
    const bx = x - Math.floor((w - 1) / 2), bz = z - Math.floor((d - 1) / 2);
    for (let zz = bz; zz < bz + d; zz++) for (let xx = bx; xx < bx + w; xx++) {
      if (!c.inside(xx, zz)) return false;
      const i = zz * N + xx;
      if (c.bld[i] >= 0 || c.road[i]) return false;
      if (c.zone[i] && s.effect !== 'police' && s.effect !== 'fire' && s.effect !== 'health' && s.effect !== 'school' && s.effect !== 'highschool' && s.effect !== 'university' && s.effect !== 'park') return false;
    }
    return true;
  }
  private cityRadius(): number {
    const c = this.c, a = c.ai; let r = 6;
    for (const b of c.buildings) if (b && b.kind === 'zone') r = Math.max(r, Math.hypot(b.x - a.cx, b.z - a.cz));
    for (let i = 0; i < N * N; i++) if (c.zone[i]) r = Math.max(r, Math.hypot(i % N - a.cx, ((i / N) | 0) - a.cz));
    return r;
  }
  /**
   * find a spot and build. mode: edge = just outside the city (industrial side), high = hills at the edge (wind),
   * shore = at the water, near = close to (tx,tz). connect: may lay a short access road when no road is adjacent.
   */
  private place(id: string, mode: 'edge' | 'high' | 'shore' | 'near', connect = false, tx = 0, tz = 0): boolean {
    const c = this.c, a = c.ai, t = c.t, s = SVC[id];
    const R = Math.ceil(this.cityRadius());
    const cands: { x: number; z: number; rot: number; s: number; needRoad: boolean }[] = [];
    const r0 = mode === 'near' ? 0 : Math.max(2, R + 1), r1 = mode === 'near' ? 9 : R + (mode === 'shore' ? 45 : 18);
    const ox = Math.round(mode === 'near' ? tx : a.cx), oz = Math.round(mode === 'near' ? tz : a.cz);
    const step = r1 - r0 > 20 ? 2 : 1;
    for (let dz = -r1; dz <= r1; dz += step) for (let dx = -r1; dx <= r1; dx += step) {
      const dist = Math.hypot(dx, dz); if (dist < r0 || dist > r1) continue;
      const x = ox + dx, z = oz + dz;
      if (!c.inside(x, z)) continue;
      if (mode === 'shore' && !t.nearWater(x, z, 2)) continue;
      for (let rot = 0; rot < (s.w === s.d ? 1 : 2); rot++) {
        if (!this.freeFoot(id, x, z, rot)) continue;
        const p = c.svcPlan(id, x, z, rot);
        let needRoad = false;
        if (!p.ok) { if (connect && p.reason === 'Braucht Anschluss an eine Straße') needRoad = true; else continue; }
        let sc = dist;
        if (mode === 'high') sc -= t.cellAvg(x, z) * 0.25;
        if (mode === 'edge' && s.pollution) sc -= Math.cos(Math.atan2(z - a.cz, x - a.cx) - a.ang) * 12;
        if (needRoad) sc += 12;
        cands.push({ x, z, rot, s: sc, needRoad });
      }
    }
    cands.sort((p, q) => p.s - q.s);
    for (const k of cands.slice(0, 8)) {
      if (k.needRoad && !this.connect(id, k.x, k.z, k.rot)) continue;
      const b = c.placeService(id, k.x, k.z, k.rot);
      if (b) return true;
    }
    return false;
  }
  /** lay the shortest free road from the side of a planned building to the car network (max 40 cells) */
  private connect(id: string, x: number, z: number, rot: number): boolean {
    const c = this.c, t = c.t, s = SVC[id], w = rot % 2 ? s.d : s.w, d = rot % 2 ? s.w : s.d;
    const bx = x - Math.floor((w - 1) / 2), bz = z - Math.floor((d - 1) / 2);
    const prev = new Int32Array(N * N).fill(-2), dist = new Uint8Array(N * N);
    const q: number[] = [];
    // starts: edge cells next to the footprint (not corners), not water
    for (let zz = bz - 1; zz <= bz + d; zz++) for (let xx = bx - 1; xx <= bx + w; xx++) {
      const edge = zz === bz - 1 || zz === bz + d || xx === bx - 1 || xx === bx + w, corner = (zz === bz - 1 || zz === bz + d) && (xx === bx - 1 || xx === bx + w);
      if (!edge || corner || !c.inside(xx, zz) || t.isWater(xx, zz)) continue;
      const i = zz * N + xx; if (!this.roadable(xx, zz)) continue;
      prev[i] = -1; q.push(i);
    }
    let goal = -1;
    for (let h = 0; h < q.length && goal < 0; h++) {
      const i = q[h], cx = i % N, cz = (i / N) | 0;
      if (dist[i] >= 40) continue;
      for (const [ddx, ddz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ddx, nz = cz + ddz; if (!c.inside(nx, nz)) continue;
        const j = nz * N + nx; if (prev[j] !== -2) continue;
        if (nx >= bx && nx < bx + w && nz >= bz && nz < bz + d) continue;
        if (c.isCarRoad(nx, nz) && ROADS[c.road[j]].zoneable) { prev[j] = i; goal = j; break; }
        if (!this.roadable(nx, nz)) continue;
        prev[j] = i; dist[j] = dist[i] + 1; q.push(j);
      }
    }
    if (goal < 0) return false;
    const cells: [number, number][] = [];
    for (let i = prev[goal]; i >= 0; i = prev[i]) cells.push([i % N, (i / N) | 0]);
    if (!cells.length) return true;
    const p = c.roadPlan(cells, Road.Street);
    if (!p.ok || !this.afford(p.cost + c.price(s.cost))) return false;
    c.buildRoad(cells, Road.Street);
    return true;
  }
  private roadable(x: number, z: number): boolean {
    const c = this.c, i = z * N + x;
    return !c.road[i] && c.bld[i] < 0 && !c.t.isWater(x, z) && c.ownedCell(x, z) && !c.lz.blocked(x, z) && c.t.slope(x, z) <= 12 && !c.zone[i];
  }

  // ------------------------------------------------------------------ beauty
  private beautify(): '' | 'svc' {
    const c = this.c, st = c.st;
    if (!c.sandbox && c.money < this.reserve() * 3 + 20000) return '';
    if (c.rng.next() > 0.35) return '';
    // a sports field / pool for bigger towns
    if (st.pop > 600 && !c.buildings.some((b) => b && b.svc === 'sport') && c.svcUnlocked('sport') && this.place('sport', 'near', true, c.ai.cx + 8, c.ai.cz + 8)) { this.say('Sportplatz für die Vereine gebaut', true); return 'svc'; }
    if (st.pop > 1500 && !c.buildings.some((b) => b && b.svc === 'pool') && c.svcUnlocked('pool') && this.place('pool', 'near', true, c.ai.cx - 8, c.ai.cz + 8)) { this.say('Freibad eröffnet', true); return 'svc'; }
    return this.smallPark();
  }
  /** small park on a free corner in a residential area with little green */
  private smallPark(): '' | 'svc' {
    const c = this.c, f = this.g.sim.f;
    let best: [number, number] | null = null, bv = 1e9;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone' || b.type !== Zone.Res) continue;
      const v = f.park[b.z * N + b.x]; if (v >= 0.6 || v >= bv) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = b.x + dx, z = b.z + dz; if (c.inside(x, z) && this.freeFoot('park', x, z, 0) && c.svcPlan('park', x, z, 0).ok) { best = [x, z]; bv = v; break; } }
    }
    if (best && c.placeService('park', best[0], best[1], 0)) {
      c.placeProp('tree', best[0] * CELL + 2, best[1] * CELL + 2, 0);
      this.say('Kleinen Park im Wohnviertel angelegt'); return 'svc';
    }
    return '';
  }

  // ------------------------------------------------------------------ land (career)
  private buyLand(): '' | 'svc' {
    const c = this.c, a = c.ai;
    if (c.sandbox || !a.buy || !this.stuck) return '';
    const price = c.nextPlotPrice();
    if (c.money < price + this.reserve() * 2 + 10000) return '';
    // only when the AI really ran out of room: no candidate block left in owned land
    let best = -1, bd = 1e9;
    for (let p = 0; p < PLOTS * PLOTS; p++) {
      if (c.owned[p] || !c.plotNeighbourOwned(p)) continue;
      const px = (p % PLOTS + 0.5) * PLOT_CELLS, pz = (Math.floor(p / PLOTS) + 0.5) * PLOT_CELLS;
      let water = 0; for (let k = 0; k < 16; k++) if (c.t.isWater(Math.floor(px - 12 + (k % 4) * 8), Math.floor(pz - 12 + Math.floor(k / 4) * 8))) water++;
      const d = Math.hypot(px - a.cx, pz - a.cz) + water * 6;
      if (d < bd) { bd = d; best = p; }
    }
    if (best < 0 || c.buyPlot(best)) return '';
    a.bad.length = 0;
    this.say('Neues Grundstück gekauft, um weiterzubauen', true);
    return 'svc';
  }
}
