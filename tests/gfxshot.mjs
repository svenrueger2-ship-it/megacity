// Graphics check: menu city at several times of day (desktop 'hoch' and phone 'mittel').
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8134);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const mob = !!process.env.MOB;
const p = await b.newPage(mob ? { viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1600, height: 900 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:8134/');
await p.waitForFunction(() => window.__mc?.game?.c?.st?.pop > 600, null, { timeout: 200000 }); await p.waitForTimeout(15000);
await p.evaluate(() => { document.getElementById('menu').style.display = 'none'; const g = window.__mc.game; if (!g.sc.quality.startsWith('m') && !window.__q) {} });
if (process.env.Q) await p.evaluate((q) => window.__mc.game.sc.setQuality(q), process.env.Q);
for (const tod of (process.env.TODS || '10.5,18.6,22').split(',')) {
  await p.evaluate((t) => { const g = window.__mc.game; g.c.tod = +t; g.frame = ((f) => function (dt) { this.c.tod = +t; return f.call(this, dt); })(Object.getPrototypeOf(g).frame); g.cam.dist = 300; g.menuDist = 300; }, tod);
  await p.waitForTimeout(6000);
  await p.screenshot({ path: `shots/g${mob ? 'm' : 'd'}-${tod}.png` });
}
await b.close(); srv.close();
