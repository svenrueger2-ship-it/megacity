// Overlays drawn on the terrain: zones, info views (heat maps), tool previews, brush ring, ghost buildings.

import * as THREE from 'three';
import { N, CELL, ZONE_COLORS } from '../config';
import { City } from '../city/city';

class CellLayer {
  mesh: THREE.Mesh;
  pos: number[] = []; col: number[] = [];
  constructor(public c: City, public lift: number, order: number) {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.renderOrder = order; this.mesh.frustumCulled = false;
  }
  begin() { this.pos = []; this.col = []; }
  cell(x: number, z: number, color: THREE.Color, a: number, inset = 0) {
    const c = this.c, t = c.t;
    const road = c.road[z * N + x] && t.isWater(x, z);
    const h = road ? [1, 1, 1, 1].map(() => c.roadDeck(x, z)) : [t.hv(x, z), t.hv(x + 1, z), t.hv(x + 1, z + 1), t.hv(x, z + 1)];
    const L = this.lift, X0 = x * CELL + inset, X1 = (x + 1) * CELL - inset, Z0 = z * CELL + inset, Z1 = (z + 1) * CELL - inset;
    const p = [[X0, h[0] + L, Z0], [X1, h[1] + L, Z0], [X1, h[2] + L, Z1], [X0, h[3] + L, Z1]];
    for (const k of [0, 3, 2, 0, 2, 1]) { this.pos.push(p[k][0], p[k][1], p[k][2]); this.col.push(color.r, color.g, color.b, a); }
  }
  end() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
}

export type InfoView = '' | 'land' | 'pollution' | 'police' | 'fire' | 'health' | 'school' | 'park' | 'supply' | 'traffic' | 'happy' | 'transit';
export const INFO_VIEWS: { id: InfoView; name: string }[] = [
  { id: 'land', name: 'Grundstückswert' }, { id: 'happy', name: 'Zufriedenheit' }, { id: 'supply', name: 'Strom & Wasser' },
  { id: 'traffic', name: 'Verkehr' }, { id: 'transit', name: 'ÖPNV-Abdeckung' }, { id: 'pollution', name: 'Verschmutzung' }, { id: 'police', name: 'Polizei' },
  { id: 'fire', name: 'Feuerwehr' }, { id: 'health', name: 'Gesundheit' }, { id: 'school', name: 'Bildung' }, { id: 'park', name: 'Parks & Freizeit' },
];

