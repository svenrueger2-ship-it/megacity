import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8135);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() !== 'log') console.log(m.type(), m.text().slice(0, 200)); });
await p.goto('http://localhost:8135/');
await p.waitForFunction(() => window.__mc?.game?.c?.st?.pop > 600, null, { timeout: 200000 }); await p.waitForTimeout(15000);
await p.evaluate(() => { document.getElementById('menu').style.display = 'none'; const g = window.__mc.game; g.c.wx.cur = { type: 'heiter', temp: 20, len: 9 }; const f = Object.getPrototypeOf(g).frame; g.frame = function (dt) { this.c.tod = window.__tod ?? 11; if (window.__season !== undefined) this.c.season = window.__season; this.c.wx.cur.type = 'heiter'; return f.call(this, dt); }; g.cam.dist = g.menuDist = 260; });
const steps = (process.env.STEPS || 'a').split(';;');
for (const s of steps) {
  await p.evaluate((s) => { const g = window.__mc.game; eval(s); }, s === 'a' ? '0' : s);
  await p.waitForTimeout(7000);
  await p.screenshot({ path: `shots/dbg-${steps.indexOf(s)}.png` });
}
await b.close(); srv.close();
