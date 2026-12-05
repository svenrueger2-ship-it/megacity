// Headless test: the AI builder grows a city from an empty career start (and a sandbox start).
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic } from '../src/city/traffic.ts';
import { AiBuilder } from '../src/game/ai.ts';
import { N, CELL } from '../src/config.ts';

function run(mode: 'karriere' | 'sandbox', days: number) {
  const t = new Terrain(); t.generate(777, 'tal');
  const c = new City(t); c.mode = mode;
  if (mode === 'karriere') { c.money = 70000; c.claimStart(N / 2, N / 2); } else { c.money = 0; c.owned.fill(1); }
  const g = { c, sim: new Sim(c), traffic: new Traffic(c), menuMode: false, cam: { target: { x: N / 2 * CELL, z: N / 2 * CELL } }, ev: { tick() {}, toast() {} } };
  c.tr.traffic = g.traffic;
  const ai = new AiBuilder(g as never); c.ai.on = true; c.ai.speed = 2;
  for (let d = 0; d < days; d++) { g.sim.day(); ai.day(); if (d % 7 === 0) g.traffic.update(0.5); }
  let roads = 0; for (let i = 0; i < N * N; i++) if (c.road[i]) roads++;
  const svc: Record<string, number> = {}; for (const b of c.buildings) if (b && b.kind === 'svc') svc[b.svc] = (svc[b.svc] || 0) + 1;
  console.log(mode, 'Tage', days, 'Einw.', c.st.pop, 'Geld', Math.round(c.money), 'Zufr.', c.st.happy, 'Straßen', roads, 'Strom', c.st.powerUse.toFixed(0) + '/' + c.st.powerCap.toFixed(0), 'Wasser', c.st.waterUse.toFixed(0) + '/' + c.st.waterCap.toFixed(0));
  console.log('  Dienste', JSON.stringify(svc), 'Aktionen', c.ai.acts, 'Grundstücke', c.ownedCount());
  console.log('  Linien', c.tr.lines.map((l) => `${l.name}:${l.stops.length}:${c.tr.route(l).ok}`).join(' '), 'Verordnungen', Object.keys(c.policies).filter((k) => c.policies[k]).join(','), 'Gehege', c.lz.enclosures.length, 'Achterbahnen', c.lz.coasters.length);
  console.log('  Log:', c.ai.log.slice(0, 6).map((l) => l.text).join(' | '));
  return c;
}
const a = run('karriere', 1440);
if (a.st.pop < 300) throw new Error('FEHLER: KI-Stadt wächst nicht');
if (a.money < -20000) throw new Error('FEHLER: KI-Stadt macht Verluste (' + Math.round(a.money) + ' €)');
const b = run('sandbox', 300);
if (b.st.pop < 1000) throw new Error('FEHLER: KI-Sandbox wächst nicht');
if (b.tr.lines.length < 2 || !b.tr.lines.every((l) => b.tr.route(l).ok)) throw new Error('FEHLER: KI baut keine funktionierenden Nahverkehrslinien');
if (!b.buildings.some((x) => x && x.svc === 'parkgate')) throw new Error('FEHLER: KI baut keinen Freizeitpark');
if (!['playground', 'minigolf', 'climbing'].some((id) => b.buildings.some((x) => x && x.svc === id))) throw new Error('FEHLER: KI baut keine Freizeitanlagen');
console.log('OK');
