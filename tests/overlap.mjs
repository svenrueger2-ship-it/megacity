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
  const g = window.__mc.game, T = g.traffic; let stuck = 0, worst = 0, sum = 0, n = 0, cars = 0, flow = 0;
  for (let s = 0; s < 40; s++) {
    // advance the simulation directly (fast, independent of the frame rate)
    for (let k = 0; k < 10; k++) { T.update(0.05); g.c.tr.update(0.05); }
    const v = [...T.cars.filter((c) => c.park === 0 && c.scale > 0.9).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, l: 4.5, v: +c.speed.toFixed(1), w: +c.wait.toFixed(1), m: c.model, k: c.k, t: +c.t.toFixed(2) })), ...g.c.tr.vehicles.map((x) => ({ x: x.x, z: x.z, yaw: x.yaw, l: 9, bus: 1, v: +x.v.toFixed(1), d: +x.dwell.toFixed(1) }))];
    let o = 0;
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      const a = v[i], c = v[j], dx = c.x - a.x, dz = c.z - a.z, hx = Math.sin(a.yaw), hz = Math.cos(a.yaw);
      const f = Math.abs(dx * hx + dz * hz), lat = Math.abs(dx * hz - dz * hx);
      if (lat < 1.4 && f < (a.l + c.l) / 2 - 0.6) { o++; if (window.__ex === undefined || window.__ex.length < 3) (window.__ex ||= []).push([a, c].map((q) => ({ ...q, x: Math.round(q.x), z: Math.round(q.z), yaw: +q.yaw.toFixed(2) }))); }
    }
    worst = Math.max(worst, o); stuck = Math.max(stuck, T.cars.filter((c) => c.wait > 10).length); sum += o; n++; cars += v.length; flow += g.c.st.trafficFlow;
  }
  return { ex: window.__ex, stuck, avgOverlaps: +(sum / n).toFixed(2), worst, avgVehicles: Math.round(cars / n), flow: Math.round(flow / n) };
});
console.log(file, JSON.stringify(r));
await b.close(); srv.close();
