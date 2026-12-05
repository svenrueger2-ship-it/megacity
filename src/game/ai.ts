// KI-Baumeister: an optional autopilot that grows the city on its own – street blocks on a grid,
// zones by demand, power/water/sewage/garbage, services where coverage is missing and some parks for beauty.
// It uses exactly the same build rules and costs as the player (career mode: keeps a money reserve).

import { N, CELL, Zone, Road, ROADS, PLOTS, PLOT_CELLS, WATER_LEVEL } from '../config';
import { SVC, POLICY } from '../city/defs';
import { MODE, TMode } from '../transit/defs';
import { buildDemoPark } from './showcase';
import type { City, Building } from '../city/city';
import type { Game } from './game';

const B = 7; // block pitch: road every 7 cells → 6×6 interior, every cell within 3 of a road

type Fld = 'police' | 'fire' | 'health' | 'school' | 'highschool' | 'university';

export class AiBuilder {
  private wait = 0;
  /** no room left for new blocks in the owned land */
  private stuck = false;
  /** stats are only recomputed by the next sim day: one utility per day, otherwise it would build duplicates */
  /** a needed service is too expensive: no new blocks / decorations until the money is there */
  private saving = false;
  /** what the AI is waiting for (shown in the panel when it does not build) */
  status = '';
  private svcAt = new Map<string, number>();
  /** at most one new street block per day, whatever the speed */
  private blockN = 0; private blockMax = 1; private utilN = 0; private utilMax = 1;
  private toastAt = 0;
  private extraTick = 0; private extraRot = 0;
  constructor(private g: Game) {}
  private get c(): City { return this.g.c; }

  /** called once per simulated day */
  day() {
    const c = this.c, a = c.ai;
    if (!a.on || this.g.menuMode) return;
    if (c.day % 90 === 0) a.bad.length = 0;
    if (!c.sandbox && c.day % 30 === 0) this.taxes();
    if (c.day % 30 === 15) this.housekeeping();
    if (--this.wait > 0) return;
    // per day: actions, new street blocks, utilities (0 gemütlich … 3 turbo)
    const sp = Math.max(0, Math.min(3, a.speed));
    const acts = [1, 3, 6, 12][sp];
    this.blockMax = [1, 1, 2, 3][sp]; this.utilMax = [1, 1, 2, 3][sp];
    this.wait = sp === 0 ? 2 : 1;
    let roads = false, svc = false;
    this.utilN = 0; this.blockN = 0;
    const t0 = performance.now();
    for (let k = 0; k < acts && performance.now() - t0 < 22; k++) { // time budget: no frame hitches in big cities
      const r = this.act();
      if (!r) break;
      if (r === 'road') roads = true; else svc = true;
    }
    if (roads) this.g.traffic.roadsChanged();
    if (roads || svc) this.g.ev.tick(); // coverage fields follow with the next sim days (expensive to force)
  }

  // ------------------------------------------------------------------ money
  private reserve(): number { const c = this.c; return c.sandbox ? -Infinity : Math.max(3000, c.st.expenseM * 0.5); }
  private afford(cost: number): boolean { const c = this.c; return c.sandbox || c.money - cost >= this.reserve() * (this.critical ? 0 : 1); }
  /** power / water shortage: may use the reserve (and a loan) – without them the city falls apart */
  private critical = false;
  /** saving for a sewage plant: no new quarters until it stands */
  private sewWait = false;

  private say(text: string, big = false) {
    const c = this.c, a = c.ai;
    a.acts++; this.status = '';
    a.log.unshift({ day: c.day, text }); if (a.log.length > 14) a.log.length = 14;
    const now = performance.now();
    if (big && now - this.toastAt > 6000) { this.toastAt = now; this.g.ev.toast('KI-Baumeister: ' + text, 'info'); }
  }

  /** one building step, highest priority first. Returns what changed, or '' when there was nothing to do / no money */
  private act(): '' | 'road' | 'svc' {
    if (!this.anchor()) return '';
    const c = this.c;
    if (c.money < 0 && !c.sandbox) {
      // in the red: only essentials (power, water, sewage, garbage – with an emergency loan if needed), nothing else
      this.saving = false; this.sewWait = false;
      const r = this.utilities(); if (r) return r;
      this.status = 'Stadtkasse im Minus – wartet auf Einnahmen'; return '';
    }
    this.saving = false; this.sewWait = false;
    // saving for a sewage plant (or the plot for it): no other services until it stands
    const r = this.utilities() || (this.sewWait ? '' : this.services());
    if (r) return r;
    if (this.saving) {
      // a cheap loan instead of months of saving – only with positive cash flow and few loans
      const flow = c.st.incomeM - c.st.expenseM;
      if (!c.sandbox && c.loans.length < 2 && flow > 1500 && c.st.pop >= 300) {
        const k = c.st.pop > 1500 && flow > 3000 ? 1 : 0;
        if (this.g.sim.takeLoan(k)) { this.say(`Kredit aufgenommen (${k ? '75.000' : '25.000'} €), um schneller zu bauen`, true); this.saving = false; const r2 = this.utilities() || this.services(); if (r2) return r2; }
      }
      // the town keeps growing while saving – new homes and jobs are what pay for the service
      if (this.saving && !this.sewWait) return this.zoneMore(true) || (this.stuck ? this.buyLand() : '');
      if (this.saving) return '';
    }
    // now and then something beyond the basics: public transport, leisure, a theme park & zoo, big projects, ordinances
    if (++this.extraTick % 3 === 0) { const r = this.extras(); if (r) return r; }
    return this.zoneMore() || this.beautify() || this.extras() || this.buyLand();
  }

