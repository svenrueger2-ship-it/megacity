// counts vehicles driving inside each other in the menu city (cars + buses)
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const file = process.argv[2] || 'dist/index.html';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync(file)); }).listen(8137);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 800, height: 500 } });
await p.goto('http://localhost:8137/');
await p.waitForFunction(() => window.__mc?.game?.c?.st?.pop > 600, null, { timeout: 200000 }); await p.waitForTimeout(5000);
const r = await p.evaluate(async () => {
function obbHit(a, b) {
  // separating axis test for two rectangles {x,z,yaw,l,w}, shrunk a little (touching is fine)
  const ax = [[Math.sin(a.yaw), Math.cos(a.yaw)], [Math.cos(a.yaw), -Math.sin(a.yaw)], [Math.sin(b.yaw), Math.cos(b.yaw)], [Math.cos(b.yaw), -Math.sin(b.yaw)]];
  const ext = (r, n) => { const f = [Math.sin(r.yaw), Math.cos(r.yaw)], s = [Math.cos(r.yaw), -Math.sin(r.yaw)]; return Math.abs(f[0] * n[0] + f[1] * n[1]) * (r.l / 2 - 0.4) + Math.abs(s[0] * n[0] + s[1] * n[1]) * (r.w / 2 - 0.25); };
  for (const n of ax) { const d = Math.abs((b.x - a.x) * n[0] + (b.z - a.z) * n[1]); if (d > ext(a, n) + ext(b, n)) return false; }
  return true;
}

  const g = window.__mc.game, T = g.traffic; let stuck = 0, worst = 0, sum = 0, n = 0, cars = 0, flow = 0;
  for (let s = 0; s < 40; s++) {
    // advance the simulation directly (fast, independent of the frame rate)
    for (let k = 0; k < 10; k++) {
      const pos = new Map([...T.cars.map((c) => [c, [c.x, c.z, c.k, c.t, c.path[c.k]]]), ...g.c.tr.vehicles.map((v) => [v, [v.x, v.z, v.s, v.dwell]])]);
      T.update(0.05); g.c.tr.update(0.05);
      for (const bv of g.c.tr.vehicles) for (const c of T.cars) {
        if (c.park > 0 || c.scale < 0.9) continue;
        const A = { x: c.x, z: c.z, yaw: c.yaw, l: c.kind === 1 || c.model === 7 ? 7.2 : 4.5, w: 2.1 }, B = { x: bv.x, z: bv.z, yaw: bv.yaw, l: 11, w: 2.6 };
        if (obbHit(A, B) && (window.__nb ||= []).length < 4 && !(window.__seen ||= new Set()).has(c)) {
          window.__seen.add(c);
          window.__nb.push({ car: { was: pos.get(c), now: [c.x, c.z, c.k, c.t, c.path[c.k]], v: c.speed, yaw: c.yaw, gap: T.gapAhead(c.x, c.z, c.yaw, A.l, c, 34, 0, 2.1), n: c.path.length }, bus: { was: pos.get(bv), now: [bv.x, bv.z, bv.s, bv.dwell], v: bv.v, yaw: bv.yaw } });
        }
      }
    }
    const v = [...T.cars.filter((c) => c.park === 0 && c.scale > 0.9).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, l: c.kind === 1 || c.model === 7 ? 7.2 : 4.5, w: 2.1, v: +c.speed.toFixed(1), wt: +c.wait.toFixed(1), m: c.model, k: c.k, t: +c.t.toFixed(2), o: c.out })), ...g.c.tr.vehicles.map((x) => ({ x: x.x, z: x.z, yaw: x.yaw, l: 11, w: 2.6, bus: 1, v: +x.v.toFixed(1), d: +x.dwell.toFixed(1) }))];
    let o = 0;
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      const a = v[i], c = v[j];
      if (obbHit(a, c)) { window.__kinds ||= {}; const kk = (a.bus ? 'B' : a.o !== undefined ? 'O' : 'C') + (c.bus ? 'B' : c.o !== undefined ? 'O' : 'C'); window.__kinds[kk] = (window.__kinds[kk] || 0) + 1; o++; if (window.__ex === undefined || window.__ex.length < 3) (window.__ex ||= []).push([a, c].map((q) => ({ ...q, x: Math.round(q.x), z: Math.round(q.z), yaw: +q.yaw.toFixed(2) }))); }
    }
    worst = Math.max(worst, o); stuck = Math.max(stuck, T.cars.filter((c) => c.wait > 10).length); sum += o; n++; cars += v.length; flow += g.c.st.trafficFlow;
  }
  return { kinds: window.__kinds, nb: window.__nb, ex: undefined, stuck, avgOverlaps: +(sum / n).toFixed(2), worst, avgVehicles: Math.round(cars / n), flow: Math.round(flow / n) };
});
console.log(file, JSON.stringify(r));
await b.close(); srv.close();
