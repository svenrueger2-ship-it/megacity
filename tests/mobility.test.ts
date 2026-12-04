// Headless test: cars with an empty tank drive to a gas station, tank at a pump and continue their trip;
// commuters park in a parking garage near their destination and pick the car up there again.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic } from '../src/city/traffic.ts';
import { Citizens } from '../src/city/citizens.ts';
import { AiBuilder } from '../src/game/ai.ts';
import { N, CELL, Zone } from '../src/config.ts';

const t = new Terrain(); t.generate(4242, 'flach');
const c = new City(t); c.mode = 'sandbox'; c.money = 0; c.owned.fill(1);
const g = { c, sim: new Sim(c), traffic: new Traffic(c), menuMode: false, cam: { target: { x: N / 2 * CELL, z: N / 2 * CELL } }, ev: { tick() {}, toast() {} } };
const ai = new AiBuilder(g as never); c.ai.on = true; c.ai.speed = 3;
for (let d = 0; d < 420; d++) { g.sim.day(); ai.day(); }
c.ai.on = false;
g.traffic.roadsChanged();
const count = (id: string) => c.buildings.filter((b) => b && b.svc === id).length;
console.log('Einw.', c.st.pop, 'Tankstellen (KI)', count('fuel'), 'Parkhäuser (KI)', count('parking'));
if (count('fuel') < 1) throw new Error('FEHLER: KI baut keine Tankstelle');
// a parking garage right next to the busiest shops / offices
if (!count('parking')) {
  const work = c.buildings.filter((b): b is NonNullable<typeof b> => !!b && b.kind === 'zone' && (b.type === Zone.Com || b.type === Zone.Office) && b.occ > 0);
  let ok = false;
  for (const w of work) { for (let dz = -6; dz <= 6 && !ok; dz++) for (let dx = -6; dx <= 6 && !ok; dx++) { const x = w.x + dx, z = w.z + dz; if (c.svcPlan('parking', x, z, 0).ok && c.placeService('parking', x, z, 0)) ok = true; } if (ok) break; }
  if (!ok) throw new Error('FEHLER: kein Platz für ein Parkhaus');
}
g.sim.updateFields(true);
// the drive-in side faces the street
for (const b of c.buildings) if (b && (b.svc === 'fuel' || b.svc === 'parking')) { const r = b.rot; const [cx, cz] = r === 0 ? [b.x, b.z + b.d] : r === 1 ? [b.x + b.w, b.z] : r === 2 ? [b.x, b.z - 1] : [b.x - 1, b.z]; const hor = r % 2 === 0; let road = false; for (let i = 0; i < 2; i++) if (c.isCarRoad(hor ? cx + i : cx, hor ? cz : cz + i)) road = true; if (!road) throw new Error(`FEHLER: ${b.svc} zeigt nicht zur Straße (rot ${r})`); }
const cit = new Citizens(c, g.traffic);
c.tod = 6;
const step = () => { c.tod = (c.tod + 0.02) % 24; g.traffic.update(1 / 30); cit.update(1 / 30, c.tod); };
for (let k = 0; k < 200; k++) step();
for (const ci of cit.list.values()) ci.fuel = 0.1; // everybody nearly empty
let atPump = 0, parkedMax = 0, leftPump = 0;
const t0 = performance.now();
for (let k = 0; k < 30 * 150; k++) {
  step();
  let n = 0; for (const car of g.traffic.cars) if (car.fuel && !car.fuel.done && car.into !== undefined && car.into >= 1) n++;
  atPump = Math.max(atPump, n);
  for (const car of g.traffic.cars) if (car.fuel?.done && car.hold === false && car.k > 1) leftPump++;
  const p = c.buildings.filter((b) => b && b.svc === 'parking').reduce((s, b) => s + (b!.uses || 0), 0); parkedMax = Math.max(parkedMax, p);
}
const ms = (performance.now() - t0) / 4500;
const tanked = c.buildings.filter((b) => b && b.svc === 'fuel').reduce((s, b) => s + (b!.uses || 0), 0);
const full = [...cit.list.values()].filter((ci) => (ci.fuel ?? 0) > 0.9).length;
console.log('Tankvorgänge', tanked, 'gleichzeitig an Säulen', atPump, 'nach dem Tanken weitergefahren (Frames)', leftPump, 'vollgetankt', full, 'Parkhaus max belegt', parkedMax, 'Autos', g.traffic.cars.length, 'ms/Frame', ms.toFixed(2));
if (tanked < 3) throw new Error('FEHLER: kaum Tankvorgänge');
if (atPump < 1) throw new Error('FEHLER: kein Auto stand an der Zapfsäule');
if (leftPump < 1) throw new Error('FEHLER: Autos fahren nach dem Tanken nicht weiter');
if (parkedMax < 1) throw new Error('FEHLER: niemand parkt im Parkhaus');
// pumps are released again
for (const [id, sl] of g.traffic.pumps) for (const car of sl) if (car && (!car.alive || car.fuel?.b !== id)) throw new Error('FEHLER: Zapfsäule bleibt belegt');
console.log('OK');
