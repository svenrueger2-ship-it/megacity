// Roller coasters: piece-based track builder on the city grid, 3D centre line with banking/rolls,
// physical train simulation (energy, friction, drag, chain lift, boosters, brakes) and ride ratings.
// Pure data + maths (no three.js) so it can be tested headless.

import { CELL } from '../config';
import { COASTER, PieceId, PIECE } from './defs';

export const DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const; // 0 +z, 1 +x, 2 -z, 3 -x
/** rise of one slope step per cell (m) – step 1 ≈ 18°, 2 ≈ 33°, 3 ≈ 44° */
export const SL = 2.6;
const G = 9.81;

export interface TrackState { x: number; z: number; y: number; dir: number; slope: number }
export type V3 = [number, number, number];
export interface Sample { p: V3; t: V3; up: V3; flag: number; piece: number }
/** flags */
export const F_NONE = 0, F_CHAIN = 1, F_BOOST = 2, F_BRAKE = 3, F_STATION = 4;

export interface CoasterStats {
  ok: boolean; fail?: string; failAt?: number;
  length: number; duration: number; maxSpeed: number; avgSpeed: number; maxG: number; minG: number; maxLat: number;
  airtime: number; inversions: number; drops: number; maxHeight: number; maxDrop: number;
  excitement: number; intensity: number; nausea: number; capacity: number;
}

export interface Coaster {
  id: number; name: string; type: string; theme: number;
  start: TrackState; pieces: PieceId[]; chain: boolean[];
  closed: boolean; open: boolean; price: number; boost: number;
  stats: CoasterStats | null; riders: number; income: number; built: number;
  /** breakdowns (0 = ok) */
  down: number; rel: number;
}

// ------------------------------------------------------------------ vector helpers
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** rotate v around unit axis k by angle a (Rodrigues) */
function rot(v: V3, k: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = dot(k, v);
  return [v[0] * c + kv[0] * s + k[0] * kd * (1 - c), v[1] * c + kv[1] * s + k[1] * kd * (1 - c), v[2] * c + kv[2] * s + k[2] * kd * (1 - c)];
}
const smooth = (u: number) => u * u * (3 - 2 * u);

/** station: start state from a clicked cell + rotation; the station covers 3 cells forward */
export function stationStart(cx: number, cz: number, dir: number, groundY: number): TrackState {
  const [fx, fz] = DIR[dir];
  return { x: (cx + 0.5) * CELL - fx * CELL / 2, z: (cz + 0.5) * CELL - fz * CELL / 2, y: groundY + 1.3, dir, slope: 0 };
}
export const STATION_LEN = 3;

interface PieceGeo {
  end: TrackState;
  /** position + roll as function of u ∈ [0,1]; up computed from "left" reference */
  pos: (u: number) => V3; roll: (u: number) => number; left: (u: number, t: V3) => V3;
  length: number; cells: [number, number][]; flag: number; inversion: boolean;
}

const horizLeft = (t: V3): V3 => { const h = norm([t[0], 0, t[2]]); return [h[2], 0, -h[0]]; };

