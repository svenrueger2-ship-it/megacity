// Renders phase 6: buses, trams, trains (line + intercity), ferries, cruise ships, planes,
// people waiting at stops, line routes – and the weather: rain, snow, lightning, wet/snowy world.

import * as THREE from 'three';
import { CELL, N, WATER_LEVEL } from '../config';
import type { City } from '../city/city';
import { SVC } from '../city/defs';
import { glowMaterial, snowUniform, wetUniform, windUniform } from './geo';
import { personGeometry } from './objects';
import { vehicleModel } from './transitModels';
import { MODE } from '../transit/defs';
import type { Route } from '../transit/transit';
import { terrainUniforms } from './terrainView';
import type { SceneCtx } from './scene';
import { WEATHER } from '../city/weather';

class Pool {
  mesh: THREE.InstancedMesh; n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, public cap: number, group: THREE.Group) {
    geo.setAttribute('iGlow', new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1));
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    group.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(m: THREE.Matrix4, c: THREE.Color) { if (this.n >= this.cap) return; this.mesh.setMatrixAt(this.n, m); this.mesh.setColorAt(this.n, c); this.n++; }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}

export class TransitView {
  group = new THREE.Group();
  private mat = glowMaterial();
  private p: Record<string, Pool> = {};
  private people: Pool;
  private lineGroup = new THREE.Group();
  private lineKey = '';
  showLines = false;
  highlight = -1;
  // weather
  private rain: THREE.LineSegments; private rainPos: Float32Array;
  private snow: THREE.Points; private snowPos: Float32Array;
  private flashT = 0; private nextFlash = 3;
  thunder: (() => void) | null = null;

