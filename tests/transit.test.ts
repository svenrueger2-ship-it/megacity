// Headless test: public transport (bus line, train to the map edge), weather, tourism connections.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { Traffic } from '../src/city/traffic.ts';
import { Citizens } from '../src/city/citizens.ts';
import { N, DAY_SECONDS } from '../src/config.ts';

const t = new Terrain(); t.generate(4242, 'flach');
const c = new City(t); c.mode = 'sandbox'; c.owned.fill(1); c.peakPop = 99999;
const sim = new Sim(c); const tr = new Traffic(c); const ci = new Citizens(c, tr); c.tr.traffic = tr;
let ox = 100, oz = 100;
for (let r = 0; r < 60; r++) { let ok = true; for (let z = 0; z < 30 && ok; z++) for (let x = 0; x < 30; x++) if (t.isWater(ox + x, oz + z) || t.slope(ox + x, oz + z) > 6) { ok = false; break; } if (ok) break; ox = 60 + ((r * 37) % 120); oz = 60 + ((r * 53) % 120); }
for (let k = 0; k <= 30; k += 6) { c.buildRoad(c.roadLine(ox, oz + k, ox + 30, oz + k), 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 30), 1); }
c.applyZone(ox, oz, ox + 12, oz + 30, 1); c.applyZone(ox + 18, oz, ox + 30, oz + 30, 2);
for (let z = oz - 6; z < oz + 36; z += 2) { c.placeService('wind', ox - 3, z, 0); c.placeService('tower', ox - 6, z, 0); }
for (let d = 0; d < 200; d++) sim.day();
console.log('Einwohner', c.st.pop);
// bus line: stops on the left (homes) and right (shops), depot
const stops: number[] = [];
for (const [x, z] of [[ox + 3, oz + 7], [ox + 3, oz + 19], [ox + 27, oz + 19], [ox + 27, oz + 7]]) { const b = c.placeService('busstop', x, z, 0); console.log('Haltestelle', b ? 'ok' : c.svcPlan('busstop', x, z, 0).reason); if (b) stops.push(b.id); }
const dep = c.placeService('busdepot', ox + 14, oz + 1, 0); console.log('Depot', dep ? 'ok' : c.svcPlan('busdepot', ox + 14, oz + 1, 0).reason);
const line = c.tr.createLine('bus', stops); line.veh = 4;
console.log('Linie', c.tr.lineState(line) || 'fährt', 'Länge', Math.round(c.tr.route(line).total), 'm');
// rail from a station to the map edge
const rz = oz + 33;
c.buildRoad(c.roadLine(ox + 4, rz, ox + 4, oz + 30), 1);
const railOk = c.buildRoad(c.roadLine(ox - 30, rz, N - 1, rz), 8);
console.log('Gleis', railOk, c.roadPlan(c.roadLine(ox - 30, rz, N - 1, rz), 8).reason);
const st = c.placeService('trainstation', ox + 8, rz - 2, 0); console.log('Bahnhof', st ? 'ok' : c.svcPlan('trainstation', ox + 8, rz - 2, 0).reason);
const L = c.tr.links(); console.log('Anschlüsse: Straße', L.road, 'Bahn', !!L.rail, 'See', !!L.sea, 'Flug', !!L.air, 'Faktor', c.tr.connectionFactor().toFixed(2));
// run with live simulation
let maxVeh = 0, blocked = 0;
for (let d = 0; d < 40; d++) {
  sim.day();
  for (let k = 0; k < 16; k++) { c.tod = (c.tod + 24 / 60 / 16) % 24; const dt = DAY_SECONDS / 16; tr.speedFactor = c.wx.trafficSpeed(); c.tr.update(dt); tr.update(dt); ci.update(dt, c.tod); }
  maxVeh = Math.max(maxVeh, c.tr.vehicles.length); blocked = Math.max(blocked, tr.block.reduce((s, x) => s + x, 0));
}
console.log('Fahrzeuge', maxVeh, 'Fahrgäste 30T', c.st.transitRiders, 'Einnahmen', c.st.transitIncome, 'Kosten', c.st.transitCost, 'Anteil ÖPNV', c.st.transitShare, '%', 'Besucherzüge', c.tr.visitors.length);
console.log('Wetter', c.wx.cur, 'Prognose', c.wx.forecast.map((f) => f.type).join(','), 'Touristen', c.st.tourists, c.st.touristsBy);
if (!maxVeh) throw new Error('FEHLER: keine Busse');
if (c.st.transitRiders <= 0) throw new Error('FEHLER: keine Fahrgäste');
console.log('OK');
