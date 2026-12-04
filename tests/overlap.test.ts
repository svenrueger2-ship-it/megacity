// Headless: build a town, run traffic, count vehicles driving inside each other.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic, carLength, carWidth } from '../src/city/traffic.ts';
import { N, CELL } from '../src/config.ts';
const t = new Terrain(); t.generate(4242, 'flach');
const c = new City(t); const sim = new Sim(c); const tr = new Traffic(c);
c.money = 900000; c.owned.fill(1); c.plotsVersion++;
let ox = 100, oz = 100;
for (let r = 0; r < 60; r++) { let ok = true; for (let z = 0; z < 30 && ok; z++) for (let x = 0; x < 30; x++) if (t.isWater(ox + x, oz + z) || t.slope(ox + x, oz + z) > 6) { ok = false; break; } if (ok) break; ox = 60 + ((r * 37) % 120); oz = 60 + ((r * 53) % 120); }
for (let k = 0; k <= 30; k += 3) { c.buildRoad(c.roadLine(ox, oz + k, ox + 30, oz + k), 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 30), 1); }
c.applyZone(ox, oz, ox + 14, oz + 30, 1); c.applyZone(ox + 15, oz, ox + 22, oz + 30, 2); c.applyZone(ox + 23, oz, ox + 30, oz + 30, 3);
for (let z = oz - 6, n = 0; z < oz + 36 && n < 4; z += 2) if (c.placeService('wind', ox - 3, z, 0)) n++;
for (let z = oz - 6, n = 0; z < oz + 36 && n < 4; z += 2) if (c.placeService('tower', ox - 6, z, 0)) n++;
for (let z = oz; z < oz + 30; z += 3) if (c.placeService('landfill', ox + 32, z, 0)) break;
for (let d = 0; d < 420; d++) { sim.day(); for (let s = 0; s < 8; s++) { c.tod = (c.tod + 24 / 37.5 / 8) % 24; tr.update(0.5); } }

c.tod = 8; // rush hour
const realPop = c.st.pop; let arrived = 0; const prevArr = tr.onArrive; tr.onArrive = (x) => { if (x.park > 0) arrived++; prevArr?.(x); };

function obbHit(a: any, b: any) {
  // separating axis test for two rectangles {x,z,yaw,l,w}, shrunk a little (touching is fine)
  const ax = [[Math.sin(a.yaw), Math.cos(a.yaw)], [Math.cos(a.yaw), -Math.sin(a.yaw)], [Math.sin(b.yaw), Math.cos(b.yaw)], [Math.cos(b.yaw), -Math.sin(b.yaw)]];
  const ext = (r: any, n: number[]) => { const f = [Math.sin(r.yaw), Math.cos(r.yaw)], s = [Math.cos(r.yaw), -Math.sin(r.yaw)]; return Math.abs(f[0] * n[0] + f[1] * n[1]) * (r.l / 2 - 0.4) + Math.abs(s[0] * n[0] + s[1] * n[1]) * (r.w / 2 - 0.25); };
  for (const n of ax) { const d = Math.abs((b.x - a.x) * n[0] + (b.z - a.z) * n[1]); if (d > ext(a, n) + ext(b, n)) return false; }
  return true;
}
const prevOv = new Set<string>(); const seen = new Set<any>(); let firsts = 0;
let worst = 0, sum = 0, n = 0, cars = 0, shown = 0;
for (let step = 0; step < 3000; step++) {
  const before = new Map(tr.cars.map((x) => [x, { hold: x.hold, k: x.k, t: x.t, x: x.x, z: x.z, park: x.park }]));
  c.st.pop = 40000; tr.update(0.05);
  { const v = tr.cars.filter((x) => x.park === 0 && x.scale > 0.9);
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      const a = v[i], b = v[j], key = [a, b].map((q) => (q as any).__id ||= Math.random()).sort().join();
      const hit = obbHit({ x: a.x, z: a.z, yaw: a.yaw, l: carLength(a), w: carWidth(a) }, { x: b.x, z: b.z, yaw: b.yaw, l: carLength(b), w: carWidth(b) });
      if (hit && !prevOv.has(key) && firsts < 6) { firsts++; console.log('NEW', step, JSON.stringify([a, b].map((q) => ({ was: before.get(q) ?? 'new', now: { k: q.k, t: +q.t.toFixed(3), x: +q.x.toFixed(1), z: +q.z.toFixed(1), v: +q.speed.toFixed(1), w: +q.wait.toFixed(1), yaw: +q.yaw.toFixed(2), m: q.model, cell: q.path[q.k], n: q.path.length } })))); }
      if (hit) prevOv.add(key); else prevOv.delete(key);
    } }
  if (step % 25) continue;
  const v = tr.cars.filter((x) => x.park === 0 && x.scale > 0.9);
  let o = 0;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
    const a = v[i], b = v[j];
    if (obbHit({ x: a.x, z: a.z, yaw: a.yaw, l: carLength(a), w: carWidth(a) }, { x: b.x, z: b.z, yaw: b.yaw, l: carLength(b), w: carWidth(b) })) {
      o++;
      if (shown < 4 && step > 500) { shown++; const d = (x: typeof a) => ({ m: x.model, kind: x.kind, prio: x.prio, gap: +(tr as any).gapAhead(x.x, x.z, x.yaw, carLength(x), x, 34, 0, carWidth(x)).toFixed(1), x: +x.x.toFixed(1), z: +x.z.toFixed(1), cell: x.path[x.k], next: x.path[x.k + 1], prev: x.path[x.k - 1], k: x.k, n: x.path.length, t: +x.t.toFixed(2), v: +x.speed.toFixed(1), w: +x.wait.toFixed(1), yaw: +x.yaw.toFixed(2) }); console.log('OVERLAP', JSON.stringify(d(a)), JSON.stringify(d(b))); }
    }
  }
  worst = Math.max(worst, o); sum += o; n++; cars += v.length;
}
console.log('arrived', arrived, 'signals', c.signalMode, 'avg overlaps', (sum / n).toFixed(2), 'worst', worst, 'cars', Math.round(cars / n), 'flow', c.st.trafficFlow);
if (sum / n > 0.2) throw new Error('Autos fahren ineinander'); console.log('OK');
