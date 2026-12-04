// Small procedural geometry builder: boxes, roofs, cylinders with vertex colours and a "glow" attribute
// (windows that light up at night). Everything is merged into one non-indexed BufferGeometry.

import * as THREE from 'three';

export class Geo {
  /** high detail (near LOD) */
  hi = true;
  constructor(hi = true) { this.hi = hi; }
  pos: number[] = []; nor: number[] = []; col: number[] = []; glow: number[] = [];
  private tri(a: number[], b: number[], c: number[], color: THREE.Color, g: number) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(color.r, color.g, color.b); this.glow.push(g); }
  }
  quad(a: number[], b: number[], c: number[], d: number[], color: number | THREE.Color, g = 0) {
    const col = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.tri(a, b, c, col, g); this.tri(a, c, d, col, g);
  }
  /** axis-aligned box: centre x/z, bottom y */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, opts: { top?: number; glow?: number; noBottom?: boolean } = {}) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
    const g = opts.glow || 0;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], color, g); // front +z
    this.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], color, g); // back
    this.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], color, g); // +x
    this.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], color, g); // -x
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], opts.top ?? color, 0); // top
  }
  /** building block with window bands on all four sides */
  tower(x: number, y: number, z: number, w: number, d: number, floors: number, fh: number, wall: number, win: number, opts: { top?: number; glowP?: number; seed?: number; bands?: boolean } = {}) {
    this.box(x, y, z, w, floors * fh + 0.3, d, wall, { top: opts.top ?? 0x6b7280 });
    const seed = opts.seed ?? 1;
    // windows: thin quads slightly in front of each façade
    const e = 0.04;
    for (let f = 0; f < floors; f++) {
      const wy0 = y + f * fh + fh * 0.3, wy1 = y + f * fh + fh * 0.8;
      for (let side = 0; side < 4; side++) {
        const len = side % 2 === 0 ? w : d;
        const n = Math.max(1, Math.floor(len / 2.2));
        if (opts.bands) {
          const lit = ((seed * 31 + f * 7 + side * 13) % 10) / 10 < (opts.glowP ?? 0.6) ? 1 : 0.15;
          this.facadeQuad(x, z, w, d, side, -len / 2 + 0.25, len / 2 - 0.25, wy0, wy1, e, win, lit);
          continue;
        }
        for (let k = 0; k < n; k++) {
          const c = -len / 2 + (k + 0.5) * (len / n);
          const lit = ((seed * 17 + f * 5 + k * 3 + side * 11) % 10) / 10 < (opts.glowP ?? 0.55) ? 1 : 0.1;
          this.win(x, z, w, d, side, c - 0.55, c + 0.55, wy0, wy1, win, lit);
        }
      }
    }
  }
  /** quad on a façade: side 0=+z,1=+x,2=-z,3=-x ; a/b along the side */
  facadeQuad(x: number, z: number, w: number, d: number, side: number, a: number, b: number, y0: number, y1: number, e: number, color: number, glow: number) {
    if (side === 0) this.quad([x + a, y0, z + d / 2 + e], [x + b, y0, z + d / 2 + e], [x + b, y1, z + d / 2 + e], [x + a, y1, z + d / 2 + e], color, glow);
    else if (side === 2) this.quad([x - a, y0, z - d / 2 - e], [x - b, y0, z - d / 2 - e], [x - b, y1, z - d / 2 - e], [x - a, y1, z - d / 2 - e], color, glow);
    else if (side === 1) this.quad([x + w / 2 + e, y0, z - a], [x + w / 2 + e, y0, z - b], [x + w / 2 + e, y1, z - b], [x + w / 2 + e, y1, z - a], color, glow);
    else this.quad([x - w / 2 - e, y0, z + a], [x - w / 2 - e, y0, z + b], [x - w / 2 - e, y1, z + b], [x - w / 2 - e, y1, z + a], color, glow);
  }
  /** box glued to a façade: along = position along the side, out = how far it sticks out */
  facadeBox(x: number, z: number, w: number, d: number, side: number, along: number, y: number, len: number, h: number, out: number, color: number, glow = 0) {
    if (side === 0) this.box(x + along, y, z + d / 2 + out / 2, len, h, out, color, { glow });
    else if (side === 2) this.box(x - along, y, z - d / 2 - out / 2, len, h, out, color, { glow });
    else if (side === 1) this.box(x + w / 2 + out / 2, y, z - along, out, h, len, color, { glow });
    else this.box(x - w / 2 - out / 2, y, z + along, out, h, len, color, { glow });
  }
  /** framed window with sill and mullion (frames only in high detail) */
  win(x: number, z: number, w: number, d: number, side: number, a: number, b: number, y0: number, y1: number, glass: number, glow: number, frame = 0xf8fafc) {
    if (this.hi) {
      this.facadeQuad(x, z, w, d, side, a - 0.12, b + 0.12, y0 - 0.12, y1 + 0.12, 0.03, frame, 0);
      this.facadeBox(x, z, w, d, side, (a + b) / 2, y0 - 0.2, b - a + 0.35, 0.1, 0.18, frame);
    }
    this.facadeQuad(x, z, w, d, side, a, b, y0, y1, 0.05, glass, glow);
    if (this.hi && b - a > 0.8) this.facadeQuad(x, z, w, d, side, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, y0, y1, 0.07, frame, 0);
  }
  /** railing between two points at height y */
  rail(x0: number, z0: number, x1: number, z1: number, y: number, h: number, color: number) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 0.6));
    const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    this.box((x0 + x1) / 2, y + h - 0.06, (z0 + z1) / 2, ax ? len : 0.06, 0.06, ax ? 0.06 : len, color);
    for (let i = 0; i <= n; i++) { const t = i / n; this.box(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, 0.05, h, 0.05, color); }
  }
  /** gable roof along x (ridge parallel to x) */
  gable(x: number, y: number, z: number, w: number, d: number, h: number, color: number, gableColor: number) {
    const x0 = x - w / 2 - 0.3, x1 = x + w / 2 + 0.3, z0 = z - d / 2 - 0.35, z1 = z + d / 2 + 0.35, yr = y + h;
    this.quad([x0, y, z1], [x1, y, z1], [x1, yr, z], [x0, yr, z], color);
    this.quad([x1, y, z0], [x0, y, z0], [x0, yr, z], [x1, yr, z], color);
    const g = new THREE.Color(gableColor);
    this.tri2([x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, yr, z], g);
    this.tri2([x - w / 2, y, z - d / 2], [x - w / 2, y, z + d / 2], [x - w / 2, yr, z], g);
  }
  private tri2(a: number[], b: number[], c: number[], col: THREE.Color) { this.tri(a, b, c, col, 0); }
  /** hip-like pyramid roof */
  pyramid(x: number, y: number, z: number, w: number, d: number, h: number, color: number) {
    const x0 = x - w / 2 - 0.25, x1 = x + w / 2 + 0.25, z0 = z - d / 2 - 0.25, z1 = z + d / 2 + 0.25, t = [x, y + h, z];
    const c = new THREE.Color(color);
    this.tri([x0, y, z1], [x1, y, z1], t, c, 0); this.tri([x1, y, z1], [x1, y, z0], t, c, 0);
    this.tri([x1, y, z0], [x0, y, z0], t, c, 0); this.tri([x0, y, z0], [x0, y, z1], t, c, 0);
  }
  cyl(x: number, y: number, z: number, r: number, h: number, color: number, seg = 10, top?: number, r2 = r, glow = 0) {
    const c = new THREE.Color(color), ct = new THREE.Color(top ?? color);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
      const q0 = [x + Math.cos(a0) * r2, y + h, z + Math.sin(a0) * r2], q1 = [x + Math.cos(a1) * r2, y + h, z + Math.sin(a1) * r2];
      this.tri(p0, q1, p1, c, glow); this.tri(p0, q0, q1, c, glow);
      if (r2 > 0) this.tri([x, y + h, z], q1, q0, ct, 0);
    }
  }
  cone(x: number, y: number, z: number, r: number, h: number, color: number, seg = 8) { this.cyl(x, y, z, r, h, color, seg, color, 0); }
  /** low-poly blob (crown of a tree) */
  blob(x: number, y: number, z: number, r: number, h: number, color: number) {
    const c = new THREE.Color(color);
    const seg = 7, rings = [[0, 0.55], [0.35, 1], [0.75, 0.8], [1, 0]];
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2 + k * 0.4, a1 = ((i + 1) / seg) * Math.PI * 2 + k * 0.4;
      const [ya, ra] = rings[k], [yb, rb] = rings[k + 1];
      const p0 = [x + Math.cos(a0) * r * ra, y + h * ya, z + Math.sin(a0) * r * ra], p1 = [x + Math.cos(a1) * r * ra, y + h * ya, z + Math.sin(a1) * r * ra];
      const q0 = [x + Math.cos(a0) * r * rb, y + h * yb, z + Math.sin(a0) * r * rb], q1 = [x + Math.cos(a1) * r * rb, y + h * yb, z + Math.sin(a1) * r * rb];
      this.tri(p0, q1, p1, c, 0); if (rb > 0) this.tri(p0, q0, q1, c, 0);
    }
  }
  /** double cone: base y, belly at y+h0 (radius r), tip at y+h0+h1 */
  diamond(x: number, y: number, z: number, r: number, h0: number, h1: number, color: number, seg = 5) {
    const c = new THREE.Color(color), bot = [x, y, z], top = [x, y + h0 + h1, z];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, y + h0, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, y + h0, z + Math.sin(a1) * r];
      this.tri(p0, top, p1, c, 0); this.tri(p0, p1, bot, c, 0);
    }
  }
  /** flat quad lying on the ground */
  ground(x: number, y: number, z: number, w: number, d: number, color: number, g = 0) {
    this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], color, g);
  }
  build(ao = true): THREE.BufferGeometry {
    if (ao) {
      const P = this.pos, Nn = this.nor, C = this.col;
      for (let i = 0; i < P.length / 3; i++) {
        const y = P[i * 3 + 1], ny = Nn[i * 3 + 1];
        if (ny > 0.85) continue;                               // tops/roofs stay bright
        const f = Math.min(1, 0.55 + Math.max(0, y) * 0.12);    // contact shadow near the ground
        const side = 1 + Nn[i * 3 + 2] * 0.06 - Nn[i * 3] * 0.03; // subtle painterly facet contrast
        C[i * 3] *= f * side; C[i * 3 + 1] *= f * side; C[i * 3 + 2] *= f * side * 0.98;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** shared uniforms for night lighting */
export const nightUniform = { value: 0 };
/** weather: snow lying on roofs and ground (0..1), wetness (0..1) */
export const snowUniform = { value: 0 };
export const wetUniform = { value: 0 };
/** shared animation clock (seconds) and wind strength for swaying vegetation */
export const timeUniform = { value: 0 };
export const windUniform = { value: 1 };

/** soft moving cloud shadows on the ground and on buildings */
function cloudNoise(): THREE.DataTexture {
  const S = 128, d = new Uint8Array(S * S * 4);
  const h = (x: number, y: number) => { const v = Math.sin((((x % S) + S) % S) * 127.1 + (((y % S) + S) % S) * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x: number, y: number, f: number) => {
    const X = x * f / S, Y = y * f / S, xi = Math.floor(X), yi = Math.floor(Y), fx = X - xi, fy = Y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), w = (a: number, b: number) => h((a % f + f) % f * 13, (b % f + f) % f * 7);
    return (w(xi, yi) * (1 - sx) + w(xi + 1, yi) * sx) * (1 - sy) + (w(xi, yi + 1) * (1 - sx) + w(xi + 1, yi + 1) * sx) * sy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = vn(x, y, 4) * 0.55 + vn(x, y, 8) * 0.28 + vn(x, y, 16) * 0.17;
    const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.round(v * 255); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
export const cloudUniforms = { uCloudTex: { value: null as THREE.Texture | null }, uCloudSh: { value: 0.3 }, uCloudCov: { value: 0 } };
/** GLSL: cloud shadow factor at world position wp (needs uTime) */
export const CLOUD_GLSL = `uniform sampler2D uCloudTex; uniform float uCloudSh; uniform float uCloudCov;
float cloudShade(vec3 wp) {
  if (uCloudSh <= 0.001) return 1.0;
  float n = texture2D(uCloudTex, wp.xz / 900.0 + vec2(uTime * 0.0042, uTime * 0.0017)).r;
  float cov = mix(0.6, 0.3, uCloudCov);
  return 1.0 - uCloudSh * smoothstep(cov, cov + 0.16, n);
}`;
export function cloudSetup(sh: { uniforms: Record<string, THREE.IUniform> }) {
  if (!cloudUniforms.uCloudTex.value) cloudUniforms.uCloudTex.value = cloudNoise();
  Object.assign(sh.uniforms, cloudUniforms); sh.uniforms.uTime = timeUniform;
}

/** MeshStandardMaterial with vertex colours + window glow at night (+ per-instance glow factor) */
export function glowMaterial(opts: THREE.MeshStandardMaterialParameters = {}, sway = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.0, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = nightUniform; sh.uniforms.uSnow = snowUniform; sh.uniforms.uWet = wetUniform;
    sh.uniforms.uTime = timeUniform; sh.uniforms.uWind = windUniform; cloudSetup(sh);
    // vegetation: crowns sway in the wind, stronger towards the top, phase varies per instance
    const swayCode = sway ? `
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
#else
  vec3 ip = vec3(0.0);
#endif
  float sh = max(0.0, position.y - 0.8) * ${sway.toFixed(3)} * uWind;
  float ph = uTime * 1.7 + ip.x * 0.09 + ip.z * 0.07;
  transformed.x += (sin(ph) * 0.7 + sin(ph * 2.3 + 1.3) * 0.3) * sh;
  transformed.z += cos(ph * 0.8 + 0.6) * 0.5 * sh;` : '';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;\nattribute float glow;\nvarying float vGlow;\nvarying vec3 vCW;\n#ifdef USE_INSTANCING\nattribute float iGlow;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\n#ifdef USE_INSTANCING\nvGlow *= iGlow;\n#endif' + swayCode)
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvCW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvCW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform float uSnow;\nuniform float uWet;\nuniform float uTime;\nvarying float vGlow;\nvarying vec3 vCW;\n' + CLOUD_GLSL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ float cs = cloudShade(vCW); reflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs; }')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n{ float upF = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), uSnow * smoothstep(0.62, 0.9, upF) * step(vGlow, 0.01)); diffuseColor.rgb *= 1.0 - uWet * 0.18; }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * vGlow * uNight * 1.6;');
  };
  if (sway) m.customProgramCacheKey = () => 'sway' + sway;
  return m;
}

// ------------------------------------------------------------------ night light on the ground (additive, vertex-coloured)
/** additive material for light pools / headlight beams: black = invisible, brightness follows the night */
export function lightPoolMaterial(strength: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.color.setScalar(0);
  (m as unknown as { userData: { k: number } }).userData.k = strength;
  return m;
}
/** call once per frame before rendering */
export function updateLightPool(m: THREE.MeshBasicMaterial) { const n = nightUniform.value; m.color.setScalar(Math.max(0, n - 0.15) / 0.85 * (m.userData.k as number)); }
/** flat disc (fan) on the ground: warm centre fading to black at the rim */
export function poolGeometry(cx: number, cz: number, r: number, y: number, col: [number, number, number]): THREE.BufferGeometry {
  const pos: number[] = [], c: number[] = [], seg = 18;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    pos.push(cx, y, cz, cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r, cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r);
    c.push(...col, 0, 0, 0, 0, 0, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
/** headlight beams of a car (local +z forward): two trapezoids on the road fading out with distance */
export function beamGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], c: number[] = [], y = 0.2, W = [1.0, 0.9, 0.68];
  const quad = (x0: number, w0: number, z0: number, x1: number, w1: number, z1: number, c0: number, c1: number) => {
    const a = [x0 - w0, y, z0], b = [x0 + w0, y, z0], d = [x1 - w1, y, z1], e = [x1 + w1, y, z1];
    pos.push(...a, ...e, ...b, ...a, ...d, ...e);
    const k0 = W.map((v) => v * c0), k1 = W.map((v) => v * c1);
    c.push(...k0, ...k1, ...k0, ...k0, ...k1, ...k1);
  };
  for (const sx of [-0.62, 0.62]) { quad(sx, 0.35, 2.3, sx * 1.6, 1.3, 7, 0.9, 0.35); quad(sx * 1.6, 1.3, 7, sx * 2.2, 2.0, 13, 0.35, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

