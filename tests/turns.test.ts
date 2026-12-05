// Headless test: long vehicles (delivery trucks, fire engines) stay on the paved road in tight turns –
// they swing wide and the rear follows inside the curve instead of sweeping over the kerb.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Traffic, vehicleLength } from '../src/city/traffic.ts';
import { N, CELL, ROADS } from '../src/config.ts';

const WID: Record<number, number> = { 0: 1.8, 7: 2.3, 10: 2.4 };
for (const road of [1, 2]) {
  const t = new Terrain(); t.generate(3, 'flach'); t.h.fill(5);
  const c = new City(t); c.mode = 'sandbox'; c.owned.fill(1);
  const x0 = 100, z0 = 100;
  c.buildRoad(c.roadLine(x0, z0, x0 + 10, z0), road); c.buildRoad(c.roadLine(x0 + 10, z0, x0 + 10, z0 + 10), road);
  c.buildRoad(c.roadLine(x0 + 10, z0 + 10, x0, z0 + 10), road); c.buildRoad(c.roadLine(x0, z0 + 10, x0, z0), road);
  c.buildRoad(c.roadLine(x0 + 5, z0, x0 + 5, z0 + 10), road);
  const tr = new Traffic(c);
  // paved area: the road band of each cell plus the bands towards connected neighbours
  const paved = (x: number, z: number) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); if (!c.inside(cx, cz)) return false;
    const r = c.road[cz * N + cx]; if (!r) return false;
    const hw = ROADS[r].width / 2, lx = x - (cx + 0.5) * CELL, lz = z - (cz + 0.5) * CELL;
    if (Math.abs(lx) <= hw && Math.abs(lz) <= hw) return true;
    const con = (dx: number, dz: number) => c.road[(cz + dz) * N + cx + dx] > 0;
    if (Math.abs(lx) <= hw && ((lz > hw && con(0, 1)) || (lz < -hw && con(0, -1)))) return true;
    if (Math.abs(lz) <= hw && ((lx > hw && con(1, 0)) || (lx < -hw && con(-1, 0)))) return true;
    return false;
  };
  for (const model of [0, 7, 10]) {
    let bad = 0;
    const trips = [[[x0, z0 + 3], [x0 + 3, z0]], [[x0 + 3, z0], [x0, z0 + 3]], [[x0 + 2, z0], [x0 + 5, z0 + 4]], [[x0 + 5, z0 + 4], [x0 + 8, z0]], [[x0 + 5, z0 + 6], [x0 + 2, z0 + 10]], [[x0 + 10, z0 + 3], [x0 + 7, z0 + 10]]];
    for (const [a, b] of trips) {
      const p = tr.findPath(a[1] * N + a[0], b[1] * N + b[0]); if (!p) throw new Error('FEHLER: kein Weg im Testnetz');
      const car = { path: p, k: 0, t: 0, lane: 0, model, kind: 1 } as never as { path: Int32Array; k: number; t: number; x: number; z: number; yaw: number };
      for (car.k = 1; car.k < p.length - 1; car.k++) for (car.t = 0; car.t < 1; car.t += 0.05) {
        (tr as unknown as { place(c: unknown): void }).place(car);
        const L = vehicleLength(model) / 2, W = WID[model] / 2, s = Math.sin(car.yaw), co = Math.cos(car.yaw);
        for (const [u, v] of [[L, W], [L, -W], [-L, W], [-L, -W], [0, W], [0, -W]]) if (!paved(car.x + s * u + co * v, car.z + co * u - s * v)) bad++;
      }
    }
    console.log(ROADS[road].name, 'Modell', model, 'Ecken neben der Fahrbahn:', bad);
    if (bad) throw new Error(`FEHLER: Fahrzeugmodell ${model} fährt auf ${ROADS[road].name} über den Bordstein`);
  }
}
console.log('OK');
