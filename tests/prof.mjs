import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8133);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.goto('http://localhost:8133/');
await p.waitForFunction(() => window.__mc?.game?.c?.st?.pop > 1500, null, { timeout: 120000 });
await p.waitForTimeout(8000);
if (process.env.BRK) { console.log(JSON.stringify(await p.evaluate(new Function(readFileSync('/tmp/brk.js','utf8'))))); process.exit(0); }
const r = await p.evaluate(async () => {
  const g = window.__mc.game, T = {}, wrap = (o, k, name) => { const f = o[k].bind(o); o[k] = (...a) => { const t = performance.now(); const v = f(...a); T[name] = (T[name] || 0) + performance.now() - t; return v; }; };
  wrap(g.traffic, 'update', 'traffic'); wrap(g.citizens, 'update', 'citizens'); wrap(g.live, 'update', 'live'); wrap(g.c.tr, 'update', 'transit');
  wrap(g.ov, 'update', 'objects'); wrap(g.pv, 'update', 'parkView'); wrap(g.tv2, 'update', 'transitView'); wrap(g.rv, 'update', 'roads'); wrap(g.sc, 'updateDayNight', 'daynight');
  const R = g.sc.renderer; let n = 0; const oldR = g.sc.render.bind(g.sc); g.sc.render = () => { const t = performance.now(); oldR(); T.render = (T.render || 0) + performance.now() - t; n++; };
  await new Promise((res) => setTimeout(res, 15000));
  const out = {}; for (const k in T) out[k] = +(T[k] / n).toFixed(2);
  out.frames = n; out.calls = R.info.render.calls; out.tris = R.info.render.triangles; out.pr = R.getPixelRatio(); out.q = g.sc.quality; out.prog = R.info.programs.length; out.geos = R.info.memory.geometries;
  return out;
});
console.log(JSON.stringify(r));
await b.close(); srv.close();
