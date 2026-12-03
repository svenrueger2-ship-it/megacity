// Traffic lights at junctions. Two modes:
//  1 = fixed cycle (green / yellow / all-red, same time for both directions)
//  2 = KI-Ampeln: adaptive – every light counts the cars queueing on both axes and gives green to the
//      direction that needs it (short green when nobody waits, longer green for long queues, no waiting at empty crossings),
//      and neighbouring lights on the same avenue start their green slightly offset (green wave).
// Axis 0 = traffic moving along x, axis 1 = along z.

import { N, ROADS } from '../config';
import type { City } from './city';
import { DIRS } from './city';

export interface Junction { i: number; arms: number; phase: 0 | 1; t: number; yellow: number; allRed: number; next: 0 | 1 }

export const SIGNAL_MODES = ['Aus', 'Feste Schaltung', 'KI-Ampeln'];
const GREEN_FIXED = 7, YELLOW = 1.4, ALL_RED = 0.7, MIN_GREEN = 2.2, MAX_GREEN = 11;

export class Signals {
  list: Junction[] = [];
  /** cell → index in list (-1 = no traffic light) */
  at = new Int32Array(N * N).fill(-1);
  /** cars queueing per junction and axis (filled by the traffic update every frame) */
  queue = new Float32Array(0);
  private ver = -1;
  /** statistics: seconds cars spent waiting at red (smoothed per car and stop) */
  waitSum = 0; stops = 0; avgWait = 0;
  constructor(public c: City) {}

  /** rebuild the junction list when the road network changed */
  refresh() {
    const c = this.c;
    if (this.ver === c.roadsVersion) return;
    this.ver = c.roadsVersion;
    const old = new Map(this.list.map((j) => [j.i, j]));
    this.at.fill(-1); this.list = [];
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const i = z * N + x, r = c.road[i];
      if (!r || !ROADS[r].cars || r === 9 || r === 5) continue;
      let arms = 0, n = 0, big = r === 2 || r === 3;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], nz = z + DIRS[d][1];
        if (!c.isCarRoad(nx, nz)) continue;
        arms |= 1 << d; n++;
        const o = c.road[nz * N + nx]; if (o === 2 || o === 3) big = true;
      }
      // lights at every 4-way crossing and at T-junctions on avenues / highways
      if (n < 3 || (n === 3 && !big)) continue;
      const prev = old.get(i);
      this.at[i] = this.list.length;
      this.list.push(prev ? { ...prev, arms } : { i, arms, phase: (x + z) % 2 as 0 | 1, t: ((x * 7 + z * 13) % 10) * 0.6, yellow: 0, allRed: 0, next: 0 });
    }
    this.queue = new Float32Array(this.list.length * 2);
  }

  /** 0 = green, 1 = yellow, 2 = red for traffic entering cell i along axis */
  state(i: number, axis: number): number {
    if (this.c.signalMode === 0) return 0;
    const k = this.at[i]; if (k < 0) return 0;
    const j = this.list[k];
    if (j.allRed > 0) return 2;
    if (j.phase !== axis) return 2;
    return j.yellow > 0 ? 1 : 0;
  }

  update(dt: number) {
    const c = this.c;
    this.refresh();
    if (c.signalMode === 0 || !this.list.length) return;
    const ai = c.signalMode === 2, q = this.queue;
    for (let k = 0; k < this.list.length; k++) {
      const j = this.list[k];
      if (j.allRed > 0) { j.allRed -= dt; if (j.allRed <= 0) { j.phase = j.next; j.t = 0; } continue; }
      if (j.yellow > 0) { j.yellow -= dt; if (j.yellow <= 0) { j.yellow = 0; j.allRed = ALL_RED; } continue; }
      j.t += dt;
      let change = false;
      if (!ai) change = j.t >= GREEN_FIXED;
      else {
        const mine = q[k * 2 + j.phase], other = q[k * 2 + (1 - j.phase)];
        // nobody waits on red: keep green; someone waits and the green side is empty: switch quickly;
        // both busy: share by queue length, but never longer than MAX_GREEN
        if (other > 0) change = (mine === 0 && j.t >= MIN_GREEN) || j.t >= MAX_GREEN || (j.t >= MIN_GREEN + 2 && other > mine * 2 + 1) || j.t >= 4 + mine * 0.9;
      }
      if (change) { j.yellow = YELLOW; j.next = (1 - j.phase) as 0 | 1; }
    }
    q.fill(0);
    const dec = Math.pow(0.5, dt / 90); this.waitSum *= dec; this.stops *= dec;
    this.avgWait = this.stops > 0.5 ? this.waitSum / this.stops : 0;
  }
}
