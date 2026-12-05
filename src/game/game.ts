// Game: owns world, simulation, views, camera, tools and the main loop.

import * as THREE from 'three';
import { isPath } from '../park/leisure';
import { N, CELL, WORLD, SPEEDS, DAY_SECONDS, CYCLE_SECONDS, ROADS, ZONE_NAMES, WATER_LEVEL, PLOTS, PLOT_CELLS } from '../config';
import { Terrain, MapPreset } from '../world/terrain';
import { City, Building } from '../city/city';
import { Sim } from '../city/sim';
import { Traffic } from '../city/traffic';
import { Citizens } from '../city/citizens';
import { CityLife } from '../city/life';
import { SVC, PROP } from '../city/defs';
import { SceneCtx } from '../render/scene';
import { TerrainView, terrainUniforms, setOwnedPlots } from '../render/terrainView';
import { RoadView } from '../render/roadView';
import { ObjectsView, LOD_DIST } from '../render/objects';
import { timeUniform } from '../render/geo';
const _v2 = new THREE.Vector2();
import { Overlay, InfoView } from '../render/overlay';
import { buildArchetype } from '../render/archetypes';
import { CameraCtl } from './camera';
import { AiBuilder } from './ai';
import { audio } from '../audio';
import { clamp } from '../core/rng';
import { ParkLive } from '../park/live';
import { TransitView } from '../render/transitView';
import { TMode, MODE } from '../transit/defs';
import { ParkView } from '../render/parkView';
import { pieceGeo, V3 } from '../park/coaster';
import { Biome, PieceId, COASTER, BIOME } from '../park/defs';

export type Tool =
  | { kind: 'inspect' }
  | { kind: 'road'; road: number }
  | { kind: 'zone'; zone: number }
  | { kind: 'svc'; id: string; rot: number; theme?: number }
  | { kind: 'coaster'; type: string; rot: number; theme: number }
  | { kind: 'encl'; biome: Biome }
  | { kind: 'line'; mode: TMode; stops: number[] }
  | { kind: 'prop'; id: string; rot: number }
  | { kind: 'terra'; mode: 'raise' | 'lower' | 'smooth' | 'flatten' | 'water'; size: number }
  | { kind: 'trees'; add: boolean; size: number }
  | { kind: 'bulldoze' }
  | { kind: 'roundabout'; road: number }
  | { kind: 'plots' };

export interface Pick { x: number; y: number; z: number; cx: number; cz: number }

export interface GameEvents {
  toast(text: string, kind?: 'info' | 'good' | 'warn' | 'bad'): void;
  select(sel: Selection | null): void;
  preview(text: string, ok: boolean): void;
  tick(): void;
  /** open the transit line manager (optionally highlighting a line) */
  openLines?(id?: number): void;
}
export type Selection = { kind: 'building'; b: Building } | { kind: 'road'; x: number; z: number } | { kind: 'cell'; x: number; z: number } | { kind: 'citizen'; id: number }
  | { kind: 'guest'; id: number } | { kind: 'animal'; id: number } | { kind: 'coaster'; id: number } | { kind: 'encl'; id: number };

export class Game {
  sc: SceneCtx; t = new Terrain(); c: City; sim: Sim; traffic: Traffic; citizens!: Citizens; life!: CityLife;
  /** camera follows this citizen */
  follow = -1;
  /** KI-Baumeister (autopilot) */
  ai = new AiBuilder(this);
  tv!: TerrainView; rv!: RoadView; ov!: ObjectsView; overlay!: Overlay; cam: CameraCtl;
  live!: ParkLive; pv!: ParkView; tv2!: TransitView;
  /** follow a park guest */
  followGuest = -1;
  speed = 1; lastSpeed = 1;
  tool: Tool = { kind: 'inspect' };
  info: InfoView = '';
  terrainVersion = 0;
  time = 0; private dayAcc = 0; private heatAcc = 0; private autosaveAcc = 0;
  running = false; menuMode = false; photo = false; menuDist = 420; fwAcc = 0;
  selected: Selection | null = null;
  ev: GameEvents;
  onAutosave: (() => void) | null = null;
  private dragStart: Pick | null = null; private lastCell = -1; private held: Pick | null = null;
  private ghostGeo = new Map<string, THREE.BufferGeometry>(); // archetype previews (keyed by id)
  private selRing: THREE.Mesh;

