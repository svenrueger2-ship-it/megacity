// Main-menu showcase: builds a lively demo town around the camera target and lets it grow,
// so the menu background shows a real city with traffic, people, lights and smoke instead of empty land.

import { CELL, Zone } from '../config';
import { ZONE_CAP } from '../city/defs';
import type { PieceId } from '../park/defs';
import { venueGraph } from '../park/venues';
import type { Game } from './game';

/** builds the menu town step by step (yields between steps so the menu stays responsive). Returns null if the world changed meanwhile. */
export async function buildShowcase(g: Game): Promise<{ cx: number; cz: number } | null> {
  const c = g.c;
  const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));
  const alive = () => g.c === c && g.menuMode;
  c.money = 5e7; c.day = 120;
  const tx = Math.floor(g.cam.target.x / CELL), tz = Math.floor(g.cam.target.z / CELL);
  const S = 42, ox = tx - S / 2, oz = tz - S / 2;
  // road grid: blocks of 7, central avenues, ring street
  for (let k = 0; k <= S; k += 7) {
    const av = k === 21;
    c.buildRoad(c.roadLine(ox, oz + k, ox + S, oz + k), av ? 2 : 1);
    c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + S), av ? 2 : 1);
  }
  // bus line around downtown
  try {
    const stops: number[] = [];
    for (const [x, z] of [[8, 13], [20, 6], [34, 13], [34, 29], [20, 36], [8, 29]]) { for (let d = 0; d < 3 && stops.length < 6; d++) { const b = c.placeService('busstop', ox + x + d, oz + z, 0); if (b) { stops.push(b.id); break; } } }
    if (!c.placeService('busdepot', ox + 17, oz + 1, 0)) c.placeService('busdepot', ox + 10, oz + 1, 0);
    if (stops.length >= 3) { const l = c.tr.createLine('bus', stops); l.veh = 6; }
  } catch (e) { console.warn('demo bus', e); }
  // zoning: downtown core, shops ring, homes outside, industry + offices on one side, leisure strip
  const zone = (x0: number, z0: number, x1: number, z1: number, t: number) => c.applyZone(ox + x0, oz + z0, ox + x1, oz + z1, t);
  zone(0, 0, S, S, Zone.Res);
  zone(14, 14, 28, 28, Zone.Office);
  zone(8, 14, 13, 28, Zone.Com); zone(29, 14, 34, 28, Zone.Com);
  zone(14, 8, 28, 13, Zone.Com); zone(14, 29, 28, 34, Zone.Leisure);
  zone(35, 0, S, 20, Zone.Ind);
  // utilities + services just outside / inside
  for (let z = 0; z < S; z += 2) { c.placeService('wind', ox - 3, oz + z, 0); c.placeService('tower', ox - 5, oz + z, 0); c.placeService('wind', ox - 7, oz + z, 0); }
  const svc: [string, number, number][] = [['plaza', 2, 2], ['plaza', 23, 23], ['police', 8, 8], ['fire', 29, 1], ['clinic', 1, 29], ['school', 15, 1], ['school', 36, 36],
    ['highschool', 1, 15], ['park', 9, 36], ['park', 10, 36], ['sport', 22, 36], ['landfill', S + 4, 4], ['hospital', 36, 29], ['pool', 1, 36]];
  for (const [id, x, z] of svc) c.placeService(id, ox + x, oz + z, 0);
  // shore utilities: nearest bank, connected by an L-shaped road from the grid
  const shore = nearestShore(g, ox + S / 2, oz + S / 2);
  if (shore) {
    const gx = Math.max(ox, Math.min(ox + S, Math.round((shore.x - ox) / 7) * 7 + ox)), gz = Math.max(oz, Math.min(oz + S, Math.round((shore.z - oz) / 7) * 7 + oz));
    const ex = shore.x + shore.dx * 3, ez = shore.z + shore.dz * 3;
    c.buildRoad(c.roadLine(gx, gz, ex, gz), 1); c.buildRoad(c.roadLine(ex, gz, ex, ez), 1);
    for (const id of ['sewage', 'sewage', 'sewage', 'waterworks']) placeNear(g, id, ex, ez, 12);
  }
  placeNear(g, 'landfill', ox + S + 2, oz + 2, 14); placeNear(g, 'landfill', ox + S + 2, oz + 30, 14); placeNear(g, 'landfill', ox - 12, oz + 30, 14);
  // grow (in slices)
  await yieldNow(); if (!alive()) return null;
  const t0 = performance.now();
  for (let d = 0; d < 400 && performance.now() - t0 < 2500; d++) { g.sim.day(); if (d % 15 === 14) { await yieldNow(); if (!alive()) return null; } }
  c.day = 360 * Math.floor(c.day / 360) + 165; // show summer
  for (let k = 0; k < 40; k++) { g.sim.grow([0, 900, 900, 900, 900, 0, 900]); if (k % 10 === 9) { await yieldNow(); if (!alive()) return null; } } // fill every remaining lot
  // showcase skyline: lift buildings towards the centre (pure visuals – the menu town does not simulate further)
  const mid = S / 2;
  for (const b of c.buildings) {
    if (!b || b.kind !== 'zone') continue;
    b.abandoned = false;
    const d = Math.hypot(b.x - ox - mid, b.z - oz - mid) / mid, r = c.rng.next();
    const core = b.type === Zone.Office || b.type === Zone.Com;
    const lvl = d < 0.42 ? (r < (core ? 0.7 : 0.3) ? 3 : 2) : d < 0.8 ? (r < (core ? 0.25 : 0.08) ? 3 : r < 0.7 ? 2 : 1) : (r < 0.3 ? 2 : 1);
    const max = b.type === Zone.Farm ? 1 : 3;
    b.level = Math.min(max, Math.max(b.level, lvl)); b.cap = ZONE_CAP[b.type][b.level]; b.occ = Math.round(b.cap * (0.7 + r * 0.3));
  }
  c.buildVersion++; g.sim.recount();
  // little details
  const W = (x: number) => (ox + x) * CELL;
  for (const [ty, x, z] of [['fountain', 3.2, 3.2], ['statue', 24.4, 24.4], ['bench', 2.4, 4.6], ['flowers', 4.6, 2.4], ['fountain', 24.6, 22.6]] as [string, number, number][]) c.placeProp(ty, W(x), W(z), 0);
  await yieldNow(); if (!alive()) return null;
  try { if (!buildDemoPark(g, ox, oz + S, false)) buildDemoPark(g, ox, oz - 21, true); } catch (e) { console.warn('demo park', e); }
  c.money = 5e7;
  return { cx: (ox + S / 2) * CELL, cz: (oz + S / 2) * CELL };
}

