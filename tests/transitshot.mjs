// Visual test for phase 6: bus line, train, airport, weather.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8127);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 860 } });
const errs = [];
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:8127/'); await p.waitForTimeout(9000);
const clk = async (sel) => { await p.waitForSelector(sel, { state: 'attached', timeout: 60000 }); await p.evaluate((s) => document.querySelector(s).click(), sel); await p.waitForTimeout(1500); };
await clk('#m-new'); await clk('[data-mode="sandbox"]'); await clk('[data-preset="flach"]'); await clk('#ng-go'); await p.waitForTimeout(2500);
const info = await p.evaluate(() => {
  const { game: g } = window.__mc; const c = g.c, t = c.t, N = 256, log = [];
  let ox = Math.floor(g.cam.target.x / 8) - 15, oz = Math.floor(g.cam.target.z / 8) - 15;
  for (let k = 0; k <= 30; k += 6) { c.buildRoad(c.roadLine(ox, oz + k, ox + 30, oz + k), k === 12 ? 2 : 1); c.buildRoad(c.roadLine(ox + k, oz, ox + k, oz + 30), 1); }
  c.applyZone(ox, oz, ox + 12, oz + 30, 1); c.applyZone(ox + 13, oz, ox + 22, oz + 30, 2); c.applyZone(ox + 23, oz, ox + 30, oz + 30, 4);
  for (let z = oz - 6; z < oz + 36; z += 2) { c.placeService('wind', ox - 3, z, 0); c.placeService('tower', ox - 6, z, 0); }
  for (let d = 0; d < 200; d++) g.sim.day();
  const stops = [];
  for (const [x, z] of [[ox + 3, oz + 7], [ox + 3, oz + 19], [ox + 27, oz + 19], [ox + 27, oz + 7]]) { const s = c.placeService('busstop', x, z, 0); if (s) stops.push(s.id); else log.push('stop ' + c.svcPlan('busstop', x, z, 0).reason); }
  if (!c.placeService('busdepot', ox + 14, oz + 1, 0)) log.push('depot ' + c.svcPlan('busdepot', ox + 14, oz + 1, 0).reason);
  const l = c.tr.createLine('bus', stops); l.veh = 5;
  // rail to the map edge, crossing the grid streets
  const rz = oz + 33;
  c.buildRoad(c.roadLine(ox + 4, oz + 30, ox + 4, rz + 4), 1);
  if (!c.buildRoad(c.roadLine(ox - 20, rz, N - 1, rz), 8)) log.push('rail ' + c.roadPlan(c.roadLine(ox - 20, rz, N - 1, rz), 8).reason);
  const st1 = c.placeService('trainstation', ox + 10, rz - 2, 0) || c.placeService('trainstation', ox + 10, rz + 1, 2); if (!st1) log.push('station ' + c.svcPlan('trainstation', ox + 10, rz - 2, 0).reason);
  const st2 = c.placeService('trainstation', ox - 14, rz - 2, 0) || c.placeService('trainstation', ox - 14, rz + 1, 2);
  if (st1 && st2) { const tl = c.tr.createLine('train', [st1.id, st2.id]); tl.veh = 2; log.push('train ' + (c.tr.lineState(tl) || 'ok')); }
  // airport east of town
  let air = null; for (let dz = -10; dz < 30 && !air; dz += 2) { c.buildRoad(c.roadLine(ox + 30, oz + 12, ox + 50, oz + 12), 1); air = c.placeService('airport', ox + 40, oz + 7 + dz * 0, 0); break; }
  if (!air) log.push('airport ' + c.svcPlan('airport', ox + 40, oz + 7, 0).reason);
  c.tod = 15;
  for (let k = 0; k < 400; k++) { g.c.tr.update(0.25); g.traffic.update(0.25); g.citizens.update(0.25, c.tod); }
  g.cam.jump((ox + 15) * 8, (oz + 22) * 8, 260); g.cam.pitch = 0.6; g.cam.yaw = 0.4; g.cam.snap();
  return { log, veh: c.tr.vehicles.length, visitors: c.tr.visitors.map((v) => v.kind), links: c.c ? 0 : Object.entries(c.tr.links()).map(([k, v]) => k + ':' + !!v).join(' '), ox, oz };
});
console.log(JSON.stringify(info));
await p.waitForTimeout(4000); await p.screenshot({ path: 'shots/t1-city.png' });
await p.evaluate(({ ox, oz }) => { const g = window.__mc.game; g.cam.jump((ox + 8) * 8, (oz + 32) * 8, 90); g.cam.pitch = 0.45; g.cam.yaw = 0.9; }, info);
await p.waitForTimeout(3500); await p.screenshot({ path: 'shots/t2-rail.png' });
await p.evaluate(({ ox, oz }) => { const g = window.__mc.game; g.cam.jump((ox + 40) * 8, (oz + 9) * 8, 160); g.cam.pitch = 0.5; g.cam.yaw = -0.6; }, info);
await p.waitForTimeout(3500); await p.screenshot({ path: 'shots/t3-airport.png' });
await p.evaluate(({ ox, oz }) => { const g = window.__mc.game; const c = g.c; c.wx.cur = { type: 'gewitter', temp: 14, len: 4 }; c.wx.version++; g.cam.jump((ox + 15) * 8, (oz + 15) * 8, 180); g.cam.pitch = 0.42; }, info);
await p.waitForTimeout(6000); await p.screenshot({ path: 'shots/t4-rain.png' });
await p.evaluate(() => { const g = window.__mc.game; const c = g.c; c.wx.cur = { type: 'schnee', temp: -4, len: 4 }; c.wx.snowCover = 0.9; c.wx.version++; });
await p.waitForTimeout(7000); await p.screenshot({ path: 'shots/t5-snow.png' });
await p.evaluate(() => { const hud = window.__mc.hud; hud.cat = 'verkehr'; hud.renderTray(); hud.tu.sel = hud.g.c.tr.lines[0]?.id; hud.openPanel('lines'); });
await p.waitForTimeout(1000); await p.screenshot({ path: 'shots/t6-lines.png' });
await p.evaluate(() => { window.__mc.hud.openPanel('weather'); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/t7-weather.png' });
await p.evaluate(() => { window.__mc.hud.openPanel('tourism'); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/t8-tourism.png' });
console.log('ERRORS', errs.slice(0, 8));
await b.close(); srv.close();