  constructor(public c: City, public sc: SceneCtx) {
    for (const [k, cap] of [['bus', 80], ['tram', 60], ['metro', 30], ['loco', 30], ['coach', 120], ['ferry', 20], ['cruise', 4], ['plane', 6]] as [string, number][]) this.p[k] = new Pool(vehicleModel(k), this.mat, cap, this.group);
    this.people = new Pool(personGeometry(0), this.mat, 600, this.group);
    this.group.add(this.lineGroup);
    const RN = 4000; this.rainPos = new Float32Array(RN * 6);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaecbe8, transparent: true, opacity: 0.45, depthWrite: false })); this.rain.frustumCulled = false; this.rain.visible = false;
    const SN = 3500; this.snowPos = new Float32Array(SN * 3);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const cx = cv.getContext('2d')!;
    const gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 32, 32);
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true })); this.snow.frustumCulled = false; this.snow.visible = false;
    this.group.add(this.rain, this.snow);
    for (let i = 0; i < RN; i++) { this.rainPos[i * 6] = Math.random(); }
  }

  update(dt: number, time: number, cam: THREE.Vector3, camDist: number) {
    this.drawVehicles();
    this.drawWaiting();
    this.drawLines();
    this.weather(dt, cam, camDist);
    void time;
  }

  private posAt(r: Route, s: number): [number, number, number] {
    s = ((s % r.total) + r.total) % r.total;
    let lo = 0, hi = r.cells.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.cum[m] <= s) lo = m; else hi = m - 1; }
    const k = lo, t = (s - r.cum[k]) / Math.max(0.01, r.cum[k + 1] - r.cum[k]);
    const x0 = r.pts[k * 2], z0 = r.pts[k * 2 + 1], x1 = r.pts[k * 2 + 2], z1 = r.pts[k * 2 + 3];
    return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, Math.atan2(x1 - x0, z1 - z0)];
  }
  private groundY(x: number, z: number) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), c = this.c;
    if (c.inside(cx, cz) && c.road[cz * N + cx] && c.t.isWater(cx, cz)) return c.roadDeck(cx, cz);
    return c.t.heightAt(x, z);
  }
  private drawVehicles() {
    for (const p of Object.values(this.p)) p.begin();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    const T = this.c.tr;
    for (const veh of T.vehicles) {
      const l = T.lines.find((x) => x.id === veh.line); if (!l) continue;
      col.set(l.color);
      if (l.mode === 'bus' || l.mode === 'tram') {
        q.setFromAxisAngle(up, veh.yaw); m.compose(v.set(veh.x, this.groundY(veh.x, veh.z) + 0.05, veh.z), q, s.set(1, 1, 1)); this.p[l.mode].add(m, col);
      } else if (l.mode === 'metro') {
        // underground: only visible while in a station (open roof)
        if (veh.dwell > 0) { const r = T.route(l); const [x, z, yaw] = this.posAt(r, veh.s); q.setFromAxisAngle(up, yaw); m.compose(v.set(x, this.c.t.heightAt(x, z) - 2.6, z), q, s); this.p.metro.add(m, col); }
      } else if (l.mode === 'train') {
        const r = T.route(l);
        for (let k = 0; k < 4; k++) { const [x, z, yaw] = this.posAt(r, veh.s - k * 16.4); q.setFromAxisAngle(up, yaw); m.compose(v.set(x, this.groundY(x, z) + 0.35, z), q, s); this.p[k ? 'coach' : 'loco'].add(m, k ? white : col); }
      } else if (l.mode === 'ferry') {
        q.setFromAxisAngle(up, veh.yaw); m.compose(v.set(veh.x, WATER_LEVEL, veh.z), q, s); this.p.ferry.add(m, col);
      }
    }
    for (const vi of T.visitors) {
      if (vi.kind === 'train') {
        const k0 = vi.dir;
        for (let k = 0; k < 6; k++) {
          const ss = vi.s - k0 * k * 16.4; if (ss < 0 || ss > vi.total) continue;
          let i = 0; while (i < vi.cum.length - 2 && vi.cum[i + 1] < ss) i++;
          const t = Math.max(0, Math.min(1, (ss - vi.cum[i]) / Math.max(0.01, vi.cum[i + 1] - vi.cum[i])));
          const x = vi.pts[i * 2] + (vi.pts[i * 2 + 2] - vi.pts[i * 2]) * t, z = vi.pts[i * 2 + 1] + (vi.pts[i * 2 + 3] - vi.pts[i * 2 + 1]) * t;
          const yaw = Math.atan2(vi.pts[i * 2 + 2] - vi.pts[i * 2], vi.pts[i * 2 + 3] - vi.pts[i * 2 + 1]) + (k0 < 0 ? Math.PI : 0);
          q.setFromAxisAngle(up, yaw); m.compose(v.set(x, this.groundY(x, z) + 0.35, z), q, s);
          this.p[k ? 'coach' : 'loco'].add(m, k ? white : col.set(0xdc2626));
        }
      } else if (vi.kind === 'ship') {
        q.setFromAxisAngle(up, vi.yaw); m.compose(v.set(vi.x, WATER_LEVEL, vi.z), q, s.set(0.7, 0.7, 0.7)); this.p.cruise.add(m, white); s.set(1, 1, 1);
      } else {
        const climb = (vi as typeof vi & { climb?: number }).climb || 0;
        q.setFromEuler(new THREE.Euler(-climb, vi.yaw, 0, 'YXZ'));
        m.compose(v.set(vi.x, vi.y, vi.z), q, s); this.p.plane.add(m, white);
      }
    }
    for (const p of Object.values(this.p)) p.end();
  }
  private drawWaiting() {
    this.people.begin();
    const T = this.c.tr, m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const SH = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xec4899, 0xf8fafc, 0x334155];
    for (const l of T.lines) {
      const w = T.waiting.get(l.id); if (!w) continue;
      l.stops.forEach((id, k) => {
        const b = this.c.buildings[id]; if (!b) return;
        const n = Math.min(14, w[k]?.length || 0);
        const cx = (b.x + b.w / 2) * CELL, cz = (b.z + b.d / 2) * CELL, yaw = b.rot * Math.PI / 2;
        for (let i = 0; i < n; i++) {
          const lx = ((i * 37) % 9) / 9 * 4 - 2, lz = 1.6 + ((i * 53) % 7) / 7 * 1.6;
          const x = cx + lx * Math.cos(yaw) + lz * Math.sin(yaw), z = cz - lx * Math.sin(yaw) + lz * Math.cos(yaw);
          q.setFromAxisAngle(up, yaw + (i % 3 - 1) * 0.6); m.compose(v.set(x, this.c.t.heightAt(x, z) + 0.15, z), q, s);
          this.people.add(m, col.set(SH[(i + id) % SH.length]));
        }
      });
    }
    this.people.end();
  }
  private drawLines() {
    const T = this.c.tr;
    const key = `${this.showLines}/${this.highlight}/${T.version}/${this.c.roadsVersion}/${this.c.buildVersion}`;
    if (key === this.lineKey) return;
    this.lineKey = key;
    for (const o of [...this.lineGroup.children]) { this.lineGroup.remove(o); (o as THREE.Line).geometry.dispose(); }
    if (!this.showLines && this.highlight < 0) return;
    T.lines.forEach((l, li) => {
      if (!this.showLines && l.id !== this.highlight) return;
      const r = T.route(l); if (!r.ok) return;
      const pts: THREE.Vector3[] = [];
      const off = (li % 4) * 0.6;
      for (let k = 0; k <= r.cells.length; k++) { const x = r.pts[k * 2], z = r.pts[k * 2 + 1]; pts.push(new THREE.Vector3(x + off, this.groundY(x, z) + (l.mode === 'metro' ? 2.5 : 1.6), z + off)); }
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: l.color, depthTest: false, transparent: true, opacity: l.id === this.highlight || this.highlight < 0 ? 0.95 : 0.35, linewidth: 2 }));
      ln.renderOrder = 11; this.lineGroup.add(ln);
    });
  }

  // ------------------------------------------------------------------ weather
  private weather(dt: number, cam: THREE.Vector3, camDist: number) {
    const wx = this.c.wx, w = WEATHER[wx.cur.type], W = this.sc.wx;
    const k = Math.min(1, dt * 1.2);
    W.cloud += (w.cloud - W.cloud) * k; W.fog += (w.fog - W.fog) * k; W.rain += (w.rain - W.rain) * k; W.snow += (w.snow - W.snow) * k;
    snowUniform.value += (wx.snowCover * 0.85 - snowUniform.value) * k; terrainUniforms.uSnowT.value = snowUniform.value;
    wetUniform.value += (Math.min(1, W.rain * 1.3) - wetUniform.value) * k * 0.5; terrainUniforms.uWetT.value = wetUniform.value;
    windUniform.value = 0.6 + w.wind * 2.2;
    // lightning
    this.flashT = Math.max(0, this.flashT - dt * 4);
    if (wx.cur.type === 'gewitter' && (this.nextFlash -= dt) <= 0) { this.flashT = 1; this.nextFlash = 3 + Math.random() * 7; setTimeout(() => this.thunder?.(), 400 + Math.random() * 1200); }
    W.flash = this.flashT > 0.5 ? this.flashT : this.flashT * 0.3;
    // precipitation particles around the camera target
    const R = Math.max(120, Math.min(420, camDist * 0.9)), H = Math.max(90, R * 0.7);
    const rainN = Math.floor(4000 * Math.min(1, W.rain * 1.2) * this.sc.fxScale);
    this.rain.visible = rainN > 30;
    if (this.rain.visible) {
      const P = this.rainPos, fall = 70 * dt, wind = w.wind * 18 * dt, len = 2.4 + R * 0.006;
      for (let i = 0; i < 4000; i++) {
        let x = P[i * 6], y = P[i * 6 + 1], z = P[i * 6 + 2];
        if (i >= rainN) { P[i * 6 + 1] = P[i * 6 + 4] = -1e4; continue; }
        y -= fall; x += wind;
        if (y < cam.y - 10 || Math.abs(x - cam.x) > R || Math.abs(z - cam.z) > R || P[i * 6] < 1.5) { x = cam.x + (Math.random() * 2 - 1) * R; z = cam.z + (Math.random() * 2 - 1) * R; y = cam.y + Math.random() * H; }
        P[i * 6] = x; P[i * 6 + 1] = y; P[i * 6 + 2] = z; P[i * 6 + 3] = x - w.wind * 0.6; P[i * 6 + 4] = y + len; P[i * 6 + 5] = z;
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.rain.material as THREE.LineBasicMaterial).opacity = 0.25 + W.rain * 0.3;
    }
    const snowN = Math.floor(3500 * Math.min(1, W.snow * 1.2) * this.sc.fxScale);
    this.snow.visible = snowN > 30;
    if (this.snow.visible) {
      const P = this.snowPos, t = performance.now() / 1000;
      for (let i = 0; i < 3500; i++) {
        if (i >= snowN) { P[i * 3 + 1] = -1e4; continue; }
        let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        y -= 6 * dt; x += (Math.sin(t + i) * 1.5 + w.wind * 6) * dt; z += Math.cos(t * 0.7 + i) * 1.2 * dt;
        if (y < cam.y - 10 || Math.abs(x - cam.x) > R || Math.abs(z - cam.z) > R || (x === 0 && z === 0)) { x = cam.x + (Math.random() * 2 - 1) * R; z = cam.z + (Math.random() * 2 - 1) * R; y = cam.y + Math.random() * H; }
        P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      }
      (this.snow.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.snow.material as THREE.PointsMaterial).size = 0.45 + R * 0.002;
    }
  }
}
void SVC; void MODE;