  constructor(canvas: HTMLCanvasElement, ev: GameEvents) {
    this.ev = ev;
    this.sc = new SceneCtx(canvas);
    this.cam = new CameraCtl(this.sc.camera, this.t);
    this.c = new City(this.t); this.sim = new Sim(this.c); this.traffic = new Traffic(this.c);
    const rg = new THREE.RingGeometry(0.9, 1, 48); rg.rotateX(-Math.PI / 2);
    this.selRing = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, depthTest: false, fog: false }));
    this.selRing.renderOrder = 10; this.selRing.visible = false;
    this.sc.scene.add(this.selRing);
  }

  // ------------------------------------------------------------------ world setup
  newWorld(seed: number, preset: MapPreset, opts: { name: string; mode: 'sandbox' | 'karriere' }) {
    this.t.generate(seed, preset);
    this.c = new City(this.t);
    this.c.name = opts.name; this.c.mode = opts.mode;
    this.c.money = opts.mode === 'sandbox' ? 0 : 70000;
    this.c.rng.state = seed * 13 + 7;
    this.c.computeAccess();
    this.attach();
    // start view: flattest dry spot near the centre
    let best = { x: WORLD / 2, z: WORLD / 2, s: 1e9 };
    for (let k = 0; k < 400; k++) {
      const x = 60 + ((k * 37) % 136), z = 60 + ((k * 61) % 136);
      if (this.t.isWater(x, z)) continue;
      let s = 0; for (let dz = -4; dz <= 4; dz += 2) for (let dx = -4; dx <= 4; dx += 2) s += this.t.slope(x + dx, z + dz) + (this.t.isWater(x + dx, z + dz) ? 50 : 0);
      s += Math.hypot(x - N / 2, z - N / 2) * 0.05;
      if (s < best.s) best = { x: x * CELL, z: z * CELL, s };
    }
    this.cam.jump(best.x, best.z, 420); this.cam.pitch = 0.75; this.cam.snap();
    if (opts.mode === 'sandbox') this.c.owned.fill(1); else this.c.claimStart(best.x / CELL, best.z / CELL);
    this.undoStack = [];
  }

  /** (re)create views for the current terrain/city */
  attach() {
    const scn = this.sc.scene;
    for (const g of [this.tv?.group, this.rv?.group, this.ov?.group, this.overlay?.group, this.pv?.group, this.tv2?.group]) if (g) {
      scn.remove(g);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry && !this.ghostGeo.has(m.geometry.uuid)) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mt of mats) { for (const v of Object.values(mt)) if (v instanceof THREE.Texture) v.dispose(); mt.dispose(); }
      });
    }
    this.plotsVer = -1;
    this.sim = new Sim(this.c); this.traffic = new Traffic(this.c); this.citizens = new Citizens(this.c, this.traffic); this.follow = -1;
    this.life = new CityLife(this.c, this.traffic); this.life.onNews = (t, k) => this.ev.toast(t, k);
    this.tv = new TerrainView(this.t); this.rv = new RoadView(this.c); this.rv.signals = this.traffic.signals; this.ov = new ObjectsView(this.c, this.traffic, this.citizens); this.ov.life = this.life; this.overlay = new Overlay(this.c);
    this.live = new ParkLive(this.c); this.pv = new ParkView(this.c, this.live); this.followGuest = -1;
    this.ov.running = (b) => this.live.running(b);
    this.ov.riders = (b) => this.live.ridersOf(b);
    this.c.tr.traffic = this.traffic; this.tv2 = new TransitView(this.c, this.sc); this.tv2.thunder = () => audio.sfx('thunder');
    scn.add(this.tv.group, this.rv.group, this.ov.group, this.overlay.group, this.pv.group, this.tv2.group);
    this.sc.outerSea = this.t.preset === 'kueste'; this.sc.outer.position.y = this.sc.outerSea ? -0.4 : 1.2;
    this.sim.updateFields(true);
    this.terrainVersion++;
    this.selected = null; this.selRing.visible = false;
    this.cam.t = this.t;
  }

  /** coverage fields are expensive in big cities: demolitions only mark them, the frame loop refreshes once */
  fieldsDirty = false;
  private lastDel = 0;
  /** one simulated day (+ autopilot) */
  simDay() { this.sim.day(); this.ai.day(); this.ev.tick(); }

  // ------------------------------------------------------------------ loop
  frame(dtReal: number) {
    if (!this.tv) return;
    this.sc.adapt(dtReal);
    if (this.fieldsDirty) { this.fieldsDirty = false; this.sim.updateFields(true); }
    const dt = Math.min(0.1, dtReal);
    this.time += dt; this.sc.time = this.time;
    const c = this.c;
    const gdt = dt * SPEEDS[this.speed];
    if (!this.menuMode && gdt > 0) {
      this.dayAcc += gdt;
      let n = 0;
      while (this.dayAcc >= DAY_SECONDS && n++ < 4) { this.dayAcc -= DAY_SECONDS; this.simDay(); }
      if (!c.todLock) c.tod = (c.tod + gdt * 24 / CYCLE_SECONDS) % 24;
      for (let k = 0, steps = Math.ceil(gdt / 0.1); k < steps; k++) this.traffic.update(gdt / steps);
      this.citizens.update(gdt, c.tod);
      this.life.quality = this.sc.quality; this.life.update(dt, gdt, this.cam.target.x, this.cam.target.z, this.cam.smoothDist);
      this.live.update(gdt, c.tod);
      this.c.tr.update(gdt);
    }
    else if (!this.menuMode) this.life.update(dt, 0, this.cam.target.x, this.cam.target.z, this.cam.smoothDist);
    this.traffic.speedFactor = c.wx.trafficSpeed();
    if (this.menuMode) {
      // living menu background: day/night cycle, traffic and people keep moving, cinematic camera breathing
      c.tod = (c.tod + dt * 24 / 160) % 24;
      for (let k = 0; k < 2; k++) this.traffic.update(dt / 2);
      this.citizens.update(dt, c.tod);
      this.life.quality = this.sc.quality; this.life.update(dt, dt, this.cam.target.x, this.cam.target.z, this.cam.smoothDist);
      this.live.update(dt * 2, c.tod);
      this.c.tr.update(dt);
      if ((c.tod > 20.5 || c.tod < 4) && (this.fwAcc += dt) > 2.8) { this.fwAcc = 0; this.ov.fireworks(this.cam.target.x, this.cam.target.z, 3); }
      this.cam.dist = this.menuDist + Math.sin(this.time * 0.045) * this.menuDist * 0.28;
      this.cam.pitch = 0.5 + Math.sin(this.time * 0.031) * 0.12;
    }
    // continuous tools
    if (this.held && !this.menuMode) this.applyHeld(dt);
    // terrain + objects
    if (this.t.dirty.length) { this.tv.sync(); this.terrainVersion++; }
    this.tv.setSeason(c.season);
    if (this.plotsVer !== c.plotsVersion) { this.plotsVer = c.plotsVersion; setOwnedPlots(c.sandbox ? c.owned.fill(1) : c.owned); }
    this.rv.update(this.terrainVersion); this.rv.tickLights();
    timeUniform.value = this.time;
    { const sz = this.sc.renderer.getDrawingBufferSize(_v2); this.ov.pointScale = sz.y / (2 * Math.tan(this.sc.camera.fov * Math.PI / 360)); }
    this.ov.lodDist = LOD_DIST[this.sc.quality]; this.ov.update(c.season, this.terrainVersion, this.time, dt, this.sc.camera);
    this.overlay.updateZones(this.terrainVersion);
    this.pv.update(this.time, this.sc.night);
    this.tv2.update(dt, this.time, this.cam.target, this.cam.smoothDist);
    { const co = c.lz.editing >= 0 ? c.lz.coasters.find((k) => k.id === c.lz.editing) : null; if (!co || co.closed) { if (this.markerOn) { this.pv.showMarker(null, null); this.markerOn = false; } } else if (!this.markerOn || this.markerVer !== c.lz.version) { this.markerOn = true; this.markerVer = c.lz.version; this.pv.showMarker(c.lz.endOf(co), this.ghostPts); } }
    this.overlay.group.visible = !this.menuMode;
    this.heatAcc += dt;
    if (this.info && this.heatAcc > 1.2) { this.heatAcc = 0; this.refreshHeat(); }
    // camera, lights
    if (!this.menuMode && !this.photo) this.keyboard(dt);
    if (this.followGuest >= 0) { const gg = this.live.guests.find((x) => x.id === this.followGuest); if (gg && gg.state !== 'ride') { this.cam.target.x = gg.x; this.cam.target.z = gg.z; } else if (!gg) this.followGuest = -1; }
    if (this.follow >= 0) {
      const pos = this.citizens.position(this.follow);
      if (pos) { this.cam.target.x = pos.x; this.cam.target.z = pos.z; }
      if (!this.citizens.list.has(this.follow)) this.follow = -1;
    }
    this.cam.update(dt);
    if (this.pov >= 0) this.povCamera();
    this.sc.updateDayNight(c.tod, c.season, this.cam.smoothTarget, this.cam.smoothDist);
    this.overlay.setLight(this.sc.light);
    audio.night = this.sc.night; audio.calm = this.menuMode;
    { const w = c.wx.w, sd = this.cam.smoothDist;
      audio.ambience({ traffic: Math.min(1, (this.traffic.cars.length + this.life.cars.length) / 160 + Math.sqrt(c.st.pop) / 260), near: Math.max(0, Math.min(1, 1 - (sd - 40) / 520)),
        rain: this.sc.wx.rain, snow: this.sc.wx.snow, wind: w.wind, night: this.sc.night, season: c.season }); }
    const wm = this.tv.waterMat.uniforms;
    wm.uTime.value = this.time; wm.uSun.value.copy(this.sc.sunDir); wm.uSunCol.value.copy(this.sc.sun.color); wm.uSky.value.copy(this.sc.horizon);
    wm.uLight.value = 0.25 + 0.75 * this.sc.light; wm.uFrozen.value = c.season === 0 && this.t.preset === 'gebirge' ? 0.6 : 0;
    if (this.selected?.kind === 'building') {
      const b = this.selected.b;
      if (!this.c.buildings[b.id]) this.select(null);
      else { const r = Math.max(b.w, b.d) * CELL * 0.75 + 2; this.selRing.scale.setScalar(r); this.selRing.position.set((b.x + b.w / 2) * CELL, this.t.cellAvg(b.x, b.z) + 0.6, (b.z + b.d / 2) * CELL); this.selRing.visible = true; }
    }
    this.sc.render();
    if (!this.menuMode && c.st && (this.autosaveAcc += dt) > 180) { this.autosaveAcc = 0; this.onAutosave?.(); }
  }
  refreshHeat() {
    const f = this.sim.f;
    this.overlay.updateHeat(this.info, { land: f.land, pollution: f.pollution, police: f.police, fire: f.fire, health: f.health, school: f.school, park: f.park, transit: this.info === 'transit' ? this.c.tr.coverage() : f.park }, this.traffic.load);
  }
  setInfo(v: InfoView) { this.info = v; this.sim.updateFields(true); this.heatAcc = 99; if (!v) this.overlay.updateHeat('', {}, this.traffic.load); }
  setSpeed(i: number) { if (i > 0) this.lastSpeed = i; this.speed = i; }
  togglePause() { this.setSpeed(this.speed ? 0 : this.lastSpeed || 1); }

  // ------------------------------------------------------------------ keyboard camera
  keys = new Set<string>();
  private keyboard(dt: number) {
    const k = this.keys, sp = this.cam.dist * 1.1 * dt * (k.has('Shift') ? 2.5 : 1);
    if (this.follow >= 0 && ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((x) => k.has(x))) this.follow = -1;
    if (k.has('w') || k.has('ArrowUp')) this.cam.move(sp, 0);
    if (k.has('s') || k.has('ArrowDown')) this.cam.move(-sp, 0);
    if (k.has('a') || k.has('ArrowLeft')) this.cam.move(0, -sp);
    if (k.has('d') || k.has('ArrowRight')) this.cam.move(0, sp);
    if (k.has('q')) this.cam.rotate(-1.6 * dt);
    if (k.has('e')) this.cam.rotate(1.6 * dt);
    // R rotates a building in hand – then it must not tilt the camera as well
    if (k.has('r') && !['svc', 'prop', 'coaster'].includes(this.tool.kind)) this.cam.tilt(0.9 * dt);
    if (k.has('f')) this.cam.tilt(-0.9 * dt);
  }

  // ------------------------------------------------------------------ picking
  private ray = new THREE.Raycaster();
  pick(nx: number, ny: number): Pick | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.sc.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    let prev = 0, step = 4;
    for (let s = 0; s < 9000; s += step) {
      const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
      const ground = Math.max(this.t.heightAt(x, z), WATER_LEVEL);
      if (y <= ground) {
        let a = prev, b = s;
        for (let i = 0; i < 14; i++) { const m = (a + b) / 2; const mx = o.x + d.x * m, mz = o.z + d.z * m; if (o.y + d.y * m <= Math.max(this.t.heightAt(mx, mz), WATER_LEVEL)) b = m; else a = m; }
        const px = o.x + d.x * b, pz = o.z + d.z * b;
        if (px < 0 || pz < 0 || px >= WORLD || pz >= WORLD) return null;
        return { x: px, y: o.y + d.y * b, z: pz, cx: Math.floor(px / CELL), cz: Math.floor(pz / CELL) };
      }
      prev = s; step = Math.min(24, 4 + s * 0.004);
    }
    return null;
  }

  // ------------------------------------------------------------------ tools
  setTool(t: Tool) {
    this.tool = t; this.dragStart = null; this.held = null; this.lastCell = -1;
    this.overlay.clearPreview();
    this.overlay.showAllZones = t.kind === 'zone';
    this.tv2 && (this.tv2.showLines = t.kind === 'line');
    terrainUniforms.uGrid.value = t.kind === 'road' || t.kind === 'zone' || t.kind === 'svc' || t.kind === 'roundabout' || t.kind === 'coaster' || t.kind === 'encl' ? 1 : 0;
    terrainUniforms.uPlotTool.value = t.kind === 'plots' ? 1 : 0;
    if (t.kind !== 'inspect') this.select(null);
    this.ev.preview('', true);
  }
  rotateTool() { const t = this.tool; if (t.kind === 'svc' || t.kind === 'prop' || t.kind === 'coaster') { t.rot = (t.rot + 1) % 4; if (this.hoverP) this.hover(this.hoverP); } }
  private hoverP: Pick | null = null;

  hover(p: Pick | null) {
    this.hoverP = p;
    if (!p) { if (!this.dragStart) this.overlay.clearPreview(); return; }
    if (this.tool.kind === 'inspect') { this.deleteHint(p); return; }
    terrainUniforms.uCursor.value.set(p.x, p.y, p.z);
    const t = this.tool;
    if (this.dragStart) { this.dragPreview(p); return; }
    if (t.kind === 'terra' || t.kind === 'trees') this.overlay.setRing(p.x, p.z, t.size * CELL, t.kind === 'trees' ? (t.add ? 0x86efac : 0xfca5a5) : 0xffffff);
    else if (t.kind === 'svc') this.svcPreview(p);
    else if (t.kind === 'coaster') {
      const plan = this.c.lz.stationPlan(t.type, p.cx, p.cz, t.rot);
      this.overlay.previewCells(plan.cells, plan.ok);
      const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][t.rot], ex = p.cx + fx + fz, ez = p.cz + fz - fx;
      const on = this.c.inside(ex, ez) && isPath(this.c.road[ez * N + ex]);
      this.overlay.setRing((ex + 0.5) * CELL, (ez + 0.5) * CELL, 3.2, on ? 0x22d3ee : 0xf59e0b);
      this.ev.preview(plan.ok ? `Station ${COASTER[t.type].name} · ${this.money(plan.cost)} · R dreht die Fahrtrichtung · ${on ? 'Eingang am Weg' : 'Eingang (Ring) mit Weg verbinden'}` : plan.reason, plan.ok);
    } else if (t.kind === 'line') {
      const b = this.c.building(p.cx, p.cz), M = MODE[t.mode];
      const ok = this.c.tr.isStop(b, t.mode);
      if (b) { const cells: [number, number][] = []; for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) cells.push([x, z]); this.overlay.previewCells(cells, ok); } else this.overlay.previewCells([], true);
      this.ev.preview(t.stops.length && b && b.id === t.stops[0] && t.stops.length >= 2 ? `Klick schließt die ${M.line} (${t.stops.length} Halte)` : ok ? `${SVC[b!.svc].name} als Halt ${t.stops.length + 1} hinzufügen` : `${M.line}: ${SVC[M.stop].name} anklicken (Enter = fertig)`, ok || !b);
    } else if (t.kind === 'encl') { this.overlay.previewCells([[p.cx, p.cz]], true, BIOME[t.biome].ground); this.ev.preview('Gehege aufziehen (mind. 3 × 3 Felder, an einem Besucherweg)', true); }
    else if (t.kind === 'roundabout') {
      const plan = this.c.roundaboutPlan(p.cx, p.cz, t.road);
      this.overlay.previewCells(plan.cells, !plan.reason);
      this.ev.preview(plan.reason || `Kreisverkehr · ${this.money(plan.cost)}`, !plan.reason);
    } else if (t.kind === 'plots') {
      const pl = this.c.plotOf(p.cx, p.cz), px = (pl % PLOTS) * PLOT_CELLS, pz = ((pl / PLOTS) | 0) * PLOT_CELLS;
      const own = this.c.owned[pl] === 1, can = !own && this.c.plotNeighbourOwned(pl);
      const cells: [number, number][] = [];
      for (let k = 0; k < PLOT_CELLS; k++) cells.push([px + k, pz], [px + k, pz + PLOT_CELLS - 1], [px, pz + k], [px + PLOT_CELLS - 1, pz + k]);
      this.overlay.previewCells(cells, own || can, own ? 0x38bdf8 : undefined);
      this.ev.preview(own ? 'Dein Grundstück · tippen zum Verkaufen (nur wenn leer, 50 % zurück)' : can ? `Grundstück kaufen · ${this.money(this.c.nextPlotPrice())}` : 'Nur Grundstücke direkt neben deinem Gebiet', own || can);
    }
    else if (t.kind === 'road' || t.kind === 'zone' || t.kind === 'bulldoze') this.overlay.previewCells([[p.cx, p.cz]], true, t.kind === 'bulldoze' ? 0xef4444 : undefined);
    else if (t.kind === 'prop') this.overlay.setRing(p.x, p.z, 2, 0xfde68a);
  }
  private svcPreview(p: Pick) {
    const t = this.tool as Extract<Tool, { kind: 'svc' }>;
    const plan = this.c.svcPlan(t.id, p.cx, p.cz, t.rot);
    const cells: [number, number][] = [];
    for (let z = plan.z; z < plan.z + plan.d; z++) for (let x = plan.x; x < plan.x + plan.w; x++) cells.push([x, z]);
    this.overlay.previewCells(cells, plan.ok);
    const gk = `s_${t.id}_${SVC[t.id].pk ? (t.theme || 0) : 0}`;
    let g = this.ghostGeo.get(gk); if (!g) { g = buildArchetype(gk); this.ghostGeo.set(gk, g); }
    const cx = (plan.x + plan.w / 2) * CELL, cz = (plan.z + plan.d / 2) * CELL;
    this.overlay.setGhost(g, cx, this.t.cellAvg(Math.max(0, plan.x), Math.max(0, plan.z)) + 0.05, cz, t.rot * Math.PI / 2, plan.ok);
    const s = SVC[t.id];
    let entTxt = '';
    if (plan.ent >= 0) {
      const on = isPath(this.c.road[plan.ent]);
      this.overlay.setRing(((plan.ent % N) + 0.5) * CELL, (((plan.ent / N) | 0) + 0.5) * CELL, 3.2, on ? 0x22d3ee : 0xf59e0b);
      entTxt = on ? ' · Eingang am Weg' : ' · Eingang (Ring) mit Weg verbinden';
    }
    this.ev.preview(plan.ok ? `${s.name} · ${this.money(s.cost)} · ${this.money(s.upkeep)}/Monat${entTxt}` : plan.reason, plan.ok);
  }
  private dragPreview(p: Pick) {
    const t = this.tool, s = this.dragStart!;
    if (t.kind === 'road') {
      const cells = this.c.roadLine(s.cx, s.cz, p.cx, p.cz);
      const plan = this.c.roadPlan(cells, t.road);
      this.overlay.previewCells(cells, plan.ok);
      this.ev.preview(plan.ok ? `${ROADS[t.road].name} · ${cells.length} Felder · ${this.money(plan.cost)}${plan.bridge ? ` · Brücke ${plan.bridge}` : ''}` : plan.reason, plan.ok);
    } else if (t.kind === 'encl') {
      const cells: [number, number][] = [];
      for (let z = Math.min(s.cz, p.cz); z <= Math.max(s.cz, p.cz); z++) for (let x = Math.min(s.cx, p.cx); x <= Math.max(s.cx, p.cx); x++) cells.push([x, z]);
      const plan = this.c.lz.enclosurePlan(s.cx, s.cz, p.cx, p.cz);
      this.overlay.previewCells(cells, plan.ok, plan.ok ? BIOME[t.biome].ground : undefined);
      this.ev.preview(plan.ok ? `Gehege ${BIOME[t.biome].name} · ${Math.abs(p.cx - s.cx) + 1} × ${Math.abs(p.cz - s.cz) + 1} Felder · ${this.money(plan.cost)}` : plan.reason, plan.ok);
    } else if (t.kind === 'zone') {
      const cells: [number, number][] = [];
      for (let z = Math.min(s.cz, p.cz); z <= Math.max(s.cz, p.cz); z++) for (let x = Math.min(s.cx, p.cx); x <= Math.max(s.cx, p.cx); x++) if (this.c.inside(x, z) && this.c.zoneable(x, z, t.zone)) cells.push([x, z]);
      const plan = this.c.zoneRect(s.cx, s.cz, p.cx, p.cz, t.zone);
      this.overlay.previewCells(cells, !plan.reason, t.zone ? undefined : 0xf87171);
      this.ev.preview(plan.reason || `${t.zone ? ZONE_NAMES[t.zone] : 'Zonen entfernen'} · ${plan.cells} Felder${plan.cost ? ' · ' + this.money(plan.cost) : ''}`, !plan.reason);
    }
  }

  down(p: Pick | null) {
    if (!p) return;
    const t = this.tool;
    if (t.kind === 'road' || t.kind === 'zone' || t.kind === 'encl') { this.dragStart = p; this.dragPreview(p); }
    else if (t.kind === 'terra' || t.kind === 'trees') { this.pushUndo(t.kind === 'terra' ? 'Landschaftsbau' : 'Bäume'); this.held = p; this.applyHeld(0.08); }
    else if (t.kind === 'bulldoze') { this.pushUndo('Abriss'); this.lastCell = -1; this.bulldoze(p); this.held = p; }
  }
  move(p: Pick | null, isDown: boolean) {
    if (!p) return;
    this.hover(p);
    if (!isDown) return;
    if (this.held) { this.held = p; if (this.tool.kind === 'bulldoze') this.bulldoze(p); }
  }
  up(p: Pick | null) {
    const t = this.tool, s = this.dragStart;
    this.held = null; this.endHeld();
    if (s && p) {
      if (t.kind === 'road') {
        const cells = this.c.roadLine(s.cx, s.cz, p.cx, p.cz);
        const plan = this.c.roadPlan(cells, t.road);
        if (plan.ok) { this.pushUndo(ROADS[t.road].name); this.c.buildRoad(cells, t.road); this.traffic.roadsChanged(); this.ev.tick(); audio.sfx('road'); }
        else { this.ev.toast(plan.reason, 'warn'); audio.sfx('error'); }
      } else if (t.kind === 'encl') {
        const plan = this.c.lz.enclosurePlan(s.cx, s.cz, p.cx, p.cz);
        if (!plan.ok) { this.ev.toast(plan.reason, 'warn'); audio.sfx('error'); }
        else { this.pushUndo('Gehege'); const e = this.c.lz.createEnclosure(s.cx, s.cz, p.cx, p.cz, t.biome); audio.sfx('build'); this.ev.tick(); if (e) { this.setTool({ kind: 'inspect' }); this.select({ kind: 'encl', id: e.id }); this.ev.toast('Gehege gebaut – jetzt Futterstelle, Wasser und Tiere hinzufügen', 'good'); } }
      } else if (t.kind === 'zone') {
        const plan = this.c.zoneRect(s.cx, s.cz, p.cx, p.cz, t.zone);
        if (plan.reason) { this.ev.toast(plan.reason, 'warn'); audio.sfx('error'); } else { this.pushUndo('Zonen'); this.c.applyZone(s.cx, s.cz, p.cx, p.cz, t.zone); this.ev.tick(); audio.sfx(t.zone ? 'zone' : 'bulldoze'); }
      }
    }
    this.dragStart = null;
    this.ev.preview('', true);
    if (p) this.hover(p); else this.overlay.clearPreview();
  }
  tap(p: Pick | null) {
    const t = this.tool;
    if (!p) return;
    if (t.kind === 'inspect') { this.inspect(p); return; }
    if (t.kind === 'roundabout') {
      const plan = this.c.roundaboutPlan(p.cx, p.cz, t.road);
      if (plan.reason) { this.ev.toast(plan.reason, 'warn'); audio.sfx('error'); return; }
      this.pushUndo('Kreisverkehr'); this.c.placeRoundabout(p.cx, p.cz, t.road); this.traffic.roadsChanged(); this.sim.updateFields(true); this.ev.tick(); audio.sfx('road');
      return;
    }
    if (t.kind === 'plots') {
      const pl = this.c.plotOf(p.cx, p.cz);
      const own = this.c.owned[pl] === 1;
      if (!own) this.pushUndo('Grundstückskauf');
      const err = own ? this.c.sellPlot(pl) : this.c.buyPlot(pl);
      if (err) { this.ev.toast(err, 'warn'); audio.sfx('error'); if (!own) this.undoStack.pop(); } else { audio.sfx(own ? 'bulldoze' : 'chime'); this.ev.tick(); }
      this.hover(p);
      return;
    }
    if (t.kind === 'line') {
      const b = this.c.building(p.cx, p.cz);
      if (!this.c.tr.isStop(b, t.mode)) { this.ev.toast(`Hier ist keine ${SVC[MODE[t.mode].stop].name}`, 'warn'); audio.sfx('error'); return; }
      if (t.stops.length >= 2 && b!.id === t.stops[0]) { this.finishLine(); return; }
      if (t.stops[t.stops.length - 1] === b!.id) return;
      t.stops.push(b!.id); audio.sfx('click'); this.ev.tick();
      return;
    }
    if (t.kind === 'coaster') {
      const plan = this.c.lz.stationPlan(t.type, p.cx, p.cz, t.rot);
      if (!plan.ok) { this.ev.toast(plan.reason, 'warn'); audio.sfx('error'); return; }
      this.pushUndo('Achterbahn-Station');
      const co = this.c.lz.startCoaster(t.type, p.cx, p.cz, t.rot, t.theme);
      if (co) { audio.sfx('build'); this.setTool({ kind: 'inspect' }); this.select({ kind: 'coaster', id: co.id }); this.ev.tick(); }
      return;
    }
    if (t.kind === 'svc') {
      this.pushUndo(SVC[t.id].name);
      const b = this.c.placeService(t.id, p.cx, p.cz, t.rot, t.theme || 0);
      if (b) { this.ev.toast(`${SVC[t.id].name} gebaut`, 'good'); this.sim.updateFields(true); if (this.info) this.refreshHeat(); this.ev.tick(); audio.sfx('build'); }
      else { this.undoStack.pop(); this.ev.toast(this.c.svcPlan(t.id, p.cx, p.cz, t.rot).reason, 'warn'); audio.sfx('error'); }
      this.svcPreview(p);
    } else if (t.kind === 'prop') {
      this.pushUndo(PROP[t.id].name);
      if (this.c.placeProp(t.id, p.x, p.z, t.rot * Math.PI / 2 + (Math.random() - 0.5) * 0.3)) { this.ev.tick(); audio.sfx('place'); }
      else { this.undoStack.pop(); this.ev.toast(this.c.canAfford(PROP[t.id].cost) ? 'Hier nicht möglich' : 'Nicht genug Geld', 'warn'); }
    }
  }
  /** what the Delete key would remove at this spot (decoration first, then building, road, trees) */
  private deletable(p: Pick): { cells: [number, number][]; prop: ReturnType<City['propNear']>; label: string } | null {
    const c = this.c, prop = c.propNear(p.x, p.z);
    if (prop) return { cells: [], prop, label: PROP[prop.type].name };
    if (!c.inside(p.cx, p.cz)) return null;
    const co = c.lz.coasterAt(p.cx, p.cz);
    if (co) { const cells: [number, number][] = []; for (const [k, l] of c.lz.track) if (l.some((e) => e.id === co.id)) cells.push([k % N, (k / N) | 0]); return { cells, prop: null, label: co.name }; }
    const en = c.lz.enclosureAt(p.cx, p.cz);
    if (en) { const cells: [number, number][] = []; for (let z = en.z0; z <= en.z1; z++) for (let x = en.x0; x <= en.x1; x++) cells.push([x, z]); return { cells, prop: null, label: en.name }; }
    const b = c.building(p.cx, p.cz);
    if (b) { const cells: [number, number][] = []; for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++) cells.push([x, z]); return { cells, prop: null, label: b.kind === 'svc' ? SVC[b.svc].name : 'Gebäude' }; }
    const i = p.cz * N + p.cx;
    if (c.road[i]) return { cells: [[p.cx, p.cz]], prop: null, label: ROADS[c.road[i]].name };
    if (this.t.trees[i]) return { cells: [[p.cx, p.cz]], prop: null, label: 'Bäume' };
    return null;
  }
  /** hover feedback in the default tool: mark what "Entf" would delete */
  private deleteHint(p: Pick) {
    const d = this.deletable(p);
    if (!d) { this.overlay.clearPreview(); return; }
    if (d.prop) { this.overlay.previewCells([], true); this.overlay.setRing(d.prop.x, d.prop.z, 2.2, 0xef4444); }
    else { this.overlay.ring.visible = false; this.overlay.previewCells(d.cells, false); }
  }
  /** Delete key: remove the object under the mouse */
  deleteAtCursor() {
    const p = this.hoverP; if (!p || this.menuMode || this.photo) return;
    const d = this.deletable(p); if (!d) return;
    // rapid presses (or a held key) form one undo step and never queue up heavy work
    const now = performance.now();
    if (now - this.lastDel < 70) return;
    const merge = now - this.lastDel < 900 && this.undoStack[this.undoStack.length - 1]?.label === 'Entfernen';
    this.lastDel = now;
    if (!merge) this.pushUndo('Entfernen');
    const msg = d.prop ? this.c.removeProp(d.prop) : this.c.bulldozeCell(p.cx, p.cz);
    if (!msg) { if (!merge) this.undoStack.pop(); return; }
    this.traffic.roadsChanged(); this.fieldsDirty = true;
    if (this.selected?.kind === 'building' && !this.c.buildings[this.selected.b.id]) this.select(null);
    this.ev.toast(msg, 'info'); this.ev.tick(); audio.sfx('bulldoze');
    this.hover(p);
  }

  private bulldoze(p: Pick) {
    const i = p.cz * N + p.cx; if (i === this.lastCell) return; this.lastCell = i;
    const r = this.c.bulldozeCell(p.cx, p.cz);
    if (r) { this.traffic.roadsChanged(); this.fieldsDirty = true; this.ev.tick(); audio.sfx('bulldoze'); }
  }
  private applyHeld(dt: number) {
    const t = this.tool, p = this.held!;
    if (t.kind === 'terra') {
      const c = this.c;
      const locked = (vx: number, vz: number) => {
        for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const x = vx + dx, z = vz + dz; if (c.inside(x, z) && (c.road[z * N + x] || c.bld[z * N + x] >= 0 || !c.ownedCell(x, z))) return true; }
        return false;
      };
      if (!c.canAfford(50)) { this.ev.toast('Nicht genug Geld', 'warn'); this.held = null; return; }
      const mode = t.mode === 'water' ? 'flatten' : t.mode;
      if (!this.flattenTarget || t.mode !== 'flatten') this.flattenTarget = this.t.heightAt(p.x, p.z);
      const target = t.mode === 'water' ? WATER_LEVEL - 3.5 : this.flattenTarget;
      const strength = { raise: 9, lower: 9, smooth: 5, flatten: 6, water: 7 }[t.mode] * dt * 4;
      const vol = this.t.brush(p.x, p.z, t.size, mode, strength, target, locked);
      c.spend(Math.round(vol * 0.08));
      this.overlay.setRing(p.x, p.z, t.size * CELL);
    } else if (t.kind === 'trees') {
      const k = p.cz * N + p.cx; if (k === this.lastCell && !t.add) return; this.lastCell = k;
      if (t.add && !this.c.canAfford(20)) return;
      const n = this.t.treeBrush(p.x, p.z, t.size, t.add, (x, z) => !this.c.road[z * N + x] && this.c.bld[z * N + x] < 0 && this.c.ownedCell(x, z));
      if (t.add) this.c.spend(n * 20);
      this.overlay.setRing(p.x, p.z, t.size * CELL, t.add ? 0x86efac : 0xfca5a5);
    }
  }
  private flattenTarget = 0;
  private plotsVer = -1;

  // ------------------------------------------------------------------ undo (Strg+Z)
  undoStack: { road: Uint8Array; zone: Uint8Array; bld: Int32Array; buildings: string; props: string; trees: Uint8Array; h: Float32Array; money: number; owned: Uint8Array; tunnelH: Float32Array; nextProp: number; lz: string; tr: string; label: string }[] = [];
  pushUndo(label: string) {
    const c = this.c, t = this.t;
    this.undoStack.push({ road: c.road.slice(), zone: c.zone.slice(), bld: c.bld.slice(), buildings: JSON.stringify(c.buildings, (k, v) => (k === 'why' ? undefined : v)), props: JSON.stringify(c.props), trees: t.trees.slice(), h: t.h.slice(), money: c.money, owned: c.owned.slice(), tunnelH: c.tunnelH.slice(), nextProp: c.nextProp, lz: JSON.stringify(c.lz.toJSON()), tr: JSON.stringify(c.tr.toJSON()), label });
    if (this.undoStack.length > 12) this.undoStack.shift();
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) { this.ev.toast('Nichts zum Rückgängigmachen', 'info'); return; }
    const c = this.c, t = this.t;
    c.road.set(s.road); c.zone.set(s.zone); c.bld.set(s.bld); c.buildings = JSON.parse(s.buildings); for (const b of c.buildings) if (b && !b.why) b.why = []; c.props = JSON.parse(s.props); c.nextProp = s.nextProp;
    t.trees.set(s.trees); t.h.set(s.h); c.owned.set(s.owned); c.tunnelH.set(s.tunnelH); c.lz.load(JSON.parse(s.lz)); c.tr.load(JSON.parse(s.tr));
    if (!c.sandbox) c.money = s.money;
    c.roadsVersion++; c.zonesVersion++; c.buildVersion++; c.propsVersion++; c.plotsVersion++;
    t.markDirty(0, 0, N - 1, N - 1); t.treesDirty = true;
    c.computeAccess(); this.traffic.roadsChanged(); this.sim.updateFields(true);
    this.select(null);
    this.ev.toast(`Rückgängig: ${s.label}`, 'info'); this.ev.tick();
  }
  endHeld() { this.flattenTarget = 0; }

  inspect(p: Pick) {
    const gu = this.live.nearestGuest(p.x, p.z, 3);
    if (gu) { this.select({ kind: 'guest', id: gu.id }); return; }
    const an = this.live.nearestAnimal(p.x, p.z, 4);
    if (an >= 0) { this.select({ kind: 'animal', id: an }); return; }
    if (this.c.inside(p.cx, p.cz)) {
      const co = this.c.lz.coasterAt(p.cx, p.cz); if (co) { this.select({ kind: 'coaster', id: co.id }); return; }
      const en = this.c.lz.enclosureAt(p.cx, p.cz); if (en) { this.select({ kind: 'encl', id: en.id }); return; }
    }
    const ci = this.citizens.nearest(p.x, p.z, 4.5);
    if (ci) { this.select({ kind: 'citizen', id: ci.id }); return; }
    const b = this.c.building(p.cx, p.cz);
    if (b) this.select({ kind: 'building', b });
    else if (this.c.road[p.cz * N + p.cx]) this.select({ kind: 'road', x: p.cx, z: p.cz });
    else this.select({ kind: 'cell', x: p.cx, z: p.cz });
  }
  select(s: Selection | null) {
    this.selected = s;
    if (!s || s.kind !== 'building') this.selRing.visible = false;
    if (!s || s.kind !== 'citizen') this.follow = -1;
    if (!s || s.kind !== 'guest') this.followGuest = -1;
    if (s?.kind === 'coaster') { this.c.lz.editing = s.id; this.markerVer = -1; } else if (this.c.lz.editing >= 0) { this.c.lz.editing = -1; this.ghostPts = null; }
    this.ev.select(s);
  }

  // ------------------------------------------------------------------ coaster builder
  private markerOn = false; private markerVer = -1; private ghostPts: V3[] | null = null;
  /** show the next piece as a yellow line (null clears) */
  previewPiece(id: PieceId | null, chain: boolean) {
    const co = this.c.lz.coasters.find((k) => k.id === this.c.lz.editing);
    if (!co || !id) { this.ghostPts = null; this.markerVer = -1; return; }
    const pg = pieceGeo(id, this.c.lz.endOf(co), chain);
    this.ghostPts = pg ? Array.from({ length: 25 }, (_, i) => pg.pos(i / 24)) : null; this.markerVer = -1;
  }
  addPiece(id: PieceId, chain: boolean): string {
    const co = this.c.lz.coasters.find((k) => k.id === this.c.lz.editing); if (!co) return 'Keine Achterbahn ausgewählt';
    const err = this.c.lz.appendPiece(co, id, chain);
    if (err) { audio.sfx('error'); return err; }
    audio.sfx('road'); this.ghostPts = null; this.markerVer = -1;
    if (co.closed) { audio.sfx('chime'); this.ev.toast(`${co.name}: Strecke geschlossen! Testfahrt läuft …`, 'good'); this.live.testRun(co); }
    this.ev.tick();
    return '';
  }

  /** finish the line being drawn with the line tool */
  finishLine() {
    const t = this.tool; if (t.kind !== 'line') return;
    if (t.stops.length < 2) { this.ev.toast('Mindestens 2 Haltestellen anklicken', 'warn'); return; }
    this.pushUndo('Linie');
    const l = this.c.tr.createLine(t.mode, t.stops.slice());
    const why = this.c.tr.lineState(l);
    audio.sfx(why ? 'error' : 'chime');
    this.ev.toast(why ? `${l.name} angelegt – ${why}` : `${l.name} fährt mit ${l.veh} Fahrzeugen`, why ? 'warn' : 'good');
    this.setTool({ kind: 'inspect' }); this.ev.openLines?.(l.id);
  }

  /** coaster ride camera (POV) */
  pov = -1;
  setPov(id: number) {
    this.pov = id;
    if (id < 0) { this.sc.camera.up.set(0, 1, 0); this.sc.camera.fov = 50; this.sc.camera.updateProjectionMatrix(); }
    else { this.sc.camera.fov = 75; this.sc.camera.updateProjectionMatrix(); }
  }
  private povCamera() {
    const tr = this.live.trains.get(this.pov);
    if (!tr) { this.setPov(-1); return; }
    const L = tr.lane, n = L.p.length, T = COASTER[tr.co.type];
    const s = tr.phase === 'load' ? (T.cars - 1) * 2.6 + 1.5 : tr.s;
    const i = Math.min(n - 1, Math.floor(((s % L.total) + L.total) % L.total / L.total * n)), j = Math.min(n - 1, i + 14);
    const p = L.p[i], up = L.up[i], q = L.p[j], u2 = L.up[j];
    const cam = this.sc.camera;
    cam.position.set(p[0] + up[0] * 1.7, p[1] + up[1] * 1.7, p[2] + up[2] * 1.7);
    cam.up.set(up[0], up[1], up[2]);
    cam.lookAt(q[0] + u2[0] * 1.2, q[1] + u2[1] * 1.2, q[2] + u2[2] * 1.2);
    this.cam.target.x = p[0]; this.cam.target.z = p[2];
  }

  money(v: number) { return (this.c.sandbox ? '' : '') + Math.round(v).toLocaleString('de-DE') + ' €'; }
  /** remove trees/flatten under farms etc. is handled by sim; helper for UI */
  clampSize(s: number) { return clamp(s, 1, 8); }
}
