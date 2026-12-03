// Headless park/zoo test: venue graph, guests, rides, coaster trains, animals, money.
import { Terrain } from '../src/world/terrain.ts';
import { City } from '../src/city/city.ts';
import { Sim } from '../src/city/sim.ts';
import { ParkLive } from '../src/park/live.ts';
import { venueGraph } from '../src/park/venues.ts';
import { DAY_SECONDS } from '../src/config.ts';

const t = new Terrain(); t.generate(4242, 'flach');
const c = new City(t); c.mode = 'sandbox'; c.owned.fill(1); c.peakPop = 99999;
const sim = new Sim(c); const live = new ParkLive(c);
let ox = 100, oz = 100;
for (let r = 0; r < 80; r++) { let ok = true; for (let z = -2; z < 26 && ok; z++) for (let x = -2; x < 26; x++) if (t.isWater(ox + x, oz + z) || t.slope(ox + x, oz + z) > 4) { ok = false; break; } if (ok) break; ox = 50 + ((r * 37) % 150); oz = 50 + ((r * 53) % 150); }
c.st.pop = 20000; c.st.tourists = 3000;
const R = (a: [number, number][], ty: number) => { if (!c.buildRoad(a, ty)) console.log('Straße fehlgeschlagen', ty, a[0], c.roadPlan(a, ty).reason); };
R(c.roadLine(ox, oz, ox + 22, oz), 1);
const gate = c.placeService('parkgate', ox + 6, oz + 1, 0, 1);
console.log('Eingang', !!gate, gate ? '' : c.svcPlan('parkgate', ox + 6, oz + 1, 0).reason);
R(c.roadLine(ox + 6, oz + 3, ox + 6, oz + 11), 4);
R(c.roadLine(ox + 1, oz + 11, ox + 20, oz + 11), 4);
const put = (id: string, x: number, z: number, th = 0) => { const b = c.placeService(id, x, z, 0, th); if (!b) console.log(id, c.svcPlan(id, x, z, 0).reason); return b; };
put('carousel', ox + 7, oz + 5, 2); put('foodstall', ox + 5, oz + 5); put('drinkstall', ox + 5, oz + 7); put('toilets', ox + 7, oz + 8); put('souvenir', ox + 5, oz + 9);
put('teacups', ox + 9, oz + 9); put('icecream', ox + 19, oz + 12);
// coaster: station heading +x next to the path
const co = c.lz.startCoaster('steel', ox + 8, oz + 12, 1, 3);
console.log('Station', !!co, co ? '' : c.lz.stationPlan('steel', ox + 8, oz + 12, 1).reason);
if (co) {
  for (const [p, ch] of [['up', true], ['up', true], ['straight', true], ['straight', true], ['down', true], ['down', true], ['down', false], ['down', false], ['right', false]] as const) {
    const err = c.lz.appendPiece(co, p, ch); if (err) console.log('Teil', p, err);
  }
  const e = c.lz.endOf(co); console.log('Ende', e, 'Stats', co.stats?.maxSpeed.toFixed(0), 'km/h', co.stats?.fail);
}
// simple closed oval for guests
c.lz.editing = -1;
const co2 = c.lz.startCoaster('family', ox + 14, oz + 10, 1, 1);
if (!co2) console.log('Station 2', c.lz.stationPlan('family', ox + 14, oz + 10, 1).reason);
if (co2) { for (const p of ['left', 'left', 'straight', 'straight', 'straight', 'left', 'left'] as const) { const err = c.lz.appendPiece(co2, p, true); if (err) console.log('Oval', p, err); } console.log('Oval geschlossen', co2.closed, 'ok', co2.stats?.ok, co2.stats?.fail, 'E', co2.stats?.excitement.toFixed(1)); co2.open = true; co2.price = 1; }
// enclosure + animals
const en = c.lz.createEnclosure(ox + 1, oz + 12, ox + 5, oz + 17, 'savanne');
console.log('Gehege', !!en, en ? '' : c.lz.enclosurePlan(ox + 1, oz + 12, ox + 5, oz + 17).reason);
if (en) { for (const it of ['feeder', 'water', 'shelter', 'toy'] as const) c.lz.addItem(en, it); for (let k = 0; k < 4; k++) console.log('Zebra', c.lz.buyAnimal(en, 'zebra') || 'ok'); }
const vg = venueGraph(c);
console.log('Venues', vg.list.length, 'Wegfelder', vg.list[0]?.cells.length, 'Ziele', vg.list[0]?.targets.map((x) => x.name).join(', '));
const v = c.lz.venueFor(gate!); v.staff.janitor = 2; v.staff.mechanic = 1; v.staff.keeper = 1;
let maxG = 0, income = 0;
const m0 = c.money;
for (let d = 0; d < 40; d++) {
  sim.day();
  for (let k = 0; k < 16; k++) { c.tod = 8 + ((d * 16 + k) % 160) / 160 * 14; live.update(DAY_SECONDS / 16, c.tod); }
  maxG = Math.max(maxG, live.guests.length);
}
income = v.days.reduce((s, x) => s + x.i, 0);
console.log('Besucher max', maxG, 'Rating', v.rating.toFixed(0), 'Potenzial', v.potential, 'Einnahmen 30T', income, 'Ausgaben 30T', v.days.reduce((s, x) => s + x.e, 0));
const g = live.guests[0]; if (g) console.log('Gast', g.name, g.age, 'Geld', g.money, 'Glück', g.happy.toFixed(0), g.act, g.thoughts.slice(0, 3));
console.log('Karussell Fahrten', c.buildings.find((b) => b?.svc === 'carousel')?.pk?.riders.toFixed(0), 'Achterbahn Fahrgäste', co2?.riders.toFixed(0));
console.log('Tiere', c.lz.animals.length, c.lz.animals.map((a) => `${a.name}:${a.happy.toFixed(0)}`).join(' '), 'Agenten', live.agents.size);
console.log('Meldungen', c.notices.slice(-5).map((n) => n.text));
if (!maxG) throw new Error('FEHLER: keine Besucher');
if (income <= 0) throw new Error('FEHLER: keine Einnahmen');
console.log('OK');
for (const tr of live.trains.values()) console.log('Zug', tr.co.name, tr.phase, 'wartend', tr.riders.length, 's', tr.s.toFixed(0), '/', tr.lane.total.toFixed(0), 'open', tr.co.open, tr.co.stats?.ok, 'down', tr.co.down);
console.log('Ziele Gäste', live.guests.map((g) => g.state + ':' + (g.target?.name || '-')).slice(0, 12).join(' | '));
