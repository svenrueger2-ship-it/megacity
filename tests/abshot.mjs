// A/B: render the same frame twice with a change in between (env A = js run before shot 2)
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8136);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:8136/');
await p.waitForFunction(() => window.__mc?.game?.c?.st?.pop > 600, null, { timeout: 200000 }); await p.waitForTimeout(15000);
const urls = await p.evaluate(([pre, a]) => {
  const g = window.__mc.game; document.getElementById('menu').style.display = 'none';
  g.frame = () => {}; // freeze loop
  eval(pre);
  const shot = () => { g.sc.updateDayNight(g.c.tod, g.c.season, g.cam.smoothTarget, g.cam.smoothDist); g.sc.render(); g.sc.render(); return g.sc.renderer.domElement.toDataURL('image/png'); };
  const u1 = shot(); eval(a); const u2 = shot(); return [u1, u2];
}, [process.env.PRE || '', process.env.A || '']);
urls.forEach((u, i) => writeFileSync(`shots/ab-${i}.png`, Buffer.from(u.split(',')[1], 'base64')));
await b.close(); srv.close();