/** geometry of a piece starting at state s */
export function pieceGeo(id: PieceId, s: TrackState, chain = false): PieceGeo | null {
  const [fx, fz] = DIR[s.dir], f: V3 = [fx, 0, fz], l: V3 = [fz, 0, -fx];
  const P0: V3 = [s.x, s.y, s.z];
  const cellAt = (p: V3, back = 0.01): [number, number] => [Math.floor((p[0] + f[0] * back) / CELL), Math.floor((p[2] + f[2] * back) / CELL)];
  const flag0 = chain ? F_CHAIN : F_NONE;
  const straightLike = (s0: number, s1: number, n = 1, flag = flag0): PieceGeo => {
    const L = CELL * n, dy = SL * (s0 + s1) / 2 * n;
    const P1 = add(add(P0, mul(f, L)), [0, dy, 0]);
    const m0: V3 = add(mul(f, L), [0, SL * s0 * n, 0]), m1: V3 = add(mul(f, L), [0, SL * s1 * n, 0]);
    const pos = (u: number): V3 => {
      const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      return add(add(mul(P0, h00), mul(m0, h10)), add(mul(P1, h01), mul(m1, h11)));
    };
    const cells: [number, number][] = []; for (let k = 0; k < n; k++) cells.push(cellAt(add(P0, mul(f, CELL * (k + 0.5)))));
    return { end: { x: P1[0], z: P1[2], y: P1[1], dir: s.dir, slope: s1 }, pos, roll: () => 0, left: (_u, t) => horizLeft(t), length: Math.hypot(L, dy), cells, flag, inversion: false };
  };
  switch (id) {
    case 'straight': return straightLike(s.slope, s.slope);
    case 'up': return straightLike(s.slope, s.slope + 1);
    case 'down': return straightLike(s.slope, s.slope - 1);
    case 'booster': return straightLike(0, 0, 1, F_BOOST);
    case 'brake': return straightLike(0, 0, 1, F_BRAKE);
    case 'station': return straightLike(0, 0, STATION_LEN, F_STATION);
    case 'left': case 'right': case 'left3': case 'right3': case 'bleft': case 'bright': {
      const leftTurn = id[0] === 'l' || id === 'bleft';
      const n = id === 'left' || id === 'right' ? 2 : 3, R = (n - 0.5) * CELL, side = leftTurn ? l : mul(l, -1);
      const C = add(P0, mul(side, R));
      const arc = R * Math.PI / 2, dy = SL * s.slope * arc / CELL;
      const pos = (u: number): V3 => { const a = u * Math.PI / 2; const r0 = mul(side, -R); const p = add(add(C, mul(r0, Math.cos(a))), mul(f, R * Math.sin(a))); return [p[0], P0[1] + dy * u, p[2]]; };
      const end = pos(1);
      const bank = id[0] === 'b' ? (leftTurn ? -1 : 1) * Math.PI / 3 : 0;
      const roll = (u: number) => bank * (u < 0.25 ? smooth(u / 0.25) : u > 0.75 ? smooth((1 - u) / 0.25) : 1);
      const cells: [number, number][] = [];
      // all cells of the n×n block in front/side
      const c0 = cellAt(P0);
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const p = add(add(P0, mul(f, CELL * (a + 0.5))), mul(side, CELL * b)); cells.push([Math.floor(p[0] / CELL), Math.floor(p[2] / CELL)]); }
      void c0;
      return { end: { x: end[0], z: end[2], y: end[1], dir: leftTurn ? (s.dir + 1) % 4 : (s.dir + 3) % 4, slope: s.slope }, pos, roll, left: (_u, t) => horizLeft(t), length: Math.hypot(arc, dy), cells, flag: flag0, inversion: false };
    }
    case 'loop': {
      const R = 11, Lf = 2 * CELL;
      const pos = (u: number): V3 => { const th = 2 * Math.PI * u; return add(add(add(P0, mul(f, Lf * u + R * Math.sin(th) * 0.92)), [0, R * (1 - Math.cos(th)), 0]), mul(l, 2.6 * Math.sin(th) * (1 - Math.cos(th)) / 2)); };
      const cells: [number, number][] = [cellAt(add(P0, mul(f, CELL * 0.5))), cellAt(add(P0, mul(f, CELL * 1.5)))];
      return { end: { x: P0[0] + f[0] * Lf, z: P0[2] + f[2] * Lf, y: P0[1], dir: s.dir, slope: 0 }, pos, roll: () => 0, left: () => l, length: 2 * Math.PI * R + 4, cells, flag: F_NONE, inversion: true };
    }
    case 'cork': {
      const r = 2.8, Lf = 3 * CELL;
      const ph = (u: number) => 2 * Math.PI * smooth(u);
      const pos = (u: number): V3 => { const a = ph(u); return add(add(add(P0, mul(f, Lf * u)), [0, r * (1 - Math.cos(a)), 0]), mul(l, r * Math.sin(a))); };
      const cells: [number, number][] = []; for (let k = 0; k < 3; k++) cells.push(cellAt(add(P0, mul(f, CELL * (k + 0.5)))));
      // up points to the screw axis
      return { end: { x: P0[0] + f[0] * Lf, z: P0[2] + f[2] * Lf, y: P0[1], dir: s.dir, slope: 0 }, pos, roll: (u) => ph(u), left: () => l, length: Lf * 1.25, cells, flag: F_NONE, inversion: true };
    }
  }
  return null;
}

/** can this piece follow the current state? returns reason or '' */
export function pieceRule(type: string, id: PieceId, s: TrackState): string {
  const T = COASTER[type];
  if (id === 'up' && s.slope >= T.maxSlope) return 'Steiler geht es nicht';
  if (id === 'down' && s.slope <= -T.maxSlope) return 'Steiler bergab geht es nicht';
  if ((id === 'left' || id === 'right' || id === 'left3' || id === 'right3') && Math.abs(s.slope) > 1) return 'Kurven nur flach oder leicht geneigt';
  if ((id === 'bleft' || id === 'bright') && s.slope !== 0) return 'Steilkurven nur ohne Neigung';
  if ((id === 'loop' || id === 'cork') && !T.inversions) return `${T.name}: keine Überschläge möglich`;
  if ((id === 'loop' || id === 'cork' || id === 'booster' || id === 'brake') && s.slope !== 0) return 'Nur auf flacher Strecke';
  if (id === 'booster' && !T.boosters) return `${T.name}: keine Beschleuniger`;
  return '';
}