function placeNear(g: Game, id: string, x: number, z: number, r: number) {
  for (let d = 0; d <= r; d++) for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== d) continue;
    for (let rot = 0; rot < 4; rot++) if (g.c.placeService(id, x + dx, z + dz, rot)) return true;
  }
  return false;
}
function nearestShore(g: Game, cx: number, cz: number) {
  const t = g.c.t;
  for (let d = 22; d < 90; d++) for (let a = 0; a < 64; a++) {
    const x = Math.round(cx + Math.cos(a / 64 * Math.PI * 2) * d), z = Math.round(cz + Math.sin(a / 64 * Math.PI * 2) * d);
    if (x < 2 || z < 2 || x > 253 || z > 253 || !t.isWater(x, z)) continue;
    const dx = Math.sign(cx - x), dz = Math.sign(cz - z);
    return { x, z, dx: Math.abs(cx - x) > Math.abs(cz - z) ? dx : 0, dz: Math.abs(cx - x) > Math.abs(cz - z) ? 0 : dz };
  }
  return null;
}

/** small theme park + zoo next to the showcase town (menu background) */
export function buildDemoPark(g: Game, ox: number, oz: number, street: boolean, warm = true): boolean {
  const c = g.c;
  for (let z = oz; z < oz + 19; z++) for (let x = ox; x < ox + 36; x++) if (!c.inside(x, z) || c.t.isWater(x, z) || c.t.slope(x, z) > 6 || (z > oz && (c.road[z * 256 + x] || c.bld[z * 256 + x] >= 0))) return false;
  const R = (x0: number, z0: number, x1: number, z1: number, ty: number) => c.buildRoad(c.roadLine(x0, z0, x1, z1), ty);
  if (street) { R(ox, oz, ox + 36, oz, 1); R(ox, oz, ox, oz + 21, 1); }
  const put = (id: string, x: number, z: number, th = 0) => c.placeService(id, x, z, 0, th);
  const gate = put('parkgate', ox + 6, oz + 1, 2); if (!gate) return false;
  R(ox + 6, oz + 3, ox + 6, oz + 11, 4); R(ox + 1, oz + 11, ox + 34, oz + 11, 4); R(ox + 7, oz + 3, ox + 34, oz + 3, 4); R(ox + 20, oz + 4, ox + 20, oz + 10, 4);
  put('ferris', ox + 4, oz + 7, 2); put('foodstall', ox + 5, oz + 4, 1); put('drinkstall', ox + 5, oz + 5, 1); put('toilets', ox + 5, oz + 9); put('icecream', ox + 5, oz + 10, 2);
  put('carousel', ox + 7, oz + 4, 2); put('teacups', ox + 7, oz + 7, 2); put('souvenir', ox + 7, oz + 9, 2);
  put('pirate', ox + 11, oz + 9, 5); put('droptower', ox + 14, oz + 9, 3); put('chairswing', ox + 17, oz + 9, 0); put('bumper', ox + 23, oz + 9, 7); put('stage', ox + 27, oz + 9, 2); put('restaurant', ox + 31, oz + 9, 4);
  put('reptile', ox + 10, oz + 4); put('vetclinic', ox + 13, oz + 4);
  const lz = c.lz;
  const e1 = lz.createEnclosure(ox + 21, oz + 4, ox + 27, oz + 8, 'savanne');
  if (e1) { for (const it of ['feeder', 'water', 'shelter', 'toy'] as const) lz.addItem(e1, it); for (let k = 0; k < 4; k++) lz.buyAnimal(e1, 'zebra'); lz.buyAnimal(e1, 'giraffe', true); lz.buyAnimal(e1, 'giraffe', false); }
  const e2 = lz.createEnclosure(ox + 29, oz + 4, ox + 34, oz + 8, 'arktis');
  if (e2) { for (const it of ['feeder', 'water', 'shelter', 'pond'] as const) lz.addItem(e2, it); for (let k = 0; k < 7; k++) lz.buyAnimal(e2, 'penguin'); }
  const co = lz.startCoaster('steel', ox + 8, oz + 12, 1, 3);
  if (co) {
    const seq: [PieceId, boolean][] = [['straight', true], ['up', true], ['up', true], ['straight', true], ['straight', true], ['straight', true], ['straight', true], ['down', true], ['down', true], ['down', false], ['down', false], ['down', false], ['straight', false], ['up', false], ['up', false], ['up', false], ['loop', false], ['bright', false], ['bright', false]];
    for (let k = 0; k < 21; k++) seq.push(['straight', false]);
    seq.push(['bright', false], ['bright', false]);
    for (const [p, ch] of seq) if (lz.appendPiece(co, p, ch)) break;
    if (co.closed && co.stats?.ok) co.open = true; else lz.deleteCoaster(co);
  }
  const v = lz.venueFor(gate); v.staff.janitor = 3; v.staff.mechanic = 2; v.staff.keeper = 2;
  lz.editing = -1;
  if (!warm) return true;
  const vg = venueGraph(c);
  for (let d = 0; d < 12; d++) lz.day(new Map(vg.list.map((x) => [x.gate.id, x.contents])));
  return true;
}
/** fill the demo park with guests before the menu shows */
export async function warmPark(g: Game) { const c = g.c; for (let k = 0; k < 500; k++) { g.live.update(0.25, 13); if (k % 50 === 49) { await new Promise((r) => setTimeout(r, 0)); if (g.c !== c) return; } } }
