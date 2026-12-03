// Phone screenshots (landscape like the Android app): menu, game, trays and panels.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8132);
const W = +(process.env.W || 915), H = +(process.env.H || 412);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const pre = process.env.P || 'm';
await p.goto('http://localhost:8132/'); await p.waitForTimeout(12000);
await p.screenshot({ path: `shots/${pre}1-menu.png` });
const clk = async (sel) => { await p.waitForSelector(sel, { state: 'attached', timeout: 60000 }); await p.evaluate((s) => document.querySelector(s).click(), sel); await p.waitForTimeout(1500); };
await clk('#m-new'); await p.screenshot({ path: `shots/${pre}2-new.png` });
await clk('[data-mode="sandbox"]'); await clk('[data-preset="flach"]'); await clk('#ng-go'); await p.waitForTimeout(3000);
await p.evaluate(() => { const { game: g } = window.__mc; const c = g.c; const ox = Math.floor(g.cam.target.x / 8) - 10, oz = Math.floor(g.cam.target.z / 8) - 10;
  for (let k = 0; k <= 18; k += 6) { c.buildRoad(c.roadLine(ox, oz + k, ox + 18, oz + k), 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 18), 1); }
  c.applyZone(ox, oz, ox + 18, oz + 18, 1); for (let z = oz; z < oz + 18; z += 2) { c.placeService('wind', ox - 3, z, 0); c.placeService('tower', ox - 6, z, 0); }
  for (let d = 0; d < 120; d++) g.sim.day(); });
await p.waitForTimeout(3000);
await p.screenshot({ path: `shots/${pre}3-game.png` });
await p.evaluate(() => { const h = window.__mc.hud; h.cat = 'zones'; h.renderTray(); });
await p.waitForTimeout(1200); await p.screenshot({ path: `shots/${pre}4-tray.png` });
await p.evaluate(() => { const h = window.__mc.hud; h.cat = 'verkehr'; h.renderTray(); });
await p.waitForTimeout(1200); await p.screenshot({ path: `shots/${pre}5-traffic.png` });
await p.evaluate(() => { const { game: g } = window.__mc; const b = g.c.buildings.find((x) => x && x.kind === 'zone'); g.select({ kind: 'building', b }); });
await p.waitForTimeout(1200); await p.screenshot({ path: `shots/${pre}6-inspect.png` });
await p.evaluate(() => { window.__mc.hud.openPanel('budget'); });
await p.waitForTimeout(1200); await p.screenshot({ path: `shots/${pre}7-budget.png` });
await p.evaluate(() => { window.__mc.hud.openPanel('weather'); });
await p.waitForTimeout(1200); await p.screenshot({ path: `shots/${pre}8-weather.png` });
console.log('ERR', errs.slice(0, 5));
await b.close(); srv.close();
