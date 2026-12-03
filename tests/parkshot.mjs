// Visual test for theme park & zoo: builds a park in sandbox, runs guests, takes screenshots.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(readFileSync('dist/index.html')); }).listen(8125);
const W = +(process.env.W || 1600), H = +(process.env.H || 860);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errs = [];
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:8125/');
await p.waitForTimeout(9000);
const clk = async (sel) => { await p.waitForSelector(sel, { state: 'attached', timeout: 60000 }); await p.evaluate((s) => document.querySelector(s).click(), sel); await p.waitForTimeout(1500); };
await clk('#m-new'); await clk('[data-mode="sandbox"]'); await clk('[data-preset="flach"]'); await clk('#ng-go'); await p.waitForTimeout(1500);
const info = await p.evaluate(() => {
  const { game: g } = window.__mc; const c = g.c, t = c.t;
  let ox = Math.floor(g.cam.target.x / 8) - 18, oz = Math.floor(g.cam.target.z / 8) - 9;
  const log = [];
  const R = (x0, z0, x1, z1, ty) => { const cells = c.roadLine(x0, z0, x1, z1); if (!c.buildRoad(cells, ty)) log.push('road ' + c.roadPlan(cells, ty).reason); };
  const put = (id, x, z, th = 0) => { const b = c.placeService(id, x, z, 0, th); if (!b) log.push(id + ': ' + c.svcPlan(id, x, z, 0).reason); return b; };
  R(ox, oz, ox + 40, oz, 1);
  const gate = put('parkgate', ox + 6, oz + 1, 2);
  R(ox + 6, oz + 3, ox + 6, oz + 11, 4); R(ox + 1, oz + 11, ox + 34, oz + 11, 4); R(ox + 7, oz + 3, ox + 34, oz + 3, 4); R(ox + 20, oz + 4, ox + 20, oz + 10, 4);
  put('ferris', ox + 4, oz + 7, 2); put('foodstall', ox + 5, oz + 4, 1); put('drinkstall', ox + 5, oz + 5, 1); put('toilets', ox + 5, oz + 9); put('icecream', ox + 5, oz + 10, 2);
  put('carousel', ox + 7, oz + 4, 2); put('teacups', ox + 7, oz + 7, 2); put('souvenir', ox + 7, oz + 9, 2);
  put('pirate', ox + 11, oz + 9, 5); put('droptower', ox + 14, oz + 9, 3); put('chairswing', ox + 17, oz + 9, 0); put('bumper', ox + 23, oz + 9, 7); put('stage', ox + 27, oz + 9, 2); put('restaurant', ox + 31, oz + 9, 4);
  put('reptile', ox + 10, oz + 4); put('vetclinic', ox + 13, oz + 4);
  const e1 = c.lz.createEnclosure(ox + 21, oz + 4, ox + 27, oz + 8, 'savanne'); if (!e1) log.push('encl1 ' + c.lz.enclosurePlan(ox + 21, oz + 4, ox + 27, oz + 8).reason);
  const e2 = c.lz.createEnclosure(ox + 29, oz + 4, ox + 34, oz + 8, 'arktis'); if (!e2) log.push('encl2 ' + c.lz.enclosurePlan(ox + 29, oz + 4, ox + 34, oz + 8).reason);
  if (e1) { for (const it of ['feeder', 'water', 'shelter', 'toy']) c.lz.addItem(e1, it); for (let k = 0; k < 4; k++) c.lz.buyAnimal(e1, 'zebra'); c.lz.buyAnimal(e1, 'giraffe', true); c.lz.buyAnimal(e1, 'giraffe', false); }
  if (e2) { for (const it of ['feeder', 'water', 'shelter', 'pond']) c.lz.addItem(e2, it); for (let k = 0; k < 7; k++) c.lz.buyAnimal(e2, 'penguin'); }
  const co = c.lz.startCoaster('steel', ox + 8, oz + 12, 1, 3);
  if (!co) log.push('coaster ' + c.lz.stationPlan('steel', ox + 8, oz + 12, 1).reason);
  else {
    const seq = [['straight', 1], ['up', 1], ['up', 1], ['straight', 1], ['straight', 1], ['straight', 1], ['straight', 1], ['down', 1], ['down', 1], ['down', 0], ['down', 0], ['down', 0], ['straight', 0], ['up', 0], ['up', 0], ['up', 0], ['loop', 0], ['bright', 0], ['bright', 0], ...Array(21).fill(['straight', 0]), ['bright', 0], ['bright', 0]];
    for (const [pc, ch] of seq) { const err = c.lz.appendPiece(co, pc, !!ch); if (err) { log.push('piece ' + pc + ': ' + err); break; } }
    co.open = !!co.stats?.ok;
    log.push('coaster closed ' + co.closed + ' ok ' + co.stats?.ok + ' ' + (co.stats?.fail || '') + ' vmax ' + Math.round(co.stats?.maxSpeed || 0) + ' E ' + co.stats?.excitement.toFixed(1) + ' I ' + co.stats?.intensity.toFixed(1) + ' G ' + co.stats?.maxG.toFixed(2) + ' lat ' + co.stats?.maxLat.toFixed(2));
  }
  if (gate) { const v = c.lz.venueFor(gate); v.staff.janitor = 3; v.staff.mechanic = 2; v.staff.keeper = 2; v.staff.vet = 1; }
  c.st.tourists = 900;
  for (let d = 0; d < 6; d++) g.sim.day();
  c.tod = 13;
  for (let k = 0; k < 900; k++) g.live.update(0.25, 13);
  g.cam.jump((ox + 18) * 8, (oz + 9) * 8, 260); g.cam.pitch = 0.62; g.cam.yaw = 0.5; g.cam.snap();
  const v = gate ? c.lz.venueFor(gate) : null;
  return { log, guests: g.live.guests.length, potential: v?.potential, rating: v?.rating, trains: [...g.live.trains.values()].map((t) => t.phase + ' ' + t.riders.length), animals: c.lz.animals.length, ox, oz };
});
console.log(JSON.stringify(info));
await p.waitForTimeout(4000); await p.screenshot({ path: 'shots/p1-overview.png' });
await p.evaluate(() => { const g = window.__mc.game; g.cam.dist = 120; g.cam.pitch = 0.45; g.cam.yaw = 2.2; g.cam.target.x += 40; g.cam.target.z += 50; });
await p.waitForTimeout(3500); await p.screenshot({ path: 'shots/p2-coaster.png' });
await p.evaluate(({ ox, oz }) => { const g = window.__mc.game; g.cam.jump((ox + 27) * 8, (oz + 6) * 8, 90); g.cam.pitch = 0.6; g.cam.yaw = 0.3; }, info);
await p.waitForTimeout(3500); await p.screenshot({ path: 'shots/p3-zoo.png' });
await p.evaluate(({ ox, oz }) => { const g = window.__mc.game; g.cam.jump((ox + 10) * 8, (oz + 7) * 8, 85); g.cam.pitch = 0.5; g.cam.yaw = -0.4; }, info);
await p.waitForTimeout(3500); await p.screenshot({ path: 'shots/p4-rides.png' });
// close-ups: queue + boarding at flat rides and the coaster station
for (const [n, dx, dz, d, yaw] of [['p4b-cups', 8, 8, 42, -0.5], ['p4c-station', 9.5, 11.5, 40, 0.6], ['p4d-chairs', 17.5, 10, 55, 0.2]]) {
  await p.evaluate(({ ox, oz, dx, dz, d, yaw }) => { const g = window.__mc.game; g.cam.jump((ox + dx) * 8, (oz + dz) * 8, d); g.cam.pitch = 0.55; g.cam.yaw = yaw; }, { ...info, dx, dz, d, yaw });
  await p.waitForTimeout(5000); await p.screenshot({ path: `shots/${n}.png` });
}
// panels
await p.evaluate(() => { const g = window.__mc.game; const gate = g.c.buildings.find((b) => b && b.svc === 'parkgate'); g.select({ kind: 'building', b: gate }); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/p5-venue.png' });
await p.evaluate(() => { const g = window.__mc.game; g.select({ kind: 'coaster', id: g.c.lz.coasters[0].id }); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/p6-coasterstats.png' });
await p.evaluate(({ ox, oz }) => { const g = window.__mc.game; const co = g.c.lz.startCoaster('wood', ox + 2, oz + 12, 0, 1); if (co) { for (const pc of ['straight', 'up', 'up']) g.c.lz.appendPiece(co, pc, true); g.select({ kind: 'coaster', id: co.id }); g.previewPiece('straight', true); g.cam.jump((ox + 2) * 8, (oz + 16) * 8, 110); } }, info);
await p.waitForTimeout(1500); await p.screenshot({ path: 'shots/p7-builder.png' });
await p.evaluate(() => { const g = window.__mc.game; const e = g.c.lz.enclosures[0]; g.select({ kind: 'encl', id: e.id }); window.__mc.hud.pu.buySp = 'lion'; window.__mc.hud.renderPanel(); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/p8-encl.png' });
await p.evaluate(() => { const g = window.__mc.game; const gu = g.live.guests.find((x) => x.thoughts.length) || g.live.guests[0]; if (gu) g.select({ kind: 'guest', id: gu.id }); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/p9-guest.png' });
await p.evaluate(() => { const g = window.__mc.game; g.select({ kind: 'animal', id: g.c.lz.animals[0].id }); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/p10-animal.png' });
await p.evaluate(() => { const hud = window.__mc.hud; hud.g.select(null); hud.cat = 'freizeitpark'; hud.renderTray(); });
await p.waitForTimeout(800); await p.screenshot({ path: 'shots/p11-tray.png' });
console.log('ERRORS', errs.slice(0, 8));
await b.close(); srv.close();
