// City simulation: one tick per calendar day.
// Supply (power, water, sewage, garbage), demand (incl. tourism & economy phase), growth, levels,
// needs of the residents, education, income classes, health, happiness with transparent reasons,
// land value & prices, inflation, wages, ordinances, economy (boom/crisis), loans and milestones.

import { venueGraph } from '../park/venues';
import { N, Zone, ROADS, CELL, ZONES } from '../config';
import { City, Building } from './city';
import { SVC, SERVICES, ZONE_CAP, ZONE_POLLUTION, MILESTONES, PROP, annuity, LOANS, POLICIES, NEED_NAMES } from './defs';
import { clamp } from '../core/rng';

export class Fields {
  police = new Float32Array(N * N); fire = new Float32Array(N * N); health = new Float32Array(N * N); school = new Float32Array(N * N);
  park = new Float32Array(N * N); pollution = new Float32Array(N * N); land = new Float32Array(N * N);
  highschool = new Float32Array(N * N); university = new Float32Array(N * N); garbage = new Float32Array(N * N);
  shops = new Float32Array(N * N); leisure = new Float32Array(N * N);
  version = -1; day = -99;
}

const FIELD_OF: Record<string, keyof Fields> = { police: 'police', fire: 'fire', health: 'health', school: 'school', park: 'park', highschool: 'highschool', university: 'university', garbage: 'garbage', island: 'park' };
const CLASS_TAX = [0.75, 1.0, 1.6];
const TOWER_TYPES: number[] = [Zone.Res, Zone.Com, Zone.Office];
export const TOWER_R = 5;

