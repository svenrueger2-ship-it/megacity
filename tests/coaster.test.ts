// Headless coaster test: closure, physics plausibility and ratings.
import { buildTrack, isClosed, resample, simulate, stationStart, Coaster } from '../src/park/coaster.ts';
import type { PieceId } from '../src/park/defs.ts';

const mk = (pieces: PieceId[], chain: boolean[] = pieces.map(() => false), type = 'steel'): Coaster => ({ id: 1, name: 'T', type, theme: 0, start: stationStart(100, 100, 0, 10), pieces, chain, closed: false, open: false, price: 5, boost: 100, stats: null, riders: 0, income: 0, built: 0, down: 0, rel: 100 });
let found: PieceId[] | null = null;
for (let a = 0; a < 8 && !found; a++) for (let b = 0; b < 8 && !found; b++) {
  const p: PieceId[] = ['right', 'right', ...Array(a).fill('straight'), 'right', 'right', ...Array(b).fill('straight')];
  if (isClosed(mk(p))) found = p;
}
console.log('geschlossenes Oval:', found?.join(','));
if (!found) throw new Error('FEHLER: Oval schließt nicht');
// hill: chain up to the top, drop, loop
const hill: PieceId[] = ['up', 'up', 'straight', 'straight', 'straight', 'straight', 'down', 'down', 'down', 'down', 'straight', 'straight', 'up', 'up', 'loop', 'straight'];
const ch = hill.map((_, i) => i < 8);
const c = mk(hill, ch);
const lane = resample(buildTrack(c));
const st = simulate(c, lane, false);
const top = Math.max(...lane.p.map((p) => p[1])) - lane.p[0][1];
console.log(`Höhe ${top.toFixed(1)} m, vmax ${st.maxSpeed.toFixed(0)} km/h (frei ${(Math.sqrt(2 * 9.81 * top) * 3.6).toFixed(0)}), maxG ${st.maxG.toFixed(2)}, minG ${st.minG.toFixed(2)}, lat ${st.maxLat.toFixed(2)}, fail ${st.fail}`);
if (st.maxSpeed < 40 || st.maxSpeed > Math.sqrt(2 * 9.81 * top) * 3.6 + 5) throw new Error('FEHLER: Physik unplausibel');
if (st.maxG < 2 || st.maxG > 7) throw new Error('FEHLER: G-Kräfte unplausibel');
// closed ride with drop
const ride: PieceId[] = ['up', 'up', 'straight', 'straight', 'straight', 'down', 'down', 'right', 'right', 'down', 'down', 'straight', 'up', 'up', 'right', 'right'];
const rc = mk(ride, ride.map((_, i) => i < 5));
const ss = buildTrack(rc).states; const e = ss[ss.length - 1];
console.log('Endzustand', e, 'Start', rc.start);
console.log('OK');
{
  const b = buildTrack(c); const L = resample(b);
  simulate(c, L, false);
  // per piece max lateral
  const n = L.p.length; const per: Record<number, number> = {};
  const pieceAt = (i: number) => { let best = 0, bd = 1e9; for (const s of b.samples) { const d = Math.hypot(s.p[0] - L.p[i][0], s.p[1] - L.p[i][1], s.p[2] - L.p[i][2]); if (d < bd) { bd = d; best = s.piece; } } return best; };
  for (let i = 2; i < n - 2; i += 3) {
    const t = L.t[i], up = L.up[i], dsl = 4 * L.total / n; const v = L.v[i];
    const k = [(L.t[i + 2][0] - L.t[i - 2][0]) / dsl, (L.t[i + 2][1] - L.t[i - 2][1]) / dsl, (L.t[i + 2][2] - L.t[i - 2][2]) / dsl];
    const side = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]];
    const lat = Math.abs((k[0] * side[0] + k[1] * side[1] + k[2] * side[2]) * v * v + 9.81 * side[1]) / 9.81;
    const pc = pieceAt(i); per[pc] = Math.max(per[pc] || 0, lat);
  }
  console.log('lat je Teil', Object.entries(per).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(' '));
}
