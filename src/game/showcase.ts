// Main-menu showcase: builds a lively demo town around the camera target and lets it grow,
// so the menu background shows a real city with traffic, people, lights and smoke instead of empty land.

import { CELL, Zone } from '../config';
import { ZONE_CAP } from '../city/defs';
import type { Game } from './game';

export function buildShowcase(g: Game): { cx: number; cz: number } {
  const c = g.c;
  c.money = 5e7; c.day = 120;
  const tx = Math.floor(g.cam.target.x / CELL), tz = Math.floor(g.cam.target.z / CELL);
  const S = 42, ox = tx - S / 2, oz = tz - S / 2;
  // road grid: blocks of 7, central avenues, ring street
  for (let k = 0; k <= S; k += 7) {
    const av = k === 21;
    c.buildRoad(c.roadLine(ox, oz + k, ox + S, oz + k), av ? 2 : 1);
    c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + S), av ? 2 : 1);
  }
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
  // grow
  const t0 = performance.now();
  for (let d = 0; d < 400 && performance.now() - t0 < 1500; d++) g.sim.day();
  c.day = 360 * Math.floor(c.day / 360) + 165; // show summer
  for (let k = 0; k < 40; k++) g.sim.grow([0, 900, 900, 900, 900, 0, 900]); // fill every remaining lot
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
