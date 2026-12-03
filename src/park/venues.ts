// Venue graph: which park paths belong to which entrance (theme park / zoo) and which attractions,
// coasters and enclosures can be reached from them. Cached per city state.

import { N, CELL } from '../config';
import { hasEntrance } from '../city/city';
import type { City, Building } from '../city/city';
import { SVC } from '../city/defs';
import type { Coaster } from './coaster';
import { Enclosure, isPath } from './leisure';

export type TargetKind = 'ride' | 'food' | 'drink' | 'shop' | 'toilet' | 'show' | 'zoohouse' | 'extra' | 'vet' | 'coaster' | 'encl';
export interface Target {
  key: string; kind: TargetKind; name: string;
  b?: Building; co?: Coaster; e?: Enclosure;
  /** path cells next to it (indices) */
  access: number[];
  x: number; z: number;
  /** attractions with a fixed entrance: door point on the edge between entrance cell and attraction,
   *  and the unit direction from the door into the attraction */
  door?: [number, number]; into?: [number, number];
}
export interface VenueGraph {
  gate: Building; idx: number; cells: number[]; cellSet: Set<number>;
  entry: number; spawn: [number, number];
  targets: Target[];
  contents: { rides: Building[]; coasters: Coaster[]; encl: Enclosure[]; shops: Building[]; vets: number };
}

const cache = new WeakMap<City, { key: string; list: VenueGraph[]; cellVenue: Int16Array }>();
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** door on the edge between path cell i and its neighbour in direction (dx, dz) */
function doorOf(i: number, dx: number, dz: number): { door: [number, number]; into: [number, number] } {
  const x = i % N, z = (i / N) | 0;
  return { door: [(x + 0.5 + dx * 0.5) * CELL, (z + 0.5 + dz * 0.5) * CELL], into: [dx, dz] };
}

export function venueGraph(c: City): { list: VenueGraph[]; cellVenue: Int16Array } {
  const key = `${c.roadsVersion}/${c.buildVersion}/${c.lz.version}`;
  const hit = cache.get(c);
  if (hit && hit.key === key) return hit;
  const cellVenue = new Int16Array(N * N).fill(-1);
  const list: VenueGraph[] = [];
  const gates = c.buildings.filter((b): b is Building => !!b && b.kind === 'svc' && SVC[b.svc]?.pk?.kind === 'gate');
  const claimed = new Set<number>();
  for (const gate of gates) {
    const idx = list.length;
    // entry: path cells touching the gate
    const start: number[] = [];
    for (let z = gate.z - 1; z <= gate.z + gate.d; z++) for (let x = gate.x - 1; x <= gate.x + gate.w; x++) {
      if (!c.inside(x, z) || (x >= gate.x && x < gate.x + gate.w && z >= gate.z && z < gate.z + gate.d)) continue;
      const corner = (x === gate.x - 1 || x === gate.x + gate.w) && (z === gate.z - 1 || z === gate.z + gate.d);
      if (!corner && isPath(c.road[z * N + x])) start.push(z * N + x);
    }
    const cells: number[] = [];
    const q = start.filter((i) => cellVenue[i] < 0);
    for (const i of q) cellVenue[i] = idx;
    for (let h = 0; h < q.length && q.length < 5000; h++) {
      const i = q[h]; cells.push(i);
      const x = i % N, z = (i / N) | 0;
      for (const [dx, dz] of NB) {
        const nx = x + dx, nz = z + dz; if (!c.inside(nx, nz)) continue;
        const j = nz * N + nx;
        if (cellVenue[j] < 0 && isPath(c.road[j])) { cellVenue[j] = idx; q.push(j); }
      }
    }
    const cellSet = new Set(cells);
    // spawn: in front of the gate on the first path cell
    const entry = start.find((i) => cellSet.has(i)) ?? -1;
    const spawn: [number, number] = entry >= 0 ? [((entry % N) + 0.5) * CELL, (((entry / N) | 0) + 0.5) * CELL] : [(gate.x + gate.w / 2) * CELL, (gate.z + gate.d / 2) * CELL];
    // targets
    const tmap = new Map<string, Target>();
    const addT = (k: string, mk: () => Omit<Target, 'access'>, cell: number) => { let t = tmap.get(k); if (!t) { t = { ...mk(), access: [] }; tmap.set(k, t); } if (!t.access.includes(cell)) t.access.push(cell); };
    for (const i of cells) {
      const x = i % N, z = (i / N) | 0;
      for (const [dx, dz] of NB) {
        const nx = x + dx, nz = z + dz; if (!c.inside(nx, nz)) continue;
        const j = nz * N + nx;
        const b = c.bld[j] >= 0 ? c.buildings[c.bld[j]] : null;
        if (b && b.kind === 'svc' && SVC[b.svc].pk && SVC[b.svc].pk!.kind !== 'gate' && !claimed.has(b.id) && (!hasEntrance(b.svc) || c.entranceOf(b) === i)) {
          const pk = SVC[b.svc].pk!, door = hasEntrance(b.svc) ? doorOf(i, dx, dz) : undefined;
          addT('b' + b.id, () => ({ key: 'b' + b.id, kind: pk.kind as TargetKind, name: SVC[b.svc].name, b, x: (b.x + b.w / 2) * CELL, z: (b.z + b.d / 2) * CELL, ...door }), i);
        }
        const tr = c.lz.track.get(j);
        if (tr) for (const e of tr) if (e.piece === 0) {
          const co = c.lz.coasters.find((k) => k.id === e.id);
          if (co && co.closed && c.lz.stationEntrance(co).cell === i) addT('c' + co.id, () => ({ key: 'c' + co.id, kind: 'coaster', name: co.name, co, x: (nx + 0.5) * CELL, z: (nz + 0.5) * CELL, ...doorOf(i, dx, dz) }), i);
        }
        const en = c.lz.encl[j];
        if (en >= 0) { const e = c.lz.enclosures.find((k) => k.id === en); if (e) addT('e' + e.id, () => ({ key: 'e' + e.id, kind: 'encl', name: e.name, e, x: (e.x0 + e.x1 + 1) / 2 * CELL, z: (e.z0 + e.z1 + 1) / 2 * CELL }), i); }
      }
    }
    const targets = [...tmap.values()];
    for (const t of targets) if (t.b) claimed.add(t.b.id);
    const contents = {
      rides: targets.filter((t) => t.b && ['ride', 'show', 'zoohouse', 'extra'].includes(t.kind)).map((t) => t.b!),
      shops: targets.filter((t) => t.b && ['food', 'drink', 'shop', 'toilet'].includes(t.kind)).map((t) => t.b!),
      coasters: targets.filter((t) => t.co).map((t) => t.co!),
      encl: targets.filter((t) => t.e).map((t) => t.e!),
      vets: targets.filter((t) => t.kind === 'vet').length,
    };
    list.push({ gate, idx, cells, cellSet, entry, spawn, targets, contents });
  }
  const res = { key, list, cellVenue };
  cache.set(c, res);
  return res;
}

/** BFS distance field over a venue's path cells towards a target's access cells */
export function flowField(g: VenueGraph, t: Target): Map<number, number> {
  const d = new Map<number, number>();
  const q: number[] = [];
  for (const a of t.access) if (g.cellSet.has(a)) { d.set(a, 0); q.push(a); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % N, z = (i / N) | 0, di = d.get(i)!;
    for (const [dx, dz] of NB) {
      const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const j = nz * N + nx;
      if (g.cellSet.has(j) && !d.has(j)) { d.set(j, di + 1); q.push(j); }
    }
  }
  return d;
}
