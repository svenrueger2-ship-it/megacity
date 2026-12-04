// Headless test: Stadtleben – passers-by and ambient cars appear around the camera, scenes run to the end
// and the traffic jam of an accident is lifted again.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic } from '../src/city/traffic.ts';
import { AiBuilder } from '../src/game/ai.ts';
import { CityLife } from '../src/city/life.ts';
import { N, CELL } from '../src/config.ts';

const t = new Terrain(); t.generate(777, 'tal');
const c = new City(t); c.mode = 'sandbox'; c.money = 0; c.owned.fill(1);
const g = { c, sim: new Sim(c), traffic: new Traffic(c), menuMode: false, cam: { target: { x: N / 2 * CELL, z: N / 2 * CELL } }, ev: { tick() {}, toast() {} } };
const ai = new AiBuilder(g as never); c.ai.on = true; c.ai.speed = 3;
for (let d = 0; d < 260; d++) { g.sim.day(); ai.day(); }
g.traffic.roadsChanged();
const life = new CityLife(c, g.traffic);
let toasts = 0; life.onNews = () => { toasts++; };
const fx = c.ai.cx * CELL, fz = c.ai.cz * CELL;
c.tod = 12;
const step = (n: number) => { for (let k = 0; k < n; k++) { g.traffic.update(1 / 30); life.update(1 / 30, 1 / 30, fx, fz, 200); } };
const t0 = performance.now();
step(600);
const ms = (performance.now() - t0) / 600;
console.log('Einw.', c.st.pop, 'Passanten', life.peds.length, 'Autos (Umgebung)', life.cars.length, 'Autos gesamt', g.traffic.cars.length, 'ms/Frame', ms.toFixed(2));
if (life.peds.length < 30) throw new Error('FEHLER: kaum Passanten');
if (life.cars.length < 5) throw new Error('FEHLER: kaum Autos');
// scenes
const L = life as unknown as Record<string, () => void> & { lastBig: number };
L.accident(); L.ambulance(); L.fire(); L.busker(); L.garbage();
const types = life.scenes.map((s) => s.type);
console.log('Szenen', types.join(','), 'Meldungen', toasts);
if (!types.includes('accident')) throw new Error('FEHLER: kein Unfall erzeugt');
const acc = life.scenes.find((s) => s.type === 'accident')!;
const cell = acc.cell, before = g.traffic.occ[cell];
step(30 * 200);
console.log('nach 200 s: Szenen', life.scenes.map((s) => s.type + ':' + s.phase).join(',') || 'keine', 'Neuigkeiten', life.news.map((n) => n.text).slice(0, 4).join(' | '));
if (life.scenes.some((s) => s.type === 'accident')) throw new Error('FEHLER: Unfall wird nicht aufgelöst');
if (g.traffic.occ[cell] > before) throw new Error('FEHLER: Unfallstelle bleibt blockiert');
let chats = 0; for (const p of life.peds) if (p.state === 2) chats++;
console.log('plaudern gerade', chats);
life.reset();
console.log('OK');