export class Sim {
  f = new Fields();
  /** high-rises (level 3 homes, shops, offices) within TOWER_R cells of each cell */
  towers = new Uint8Array(N * N);
  /** number of high-rises and the current limit (only some buildings may become one) */
  towerN = 0; towerMax = 0;
  /** gas station / parking garage within reach of each cell (bit 1 = gas station, bit 2 = garage) */
  mob = new Uint8Array(N * N); fuelN = 0; parkN = 0;
  countMobility() {
    const c = this.c, M = this.mob; M.fill(0); this.fuelN = 0; this.parkN = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'svc' || (b.svc !== 'fuel' && b.svc !== 'parking')) continue;
      const fuel = b.svc === 'fuel', R = SVC[b.svc].radius, bit = fuel ? 1 : 2, cx = b.x + (b.w >> 1), cz = b.z + (b.d >> 1);
      if (fuel) this.fuelN++; else this.parkN++;
      for (let z = Math.max(0, cz - R); z <= Math.min(N - 1, cz + R); z++) for (let x = Math.max(0, cx - R); x <= Math.min(N - 1, cx + R); x++) M[z * N + x] |= bit;
    }
  }
  constructor(public c: City) {}

  /** rebuild the high-rise neighbourhood map */
  countTowers() {
    const c = this.c, T = this.towers; T.fill(0);
    let n = 0, zones = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone' || b.abandoned || !TOWER_TYPES.includes(b.type)) continue;
      zones++;
      if (b.level < 3) continue;
      n++;
      const cx = b.x + (b.w >> 1), cz = b.z + (b.d >> 1);
      for (let z = Math.max(0, cz - TOWER_R); z <= Math.min(N - 1, cz + TOWER_R); z++) for (let x = Math.max(0, cx - TOWER_R); x <= Math.min(N - 1, cx + TOWER_R); x++) { const i = z * N + x; if (T[i] < 255) T[i]++; }
    }
    this.towerN = n;
    // about every 8th building at most (a little more in big cities)
    this.towerMax = Math.max(2, Math.round(zones * Math.min(0.16, 0.08 + c.st.pop / 400000)));
  }

  /** coverage/pollution/land value fields – rebuilt when buildings changed (at most every 2 days) */
  /** tourism multiplier from outside connections (road, rail, sea, air) */
  connections() { return this.c.tr.connectionFactor(); }

  updateFields(force = false) {
    const c = this.c, f = this.f;
    const ver = c.buildVersion + c.propsVersion * 1e6 + c.roadsVersion * 1e9;
    if (!force && f.version === ver && c.day - f.day < 10) return;
    if (!force && c.day - f.day < 2 && f.version >= 0) return;
    f.version = ver; f.day = c.day;
    for (const k of ['police', 'fire', 'health', 'school', 'park', 'pollution', 'highschool', 'university', 'garbage', 'shops', 'leisure'] as const) f[k].fill(0);
    const budget = clamp(c.serviceBudget / 100, 0.5, 1.5);
    const stamp = (arr: Float32Array, cx: number, cz: number, r: number, amt: number) => {
      const R = Math.ceil(r);
      for (let z = Math.max(0, Math.floor(cz - R)); z <= Math.min(N - 1, Math.ceil(cz + R)); z++)
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(N - 1, Math.ceil(cx + R)); x++) {
          const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz); if (d > r) continue;
          arr[z * N + x] += amt * (1 - (d / r) * 0.6);
        }
    };
    const green = c.policy('greenind') ? 0.5 : 1;
    for (const b of c.buildings) {
      if (!b) continue;
      const cx = b.x + b.w / 2, cz = b.z + b.d / 2;
      if (b.kind === 'svc') {
        const s = SVC[b.svc];
        const key = FIELD_OF[s.effect];
        if (key) stamp(f[key] as Float32Array, cx, cz, s.radius * (s.effect === 'park' || s.effect === 'island' ? 1 : Math.sqrt(budget)), s.effect === 'garbage' ? 1 : s.amount);
        if (s.pollution) stamp(f.pollution, cx, cz, 9, s.pollution * (s.id === 'landfill' ? 1 : green));
      } else if (!b.abandoned) {
        const p = ZONE_POLLUTION[b.type];
        if (p) stamp(f.pollution, cx, cz, 4 + b.level, p * (0.6 + b.level * 0.4) * green);
        if (b.type === Zone.Com) stamp(f.shops, cx, cz, 7 + b.level * 2, 0.5 + b.level * 0.25);
        if (b.type === Zone.Leisure) stamp(f.leisure, cx, cz, 8 + b.level * 2, 0.5 + b.level * 0.3);
      }
      if (b.kind === 'zone' && b.garbage && b.garbage > 40) stamp(f.pollution, cx, cz, 2.5, Math.min(2, b.garbage / 120));
    }
    for (const p of c.props) stamp(f.park, p.x / CELL, p.z / CELL, 3, PROP[p.type].value * 0.5);
    // land value
    const t = c.t, height = c.policy('height');
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x;
      let v = 18 + Math.min(25, f.park[i] * 9) + Math.min(1, f.police[i]) * 7 + Math.min(1, f.fire[i]) * 5 + Math.min(1, f.health[i]) * 7 + Math.min(1, f.school[i]) * 6
        + Math.min(1, f.highschool[i]) * 4 + Math.min(1, f.university[i]) * 4 + Math.min(1, f.shops[i]) * 4 + Math.min(1, f.leisure[i]) * 3;
      if (t.nearWater(x, z, 3)) v += 12;
      v -= f.pollution[i] * 5;
      if (c.road[i] === 3) v -= 8;
      if (height) v += 4;
      f.land[i] = clamp(v, 0, 100);
    }
    // pedestrian zones raise the value of their surroundings
    for (let i = 0; i < N * N; i++) if (c.road[i] === 7) {
      const x = i % N, z = (i / N) | 0;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (c.inside(x + dx, z + dz)) { const j = (z + dz) * N + x + dx; f.land[j] = Math.min(100, f.land[j] + 1.5); }
    }
  }

  // ------------------------------------------------------------------ daily tick
  day() {
    const c = this.c, st = c.st;
    this.updateFields();
    c.wx.day(this.f.fire);
    const wx = c.wx;
    const season = c.season, f = this.f;
    const pi = c.priceIndex;

    // --- capacities of the utilities
    let powerCap = 0, waterCap = 0, sewageCap = 0, garbageCap = 0, healthCap = 0, svcUpkeep = 0, svcJobs = 0, landfillCap = 0, landfillFill = 0, attraction = 0;
    const landfills: Building[] = [];
    for (const b of c.buildings) {
      if (!b || b.kind !== 'svc') continue;
      const s = SVC[b.svc];
      svcUpkeep += s.upkeep * c.serviceBudget / 100 * pi; svcJobs += s.jobs;
      const eff = clamp(c.serviceBudget / 100, 0.5, 1.2);
      if (s.effect === 'power') {
        let amt = s.amount;
        if (s.id === 'wind' && c.t.cellAvg(b.x, b.z) > 25) amt *= 1.3;
        if (s.id === 'wind') amt *= wx.windPower();
        if (s.id === 'solar') amt *= wx.solarPower();
        if (wx.hasEvent('blackout')) amt *= 0.7;
        if (s.id === 'solar' && season === 0) amt *= 0.5;
        powerCap += amt * eff;
      }
      if (s.power) powerCap += s.power * eff;
      if (s.effect === 'water') waterCap += s.amount * eff;
      if (s.effect === 'sewage') sewageCap += s.amount * eff;
      if (s.effect === 'garbage') {
        if (s.storage) { landfills.push(b); landfillCap += s.storage; landfillFill += b.fill || 0; if ((b.fill || 0) < s.storage) garbageCap += s.amount * eff; }
        else garbageCap += s.amount * eff;
      }
      if (s.effect === 'health') healthCap += (s.capacity || 900) * eff;
      if (s.tourism) attraction += s.tourism;
      if (s.effect === 'park') attraction += s.amount * 0.4;
    }
    for (const p of c.props) if (p.type === 'statue' || p.type === 'fountain') attraction += 0.3;
    // --- population and jobs
    const capBy = new Array(ZONES + 1).fill(0), occBy = new Array(ZONES + 1).fill(0);
    let pop = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone' || b.abandoned) continue;
      capBy[b.type] += b.cap; occBy[b.type] += b.occ;
      if (b.type === Zone.Res) pop += b.occ;
    }
    const workers = Math.round(pop * 0.55);
    const jobCap = capBy[2] + capBy[3] + capBy[4] + capBy[5] + capBy[6] + svcJobs;
    const employed = Math.min(workers, jobCap);
    const fill = jobCap > 0 ? employed / jobCap : 0;
    st.pop = pop; st.workers = workers; st.jobs = jobCap; st.unemployment = workers > 0 ? Math.max(0, workers - jobCap) / workers : 0;
    st.capBy = capBy; st.jobsBy = capBy.map((v) => Math.round(v * fill));
    if (pop > c.peakPop) c.peakPop = pop;

    // --- tourism
    if (c.t.preset === 'kueste') attraction += 4;
    const hotelBeds = capBy[Zone.Leisure] * 2.5;
    let tourists = Math.min(attraction * 140, 150 + hotelBeds * 30) * (c.policy('tourism') ? 1.4 : 1) * (c.phase === 'crisis' ? 0.7 : c.phase === 'boom' ? 1.15 : 1);
    tourists *= [0.6, 1.0, 1.5, 0.9][season] * wx.tourism() * this.connections();
    st.tourists = Math.round(tourists); st.attraction = Math.round(attraction * 10) / 10;
    { const L = c.tr.links(), w = [L.road ? 0.45 : 0.25, L.rail ? 0.5 : 0, L.sea ? 0.35 : 0, L.air ? 0.9 : 0], tot = w.reduce((a, b) => a + b, 0); st.touristsBy = w.map((x) => Math.round(st.tourists * x / tot)); }

    // --- power / water / sewage assignment (oldest buildings first)
    const wFactor = (season === 2 ? 1.25 : 1) * (c.policy('water') ? 0.8 : 1) * wx.waterUse(), pFactor = (season === 0 ? 1.3 : 1) * (c.policy('energy') ? 0.8 : 1);
    let pu = 0, wu = 0, su = 0;
    // small towns (< 400 inhabitants) do not need sewage treatment / garbage collection yet
    const sewReq = st.pop >= 400 || sewageCap > 0, garbReq = st.pop >= 300 || garbageCap > 0;
    for (const b of c.buildings) {
      if (!b) continue;
      const people = b.kind === 'svc' ? SVC[b.svc].jobs * 0.5 : b.abandoned ? 0 : b.occ;
      const needP = (b.kind === 'zone' && b.type === Zone.Res ? people * 0.015 : people * 0.02 + (b.type === Zone.Ind ? 0.15 : 0)) * pFactor;
      const needW = (b.kind === 'zone' && b.type === Zone.Res ? people * 1.0 : people * 0.6) * wFactor;
      if (b.kind === 'svc' && ['power', 'water', 'sewage', 'island'].includes(SVC[b.svc].effect)) { b.powered = b.watered = true; b.sewered = true; continue; }
      b.powered = pu + needP <= powerCap + 1e-6; if (b.powered) pu += needP;
      b.watered = wu + needW <= waterCap + 1e-6; if (b.watered) wu += needW;
      const needS = b.watered ? needW * 0.9 : 0;
      b.sewered = !sewReq || su + needS <= sewageCap + 1e-6 || needS === 0; if (b.sewered) su += needS;
    }
    let sewTotal = 0; for (const b of c.buildings) if (b && b.kind === 'zone' && b.watered) sewTotal += (b.type === Zone.Res ? b.occ : b.occ * 0.6) * wFactor * 0.9;
    st.powerCap = powerCap; st.powerUse = pu; st.waterCap = waterCap; st.waterUse = wu; st.sewage = sewTotal; st.sewageCap = sewageCap;

    // --- garbage: production, collection, landfill filling
    const recyc = c.policy('recycle') ? 0.7 : 1;
    let gProd = 0, gColl = 0, gOpen = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone' || b.abandoned) continue;
      const i = (b.z + (b.d >> 1)) * N + b.x + (b.w >> 1);
      const prod = (b.type === Zone.Res ? b.occ * 0.3 : b.occ * (b.type === Zone.Ind ? 0.45 : 0.2)) * recyc;
      gProd += prod;
      if (f.garbage[i] > 0 && gColl + prod <= garbageCap) { gColl += prod; b.garbage = Math.max(0, (b.garbage || 0) * 0.4); }
      else if (!garbReq) b.garbage = 0;
      else { b.garbage = Math.min(400, (b.garbage || 0) + prod); gOpen += b.garbage; }
    }
    // collected garbage that does not go to recycling/incineration fills the landfills
    let rest = Math.max(0, gColl - (garbageCap - landfills.reduce((s, b) => s + ((b.fill || 0) < (SVC[b.svc].storage || 0) ? SVC[b.svc].amount : 0), 0)));
    for (const lf of landfills) {
      const room = (SVC[lf.svc].storage || 0) - (lf.fill || 0);
      const put = Math.min(room, rest); lf.fill = (lf.fill || 0) + put; rest -= put;
      if (room > 0 && (lf.fill || 0) >= (SVC[lf.svc].storage || 0)) c.notify('Eine Mülldeponie ist voll! Baue eine neue Deponie, einen Recyclinghof oder eine Müllverbrennung.', 'bad');
    }
    st.garbageProd = Math.round(gProd); st.garbageCap = Math.round(garbageCap); st.garbageUncollected = Math.round(gOpen); st.landfillFill = Math.round(landfillFill); st.landfillCap = landfillCap;
    st.healthCap = healthCap;
    const healthRatio = pop > 0 ? clamp(healthCap / pop, 0, 1) : 1;

    // --- demand (with taxes, tourism and economy phase)
    const boot = pop < 40;
    const T = c.taxes;
    const taxPen = (z: number) => (T[z] - 9) * 6;
    const d = st.demand;
    const eduHigh = (st.edu[2] + st.edu[3]) / Math.max(1, pop);
    d[Zone.Res] = boot ? 80 : 25 + (jobCap - workers) / Math.max(30, workers) * 150;
    d[Zone.Com] = boot ? 25 : (pop * 0.16 + tourists * 0.004 - capBy[Zone.Com]) / Math.max(10, pop * 0.16) * 100 + (c.policy('smallbiz') ? 15 : 0);
    d[Zone.Ind] = boot ? 60 : (workers * 0.42 - capBy[Zone.Ind]) / Math.max(10, workers * 0.42) * 100;
    d[Zone.Office] = pop < 600 && !c.sandbox ? 0 : (workers * 0.26 * (0.3 + eduHigh * 1.4) - capBy[Zone.Office]) / Math.max(10, workers * 0.26) * 100;
    d[Zone.Farm] = boot ? 40 : (workers * 0.08 - capBy[Zone.Farm]) / Math.max(5, workers * 0.08) * 100;
    d[Zone.Leisure] = pop < 100 && !c.sandbox ? 0 : (pop * 0.03 + tourists * 0.02 - capBy[Zone.Leisure]) / Math.max(8, pop * 0.03 + tourists * 0.02) * 100;
    const phaseMod = c.phase === 'crisis' ? -25 : c.phase === 'boom' ? 15 : 0;
    for (let z = 1; z <= ZONES; z++) d[z] = Math.round(clamp(d[z] - taxPen(z) + (z === Zone.Res ? phaseMod * 0.4 : phaseMod), -100, 100));

    // --- needs, education, income classes, happiness, levels, abandonment
    let hapSum = 0, hapW = 0, powerShort = 0, waterShort = 0, sewShort = 0, garbShort = 0;
    // shops and factories: deliveries suffer from real jams near their door (local), plus a small malus when the whole city is gridlocked
    const flowPen = st.trafficFlow < 45 ? (45 - st.trafficFlow) / 5 : 0;
    const jam = c.tr.traffic?.jam;
    const jamAt = (b: { x: number; z: number; w: number; d: number }) => {
      if (!jam) return 0;
      let s = 0;
      for (let z = Math.max(0, b.z - 2); z < Math.min(N, b.z + b.d + 2); z++) for (let x = Math.max(0, b.x - 2); x < Math.min(N, b.x + b.w + 2); x++) s += jam[z * N + x];
      return s;
    };
    const edu = [0, 0, 0, 0], classes = [0, 0, 0], needSum = new Array(8).fill(0);
    const healthPolicy = (c.policy('health') ? 6 : 0) - (wx.hasEvent('flu') ? 12 : 0);
    this.countTowers(); this.countMobility();
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone') continue;
      const i = (b.z + (b.d >> 1)) * N + b.x + (b.w >> 1);
      const res = b.type === Zone.Res;
      // education target from the schools around, reached slowly (graduation)
      const target = f.university[i] >= 0.3 && f.highschool[i] >= 0.3 ? 3 : f.highschool[i] >= 0.3 ? 2 : f.school[i] >= 0.3 ? 1 : 0;
      b.edu = (b.edu ?? 0) + clamp(target - (b.edu ?? 0), -0.02, 0.01);
      // health of the building
      const healthVal = clamp(Math.min(1, f.health[i]) * healthRatio - f.pollution[i] * 0.06 - (b.garbage || 0) / 800 - (b.sewered === false ? 0.3 : 0) + healthPolicy / 60, 0, 1);
      const why: [string, number][] = [];
      const add = (label: string, v: number) => { v = Math.round(v); if (v) why.push([label, v]); };
      if (res) {
        // needs 0..100
        const needs = [
          clamp(45 + f.land[i] * 0.6 + (b.level - 1) * 5, 0, 100),                       // Wohnraum
          (1 - st.unemployment) * 100,                                                     // Arbeit
          Math.min(1, f.shops[i]) * 100,                                                   // Lebensmittel
          Math.min(1, (f.park[i] * 0.6 + f.leisure[i]) / 1.2) * 100,                       // Freizeit
          healthVal * 100,                                                                 // Gesundheit
          clamp((Math.min(1, f.school[i]) * 0.5 + Math.min(1, f.highschool[i]) * 0.3 + Math.min(1, f.university[i]) * 0.2) * 100, 0, 100), // Bildung
          Math.min(1, f.police[i]) * 70 + Math.min(1, f.fire[i]) * 30,                     // Sicherheit
          clamp(st.trafficFlow * 0.7 + (c.acc[i] <= 4 ? 30 : 0), 0, 100),                  // Mobilität
        ];
        b.needs = needs.map((v) => Math.round(v));
        const W = [0.09, 0.1, 0.1, 0.08, 0.1, 0.07, 0.08, 0.06];
        add('Grundzufriedenheit', 18);
        needs.forEach((v, k) => add(NEED_NAMES[k], v * W[k]));
        if (c.policy('height')) add('Höhenbegrenzung', 3);
        needs.forEach((v, k) => { needSum[k] += v * b.occ; });
        edu[Math.round(b.edu)] += b.occ;
        // income class from land value and education
        const score = f.land[i] / 100 * 0.55 + (b.edu / 3) * 0.45;
        b.wealth = score > 0.55 ? 2 : score > 0.33 ? 1 : 0;
        classes[b.wealth] += b.occ;
      } else {
        add('Grundzufriedenheit', 45);
        add('Polizei', Math.min(1, f.police[i]) * 7);
        add('Feuerwehr', Math.min(1, f.fire[i]) * 7);
        add('Gesundheit', healthVal * 8);
        add('Parks & Deko', Math.min(12, f.park[i] * 5));
        add('Grundstückswert', (f.land[i] - 30) * 0.2);
        if (fill < 0.7 && !boot) add('Fehlende Arbeitskräfte', -(0.7 - fill) * 40);
        if (b.type === Zone.Com || b.type === Zone.Ind) {
          const local = Math.min(12, jamAt(b) / 12);
          if (local >= 1) add('Stau vor der Tür (Lieferungen)', -local);
          if (flowPen >= 1) add('Verkehrskollaps in der Stadt', -flowPen);
        }
        if (b.type === Zone.Office && eduHigh < 0.25 && pop > 300) add('Zu wenig Akademiker', -(0.25 - eduHigh) * 50);
        if (b.type === Zone.Leisure) add('Touristen', Math.min(12, tourists / 400));
      }
      // skyline bonus: high-rises nearby bring prestige, views and passers-by
      if (TOWER_TYPES.includes(b.type)) { const nt = this.towers[i] - (b.level >= 3 ? 1 : 0); if (nt > 0) add(res ? 'Hochhaus in der Nähe (Prestige)' : 'Hochhaus in der Nähe (Kundschaft)', Math.min(8, 3 + nt * 1.5)); }
      // gas stations and parking garages
      const mob = this.mob[i];
      if (res && b.occ > 0) { if (mob & 1) add('Tankstelle in der Nähe', 3); else if (pop >= 800) add('Weiter Weg zur Tankstelle', -2); }
      if (b.type === Zone.Com || b.type === Zone.Office || b.type === Zone.Leisure) { if (mob & 2) add('Parkhaus in der Nähe', 5); else if (pop >= 2500 && b.level >= 2) add('Parkplatzmangel', -3); }
      if (!b.powered) { add('Kein Strom', -25); powerShort++; }
      if (!b.watered) { add('Kein Wasser', -25); waterShort++; }
      if (b.sewered === false) { add('Abwasser läuft über', -15); sewShort++; }
      if ((b.garbage || 0) > 60) { add('Müll wird nicht abgeholt', -Math.min(20, (b.garbage || 0) / 12)); garbShort++; }
      if (b.type !== Zone.Ind && b.type !== Zone.Farm) add('Verschmutzung', -Math.min(30, f.pollution[i] * 4));
      if (T[b.type] > 9) add(`Steuern ${T[b.type]} %`, -(T[b.type] - 9) * 3);
      if (wx.happiness()) add(`Wetter: ${wx.w.name}`, wx.happiness());
      if (wx.hasEvent('fest')) add('Stadtfest', 5);
      if (T[b.type] < 9) add(`Steuern ${T[b.type]} %`, (9 - T[b.type]) * 2);
      if (c.phase === 'crisis') add('Wirtschaftskrise', -6);
      if (c.acc[i] > 4) add('Keine Straßenanbindung', -50);
      b.why = why;
      b.happy = clamp(why.reduce((s, w) => s + w[1], 0), 0, 100);
      if (b.abandoned) {
        b.abandonDays++;
        if (b.abandonDays > 40) { c.removeBuilding(b); continue; }
        if (b.happy >= 50 && b.abandonDays > 10 && c.rng.chance(0.05)) { b.abandoned = false; b.abandonDays = 0; b.lowDays = 0; c.buildVersion++; }
        continue;
      }
      if (b.happy < 28) b.lowDays++; else b.lowDays = Math.max(0, b.lowDays - 2);
      if (b.lowDays >= 25) {
        b.abandoned = true; b.occ = 0; b.abandonDays = 0; c.buildVersion++;
        c.notify(`Ein Gebäude wurde verlassen: ${b.why.filter((w) => w[1] < 0).sort((a, z) => a[1] - z[1])[0]?.[0] || 'Unzufriedenheit'}`, 'bad');
        continue;
      }
      // level up
      const heightCap = c.policy('height') && (b.type === Zone.Res || b.type === Zone.Com || b.type === Zone.Office) ? 2 : 3;
      if (b.type !== Zone.Farm && b.level < heightCap && b.powered && b.watered) {
        const needH = [0, 55, 66][b.level], needL = [0, 30, 50][b.level];
        const needSchool = res && b.level === 2 && f.school[i] < 0.4;
        const needFire = b.level === 2 && f.fire[i] < 0.4;
        const needEdu = b.type === Zone.Office && b.level === 2 && (b.edu ?? 0) < 1.5 && f.highschool[i] < 0.3;
        // high-rise (level 3): only some buildings – a limited number, a good spot, and much likelier next to other high-rises
        let p = 0.03;
        if (b.level === 2 && TOWER_TYPES.includes(b.type)) {
          const nt = this.towers[i];
          p = this.towerN >= this.towerMax || f.land[i] < (nt > 0 ? 55 : 68) ? 0 : nt > 0 ? 0.012 + Math.min(4, nt) * 0.008 : 0.0025;
        }
        if (p > 0 && b.happy >= needH && f.land[i] >= needL && !needSchool && !needFire && !needEdu && b.occ >= b.cap * 0.8 && c.rng.chance(p)) {
          b.level++; b.cap = ZONE_CAP[b.type][b.level]; b.variant = c.rng.int(0, 7); c.buildVersion++;
          if (b.level === 3 && TOWER_TYPES.includes(b.type)) { this.towerN++; const cx = b.x + (b.w >> 1), cz = b.z + (b.d >> 1); for (let z = Math.max(0, cz - TOWER_R); z <= Math.min(N - 1, cz + TOWER_R); z++) for (let x = Math.max(0, cx - TOWER_R); x <= Math.min(N - 1, cx + TOWER_R); x++) this.towers[z * N + x]++; }
        }
      }
      // move in / out
      const dem = d[b.type];
      if (b.occ < b.cap && (dem > -20 || !res)) b.occ = Math.min(b.cap, b.occ + Math.max(1, Math.round(b.cap * 0.12)));
      else if (dem < -60 && b.occ > 0 && c.rng.chance(0.1)) b.occ--;
      if (res) { hapSum += b.happy * b.occ; hapW += b.occ; }
      else { hapSum += b.happy * b.cap * 0.3; hapW += b.cap * 0.3; }
    }
    st.happy = hapW > 0 ? Math.round(hapSum / hapW) : 50;
    st.edu = edu; st.classes = classes;
    st.needs = needSum.map((v) => Math.round(v / Math.max(1, pop)));
    st.health = Math.round(pop > 0 ? st.needs[4] : 100);
    if (c.day % 15 === 0) {
      if (powerShort > 0) c.notify(`${powerShort} Gebäude ohne Strom – baue Windräder oder Kraftwerke`, 'warn');
      if (waterShort > 0) c.notify(`${waterShort} Gebäude ohne Wasser – baue Pumpen, Wassertürme oder ein Wasserwerk`, 'warn');
      if (sewShort > 0) c.notify(`${sewShort} Gebäude ohne Abwasserentsorgung – baue eine Kläranlage am Ufer`, 'warn');
      if (garbShort > 0) c.notify(`Bei ${garbShort} Gebäuden wird der Müll nicht abgeholt – baue eine Mülldeponie`, 'warn');
    }

    // --- growth
    this.grow(d);

    // --- economy (monthly figures, booked daily)
    const farmSeason = [0.25, 0.7, 1.0, 1.45][season];
    const wi = c.wageIndex, crisis = c.phase === 'crisis' ? 0.85 : c.phase === 'boom' ? 1.08 : 1;
    const inc = st.incomeBy;
    inc.res = (classes[0] * CLASS_TAX[0] + classes[1] * CLASS_TAX[1] + classes[2] * CLASS_TAX[2]) * T[1] * 1.3 * wi * crisis;
    inc.com = capBy[Zone.Com] * fill * T[2] * 1.7 * wi * crisis * (c.policy('smallbiz') ? 0.9 : 1);
    inc.ind = capBy[Zone.Ind] * fill * T[3] * 1.45 * wi * crisis * (c.policy('greenind') ? 0.85 : 1);
    inc.office = capBy[Zone.Office] * fill * T[4] * 2.1 * wi * crisis;
    inc.farm = capBy[Zone.Farm] * fill * T[5] * 2.6 * farmSeason * wi;
    st.incomeLeisure = Math.round(capBy[Zone.Leisure] * fill * T[6] * 1.9 * wi * crisis);
    st.tourismIncome = Math.round(tourists * 1.6 * pi);
    let roadUp = 0;
    for (let k = 0; k < N * N; k++) if (c.road[k]) roadUp += ROADS[c.road[k]].upkeep;
    let pol = 0; for (const p of POLICIES) if (c.policies[p.id]) pol += (p.costPerRes * pop + p.costFlat) * pi;
    st.policyCost = Math.round(pol);
    const ex = st.expenseBy;
    ex.roads = roadUp * pi; ex.services = svcUpkeep + pol; ex.loans = c.loans.reduce((s, l) => s + l.payment, 0);
    st.incomeM = Math.round(inc.res + inc.com + inc.ind + inc.office + inc.farm + st.incomeLeisure + st.tourismIncome);
    st.expenseM = Math.round(ex.roads + ex.services + ex.loans);
    if (!c.sandbox) c.money += (st.incomeM - (ex.roads + ex.services)) / 30;
    // theme parks & zoos: real guest spending is booked live, costs daily (park/leisure.ts)
    { const vg = venueGraph(c); c.lz.day(new Map(vg.list.map((g) => [g.gate.id, g.contents]))); }
    st.incomeM += st.incomeParks; st.expenseM += st.expenseParks;
    c.tr.day();
    st.incomeM += st.transitIncome; st.expenseM += st.transitCost;

    // land prices & real estate market
    let lv = 0, ln = 0; for (const b of c.buildings) if (b && b.kind === 'zone' && b.type === Zone.Res) { lv += f.land[(b.z) * N + b.x]; ln++; }
    const avgLand = ln ? lv / ln : 30;
    c.st.realEstate += ((100 + d[Zone.Res] * 0.35 + (st.happy - 50) * 0.6 + (c.phase === 'boom' ? 15 : c.phase === 'crisis' ? -20 : 0)) - c.st.realEstate) * 0.02;
    st.landPrice = Math.round(avgLand * 3.2 * pi * (st.realEstate / 100));
    st.wage = Math.round(2400 * wi * (1 + ((st.edu[2] + st.edu[3] * 1.8) / Math.max(1, pop)) * 0.5));

    c.day++;
    // --- month change: loans, inflation, wages, economy phase
    if (c.day % 30 === 0) {
      for (const l of c.loans) { if (!c.sandbox) c.money -= l.payment; l.left--; }
      const done = c.loans.filter((l) => l.left <= 0);
      if (done.length) { c.loans = c.loans.filter((l) => l.left > 0); c.notify('Kredit vollständig zurückgezahlt', 'good'); }
      if (c.money < 0 && !c.sandbox) c.notify('Die Stadtkasse ist im Minus! Steuern erhöhen, Ausgaben senken oder Kredit aufnehmen.', 'bad');
      this.monthEconomy();
    }
    if (c.day % 5 === 0) {
      st.history.push({ day: c.day, pop, money: Math.round(c.money), happy: st.happy });
      if (st.history.length > 400) st.history.splice(0, st.history.length - 400);
    }
    // --- milestones
    const m = MILESTONES[c.milestone];
    if (m && pop >= m.pop) {
      c.milestone++;
      if (!c.sandbox) c.money += m.bonus;
      c.notify(`Meilenstein „${m.name}“ erreicht! +${m.bonus.toLocaleString('de-DE')} € · Neu: ${m.unlocks}`, 'good');
    }
    st.buildings = c.buildings.reduce((s, b) => s + (b ? 1 : 0), 0);
  }

  /** inflation, wages and the business cycle (boom / crisis) */
  private monthEconomy() {
    const c = this.c, st = c.st, r = c.rng;
    const eduHigh = (st.edu[2] + st.edu[3]) / Math.max(1, st.pop);
    let infl = 0.02 + (c.phase === 'boom' ? 0.015 : c.phase === 'crisis' ? -0.015 : 0) + (st.unemployment < 0.05 && st.pop > 500 ? 0.005 : 0) + (r.next() - 0.5) * 0.006;
    infl = clamp(infl, -0.01, 0.06);
    c.inflation = infl;
    c.priceIndex *= 1 + infl / 12;
    const wageGrowth = infl + eduHigh * 0.02 - st.unemployment * 0.06 + (c.phase === 'boom' ? 0.01 : c.phase === 'crisis' ? -0.02 : 0);
    c.wageIndex *= 1 + clamp(wageGrowth, -0.03, 0.08) / 12;
    if (c.phaseMonths > 0) {
      c.phaseMonths--;
      if (c.phaseMonths === 0) { c.notify(c.phase === 'crisis' ? 'Die Wirtschaftskrise ist überstanden – die Konjunktur normalisiert sich.' : 'Der Wirtschaftsboom ist vorbei.', 'info'); c.phase = 'normal'; }
    } else if (c.day > 360 && st.pop > 300) {
      const x = r.next();
      if (x < 0.015) { c.phase = 'crisis'; c.phaseMonths = r.int(8, 18); c.notify(`Wirtschaftskrise! Weniger Nachfrage und Steuern für etwa ${c.phaseMonths} Monate. Tipp: Ausgaben senken, Reserven nutzen.`, 'bad'); }
      else if (x < 0.045) { c.phase = 'boom'; c.phaseMonths = r.int(6, 14); c.notify(`Wirtschaftsboom! Mehr Nachfrage und höhere Löhne für etwa ${c.phaseMonths} Monate.`, 'good'); }
    }
  }

  /** statistics without advancing time (after loading) */
  recount() {
    const c = this.c, st = c.st;
    const capBy = new Array(ZONES + 1).fill(0); let pop = 0, pu = 0, wu = 0, pc = 0, wc = 0;
    for (const b of c.buildings) {
      if (!b) continue;
      if (b.kind === 'svc') { const s = SVC[b.svc]; capBy[0] += s.jobs; if (s.effect === 'power') pc += s.amount; if (s.effect === 'water') wc += s.amount; continue; }
      if (b.abandoned) continue;
      capBy[b.type] += b.cap; if (b.type === Zone.Res) { pop += b.occ; pu += b.occ * 0.015; wu += b.occ; } else { pu += b.occ * 0.02; wu += b.occ * 0.6; }
    }
    st.pop = pop; st.workers = Math.round(pop * 0.55); st.jobs = capBy[0] + capBy[2] + capBy[3] + capBy[4] + capBy[5] + capBy[6]; st.capBy = capBy;
    st.powerCap = pc; st.powerUse = Math.min(pu, pc); st.waterCap = wc; st.waterUse = Math.min(wu, wc);
    const hs = c.buildings.filter((b) => b && b.kind === 'zone' && b.type === Zone.Res && b.occ > 0) as Building[];
    st.happy = hs.length ? Math.round(hs.reduce((s, b) => s + b.happy * b.occ, 0) / Math.max(1, pop)) : 50;
    st.buildings = c.buildings.reduce((s, b) => s + (b ? 1 : 0), 0);
  }

  grow(d: number[]) {
    const c = this.c, t = c.t;
    const cand: number[][] = Array.from({ length: ZONES + 1 }, () => []);
    for (let i = 0; i < N * N; i++) {
      const zt = c.zone[i];
      if (!zt || c.bld[i] >= 0 || c.acc[i] > 4 || d[zt] <= 0) continue;
      const x = i % N, z = (i / N) | 0;
      if (t.isWater(x, z) || t.slope(x, z) > 6) continue;
      cand[zt].push(i);
    }
    for (let zt = 1; zt <= ZONES; zt++) {
      if (d[zt] <= 0 || !cand[zt].length) continue;
      let n = Math.ceil(d[zt] / 18) + (zt === Zone.Farm ? 2 : 0);
      const list = cand[zt];
      while (n-- > 0 && list.length) {
        const k = c.rng.int(0, list.length - 1); const i = list[k]; list[k] = list[list.length - 1]; list.pop();
        const x = i % N, z = (i / N) | 0;
        t.levelCell(x, z, t.cellAvg(x, z));
        t.trees[i] = 0; t.treesDirty = true;
        const b = c.addBuilding({ kind: 'zone', type: zt, svc: '', x, z, w: 1, d: 1, rot: c.accDir[i], level: 1, cap: ZONE_CAP[zt][1] });
        if (zt === Zone.Farm) b.variant = this.nearBarn(x, z) ? 0 : 1; // 1 = farm house + barn, 0 = field
      }
    }
  }
  private nearBarn(x: number, z: number): boolean {
    const c = this.c;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (!c.inside(x + dx, z + dz)) continue;
      const b = c.building(x + dx, z + dz);
      if (b && b.kind === 'zone' && b.type === Zone.Farm && b.variant === 1) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ loans
  takeLoan(k: number): boolean {
    const c = this.c;
    if (c.loans.length >= 3 || c.sandbox) return false;
    const def = LOANS[k];
    c.loans.push({ ...def, left: def.months, payment: Math.round(annuity(def)) });
    c.money += def.amount;
    c.notify(`Kredit über ${def.amount.toLocaleString('de-DE')} € aufgenommen`, 'info');
    return true;
  }
  repayLoan(i: number): boolean {
    const c = this.c, l = c.loans[i];
    if (!l) return false;
    const r = l.rate / 12, rest = Math.round(l.payment * (1 - Math.pow(1 + r, -l.left)) / r);
    if (c.money < rest) return false;
    c.money -= rest; c.loans.splice(i, 1);
    c.notify('Kredit vorzeitig getilgt', 'good');
    return true;
  }
  remaining(l: { payment: number; rate: number; left: number }) { const r = l.rate / 12; return Math.round(l.payment * (1 - Math.pow(1 + r, -l.left)) / r); }
}

export { SERVICES };
export type { Building };
