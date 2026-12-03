// Headless test: generates a map, builds a small town and simulates 2 years (incl. traffic).
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic } from '../src/city/traffic.ts';
import { N } from '../src/config.ts';

const t0 = performance.now();
const t = new Terrain();
t.generate(4242, 'flach');
const c = new City(t); const sim = new Sim(c); const tr = new Traffic(c);
c.money = 200000; c.owned.fill(1); c.plotsVersion++;
// find a dry flat area near the centre
let ox = 100, oz = 100;
for (let r = 0; r < 60; r++) { let ok = true; for (let z = 0; z < 30 && ok; z++) for (let x = 0; x < 30; x++) if (t.isWater(ox + x, oz + z) || t.slope(ox + x, oz + z) > 6) { ok = false; break; } if (ok) break; ox = 60 + ((r * 37) % 120); oz = 60 + ((r * 53) % 120); }
console.log('Bauplatz', ox, oz, 'Generierung', (performance.now() - t0).toFixed(0), 'ms');
for (let k = 0; k <= 30; k += 6) { c.buildRoad(c.roadLine(ox, oz + k, ox + 30, oz + k), 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 30), 1); }
c.applyZone(ox, oz, ox + 14, oz + 30, 1);
c.applyZone(ox + 15, oz, ox + 22, oz + 30, 2);
c.applyZone(ox + 23, oz, ox + 30, oz + 30, 3);
let placed = 0;
for (let z = oz - 6; z < oz + 36 && placed < 4; z += 2) { const b = c.placeService('wind', ox - 3, z, 0); if (b) placed++; }
// water: towers
let w = 0; for (let z = oz - 6; z < oz + 36 && w < 4; z += 2) if (c.placeService('tower', ox - 6, z, 0)) w++;
for (let z = oz; z < oz + 30; z += 3) if (c.placeService('landfill', ox + 32, z, 0)) break;
console.log('Windräder', placed, 'Wassertürme', w, 'Geld', Math.round(c.money));
let lastPop = 0;
for (let d = 0; d < 720; d++) {
  sim.day();
  for (let s = 0; s < 8; s++) { c.tod = (c.tod + 24 / 37.5 / 8) % 24; tr.update(0.5); }
  if (d === 120 && c.st.powerUse > c.st.powerCap * 0.8) for (let z = oz - 6; z < oz + 36; z += 2) c.placeService('wind', ox - 9, z, 0);
  if (d === 120) for (let z = oz - 6; z < oz + 36; z += 3) c.placeService('tower', ox - 12, z, 0);
  if (d === 200) { for (const [id, x, z] of [['police', 1, 1], ['fire', 7, 1], ['school', 1, 7], ['clinic', 7, 7], ['school', 13, 13], ['park', 2, 14], ['plaza', 1, 19], ['park', 9, 14]] as const) console.log(id, c.placeService(id, ox + x, oz + z, 0) ? 'ok' : c.svcPlan(id, ox + x, oz + z, 0).reason); }
  if (d % 90 === 0) {
    const s = c.st;
    console.log(`Tag ${c.day} ${c.dateString()} | Einw ${s.pop} Jobs ${s.jobs} AL ${(s.unemployment * 100).toFixed(0)}% | Zufr ${s.happy} | Nachfrage R${s.demand[1]} C${s.demand[2]} I${s.demand[3]} | Strom ${s.powerUse.toFixed(1)}/${s.powerCap.toFixed(0)} Wasser ${s.waterUse.toFixed(0)}/${s.waterCap.toFixed(0)} | Geld ${Math.round(c.money)} (+${s.incomeM}/-${s.expenseM}) | Autos ${s.cars} Fluss ${s.trafficFlow}% fail ${tr.failed} | Geb ${s.buildings}`);
  }
  lastPop = c.st.pop;
}
const lv = [0, 0, 0, 0]; let ab = 0; for (const b of c.buildings) if (b && b.kind === 'zone') { lv[b.level]++; if (b.abandoned) ab++; }
console.log('Stufen', lv, 'verlassen', ab, 'Notizen:', c.notices.slice(-6).map((n) => n.text));
if (lastPop < 300) throw new Error("FEHLER: Stadt wächst nicht");
console.log('OK in', (performance.now() - t0).toFixed(0), 'ms');

// generated company names
import { businessName } from '../src/city/names.ts';
const named = c.buildings.filter((b) => b && b.kind === 'zone' && b.type !== 1).slice(0, 6).map((b) => businessName(b!, 'Teststadt'));
console.log('Firmen:', named.join(' | '));
if (named.some((n) => !n || n.includes('undefined'))) throw new Error('FEHLER: Firmenname');
