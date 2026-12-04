// Visual effects: GPU point particles (smoke, steam, dust, water spray, sparks), blinking aviation
// lights and bird flocks. Everything is cheap CPU-simulated and drawn in very few draw calls.

import * as THREE from 'three';
import { Geo } from './geo';

const VS = `
attribute float aSize; attribute float aAlpha; attribute vec3 aCol;
varying float vA; varying vec3 vC;
uniform float uScale;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / -mv.z, 0.0, 256.0);
  vA = aAlpha; vC = aCol;
}`;
const FS_SOFT = `
varying float vA; varying vec3 vC;
void main() {
  vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0;
  if (r > 1.0) discard;
  float a = (1.0 - r) * (1.0 - r) * vA;
  gl_FragColor = vec4(vC, a);
}`;

export type PKind = 'smoke' | 'steam' | 'dust' | 'water' | 'spark' | 'leaf';

/** CPU particle system rendered as one THREE.Points */
export class Particles {
  readonly max: number;
  points: THREE.Points;
  private n = 0;
  private p: Float32Array; private v: Float32Array; private age: Float32Array; private life: Float32Array;
  private s0: Float32Array; private s1: Float32Array; private a0: Float32Array; private grav: Float32Array; private drag: Float32Array;
  private pos: THREE.BufferAttribute; private size: THREE.BufferAttribute; private alpha: THREE.BufferAttribute; private col: THREE.BufferAttribute;
  mat: THREE.ShaderMaterial;
  constructor(max = 2500, additive = false) {
    this.max = max;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.life = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage);
    this.size = new THREE.BufferAttribute(new Float32Array(max), 1); this.size.setUsage(THREE.DynamicDrawUsage);
    this.alpha = new THREE.BufferAttribute(new Float32Array(max), 1); this.alpha.setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 3), 3); this.col.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aSize', this.size); g.setAttribute('aAlpha', this.alpha); g.setAttribute('aCol', this.col);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_SOFT, transparent: true, depthWrite: false, uniforms: { uScale: { value: 600 } },
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  get count() { return this.n; }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size0: number, size1: number, color: number | THREE.Color, alpha = 1, grav = 0, drag = 0.3) {
    if (this.n >= this.max) return;
    const i = this.n++, c = color instanceof THREE.Color ? color : _c.set(color);
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = size0; this.s1[i] = size1; this.a0[i] = alpha; this.grav[i] = grav; this.drag[i] = drag;
    this.col.setXYZ(i, c.r, c.g, c.b);
  }
  update(dt: number, wind: number, windDir: number) {
    const wx = Math.cos(windDir) * wind, wz = Math.sin(windDir) * wind;
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.kill(i); continue; }
      const k = i * 3, d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[k] = this.v[k] * d + wx * this.drag[i] * dt; this.v[k + 1] = this.v[k + 1] * d - this.grav[i] * dt; this.v[k + 2] = this.v[k + 2] * d + wz * this.drag[i] * dt;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      const t = this.age[i] / this.life[i];
      this.pos.setXYZ(i, this.p[k], this.p[k + 1], this.p[k + 2]);
      this.size.setX(i, this.s0[i] + (this.s1[i] - this.s0[i]) * t);
      this.alpha.setX(i, this.a0[i] * Math.min(1, t * 6) * (1 - t) * (1 - t) * 1.3);
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    for (const a of [this.pos, this.size, this.alpha, this.col]) { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); }
  }
  private kill(i: number) {
    const j = --this.n; if (i === j) return;
    for (let a = 0; a < 3; a++) { this.p[i * 3 + a] = this.p[j * 3 + a]; this.v[i * 3 + a] = this.v[j * 3 + a]; }
    this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j]; this.a0[i] = this.a0[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j];
    this.col.setXYZ(i, this.col.getX(j), this.col.getY(j), this.col.getZ(j));
  }
  clear() { this.n = 0; this.points.geometry.setDrawRange(0, 0); }
}
const _c = new THREE.Color();