  /** career: gentle tax steering – raise taxes when the city runs into debt, lower them again when rich */
  private taxes() {
    const c = this.c, st = c.st, T = c.taxes;
    const flow = st.incomeM - st.expenseM;
    if (flow < 0) this.austerity(c.money < 0);
    // in debt with losses: trim the service budget (cheaper upkeep), back to normal once the city earns money again
    if (c.money < 0 && flow < 0 && c.serviceBudget > 75) { c.serviceBudget -= 5; this.say(`Sparkurs: Budget der Dienste auf ${c.serviceBudget} % gesenkt`, true); }
    else if (flow > 1000 && c.money > 5000 && c.serviceBudget < 100) { c.serviceBudget = Math.min(100, c.serviceBudget + 5); this.say(`Budget der Dienste wieder auf ${c.serviceBudget} % erhöht`); }
    // taxes above 11 % choke the demand (older versions of the AI could raise them to 13 %)
    if (flow > -500 && T.some((v, z) => z > 0 && v > 11)) { for (let z = 1; z < T.length; z++) if (T[z] > 11) T[z]--; this.say('Steuern gesenkt – zu hohe Steuern bremsen den Zuzug'); return; }
    if (c.money < 3000 && flow < 0) { let ch = false; for (let z = 1; z < T.length; z++) if (T[z] < 11) { T[z]++; ch = true; } if (ch) this.say('Steuern um 1 % erhöht – die Stadtkasse ist knapp', true); }
    else if (c.money > 20000 && flow > 0) { let ch = false; for (let z = 1; z < T.length; z++) if (T[z] > 10) { T[z]--; ch = true; } if (ch) this.say('Steuern um 1 % gesenkt – die Kasse ist gut gefüllt'); }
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
  private zoneMore(saving = false): '' | 'road' | 'svc' {
    const c = this.c, d = c.st.demand, free = this.freeLots();
    const types = [Zone.Res, Zone.Com, Zone.Ind, Zone.Office, Zone.Leisure].filter((t) => c.zoneUnlocked(t));
    // demand that is not yet met by empty zoned lots
    // build ahead of demand – faster speeds keep a bigger stock of empty lots ready
    const ahead = [10, 16, 22, 30][Math.max(0, Math.min(3, c.ai.speed))];
    const want = types.filter((t) => d[t] > 0 && free[t] < ahead + c.st.pop / 30);
    if (!want.length && c.st.pop > 0) { this.status = 'Genug freie Bauplätze – wartet auf Nachfrage'; return ''; }
    if (!c.st.pop && free[Zone.Res] > ahead * 3) { this.status = 'Wartet auf die ersten Einwohner'; return ''; }
    if (this.blockN >= (saving ? 1 : this.blockMax)) return '';
    if (!this.newBlock()) return '';
    this.blockN++;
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
    // nothing touches the network (e.g. the player's roads lie off the AI grid or were torn down):
    // take a free block nearby and lay a connecting street to it
    if (!cands.length && anyRoad) {
      const loose: { i: number; j: number; s: number }[] = [];
      for (let j = cj - 8; j <= cj + 8; j++) for (let i = ci - 8; i <= ci + 8; i++) {
        if (a.bad.includes(j * 64 + i)) continue;
        const x0 = a.ox + i * B, z0 = a.oz + j * B;
        if (this.blockScore(x0, z0) < 0) continue;
        let free = true; for (const [x, z] of this.perimeter(x0, z0)) if (c.road[z * N + x] || c.bld[z * N + x] >= 0) { free = false; break; }
        if (free) loose.push({ i, j, s: Math.hypot(i - ci, j - cj) + c.rng.next() });
      }
      loose.sort((p, q) => p.s - q.s);
      for (const { i, j } of loose.slice(0, 4)) {
        const x0 = a.ox + i * B, z0 = a.oz + j * B;
        if (this.link(this.perimeter(x0, z0).map(([x, z]) => z * N + x))) { cands.push({ i, j, s: 0 }); break; }
      }
    }
    this.stuck = cands.length === 0;
    if (this.stuck) this.status = c.sandbox ? 'Kein Platz mehr für neue Viertel' : 'Kein Platz mehr auf deinen Grundstücken';
    for (const { i, j } of cands.slice(0, 6)) {
      const r = this.buildBlock(i, j);
      if (r === 'ok') return true;
      if (r === 'money') {
        // people want to move in but the till is empty: a small loan pays for itself through new taxpayers
        const flow = c.st.incomeM - c.st.expenseM;
        if (!c.sandbox && c.loans.length < 1 && flow > 800 && c.st.demand[Zone.Res] > 25 && c.st.pop >= 200 && this.g.sim.takeLoan(0)) {
          this.say('Kredit über 25.000 € aufgenommen – für neue Wohnviertel', true);
          if (this.buildBlock(i, j) === 'ok') return true;
        }
        this.status = 'Spart für ein neues Viertel'; return false;
      }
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
    const buffer = c.sandbox ? 0 : Math.min(20000, 4000 + c.st.pop * 6) / (1 + c.ai.speed * 0.5);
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
    if (this.utilN >= this.utilMax) return '';
    let zoned = 0; for (let i = 0; i < N * N; i++) if (c.zone[i]) { zoned++; if (zoned > 4) break; }
    if (!zoned) return '';
    const lim = Math.max(3, u.zones * 0.08); // a few buildings on a windless summer day are no emergency
    const garbShort = st.pop >= 300 && st.garbageProd > st.garbageCap * 1.1;
    const short = st.powerCap === 0 || st.waterCap === 0 || u.power > lim || u.water > lim || garbShort;
    this.critical = short;
    let r = this.utilities2(st, u);
    if (!r && short && !c.sandbox && c.st.pop >= 200 && c.loans.length < 2 && c.money < 25000 && c.st.incomeM - c.st.expenseM > -c.st.incomeM * 0.15 && this.g.sim.takeLoan(0)) { this.say('Notkredit über 25.000 € – Strom und Wasser gehen vor', true); r = this.utilities2(st, u); }
    this.critical = false;
    if (r) this.utilN++;
    else if (short) this.status = u.power > 0 || st.powerCap === 0 ? 'Strom fehlt – kein Geld für ein Kraftwerk' : 'Wasser fehlt – kein Geld für Wasserversorgung';
    return r;
  }
  private utilities2(st: City['st'], u: { power: number; water: number }): '' | 'svc' {
    const c = this.c;
    // power
    // nominal power without weather swings (wind and sun vary from day to day)
    let nominal = 0;
    for (const b of c.buildings) if (b && b.kind === 'svc') { const sd = SVC[b.svc]; if (sd.effect === 'power') nominal += sd.amount * (sd.id === 'solar' ? (c.season === 0 ? 0.5 : 0.8) : sd.id === 'wind' ? 0.8 : 1); if (sd.power) nominal += sd.power; }
    if (nominal === 0 || u.power > 2 || st.powerUse > nominal * 0.85) {
      if (c.st.pop > 1500 && c.svcUnlocked('gas') && this.afford(c.price(SVC.gas.cost)) && this.place('gas', 'edge', true)) { this.say('Gaskraftwerk gebaut (70 MW)', true); return 'svc'; }
      if (c.st.pop > 400 && c.svcUnlocked('solar') && this.afford(c.price(SVC.solar.cost)) && this.place('solar', 'edge', true)) { this.say('Solarpark gebaut (18 MW)', true); return 'svc'; }
      let n = 0; for (let k = 0, m = st.powerCap === 0 ? 2 : u.power > 3 ? 2 : 1; k < m; k++) if (this.afford(c.price(SVC.wind.cost)) && this.place('wind', 'high')) n++;
      if (n) { this.say(n > 1 ? `${n} Windräder aufgestellt` : 'Windrad aufgestellt', true); return 'svc'; }
    }
    // water
    if (st.waterCap === 0 || u.water > 0 || st.waterUse > st.waterCap * 0.82) {
      if (st.pop > 800 && c.svcUnlocked('waterworks') && this.afford(c.price(SVC.waterworks.cost)) && this.place('waterworks', 'shore', true)) { this.say('Wasserwerk am Ufer gebaut', true); return 'svc'; }
      if (this.afford(c.price(SVC.pump.cost)) && this.place('pump', 'shore')) { this.say('Wasserpumpe am Ufer gebaut', true); return 'svc'; }
      if (st.pop > 300 && c.buildings.filter((b) => b && b.svc === 'tower').length >= 4 && this.buyShore('pump')) return 'svc';
      let n = 0; for (let k = 0, m = u.water > 3 ? 2 : 1; k < m; k++) if (this.afford(c.price(SVC.tower.cost)) && this.place('tower', 'edge')) n++;
      if (n) { this.say(n > 1 ? `${n} Wassertürme gebaut` : 'Wasserturm gebaut', true); return 'svc'; }
    }
    // sewage
    if (st.pop >= 300 && c.svcUnlocked('sewage') && st.sewage > st.sewageCap * 0.85) {
      // overflowing sewage makes everybody unhappy: treat like a power cut
      const was = this.critical; if (st.sewage > st.sewageCap) this.critical = true;
      const ok = this.afford(c.price(SVC.sewage.cost)); this.critical = was;
      // no bank at all in the own land: first get a plot at the water (saving for a plant that cannot be placed helps nobody)
      if (!this.ownedBanks() && this.buyShore('sewage')) return 'svc';
      if (!ok) { this.saving = true; this.sewWait = true; if (this.ownedBanks()) this.status = 'Spart für eine Kläranlage – Abwasser läuft über'; }
      else { const was2 = this.critical; this.critical = true; const okp = this.place('sewage', 'shore', true); this.critical = was2; if (okp) { this.say('Kläranlage am Ufer gebaut', true); return 'svc'; } if (this.buyShore('sewage')) return 'svc'; }
    }
    // garbage
    const full = st.landfillCap > 0 && st.landfillFill > st.landfillCap * 0.85;
    const gid = st.pop > 1500 && c.svcUnlocked('recycling') ? 'recycling' : 'landfill';
    if (st.pop >= 300 && st.garbageUncollected > 0 && st.garbageProd <= st.garbageCap * 0.85 && !full) {
      // capacity is fine, but some quarters are outside the collection radius
      const tgt = this.uncovered(this.g.sim.f.garbage);
      if (tgt && !this.afford(c.price(SVC[gid].cost))) { this.saving = true; this.status = 'Spart für die Müllabfuhr entlegener Viertel'; }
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
      if (!this.afford(c.price(SVC[id].cost))) { this.saving = true; this.status = `Spart für ${name} (${Math.round(c.price(SVC[id].cost)).toLocaleString('de-DE')} €)`; return ''; }
      if (c.day - (this.svcAt.get(id) ?? -99) < 4) continue; // coverage fields only refresh every few days
      if (this.place(id, 'near', false, tgt[0], tgt[1])) { this.svcAt.set(id, c.day); this.say(`${name} gebaut – mehr Zufriedenheit im Viertel`, true); return 'svc'; }
    }
    // gas stations (roughly one per 3.000 residents) and parking garages for the busy centre
    const nFuel = c.buildings.filter((b) => b && b.svc === 'fuel').length, nPark = c.buildings.filter((b) => b && b.svc === 'parking').length;
    if (st.pop > 300 && c.svcUnlocked('fuel') && nFuel < 1 + Math.floor(st.pop / 3000) && this.afford(c.price(SVC.fuel.cost) * 1.5) && c.day - (this.svcAt.get('fuel') ?? -99) >= 6) {
      const a = c.ai; this.svcAt.set('fuel', c.day);
      if ((!nFuel && this.place('fuel', 'near', true, a.cx, a.cz)) || this.place('fuel', 'edge', true)) { this.say('Tankstelle eröffnet', false); return 'svc'; }
    }
    if (st.pop > 2500 && c.svcUnlocked('parking') && nPark < Math.floor(st.pop / 4000) + 1 && this.afford(c.price(SVC.parking.cost) * 1.5) && c.day - (this.svcAt.get('parking') ?? -99) >= 8) {
      const a = c.ai; this.svcAt.set('parking', c.day);
      if (this.place('parking', 'near', true, a.cx, a.cz)) { this.say('Parkhaus im Zentrum gebaut', false); return 'svc'; }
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
  private radDay = -1; private radV = 6;
  private cityRadius(): number {
    if (this.radDay === this.c.day) return this.radV;
    this.radDay = this.c.day; this.radV = this.cityRadius2(); return this.radV;
  }
  private cityRadius2(): number {
    const c = this.c, a = c.ai; let r = 6;
    for (const b of c.buildings) if (b && b.kind === 'zone') r = Math.max(r, Math.hypot(b.x - a.cx, b.z - a.cz));
    for (let i = 0; i < N * N; i++) if (c.zone[i]) r = Math.max(r, Math.hypot(i % N - a.cx, ((i / N) | 0) - a.cz));
    return r;
  }
  /**
   * find a spot and build. mode: edge = just outside the city (industrial side), high = hills at the edge (wind),
   * shore = at the water, near = close to (tx,tz). connect: may lay a short access road when no road is adjacent.
   */
  private place(id: string, mode: 'edge' | 'high' | 'shore' | 'near', connect = false, tx = 0, tz = 0, rMax = 0): Building | null {
    const c = this.c, a = c.ai, t = c.t, s = SVC[id];
    // the outermost zone can be far away in big or scattered cities: then also look closer in
    const R = Math.ceil(rMax || this.cityRadius());
    const cands: { x: number; z: number; rot: number; s: number; needRoad: boolean; level?: boolean }[] = [];
    // shore: any bank from the centre outwards (big cities have their rivers inside the town)
    const r0 = mode === 'near' ? 0 : mode === 'shore' ? 2 : Math.max(2, R + 1), r1 = mode === 'near' ? 9 : Math.min(N, R + (mode === 'shore' ? 45 : 18));
    const ox = Math.round(mode === 'near' ? tx : a.cx), oz = Math.round(mode === 'near' ? tz : a.cz);
    const step = r1 - r0 > 20 ? 2 : 1;
    // rings from the inside out; stop a few rings after enough candidates were found
    let enoughAt = -1;
    for (let ring = Math.floor(r0); ring <= r1; ring += step) {
      if (enoughAt >= 0 && ring > enoughAt + (mode === 'high' ? 10 : 4)) break;
      if (enoughAt < 0 && cands.length >= 12) enoughAt = ring;
      for (let dz = -ring; dz <= ring; dz += step) for (let dx = -ring; dx <= ring; dx += Math.abs(dz) === ring ? step : 2 * ring) {
      const dist = Math.hypot(dx, dz); if (dist < r0 || dist > r1) continue;
      const x = ox + dx, z = oz + dz;
      if (!c.inside(x, z)) continue;
      if (mode === 'shore' && !t.nearWater(x, z, 2)) continue;
      for (let rot = 0; rot < (s.w === s.d ? 1 : 2); rot++) {
        if (!this.freeFoot(id, x, z, rot)) continue;
        const p = c.svcPlan(id, x, z, rot);
        let needRoad = false, level = false;
        // steep banks (mountains): the AI levels the lot first, like the player would with the terrain tools
        if (!p.ok && p.reason === 'Gelände zu steil' && mode === 'shore') { level = true; p.ok = true; }
        if (!p.ok) { if (connect && p.reason === 'Braucht Anschluss an eine Straße') needRoad = true; else continue; }
        let sc = dist;
        if (mode === 'high') sc -= t.cellAvg(x, z) * 0.25;
        if (mode === 'edge' && s.pollution) sc -= Math.cos(Math.atan2(z - a.cz, x - a.cx) - a.ang) * 12;
        if (needRoad) sc += 12;
        if (level) sc += 10;
        cands.push({ x, z, rot, s: sc, needRoad, level });
      }
      }
    }
    cands.sort((p, q) => p.s - q.s);
    for (const k of cands.slice(0, 8)) {
      if (k.level) {
        const pl = c.svcPlan(id, k.x, k.z, k.rot); let avg = 0, n = 0;
        for (let zz = pl.z; zz < pl.z + pl.d; zz++) for (let xx = pl.x; xx < pl.x + pl.w; xx++) { avg += c.t.cellAvg(xx, zz); n++; }
        avg = Math.max(avg / n, WATER_LEVEL + 0.7);
        for (let zz = pl.z; zz < pl.z + pl.d; zz++) for (let xx = pl.x; xx < pl.x + pl.w; xx++) c.t.levelCell(xx, zz, avg);
        if (!c.sandbox) c.spend(c.price(n * 150));
        const again = c.svcPlan(id, k.x, k.z, k.rot);
        if (!again.ok && again.reason !== 'Braucht Anschluss an eine Straße') continue;
        k.needRoad = !again.ok;
      }
      if (k.needRoad && !this.connect(id, k.x, k.z, k.rot)) continue;
      const b = c.placeService(id, k.x, k.z, k.rot);
      if (b) return b;
    }
    if ((mode === 'edge' || mode === 'high') && !rMax && R > 30) return this.place(id, mode, connect, tx, tz, Math.max(12, R * 0.55));
    return null;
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
  /** shortest free street (max 30 cells) from any of the start cells to the car network */
  private link(starts: number[], maxLen = 30): boolean {
    const c = this.c, prev = new Int32Array(N * N).fill(-2), dist = new Uint8Array(N * N), q: number[] = [];
    for (const i of starts) { if (prev[i] !== -2 || !this.roadable(i % N, (i / N) | 0)) continue; prev[i] = -1; q.push(i); }
    let goal = -1;
    for (let h = 0; h < q.length && goal < 0; h++) {
      const i = q[h], cx = i % N, cz = (i / N) | 0;
      if (dist[i] >= maxLen) continue;
      for (const [ddx, ddz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ddx, nz = cz + ddz; if (!c.inside(nx, nz)) continue;
        const j = nz * N + nx; if (prev[j] !== -2) continue;
        if (c.isCarRoad(nx, nz) && ROADS[c.road[j]].zoneable) { prev[j] = i; goal = j; break; }
        if (!this.roadable(nx, nz)) continue;
        prev[j] = i; dist[j] = dist[i] + 1; q.push(j);
      }
    }
    if (goal < 0) return false;
    const cells: [number, number][] = [];
    for (let i = prev[goal]; i >= 0; i = prev[i]) cells.push([i % N, (i / N) | 0]);
    const p = c.roadPlan(cells, Road.Street);
    if (!p.ok || !this.afford(p.cost + 3000)) return false;
    c.buildRoad(cells, Road.Street);
    return true;
  }
  private roadable(x: number, z: number): boolean {
    const c = this.c, i = z * N + x;
    return !c.road[i] && c.bld[i] < 0 && !c.t.isWater(x, z) && c.ownedCell(x, z) && !c.lz.blocked(x, z) && c.t.slope(x, z) <= 12 && !c.zone[i];
  }

  // ------------------------------------------------------------------ everything beyond the basics
  /** in debt and losing money: fewer buses and trams, no costly ordinances, surplus power plants / water towers go */
  private austerity(hard: boolean) {
    const c = this.c;
    // losing money but still in credit: first the ordinances (they cost per resident every month)
    const pol = ['tourism', 'health', 'greenind', 'smallbiz', 'water', 'energy', 'recycle'].find((id) => c.policies[id]);
    if (pol && !hard) { c.policies[pol] = false; this.say(`Sparkurs: Verordnung „${POLICY[pol].name}“ aufgehoben`, true); return; }
    const busy = c.tr.lines.filter((l) => l.veh > 1).sort((p, q) => q.veh * MODE[q.mode].upkeep - p.veh * MODE[p.mode].upkeep)[0];
    if (busy) { busy.veh = Math.max(1, busy.veh - Math.ceil(busy.veh / 3)); this.say(`Sparkurs: ${busy.name} fährt mit weniger Fahrzeugen`, true); }
    for (const id of ['greenind', 'tourism', 'health', 'smallbiz']) if (c.policies[id]) { c.policies[id] = false; this.say(`Sparkurs: Verordnung „${POLICY[id].name}“ aufgehoben`); }
  }

  /** monthly: full landfills go (they only cost upkeep), surplus power plants and water towers are taken down
   *  (least efficient first) – a shrinking city must not keep paying for what it no longer needs */
  private housekeeping() {
    const c = this.c, st = c.st;
    if (st.pop < 300) return;
    let n = 0;
    // full landfills: only when the rest can take today's garbage, otherwise keep them as long as they still count
    for (const b of c.buildings) {
      if (!b || b.svc !== 'landfill' || (b.fill || 0) < (SVC.landfill.storage || 0) * 0.995) continue;
      c.removeBuilding(b); n++;
    }
    if (n) this.say(n > 1 ? `${n} volle Mülldeponien stillgelegt (sparen Unterhalt)` : 'Volle Mülldeponie stillgelegt (spart Unterhalt)', true);
    // nominal capacity (wind and sun at their average) against use, with a safe margin for heat waves and growth
    const eff = Math.max(0.5, Math.min(1.2, c.serviceBudget / 100));
    const nom = (id: string) => SVC[id].amount * eff * (id === 'solar' ? (c.season === 0 ? 0.5 : 0.8) : id === 'wind' ? 0.8 : 1);
    const trim = (ids: string[], use: number, label: string) => {
      let cap = 0;
      for (const b of c.buildings) if (b && b.kind === 'svc' && ids.includes(b.svc)) cap += nom(b.svc);
      for (const b of c.buildings) if (b && b.kind === 'svc' && SVC[b.svc].effect === SVC[ids[0]].effect && !ids.includes(b.svc)) cap += nom(b.svc) + (SVC[b.svc].power || 0) * eff;
      let k = 0;
      for (const id of ids) for (const b of c.buildings) {
        if (k >= 12 || !b || b.svc !== id) continue;
        if (cap - nom(id) < use * 1.1 + (label === 'Strom' ? 8 : 200)) return k;
        cap -= nom(id); c.removeBuilding(b); k++;
      }
      return k;
    };
    // many small water towers: one waterworks at the shore is far cheaper per m³ – the towers go next month
    const towers = c.buildings.filter((b) => b && b.svc === 'tower').length;
    if (towers >= 5 && c.svcUnlocked('waterworks') && this.afford(c.price(SVC.waterworks.cost) * 1.5) && this.place('waterworks', 'shore', true)) this.say(`Wasserwerk gebaut – ersetzt ${Math.min(towers, 12)} teure Wassertürme`, true);
    // keep enough for the yearly peak (summer heat: up to +60 % water, winter: +30 % power) – no build/demolish cycles
    const wNow = (c.season === 2 ? 1.25 : 1) * c.wx.waterUse(), pNow = c.season === 0 ? 1.3 : 1;
    const p = trim(['wind', 'solar'], st.powerUse / pNow * 1.3 * 1.08, 'Strom'), w = trim(['tower', 'pump'], st.waterUse / wNow * 1.25 * 1.3 * 1.05, 'Wasser');
    if (p) this.say(`${p} überzählige Windräder/Solarparks abgebaut – spart ${Math.round(p * SVC.wind.upkeep).toLocaleString('de-DE')} € im Monat`, true);
    if (w) this.say(`${w} überzählige Wassertürme/Pumpen abgebaut`, true);
    if (n || p || w) { this.g.sim.updateFields(true); this.g.ev.tick(); }
  }
  private has(id: string) { return this.c.buildings.filter((b) => b && b.svc === id).length; }
  /** may spend `cost` on a nice-to-have: keeps a clear cushion above the reserve in career */
  private rich(cost: number, k = 2) { const c = this.c; return c.sandbox || c.money - cost >= this.reserve() * k + 15000; }
  private cool(key: string, days: number) { const c = this.c; if (c.day - (this.svcAt.get(key) ?? -999) < days) return false; this.svcAt.set(key, c.day); return true; }
  private extras(): '' | 'svc' | 'road' {
    // take turns, so a busy category (new bus lines …) does not starve the others
    const fns = [() => this.themePark(), () => this.bigProjects(), () => this.transit(), () => this.leisure(), () => this.policies()];
    const k0 = this.extraRot++;
    for (let k = 0; k < fns.length; k++) { const r = fns[(k0 + k) % fns.length](); if (r) return r; }
    return '';
  }

  /** ordinances: switch on what the city needs and can pay for, off again when money runs out */
  private policies(): '' | 'svc' {
    const c = this.c, st = c.st, flow = st.incomeM - st.expenseM, pop = st.pop;
    if (!this.cool('policy', 20)) return '';
    const cost = (id: string) => c.price(POLICY[id].costPerRes * pop + POLICY[id].costFlat);
    if (!c.sandbox && (flow < 0 || c.money < 5000)) {
      for (const id of ['greenind', 'tourism', 'health', 'energy', 'water', 'recycle', 'smallbiz']) if (c.policies[id]) { c.policies[id] = false; this.say(`Verordnung „${POLICY[id].name}“ aufgehoben – die Kasse ist knapp`, true); return 'svc'; }
      return '';
    }
    const want: [string, boolean][] = [
      ['recycle', pop > 1200 && st.garbageCap > 0 && st.garbageProd > st.garbageCap * 0.85],
      ['energy', pop > 800 && st.powerUse > st.powerCap * 0.9],
      ['water', pop > 800 && (st.waterUse > st.waterCap * 0.9 || st.sewage > st.sewageCap * 0.9)],
      ['greenind', pop > 2000 && (st.capBy[Zone.Ind] || 0) > 200 && st.happy < 65],
      ['smallbiz', pop > 1000 && st.demand[Zone.Com] > 40],
      ['health', pop > 3000 && flow > 4000],
      ['tourism', pop > 2500 && st.attraction > 3 && flow > 3000],
    ];
    if (!c.sandbox && (c.money < 30000 || flow < 2000)) return '';
    for (const [id, ok] of want) {
      if (!ok || c.policies[id] || !POLICY[id]) continue;
      if (!c.sandbox && flow - cost(id) < 800) continue;
      c.policies[id] = true; this.say(`Verordnung „${POLICY[id].name}“ eingeführt`, true); return 'svc';
    }
    return '';
  }

  /** playground, mini golf, climbing forest, go-karts, sports – one each, inside the residential areas */
  private leisure(): '' | 'svc' {
    const c = this.c, pop = c.st.pop;
    if (!this.cool('leisure', 8)) return '';
    const list: [string, number, string][] = [['playground', 300, 'Abenteuerspielplatz'], ['minigolf', 800, 'Minigolfanlage'], ['climbing', 1200, 'Kletterwald'], ['plaza', 1500, 'Stadtpark mit Teich'], ['gokart', 2500, 'Kartbahn']];
    for (const [id, p, name] of list) {
      if (pop < p || !c.svcUnlocked(id) || this.has(id) >= 1 + Math.floor(pop / 8000) || !this.rich(c.price(SVC[id].cost))) continue;
      if (!c.sandbox && c.st.incomeM - c.st.expenseM < SVC[id].upkeep * 3) continue;
      const homes = c.buildings.filter((b) => b && b.kind === 'zone' && b.type === Zone.Res);
      const h = homes.length ? homes[(this.extraTick * 7919) % homes.length]! : null;
      const b = this.place(id, 'near', true, h ? h.x : c.ai.cx, h ? h.z : c.ai.cz);
      if (b) { this.decorate(b); this.say(`${name} angelegt`, true); return 'svc'; }
    }
    return '';
  }
  /** benches, lamps, flowers and trees around a new leisure spot */
  private decorate(b: Building) {
    const c = this.c, kinds = ['bench', 'lamp', 'flowers', 'tree', 'tree', 'hedge'];
    for (let k = 0; k < 4; k++) {
      const side = k % 4, t = c.rng.next();
      const x = side === 0 ? b.x + t * b.w : side === 1 ? b.x + b.w + 0.4 : side === 2 ? b.x + t * b.w : b.x - 0.4;
      const z = side === 0 ? b.z - 0.4 : side === 1 ? b.z + t * b.d : side === 2 ? b.z + b.d + 0.4 : b.z + t * b.d;
      c.placeProp(kinds[Math.floor(c.rng.next() * kinds.length)], x * CELL, z * CELL, c.rng.next() * Math.PI * 2);
    }
  }

  /** public transport: bus ring lines, a tram line through the centre, metro, ferries */
  private transit(): '' | 'svc' {
    const c = this.c, pop = c.st.pop, tr = c.tr;
    if (!this.cool('transit', 10)) return '';
    const lines = (m: TMode) => tr.lines.filter((l) => l.mode === m).length;
    if (!c.sandbox && (c.st.incomeM - c.st.expenseM < 4000 || c.money < 40000)) return '';
    // buses: depot first, then one line per ~2.500 residents
    if (pop >= 700 && c.svcUnlocked('busstop')) {
      if (!this.has('busdepot')) {
        if (this.rich(c.price(SVC.busdepot.cost)) && (this.place('busdepot', 'near', true, c.ai.cx + 4, c.ai.cz - 4) || this.place('busdepot', 'edge', true))) { this.say('Busbahnhof gebaut – bald fahren Busse', true); return 'svc'; }
        return '';
      }
      if (lines('bus') < 1 + Math.floor(pop / 2500) && lines('bus') < 6 && this.rich(8000)) { if (this.makeLine('bus', 6, 0.55, lines('bus'))) return 'svc'; }
    }
    if (pop >= 3000 && c.svcUnlocked('tramstop')) {
      if (!this.has('tramdepot')) { if (this.rich(c.price(SVC.tramdepot.cost)) && (this.place('tramdepot', 'near', true, c.ai.cx - 5, c.ai.cz + 5) || this.place('tramdepot', 'edge', true))) { this.say('Straßenbahndepot gebaut', true); return 'svc'; } }
      else if (lines('tram') < Math.floor(pop / 5000) + 1 && lines('tram') < 4 && this.rich(20000)) { if (this.makeLine('tram', 5, 0.7, lines('tram') + 0.5)) return 'svc'; }
    }
    if (pop >= 6000 && c.svcUnlocked('metro') && lines('metro') < Math.floor(pop / 12000) + 1 && lines('metro') < 3 && this.rich(c.price(SVC.metro.cost) * 4)) { if (this.makeLine('metro', 4, 0.8, lines('metro') * 0.7 + 0.3)) return 'svc'; }
    // harbour (cruise ships bring tourists), a ferry once two harbours exist
    if (pop >= 2000 && c.svcUnlocked('harbor') && this.has('harbor') < (pop >= 6000 ? 2 : 1) && this.rich(c.price(SVC.harbor.cost))) {
      const b = this.place('harbor', 'shore', true);
      if (b) { this.say('Hafen am Wasser gebaut – Kreuzfahrtschiffe bringen Touristen', true); return 'svc'; }
    }
    if (this.has('harbor') >= 2 && !lines('ferry')) {
      const hs = c.buildings.filter((b) => b && b.svc === 'harbor').map((b) => b!.id);
      const l = tr.createLine('ferry', hs.slice(0, 2));
      if (tr.route(l).ok) { this.say('Fährlinie zwischen den Häfen eröffnet', true); return 'svc'; }
      tr.deleteLine(l);
    }
    return '';
  }
  /** stops on a ring around the centre (ordered by angle), joined into one line; removed again if the route fails */
  private makeLine(mode: TMode, n: number, rFrac: number, phase: number): boolean {
    const c = this.c, tr = c.tr, a = c.ai, R = Math.max(7, this.cityRadius() * rFrac), stopId = MODE[mode].stop;
    const own = (b: Building | null | undefined) => tr.isStop(b, mode) && !tr.lines.some((l) => l.mode === mode && l.stops.includes(b!.id));
    const ids: number[] = [];
    for (let k = 0; k < n; k++) {
      const ang = a.ang + (k / n + phase / n) * Math.PI * 2, tx = a.cx + Math.cos(ang) * R, tz = a.cz + Math.sin(ang) * R;
      // reuse a free stop nearby, else build one
      const ex = c.buildings.find((b) => own(b) && Math.hypot(b!.x - tx, b!.z - tz) < 4 && !ids.includes(b!.id));
      const b = ex || (this.rich(c.price(SVC[stopId].cost)) ? this.place(stopId, 'near', false, tx, tz) : null);
      if (b) ids.push(b.id);
    }
    // tram: also stop in the centre (line crosses town)
    if (mode === 'tram' || mode === 'metro') { const b = this.place(stopId, 'near', false, a.cx + 1, a.cz + 1); if (b && !ids.includes(b.id)) ids.splice(Math.floor(ids.length / 2), 0, b.id); }
    if (ids.length < 2) return false;
    const l = tr.createLine(mode, ids);
    l.veh = c.sandbox ? Math.min(MODE[mode].maxVeh, Math.max(2, Math.round(ids.length * (mode === 'bus' ? 0.8 : 0.6)))) : 2;
    if (!tr.route(l).ok) { tr.deleteLine(l); return false; }
    this.say(`${l.name} eröffnet (${ids.length} Haltestellen)`, true);
    return true;
  }

  /** railway to the map edge + station, airport, waste incinerator, more universities */
  private bigProjects(): '' | 'svc' | 'road' {
    const c = this.c, pop = c.st.pop;
    if (!this.cool('big', 15)) return '';
    if (pop >= 4000 && c.svcUnlocked('trainstation') && !this.has('trainstation') && this.rich(c.price(SVC.trainstation.cost) + 60000, 3)) {
      if (this.railway()) return 'road';
    }
    if (pop >= 9000 && c.svcUnlocked('airport') && !this.has('airport') && this.rich(c.price(SVC.airport.cost), 3)) {
      if (this.place('airport', 'edge', true)) { this.say('Flughafen eröffnet – Flugzeuge bringen Touristen', true); return 'svc'; }
    }
    if (pop >= 6000 && c.svcUnlocked('incinerator') && !this.has('incinerator') && this.rich(c.price(SVC.incinerator.cost), 3)) {
      if (this.place('incinerator', 'edge', true)) { this.say('Müllverbrennung mit Kraftwerk gebaut (+25 MW)', true); return 'svc'; }
    }
    return '';
  }
  /** straight track from the edge of town to the nearest map border, station at its town end */
  private railway(): boolean {
    const c = this.c, a = c.ai, R = Math.ceil(this.cityRadius()) + 3;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => ({ dx, dz, d: dx > 0 ? N - 1 - a.cx : dx < 0 ? a.cx : dz > 0 ? N - 1 - a.cz : a.cz })).sort((p, q) => p.d - q.d);
    for (const { dx, dz } of dirs) for (const off of [0, 6, -6, 12, -12]) {
      const sx = Math.round(a.cx + dx * R + (dz ? off : 0)), sz = Math.round(a.cz + dz * R + (dx ? off : 0));
      if (!c.inside(sx, sz)) continue;
      const ex = dx > 0 ? N - 1 : dx < 0 ? 0 : sx, ez = dz > 0 ? N - 1 : dz < 0 ? 0 : sz;
      const cells = c.roadLine(sx, sz, ex, ez);
      const p = c.roadPlan(cells, Road.Rail);
      if (!p.ok || !this.rich(p.cost + c.price(SVC.trainstation.cost), 2)) continue;
      c.buildRoad(cells, Road.Rail);
      // the station sits beside the first track cells
      const st = this.place('trainstation', 'near', true, sx + dz * 2 + dx * 2, sz + dx * 2 + dz * 2);
      if (st) { this.say('Bahnstrecke und Bahnhof gebaut – Fernzüge bringen Pendler und Touristen', true); return true; }
      for (const [x, z] of cells) if (c.road[z * N + x] === Road.Rail) c.bulldozeCell(x, z);
      return false;
    }
    return false;
  }

  /** theme park with rides, shops, a roller coaster and zoo enclosures next to town */
  private themePark(): '' | 'svc' {
    const c = this.c, pop = c.st.pop;
    if (this.has('parkgate') || pop < (c.sandbox ? 800 : 2500) || !c.svcUnlocked('ferris') || !this.rich(420000, 3)) return '';
    if (!this.cool('themepark', 30)) return '';
    const a = c.ai, R = Math.ceil(this.cityRadius());
    const free = (ox: number, oz: number) => {
      for (let z = oz - 1; z < oz + 21; z++) for (let x = ox - 1; x < ox + 38; x++) {
        if (!c.inside(x, z) || !c.ownedCell(x, z) || c.t.isWater(x, z) || c.lz.blocked(x, z)) return false;
        const i = z * N + x; if (c.road[i] || c.bld[i] >= 0 || c.zone[i]) return false;
        if (z >= oz && x >= ox && z < oz + 19 && x < ox + 36 && c.t.slope(x, z) > 6) return false;
      }
      return true;
    };
    // whole map on a coarse grid: prefer spots just outside town (the city radius can span the map in big cities)
    const cands: [number, number, number][] = [];
    for (let oz = 2; oz < N - 23; oz += 4) for (let ox = 2; ox < N - 39; ox += 4) {
      const d = Math.hypot(ox + 18 - a.cx, oz + 10 - a.cz);
      if (free(ox, oz)) cands.push([ox, oz, Math.abs(d - Math.min(R + 12, 60))]);
    }
    cands.sort((p, q) => p[2] - q[2]);
    for (const [ox, oz] of cands.slice(0, 6)) {
      const starts: number[] = [];
      for (let x = ox; x <= ox + 36; x++) starts.push(oz * N + x);
      for (let z = oz; z <= oz + 21; z++) starts.push(z * N + ox);
      // landscaping: level the park ground so rides and the coaster track fit
      let avg = 0, n = 0; for (let z = oz + 1; z < oz + 19; z++) for (let x = ox + 1; x < ox + 36; x++) { avg += c.t.cellAvg(x, z); n++; }
      avg /= n; if (avg < WATER_LEVEL + 0.8) continue;
      if (!this.link(starts, 120)) continue;
      for (let z = oz + 1; z < oz + 19; z++) for (let x = ox + 1; x < ox + 36; x++) c.t.levelCell(x, z, avg);
      if (!c.sandbox) c.spend(c.price(n * 25));
      if (buildDemoPark(this.g, ox, oz, true, false)) { this.say('Freizeitpark mit Achterbahn, Fahrgeschäften und Zoo-Gehegen eröffnet!', true); return 'svc'; }
    }
    return '';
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
  /** usable river / lake banks in the own land (flat enough cells next to water) */
  private banksDay = -1; private banksV = 0;
  private ownedBanks(): number {
    const c = this.c; if (this.banksDay === c.day) return this.banksV;
    let n = 0;
    for (let z = 1; z < N - 1 && n < 6; z += 2) for (let x = 1; x < N - 1; x += 2) if (c.ownedCell(x, z) && !c.t.isWater(x, z) && c.t.nearWater(x, z, 1) && c.t.slope(x, z) <= 10) { n++; if (n >= 6) break; }
    this.banksDay = c.day; this.banksV = n; return n;
  }
  /** career: no usable bank in the owned land → buy the nearest neighbouring plot that has one */
  private shoreTry = -999;
  private buyShore(id: string): boolean {
    const c = this.c, a = c.ai;
    if (c.sandbox || !a.buy || c.day - this.shoreTry < 20) return false;
    this.shoreTry = c.day;
    const price = c.nextPlotPrice();
    let best = -1, bd = 1e9;
    const banksOf = (p: number) => {
      const x0 = (p % PLOTS) * PLOT_CELLS, z0 = Math.floor(p / PLOTS) * PLOT_CELLS;
      let banks = 0;
      for (let z = z0 + 1; z < z0 + PLOT_CELLS - 1; z += 2) for (let x = x0 + 1; x < x0 + PLOT_CELLS - 1; x += 2) if (!c.t.isWater(x, z) && c.t.nearWater(x, z, 1) && c.t.slope(x, z) <= 6) banks++;
      return banks;
    };
    const shore: number[] = [];
    for (let p = 0; p < PLOTS * PLOTS; p++) if (!c.owned[p] && banksOf(p) >= 3) shore.push(p);
    const pd = (p: number, q: number) => Math.abs(p % PLOTS - q % PLOTS) + Math.abs(Math.floor(p / PLOTS) - Math.floor(q / PLOTS));
    for (let p = 0; p < PLOTS * PLOTS; p++) {
      if (c.owned[p] || !c.plotNeighbourOwned(p) || !shore.length) continue;
      // a plot with a bank, or else the neighbour plot one step closer to the nearest water
      const steps = Math.min(...shore.map((q) => pd(p, q)));
      const x0 = (p % PLOTS) * PLOT_CELLS, z0 = Math.floor(p / PLOTS) * PLOT_CELLS;
      const d = steps * 1000 + Math.hypot(x0 + PLOT_CELLS / 2 - a.cx, z0 + PLOT_CELLS / 2 - a.cz);
      if (d < bd) { bd = d; best = p; }
    }
    if (best < 0) return false;
    const need = price + c.price(SVC[id].cost) + 2000;
    if (c.money < need) {
      // a loan for the plot (sewage overflowing or expensive towers cost far more over time), otherwise save for it
      const k = need - c.money > 25000 ? 1 : 0;
      if (c.loans.length < 2 && c.st.incomeM > c.st.expenseM * 0.85 && this.g.sim.takeLoan(k)) this.say(`Kredit aufgenommen (${k ? '75.000' : '25.000'} €) für ein Grundstück am Wasser`, true);
      if (c.money < need) { this.saving = true; this.sewWait = id === 'sewage'; this.status = `Spart für ein Grundstück am Wasser (${Math.round(need).toLocaleString('de-DE')} €)`; this.shoreTry = c.day - 15; return false; }
    }
    if (c.buyPlot(best)) return false;
    this.say(`Grundstück ${bd >= 1000 ? 'Richtung Wasser' : 'am Wasser'} gekauft – für ${SVC[id].name === 'Wasserpumpe' ? 'günstiges Trinkwasser' : SVC[id].name}`, true);
    return true;
  }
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