export class Overlay {
  group = new THREE.Group();
  zones: CellLayer; heat: CellLayer; preview: CellLayer;
  ring: THREE.LineLoop;
  ghost: THREE.Mesh;
  private zVer = '';
  showAllZones = false;
  constructor(public c: City) {
    this.zones = new CellLayer(c, 0.18, 3); this.heat = new CellLayer(c, 0.3, 4); this.preview = new CellLayer(c, 0.45, 5);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(65 * 3), 3));
    this.ring = new THREE.LineLoop(rg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, fog: false }));
    this.ring.visible = false; this.ring.renderOrder = 9; this.ring.frustumCulled = false;
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x22c55e, transparent: true, opacity: 0.55, emissive: 0x14532d, depthWrite: false }));
    this.ghost.visible = false; this.ghost.renderOrder = 6;
    this.group.add(this.zones.mesh, this.heat.mesh, this.preview.mesh, this.ring, this.ghost);
  }

  updateZones(terrainVer: number) {
    const c = this.c, key = `${c.zonesVersion}/${c.buildVersion}/${terrainVer}/${this.showAllZones}`;
    if (key === this.zVer) return; this.zVer = key;
    const L = this.zones; L.begin();
    const col = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x, zt = c.zone[i];
      if (zt && c.bld[i] < 0) { col.set(ZONE_COLORS[zt]); L.cell(x, z, col, 0.32, 0.5); }
      else if (zt && this.showAllZones) { col.set(ZONE_COLORS[zt]); L.cell(x, z, col, 0.2, 0.5); }
      else if (this.showAllZones && !c.road[i] && c.acc[i] <= 4 && c.bld[i] < 0 && !c.t.isWater(x, z)) L.cell(x, z, white, 0.08, 0.5);
    }
    L.end();
  }

  /** value per cell → colour ramp */
  updateHeat(view: InfoView, fields: Record<string, Float32Array>, load: Float32Array) {
    const L = this.heat; L.begin();
    if (!view) { L.end(); return; }
    const c = this.c, col = new THREE.Color();
    const ramp = (v: number, good = true) => { // 0..1 → red..yellow..green (or inverse)
      const t = good ? v : 1 - v; col.setHSL(0.33 * Math.max(0, Math.min(1, t)), 0.85, 0.5); return col;
    };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x;
      if (c.t.isWater(x, z) && !c.road[i]) continue;
      if (view === 'traffic') {
        if (!c.road[i] || c.road[i] === 4) continue;
        L.cell(x, z, ramp(Math.min(1, load[i] / 25), false), 0.75, 0.6); continue;
      }
      if (view === 'supply' || view === 'happy') {
        const b = c.building(x, z); if (!b || b.kind !== 'zone') continue;
        if (view === 'supply') { const ok = (b.powered ? 1 : 0) + (b.watered ? 1 : 0); col.set(ok === 2 ? 0x22c55e : ok === 1 ? 0xf59e0b : 0xef4444); L.cell(x, z, col, 0.6, 0.4); }
        else L.cell(x, z, ramp(b.happy / 100), 0.6, 0.4);
        continue;
      }
      const f = fields[view]; if (!f) continue;
      const v = f[i];
      if (view === 'land') L.cell(x, z, ramp(v / 80), 0.45);
      else if (view === 'pollution') { if (v > 0.05) L.cell(x, z, ramp(Math.min(1, v / 6), false), 0.5); }
      else if (view === 'transit') { if (v > 0.02) { col.setHSL(0.6, 0.9, 0.55); L.cell(x, z, col, Math.min(0.65, 0.15 + v * 0.5)); } }
      else if (v > 0.02) { col.setHSL(view === 'park' ? 0.33 : 0.58, 0.8, 0.5); L.cell(x, z, col, Math.min(0.6, 0.15 + v * 0.35)); }
    }
    L.end();
  }

  /** overlays are unlit – dim them at night */
  setLight(l: number) { const k = 0.35 + 0.65 * l; for (const L of [this.zones, this.heat]) (L.mesh.material as THREE.MeshBasicMaterial).color.setScalar(k); }
  setRing(x: number, z: number, r: number, color = 0xffffff) {
    const a = this.ring.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < 65; k++) {
      const ang = (k / 64) * Math.PI * 2, wx = x + Math.cos(ang) * r, wz = z + Math.sin(ang) * r;
      a.setXYZ(k, wx, this.c.t.heightAt(wx, wz) + 0.8, wz);
    }
    a.needsUpdate = true; (this.ring.material as THREE.LineBasicMaterial).color.setHex(color); this.ring.visible = true;
  }
  previewCells(cells: [number, number][], ok: boolean, color?: number) {
    const L = this.preview; L.begin();
    const col = new THREE.Color(color ?? (ok ? 0x34d399 : 0xef4444));
    for (const [x, z] of cells) if (this.c.inside(x, z)) L.cell(x, z, col, 0.55, 0.2);
    L.end();
  }
  clearPreview() { this.preview.begin(); this.preview.end(); this.ring.visible = false; this.ghost.visible = false; }
  setGhost(geo: THREE.BufferGeometry | null, x: number, y: number, z: number, rot: number, ok: boolean) {
    if (!geo) { this.ghost.visible = false; return; }
    if (this.ghost.geometry !== geo) this.ghost.geometry = geo;
    this.ghost.position.set(x, y, z); this.ghost.rotation.y = rot;
    const m = this.ghost.material as THREE.MeshStandardMaterial;
    m.color.setHex(ok ? 0x22c55e : 0xef4444); m.emissive.setHex(ok ? 0x14532d : 0x7f1d1d);
    this.ghost.visible = true;
  }
}
