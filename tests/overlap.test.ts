// Headless: build a town, run traffic, count vehicles driving inside each other.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic, carLength } from '../src/city/traffic.ts';
import { N, CELL } from '../src/config.ts';
const t = new Terrain(); t.generate(4242, 'flach');
const c = new City(t); const sim = new Sim(c); const tr = new Traffic(c);
c.money = 900000; c.owned.fill(1); c.plotsVersion++;
let ox = 100, oz = 100;
for (let r = 0; r < 60; r++) { let ok = true; for (let z = 0; z < 30 && ok; z++) for (let x = 0; x < 30; x++) if (t.isWater(ox + x, oz + z) || t.slope(ox + x, oz + z) > 6) { ok = false; break; } if (ok) break; ox = 60 + ((r * 37) % 120); oz = 60 + ((r * 53) % 120); }
for (let k = 0; k <= 30; k += 6) { c.buildRoad(c.roadLine(ox, oz + k, ox + 30, oz + k), 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 30), 1); }
c.applyZone(ox, oz, ox + 14, oz + 30, 1); c.applyZone(ox + 15, oz, ox + 22, oz + 30, 2); c.applyZone(ox + 23, oz, ox + 30, oz + 30, 3);
for (let z = oz - 6, n = 0; z < oz + 36 && n < 4; z += 2) if (c.placeService('wind', ox - 3, z, 0)) n++;
for (let z = oz - 6, n = 0; z < oz + 36 && n < 4; z += 2) if (c.placeService('tower', ox - 6, z, 0)) n++;
for (let z = oz; z < oz + 30; z += 3) if (c.placeService('landfill', ox + 32, z, 0)) break;
for (let d = 0; d < 200; d++) { sim.day(); for (let s = 0; s < 8; s++) { c.tod = (c.tod + 24 / 37.5 / 8) % 24; tr.update(0.5); } }

c.tod = 8; // rush hour
let worst = 0, sum = 0, n = 0, cars = 0, shown = 0;
for (let step = 0; step < 3000; step++) {
  tr.update(0.05);
  if (step % 25) continue;
  const v = tr.cars.filter((x) => x.park === 0 && x.scale > 0.9);
  let o = 0;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
    const a = v[i], b = v[j], dx = b.x - a.x, dz = b.z - a.z, hx = Math.sin(a.yaw), hz = Math.cos(a.yaw);
    const f = Math.abs(dx * hx + dz * hz), lat = Math.abs(dx * hz - dz * hx);
    if (lat < 1.4 && f < (carLength(a) + carLength(b)) / 2 - 0.6) {
      o++;
      if (shown < 4 && step > 500) { shown++; const d = (x: typeof a) => ({ cell: x.path[x.k], next: x.path[x.k + 1], prev: x.path[x.k - 1], k: x.k, n: x.path.length, t: +x.t.toFixed(2), v: +x.speed.toFixed(1), w: +x.wait.toFixed(1), yaw: +x.yaw.toFixed(2) }); console.log('OVERLAP', JSON.stringify(d(a)), JSON.stringify(d(b)), 'f', f.toFixed(1), 'lat', lat.toFixed(1)); }
    }
  }
  worst = Math.max(worst, o); sum += o; n++; cars += v.length;
}
console.log('signals', c.signalMode, 'avg overlaps', (sum / n).toFixed(2), 'worst', worst, 'cars', Math.round(cars / n), 'flow', c.st.trafficFlow);
if (sum / n > 0.2) throw new Error('Autos fahren ineinander'); console.log('OK');
