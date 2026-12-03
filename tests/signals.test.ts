// Headless test: traffic lights (off / fixed / KI) on a grid town – cars must keep arriving, KI waits less than fixed.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic } from '../src/city/traffic.ts';
import { Citizens } from '../src/city/citizens.ts';

function run(mode: number) {
  const t = new Terrain(); t.generate(4242, 'flach');
  const c = new City(t); c.mode = 'sandbox'; c.owned.fill(1); c.signalMode = mode;
  const sim = new Sim(c), tr = new Traffic(c), ci = new Citizens(c, tr);
  const ox = 100, oz = 100;
  for (let k = 0; k <= 35; k += 7) { c.buildRoad(c.roadLine(ox, oz + k, ox + 35, oz + k), k === 14 ? 2 : 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 35), k === 21 ? 2 : 1); }
  c.applyZone(ox, oz, ox + 35, oz + 17, 1); c.applyZone(ox, oz + 18, ox + 20, oz + 35, 2); c.applyZone(ox + 21, oz + 18, ox + 35, oz + 35, 3);
  for (let z = oz; z < oz + 36; z += 2) { c.placeService('wind', ox - 3, z, 0); c.placeService('wind', ox - 5, z, 0); c.placeService('tower', ox - 7, z, 0); c.placeService('tower', ox - 9, z, 0); }
  for (let d = 0; d < 200; d++) sim.day();
  let arrived = 0; const prev = tr.onArrive; tr.onArrive = (car) => { arrived++; prev?.(car); };
  c.tod = 7;
  for (let s = 0; s < 3000; s++) { const dt = 0.1; c.tod = 7 + s * dt * 24 / 600; tr.update(dt); ci.update(dt, c.tod); }
  console.log(['Aus', 'Fest', 'KI'][mode], 'Ampeln', tr.signals.list.length, 'Einw.', c.st.pop, 'Autos', tr.cars.length, 'angekommen', arrived, 'Fluss', c.st.trafficFlow, 'Ø Rot', tr.signals.avgWait.toFixed(2));
  return { arrived, wait: tr.signals.avgWait, n: tr.signals.list.length };
}
const off = run(0), fix = run(1), ki = run(2);
if (fix.n < 10) throw new Error('FEHLER: zu wenige Ampeln');
if (ki.arrived < off.arrived * 0.6 || fix.arrived < off.arrived * 0.5) throw new Error('FEHLER: Ampeln blockieren den Verkehr');
if (!(ki.wait < fix.wait)) throw new Error('FEHLER: KI-Ampeln nicht besser als feste Schaltung');
console.log('OK');