/** bird flocks circling above the city during the day */
export class Birds {
  mesh: THREE.InstancedMesh;
  private flocks: { cx: number; cz: number; r: number; h: number; speed: number; phase: number; n: number; seed: number }[] = [];
  constructor(count = 5, center: [number, number], spread: number) {
    const g = new Geo();
    g.quad([0, 0, 0.25], [0, 0, -0.15], [1.1, 0.15, -0.35], [1.0, 0.15, 0.05], 0x2b2b2b); // right wing (two sided)
    g.quad([1.0, 0.15, 0.05], [1.1, 0.15, -0.35], [0, 0, -0.15], [0, 0, 0.25], 0x2b2b2b);
    const geo = g.build(false);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }), 200);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    for (let f = 0; f < count; f++) {
      const a = f * 2.4, d = spread * (0.15 + 0.5 * ((f * 0.37) % 1));
      this.flocks.push({ cx: center[0] + Math.cos(a) * d, cz: center[1] + Math.sin(a) * d, r: 40 + (f * 23) % 60, h: 45 + (f * 13) % 40, speed: 0.18 + (f % 3) * 0.05, phase: f * 1.7, n: 6 + (f * 5) % 7, seed: f });
    }
  }
  update(time: number, day: number, groundAt: (x: number, z: number) => number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(1.2, 1.2, 1.2);
    let k = 0;
    if (day > 0.25) for (const f of this.flocks) {
      const a = time * f.speed + f.phase;
      const cx = f.cx + Math.sin(time * 0.013 + f.seed) * 60, cz = f.cz + Math.cos(time * 0.011 + f.seed) * 60;
      const g = groundAt(cx, cz);
      for (let b = 0; b < f.n && k < 198; b++) {
        const off = b * 0.09, row = Math.floor((b + 1) / 2), side = b % 2 ? 1 : -1;
        const ab = a - off * 0.6;
        const x = cx + Math.cos(ab) * (f.r + side * row * 2.2), z = cz + Math.sin(ab) * (f.r + side * row * 2.2);
        const y = g + f.h + Math.sin(time * 0.7 + b) * 1.5 + row * 0.6;
        const yaw = -ab;                    // tangent of the circle
        const flap = Math.sin(time * 9 + b * 1.3 + f.seed) * 0.6 + 0.15;
        for (const w of [1, -1]) {
          e.set(0, yaw, w * flap); q.setFromEuler(e);
          m.compose(v.set(x, y, z), q, s.set(w * 1.2, 1.2, 1.2));
          this.mesh.setMatrixAt(k++, m);
        }
      }
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** static points whose brightness is animated (aviation warning lights, beacons) */
export class Blinkers {
  points: THREE.Points;
  private list: { x: number; y: number; z: number; ph: number; col: number; size: number; mode: number }[] = [];
  private pos: THREE.BufferAttribute; private size: THREE.BufferAttribute; private alpha: THREE.BufferAttribute; private col: THREE.BufferAttribute;
  mat: THREE.ShaderMaterial;
  constructor(max = 600) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3); this.size = new THREE.BufferAttribute(new Float32Array(max), 1);
    this.alpha = new THREE.BufferAttribute(new Float32Array(max), 1); this.col = new THREE.BufferAttribute(new Float32Array(max * 3), 3);
    g.setAttribute('position', this.pos); g.setAttribute('aSize', this.size); g.setAttribute('aAlpha', this.alpha); g.setAttribute('aCol', this.col);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_SOFT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 600 } } });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  begin() { this.list = []; }
  /** mode 0 = slow red pulse, 1 = quick flash, 2 = steady, 3 = hazard blinking (bright by day), 4 = steady bright (strobes) */
  add(x: number, y: number, z: number, col = 0xff2a2a, size = 2.2, mode = 0) { if (this.list.length < this.pos.count) this.list.push({ x, y, z, ph: (x * 0.13 + z * 0.07) % 6.28, col, size, mode }); }
  end() {
    this.list.forEach((l, i) => { this.pos.setXYZ(i, l.x, l.y, l.z); _c.set(l.col); this.col.setXYZ(i, _c.r, _c.g, _c.b); this.size.setX(i, l.size); });
    this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.list.length);
  }
  update(time: number, night: number) {
    const vis = 0.25 + night * 0.75;
    this.list.forEach((l, i) => {
      if (l.mode >= 3) { this.alpha.setX(i, l.mode === 3 ? (Math.sin(time * 7 + l.ph) > 0 ? 1 : 0.05) : 1); return; }
      const a = l.mode === 1 ? (Math.sin(time * 6 + l.ph) > 0.85 ? 1 : 0.05) : l.mode === 2 ? 0.8 : 0.15 + 0.85 * Math.max(0, Math.sin(time * 2.2 + l.ph)) ** 3;
      this.alpha.setX(i, a * vis);
    });
    this.alpha.needsUpdate = true;
  }
}
