// City simulation: one tick per calendar day. Supply (power/water), demand (RCI), growth, levels,
// happiness with transparent reasons, land value, pollution, coverage, economy, loans, milestones.

import { N, Zone, ROADS, CELL } from '../config';
import { City, Building } from './city';
import { SVC, SERVICES, ZONE_CAP, ZONE_POLLUTION, MILESTONES, PROP, annuity, LOANS } from './defs';
import { clamp } from '../core/rng';

export class Fields {
  police = new Float32Array(N * N); fire = new Float32Array(N * N); health = new Float32Array(N * N); school = new Float32Array(N * N);
  park = new Float32Array(N * N); pollution = new Float32Array(N * N); land = new Float32Array(N * N);
  version = -1; day = -99;
}

const FIELD_OF: Record<string, keyof Fields> = { police: 'police', fire: 'fire', health: 'health', school: 'school', park: 'park' };

export class Sim {
  f = new Fields();
  constructor(public c: City) {}

  /** coverage/pollution/land value fields – rebuilt when buildings changed (at most every 2 days) */
  updateFields(force = false) {
    const c = this.c, f = this.f;
    if (!force && f.version === c.buildVersion + c.propsVersion * 1e6 && c.day - f.day < 10) return;
    if (!force && c.day - f.day < 2 && f.version >= 0) return;
    f.version = c.buildVersion + c.propsVersion * 1e6; f.day = c.day;
    for (const k of ['police', 'fire', 'health', 'school', 'park', 'pollution'] as const) f[k].fill(0);
    const budget = clamp(c.serviceBudget / 100, 0.5, 1.5);
    const stamp = (arr: Float32Array, cx: number, cz: number, r: number, amt: number) => {
      const R = Math.ceil(r);
      for (let z = Math.max(0, Math.floor(cz - R)); z <= Math.min(N - 1, Math.ceil(cz + R)); z++)
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(N - 1, Math.ceil(cx + R)); x++) {
          const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz); if (d > r) continue;
          arr[z * N + x] += amt * (1 - (d / r) * 0.6);
        }
    };
    for (const b of c.buildings) {
      if (!b) continue;
      const cx = b.x + b.w / 2, cz = b.z + b.d / 2;
      if (b.kind === 'svc') {
        const s = SVC[b.svc];
        const key = FIELD_OF[s.effect];
        if (key) stamp(f[key] as Float32Array, cx, cz, s.radius * (s.effect === 'park' ? 1 : Math.sqrt(budget)), s.amount);
        if (s.pollution) stamp(f.pollution, cx, cz, 9, s.pollution);
      } else if (!b.abandoned) {
        const p = ZONE_POLLUTION[b.type];
        if (p) stamp(f.pollution, cx, cz, 4 + b.level, p * (0.6 + b.level * 0.4));
      }
    }
    for (const p of c.props) stamp(f.park, p.x / CELL, p.z / CELL, 3, PROP[p.type].value * 0.5);
    // land value
    const t = c.t;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x;
      let v = 18 + Math.min(25, f.park[i] * 9) + Math.min(1, f.police[i]) * 7 + Math.min(1, f.fire[i]) * 5 + Math.min(1, f.health[i]) * 7 + Math.min(1, f.school[i]) * 7;
      if (t.nearWater(x, z, 3)) v += 12;
      v -= f.pollution[i] * 5;
      if (c.road[i] === 3) v -= 8;
      f.land[i] = clamp(v, 0, 100);
    }
  }

  // ------------------------------------------------------------------ daily tick
  day() {
    const c = this.c, st = c.st;
    this.updateFields();
    const season = c.season;

    // --- supply capacities
    let powerCap = 0, waterCap = 0, svcUpkeep = 0, svcJobs = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'svc') continue;
      const s = SVC[b.svc];
      svcUpkeep += s.upkeep * c.serviceBudget / 100; svcJobs += s.jobs;
      const eff = clamp(c.serviceBudget / 100, 0.5, 1.2);
      if (s.effect === 'power') {
        let amt = s.amount;
        if (s.id === 'wind' && c.t.cellAvg(b.x, b.z) > 25) amt *= 1.3;
        if (s.id === 'solar' && season === 0) amt *= 0.5;
        powerCap += amt * eff;
      }
      if (s.effect === 'water') waterCap += s.amount * eff;
    }
    // --- population and jobs
    const capBy = [0, 0, 0, 0, 0, 0], occBy = [0, 0, 0, 0, 0, 0];
    let pop = 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone' || b.abandoned) continue;
      capBy[b.type] += b.cap; occBy[b.type] += b.occ;
      if (b.type === Zone.Res) pop += b.occ;
    }
    const workers = Math.round(pop * 0.55);
    const jobCap = capBy[2] + capBy[3] + capBy[4] + capBy[5] + svcJobs;
    const employed = Math.min(workers, jobCap);
    const fill = jobCap > 0 ? employed / jobCap : 0;
    st.pop = pop; st.workers = workers; st.jobs = jobCap; st.unemployment = workers > 0 ? Math.max(0, workers - jobCap) / workers : 0;
    st.capBy = capBy; st.jobsBy = capBy.map((v) => Math.round(v * fill));
    if (pop > c.peakPop) c.peakPop = pop;

    // --- power / water assignment (oldest buildings first)
    const wFactor = season === 2 ? 1.25 : 1, pFactor = season === 0 ? 1.3 : 1;
    let pu = 0, wu = 0;
    for (const b of c.buildings) {
      if (!b) continue;
      const people = b.kind === 'svc' ? SVC[b.svc].jobs * 0.5 : b.abandoned ? 0 : b.occ;
      const needP = (b.kind === 'zone' && b.type === Zone.Res ? people * 0.015 : people * 0.02 + (b.type === Zone.Ind ? 0.15 : 0)) * pFactor;
      const needW = (b.kind === 'zone' && b.type === Zone.Res ? people * 1.0 : people * 0.6) * wFactor;
      if (b.kind === 'svc' && (SVC[b.svc].effect === 'power' || SVC[b.svc].effect === 'water')) { b.powered = b.watered = true; continue; }
      b.powered = pu + needP <= powerCap + 1e-6; if (b.powered) pu += needP;
      b.watered = wu + needW <= waterCap + 1e-6; if (b.watered) wu += needW;
    }
    st.powerCap = powerCap; st.powerUse = pu; st.waterCap = waterCap; st.waterUse = wu;
    let powerShort = 0, waterShort = 0;

    // --- demand (with tax influence)
    const boot = pop < 40;
    const T = c.taxes;
    const taxPen = (z: number) => (T[z] - 9) * 6;
    const eduShare = pop > 0 ? this.residentsCoveredBy('school') / pop : 0;
    const d = st.demand;
    d[Zone.Res] = boot ? 80 : 25 + (jobCap - workers) / Math.max(30, workers) * 150;
    d[Zone.Com] = boot ? 25 : (pop * 0.16 - capBy[Zone.Com]) / Math.max(10, pop * 0.16) * 100;
    d[Zone.Ind] = boot ? 60 : (workers * 0.42 - capBy[Zone.Ind]) / Math.max(10, workers * 0.42) * 100;
    d[Zone.Office] = pop < 600 && !c.sandbox ? 0 : (workers * 0.26 * (0.3 + eduShare) - capBy[Zone.Office]) / Math.max(10, workers * 0.26) * 100;
    d[Zone.Farm] = boot ? 40 : (workers * 0.08 - capBy[Zone.Farm]) / Math.max(5, workers * 0.08) * 100;
    for (let z = 1; z <= 5; z++) d[z] = Math.round(clamp(d[z] - taxPen(z), -100, 100));

    // --- happiness, levels, abandonment
    const f = this.f;
    let hapSum = 0, hapW = 0;
    const flowPen = st.trafficFlow < 60 ? (60 - st.trafficFlow) / 3 : 0;
    for (const b of c.buildings) {
      if (!b || b.kind !== 'zone') continue;
      const i = (b.z + (b.d >> 1)) * N + b.x + (b.w >> 1);
      const why: [string, number][] = [['Grundzufriedenheit', 45]];
      const add = (label: string, v: number) => { v = Math.round(v); if (v) why.push([label, v]); };
      add('Polizei', Math.min(1, f.police[i]) * 7);
      add('Feuerwehr', Math.min(1, f.fire[i]) * 7);
      add('Gesundheit', Math.min(1, f.health[i]) * 8);
      if (b.type === Zone.Res) add('Schule', Math.min(1, f.school[i]) * 8);
      add('Parks & Deko', Math.min(12, f.park[i] * 5));
      add('Grundstückswert', (f.land[i] - 30) * 0.2);
      if (!b.powered) { add('Kein Strom', -25); powerShort++; }
      if (!b.watered) { add('Kein Wasser', -25); waterShort++; }
      if (b.type !== Zone.Ind && b.type !== Zone.Farm) add('Verschmutzung', -Math.min(30, f.pollution[i] * 4));
      if (T[b.type] > 9) add(`Steuern ${T[b.type]} %`, -(T[b.type] - 9) * 3);
      if (T[b.type] < 9) add(`Steuern ${T[b.type]} %`, (9 - T[b.type]) * 2);
      if (b.type === Zone.Res) add('Arbeitslosigkeit', -st.unemployment * 35);
      else if (fill < 0.7 && !boot) add('Fehlende Arbeitskräfte', -(0.7 - fill) * 40);
      if (b.type === Zone.Com || b.type === Zone.Ind) add('Verkehr/Lieferungen', -flowPen);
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
      if (b.type !== Zone.Farm && b.level < 3 && b.powered && b.watered) {
        const needH = [0, 55, 68][b.level], needL = [0, 30, 52][b.level];
        const needSchool = b.type === Zone.Res && b.level === 2 && f.school[i] < 0.4;
        const needFire = b.level === 2 && f.fire[i] < 0.4;
        if (b.happy >= needH && f.land[i] >= needL && !needSchool && !needFire && b.occ >= b.cap * 0.8 && c.rng.chance(0.03)) {
          b.level++; b.cap = ZONE_CAP[b.type][b.level]; b.variant = c.rng.int(0, 7); c.buildVersion++;
        }
      }
      // move in / out
      const dem = d[b.type];
      if (b.occ < b.cap && (dem > -20 || b.type !== Zone.Res)) b.occ = Math.min(b.cap, b.occ + Math.max(1, Math.round(b.cap * 0.12)));
      else if (dem < -60 && b.occ > 0 && c.rng.chance(0.1)) b.occ--;
      if (b.type === Zone.Res) { hapSum += b.happy * b.occ; hapW += b.occ; }
      else { hapSum += b.happy * b.cap * 0.3; hapW += b.cap * 0.3; }
    }
    st.happy = hapW > 0 ? Math.round(hapSum / hapW) : 50;
    if (c.day % 15 === 0) {
      if (powerShort > 0) c.notify(`${powerShort} Gebäude ohne Strom – baue Windräder oder Kraftwerke`, 'warn');
      if (waterShort > 0) c.notify(`${waterShort} Gebäude ohne Wasser – baue Pumpen am Ufer oder Wassertürme`, 'warn');
    }

    // --- growth
    this.grow(d);

    // --- economy (monthly figures, booked daily)
    const farmSeason = [0.25, 0.7, 1.0, 1.45][season];
    const inc = st.incomeBy;
    inc.res = occBy[Zone.Res] * T[1] * 1.3;
    inc.com = capBy[Zone.Com] * fill * T[2] * 1.7;
    inc.ind = capBy[Zone.Ind] * fill * T[3] * 1.45;
    inc.office = capBy[Zone.Office] * fill * T[4] * 2.1;
    inc.farm = capBy[Zone.Farm] * fill * T[5] * 2.6 * farmSeason;
    let roadUp = 0;
    for (let k = 0; k < N * N; k++) if (c.road[k]) roadUp += ROADS[c.road[k]].upkeep;
    const ex = st.expenseBy;
    ex.roads = roadUp; ex.services = svcUpkeep; ex.loans = c.loans.reduce((s, l) => s + l.payment, 0);
    st.incomeM = Math.round(inc.res + inc.com + inc.ind + inc.office + inc.farm);
    st.expenseM = Math.round(ex.roads + ex.services + ex.loans);
    if (!c.sandbox) c.money += (st.incomeM - (ex.roads + ex.services)) / 30;

    c.day++;
    // --- month change: loans, history
    if (c.day % 30 === 0) {
      for (const l of c.loans) { if (!c.sandbox) c.money -= l.payment; l.left--; }
      const done = c.loans.filter((l) => l.left <= 0);
      if (done.length) { c.loans = c.loans.filter((l) => l.left > 0); c.notify('Kredit vollständig zurückgezahlt', 'good'); }
      if (c.money < 0 && !c.sandbox) c.notify('Die Stadtkasse ist im Minus! Steuern erhöhen, Ausgaben senken oder Kredit aufnehmen.', 'bad');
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

  /** statistics without advancing time (after loading) */
  recount() {
    const c = this.c, st = c.st;
    const capBy = [0, 0, 0, 0, 0, 0]; let pop = 0, pu = 0, wu = 0, pc = 0, wc = 0;
    for (const b of c.buildings) {
      if (!b) continue;
      if (b.kind === 'svc') { const s = SVC[b.svc]; capBy[0] += s.jobs; if (s.effect === 'power') pc += s.amount; if (s.effect === 'water') wc += s.amount; continue; }
      if (b.abandoned) continue;
      capBy[b.type] += b.cap; if (b.type === Zone.Res) { pop += b.occ; pu += b.occ * 0.015; wu += b.occ; } else { pu += b.occ * 0.02; wu += b.occ * 0.6; }
    }
    st.pop = pop; st.workers = Math.round(pop * 0.55); st.jobs = capBy[0] + capBy[2] + capBy[3] + capBy[4] + capBy[5]; st.capBy = capBy;
    st.powerCap = pc; st.powerUse = Math.min(pu, pc); st.waterCap = wc; st.waterUse = Math.min(wu, wc);
    const hs = c.buildings.filter((b) => b && b.kind === 'zone' && b.type === Zone.Res && b.occ > 0) as Building[];
    st.happy = hs.length ? Math.round(hs.reduce((s, b) => s + b.happy * b.occ, 0) / Math.max(1, pop)) : 50;
    st.buildings = c.buildings.reduce((s, b) => s + (b ? 1 : 0), 0);
  }

  residentsCoveredBy(k: 'school'): number {
    let n = 0;
    for (const b of this.c.buildings) if (b && b.kind === 'zone' && b.type === Zone.Res && this.f[k][(b.z) * N + b.x] >= 0.4) n += b.occ;
    return n;
  }

  private grow(d: number[]) {
    const c = this.c, t = c.t;
    const cand: number[][] = [[], [], [], [], [], []];
    for (let i = 0; i < N * N; i++) {
      const zt = c.zone[i];
      if (!zt || c.bld[i] >= 0 || c.acc[i] > 4 || d[zt] <= 0) continue;
      const x = i % N, z = (i / N) | 0;
      if (t.isWater(x, z) || t.slope(x, z) > 6) continue;
      cand[zt].push(i);
    }
    for (let zt = 1; zt <= 5; zt++) {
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