export interface Built { samples: Sample[]; states: TrackState[]; cells: { x: number; z: number; y0: number; y1: number; piece: number }[]; inversions: number }

/** full centre line of a coaster (station first) */
export function buildTrack(c: Pick<Coaster, 'start' | 'pieces' | 'chain'>): Built {
  const samples: Sample[] = [], states: TrackState[] = [c.start], cells: Built['cells'] = [];
  let s = c.start, inv = 0;
  const list: PieceId[] = ['station', ...c.pieces];
  list.forEach((id, k) => {
    const pg = pieceGeo(id, s, k > 0 && c.chain[k - 1]);
    if (!pg) return;
    if (pg.inversion) inv++;
    const n = Math.max(4, Math.ceil(pg.length / 0.7));
    let y0 = 1e9, y1 = -1e9;
    for (let i = (k === 0 ? 0 : 1); i <= n; i++) {
      const u = i / n, p = pg.pos(u);
      const e = 1e-3, pa = pg.pos(Math.max(0, u - e)), pb = pg.pos(Math.min(1, u + e));
      const t = norm(sub(pb, pa));
      const lft = pg.left(u, t);
      let up = norm(cross(t, lft));
      const r = pg.roll(u);
      if (r) up = norm(rot(up, t, r));
      samples.push({ p, t, up, flag: pg.flag, piece: k });
      y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
    for (const [x, z] of pg.cells) cells.push({ x, z, y0, y1, piece: k });
    s = pg.end; states.push(s);
  });
  return { samples, states, cells, inversions: inv };
}

export function endState(c: Pick<Coaster, 'start' | 'pieces' | 'chain'>): TrackState {
  let s = c.start;
  for (const [k, id] of (['station', ...c.pieces] as PieceId[]).entries()) { const pg = pieceGeo(id, s, k > 0 && c.chain[k - 1]); if (pg) s = pg.end; }
  return s;
}
export function isClosed(c: Pick<Coaster, 'start' | 'pieces' | 'chain'>): boolean {
  if (c.pieces.length < 4) return false;
  const e = endState(c), s = c.start;
  return e.dir === s.dir && e.slope === 0 && Math.hypot(e.x - s.x, e.z - s.z) < 0.6 && Math.abs(e.y - s.y) < 0.7;
}

/** resampled track with equal spacing (for physics + animation) */
export interface Lane { p: V3[]; t: V3[]; up: V3[]; flag: Uint8Array; s: Float32Array; v: Float32Array; total: number }
export function resample(b: Built, ds = 0.5): Lane {
  const S = b.samples, cum = [0];
  for (let i = 1; i < S.length; i++) cum.push(cum[i - 1] + len(sub(S[i].p, S[i - 1].p)));
  const total = cum[cum.length - 1], n = Math.max(2, Math.floor(total / ds));
  const p: V3[] = [], t: V3[] = [], up: V3[] = [], flag = new Uint8Array(n), s = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = i * total / n;
    while (j < cum.length - 2 && cum[j + 1] < at) j++;
    const k = (at - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    const a = S[j], bb = S[j + 1];
    p.push([a.p[0] + (bb.p[0] - a.p[0]) * k, a.p[1] + (bb.p[1] - a.p[1]) * k, a.p[2] + (bb.p[2] - a.p[2]) * k]);
    t.push(norm([a.t[0] + (bb.t[0] - a.t[0]) * k, a.t[1] + (bb.t[1] - a.t[1]) * k, a.t[2] + (bb.t[2] - a.t[2]) * k]));
    up.push(norm([a.up[0] + (bb.up[0] - a.up[0]) * k, a.up[1] + (bb.up[1] - a.up[1]) * k, a.up[2] + (bb.up[2] - a.up[2]) * k]));
    flag[i] = k < 0.5 ? a.flag : bb.flag; s[i] = at;
  }
  return { p, t, up, flag, s, v: new Float32Array(n), total };
}

/** physical test run. For open (unfinished) tracks it simulates up to the end and reports the speed there. */
export function simulate(c: Coaster, lane: Lane, closed: boolean): CoasterStats {
  const T = COASTER[c.type], n = lane.p.length, ds = lane.total / n;
  const boostV = c.boost / 3.6;
  let v = 0, time = 0, maxV = 0, maxG = 1, minG = 1, maxLat = 0, air = 0, fail = '', failAt = -1;
  let drops = 0, maxDrop = 0, top = lane.p[0][1], inDrop = false;
  const y0 = lane.p[0][1]; let maxH = 0;
  for (let i = 0; i < n; i++) {
    const tt = lane.t[i], f = lane.flag[i];
    // tangential acceleration: gravity, rolling friction, air drag
    let a = -G * tt[1] - T.friction * G * (v > 0.05 ? 1 : 0) - 0.0011 * v * v;
    let v2 = v * v + 2 * a * ds;
    if (f === F_CHAIN || (f === F_STATION && i < n * 0.5 && v < 2.4)) v2 = Math.max(v2, (f === F_CHAIN ? 3.2 : 2.4) ** 2);
    if (f === F_BOOST && v2 < boostV * boostV) v2 = Math.min(boostV * boostV, v2 + 2 * 14 * ds);
    if (f === F_BRAKE && v2 > 8.3 * 8.3) v2 = Math.max(8.3 * 8.3, v2 - 2 * 12 * ds);
    if (closed && i > n - 30 && v2 > 3 * 3) v2 = Math.max(9, v2 - 2 * 8 * ds); // station brakes at the end
    if (v2 <= 0.04) { fail = f === F_STATION ? '' : 'Zug bleibt stehen und rollt zurück'; failAt = i; v = 0; lane.v[i] = 0; if (fail) break; }
    const nv = Math.sqrt(Math.max(0, v2));
    const vm = Math.max(0.3, (v + nv) / 2);
    time += ds / vm; a = (nv * nv - v * v) / (2 * ds); v = nv; lane.v[i] = v;
    maxV = Math.max(maxV, v);
    // forces: curvature → centripetal acceleration
    const ip = Math.max(0, i - 2), inx = Math.min(n - 1, i + 2);
    const dt: V3 = sub(lane.t[inx], lane.t[ip]), dsl = Math.max(1e-3, (inx - ip) * ds);
    const k: V3 = mul(dt, 1 / dsl);
    const acc: V3 = add(mul(k, v * v), mul(tt, a));
    const felt: V3 = add(acc, [0, G, 0]);
    const upv = lane.up[i], side = cross(tt, upv);
    const gv = dot(felt, upv) / G, gl = Math.abs(dot(felt, side)) / G;
    if (f !== F_STATION) { maxG = Math.max(maxG, gv); minG = Math.min(minG, gv); maxLat = Math.max(maxLat, gl); if (gv < 0.25) air += ds / vm; }
    const y = lane.p[i][1]; maxH = Math.max(maxH, y - y0);
    // drops
    if (tt[1] < -0.3) { if (!inDrop) { inDrop = true; top = y; } }
    else if (inDrop && tt[1] > -0.05) { inDrop = false; const d = top - y; if (d > 6) { drops++; maxDrop = Math.max(maxDrop, d); } }
  }
  const inv = c.pieces.filter((p) => p === 'loop' || p === 'cork').length;
  const duration = time + 12;
  const st: CoasterStats = {
    ok: !fail && closed, fail: fail || (closed ? undefined : 'Strecke noch nicht geschlossen'), failAt,
    length: lane.total, duration, maxSpeed: maxV * 3.6, avgSpeed: lane.total / Math.max(1, time) * 3.6, maxG, minG, maxLat, airtime: air,
    inversions: inv, drops, maxHeight: maxH, maxDrop, excitement: 0, intensity: 0, nausea: 0,
    capacity: Math.round(T.cars * T.seats * 3600 / duration),
  };
  rate(st, c.theme);
  return st;
}

export function rate(st: CoasterStats, theme: number) {
  const v = st.maxSpeed / 3.6, cl = (x: number) => Math.max(0, Math.min(10, x));
  let E = 0.8 + v * 0.1 + st.inversions * 0.55 + st.drops * 0.32 + Math.min(2.5, st.airtime * 0.45) + Math.min(2, st.length / 450) + Math.max(0, st.maxG - 1) * 0.35 + (theme ? 0.4 : 0);
  const I = 0.4 + v * 0.05 + Math.max(0, st.maxG - 1) * 0.8 + st.maxLat * 1.2 + Math.max(0, -st.minG) * 1.6 + st.inversions * 0.32;
  const N = 0.3 + st.inversions * 0.65 + st.maxLat * 1.4 + Math.max(0, st.maxG - 2.5) * 0.8 + st.airtime * 0.15;
  if (st.maxG > 5.5 || st.maxLat > 2.4 || st.minG < -1.8) E *= 0.55; // dangerous forces
  if (st.duration < 35) E *= 0.85;
  st.excitement = cl(E); st.intensity = cl(I); st.nausea = cl(N);
}

/** cost of a piece */
export function pieceCost(type: string, id: PieceId): number { return Math.round(COASTER[type].pieceCost * PIECE[id].costMul); }
