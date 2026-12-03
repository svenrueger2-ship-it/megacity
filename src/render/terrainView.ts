// Terrain rendering: chunked height-field meshes with climate/season vertex colours, build grid overlay,
// and an animated water surface whose colour follows the real water depth.

import * as THREE from 'three';
import { N, VN, CELL, WATER_LEVEL, WORLD, PLOTS, PLOT_CELLS } from '../config';
import { Terrain } from '../world/terrain';
import { hash01, clamp, smoothstep } from '../core/rng';
import { CLOUD_GLSL, cloudSetup } from './geo';

const CH = 32;            // cells per chunk side
const NC = N / CH;        // chunks per side

const ownedTex = new THREE.DataTexture(new Uint8Array(PLOTS * PLOTS * 4).fill(255), PLOTS, PLOTS, THREE.RGBAFormat);
ownedTex.magFilter = THREE.NearestFilter; ownedTex.minFilter = THREE.NearestFilter; ownedTex.needsUpdate = true;
export const terrainUniforms = {
  uCursor: { value: new THREE.Vector3(-1e5, 0, -1e5) },
  uGrid: { value: 0 },
  uGridR: { value: 90 },
  uOwned: { value: ownedTex },
  uPlotTool: { value: 0 },
  uSnowT: { value: 0 },
  uWetT: { value: 0 },
};
/** land plots that are not owned are shown darker (hatched) */
export function setOwnedPlots(owned: Uint8Array) {
  const d = ownedTex.image.data as Uint8Array;
  for (let i = 0; i < owned.length; i++) d[i * 4] = owned[i] ? 255 : 0;
  ownedTex.needsUpdate = true;
}

function detailTexture(): THREE.Texture {
  const s = 256, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const n = 0.86 + hash01(x, y, 7) * 0.1 + Math.sin(x * 0.21 + y * 0.13) * 0.02 + hash01(x >> 2, y >> 2, 9) * 0.06;
    const v = clamp(Math.round(n * 255), 0, 255), i = (y * s + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const C = (h: number) => new THREE.Color(h);
const PAL = {
  sand: C(0xf0d998), wetSand: C(0xa89a72), mud: C(0x6b6650), rock: C(0x8f8578), rock2: C(0xa99e8c), snow: C(0xf4f7fb),
  grass: [C(0x8a9a64), C(0x79bd4c), C(0x6cb244), C(0xa9a140)],     // per season: winter, spring, summer, autumn
  lush: [C(0x748a58), C(0x56a93f), C(0x4c9c39), C(0x92923a)],
  dry: [C(0x9a9670), C(0xb3c260), C(0xc2bf5c), C(0xc4a452)],
  alpine: C(0x748a55), field: C(0x9b8a5a),
};

export class TerrainView {
  group = new THREE.Group();
  chunks: THREE.Mesh[] = [];
  mat: THREE.MeshStandardMaterial;
  water: THREE.Mesh;
  waterMat: THREE.ShaderMaterial;
  season = 2;
  private waterDepth: THREE.BufferAttribute;

  constructor(public t: Terrain) {
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, map: detailTexture() });
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, terrainUniforms); cloudSetup(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform vec3 uCursor;\nuniform float uGrid;\nuniform float uGridR;\nuniform sampler2D uOwned;\nuniform float uPlotTool;\nuniform float uSnowT;\nuniform float uWetT;\nuniform float uTime;\n' + CLOUD_GLSL)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ float cs = cloudShade(vWPos); reflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs; }')
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (uSnowT > 0.01) {
          vec3 nW = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
          float n = fract(sin(dot(floor(vWPos.xz * 0.7), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99), clamp(uSnowT * 1.15 - n * 0.25, 0.0, 1.0) * smoothstep(0.55, 0.85, abs(nW.y)));
        }
        diffuseColor.rgb *= 1.0 - uWetT * 0.2;
        {
          vec2 pc = vWPos.xz / ${(PLOT_CELLS * CELL).toFixed(1)};
          float own = texture2D(uOwned, (floor(pc) + 0.5) / ${PLOTS.toFixed(1)}).r;
          vec2 fe = abs(fract(pc) - 0.5);
          float edge = smoothstep(0.485, 0.5, max(fe.x, fe.y));
          if (own < 0.5) {
            float hatch = step(0.5, fract((vWPos.x + vWPos.z) / 14.0));
            diffuseColor.rgb *= 0.62 - hatch * 0.06 * (1.0 + uPlotTool);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, uPlotTool > 0.5 ? vec3(0.13, 0.83, 0.93) : vec3(1.0), edge * (0.18 + uPlotTool * 0.5));
        }
        if (uGrid > 0.5) {
          vec2 gp = vWPos.xz / ${CELL.toFixed(1)};
          vec2 gl = abs(fract(gp) - 0.5);
          float line = smoothstep(0.47, 0.5, max(gl.x, gl.y));
          float fade = 1.0 - smoothstep(uGridR * 0.6, uGridR, distance(vWPos.xz, uCursor.xz));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), line * fade * 0.45);
        }`);
    };
    const geoUV = (cx: number, cz: number) => {
      const g = new THREE.BufferGeometry();
      const n = CH + 1;
      const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx: number[] = [];
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const i = z * n + x, wx = (cx * CH + x) * CELL, wz = (cz * CH + z) * CELL;
        pos[i * 3] = wx; pos[i * 3 + 2] = wz; uv[i * 2] = wx / 24; uv[i * 2 + 1] = wz / 24;
      }
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
        const a = z * n + x, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, d, a, d, b); // diagonal (0,0)-(1,1) like Terrain.heightAt
      }
      g.setIndex(idx);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return g;
    };
    for (let cz = 0; cz < NC; cz++) for (let cx = 0; cx < NC; cx++) {
      const m = new THREE.Mesh(geoUV(cx, cz), this.mat);
      m.receiveShadow = true; m.castShadow = true;
      m.userData = { cx, cz };
      this.chunks.push(m); this.group.add(m);
    }
    // water
    const wg = new THREE.PlaneGeometry(WORLD, WORLD, N, N);
    wg.rotateX(-Math.PI / 2); wg.translate(WORLD / 2, WATER_LEVEL, WORLD / 2);
    this.waterDepth = new THREE.BufferAttribute(new Float32Array(wg.attributes.position.count), 1);
    wg.setAttribute('depth', this.waterDepth);
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
        uSky: { value: new THREE.Color(0x9cc3e0) }, uLight: { value: 1 }, uFrozen: { value: 0 },
      }]),
      vertexShader: `
        attribute float depth; varying float vDepth; varying vec3 vW;
        #include <fog_pars_vertex>
        void main(){ vDepth = depth; vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz;
          vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSky; uniform float uLight; uniform float uFrozen;
        varying float vDepth; varying vec3 vW;
        #include <fog_pars_fragment>
        void main(){
          float t = uTime;
          vec2 p = vW.xz;
          float dx = cos(p.x*0.11 + t*1.1)*0.35 + cos(p.x*0.23 + p.y*0.17 + t*1.7)*0.25 + cos((p.x-p.y)*0.5+t*2.3)*0.12;
          float dz = cos(p.y*0.13 + t*0.9)*0.35 + cos(p.y*0.29 - p.x*0.11 + t*1.5)*0.25 + cos((p.x+p.y)*0.47+t*2.1)*0.12;
          vec3 n = normalize(vec3(-dx*0.18*(1.0-uFrozen), 1.0, -dz*0.18*(1.0-uFrozen)));
          vec3 v = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
          float d = max(vDepth, 0.0);
          vec3 shallow = vec3(0.18, 0.78, 0.78), deep = vec3(0.03, 0.32, 0.55);
          vec3 col = mix(shallow, deep, smoothstep(0.0, 9.0, d)) * (0.1 + 0.9*uLight*uLight);
          col = mix(col, uSky * (0.3+0.7*uLight), fres * 0.65);
          vec3 r = reflect(-normalize(uSun), n);
          float spec = pow(max(dot(r, v), 0.0), 120.0) * uLight;
          col += uSunCol * spec * 1.4;
          float foam = (1.0 - smoothstep(0.0, 0.35, d)) * (0.6 + 0.4*sin(p.x*0.7 + p.y*0.5 + t*2.0));
          col = mix(col, vec3(0.92), foam * 0.35 * (0.15+0.85*uLight));
          col = mix(col, vec3(0.86, 0.92, 0.97) * (0.4+0.6*uLight), uFrozen * smoothstep(0.0, 1.0, d) * 0.85);
          float a = mix(0.55, 0.93, smoothstep(0.0, 3.0, d));
          gl_FragColor = vec4(col, a);
          #include <fog_fragment>
        }`,
    });
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.renderOrder = 2;
    this.group.add(this.water);
    this.updateAll();
  }

  updateAll() { for (const m of this.chunks) this.updateChunk(m); this.updateWater(); }

  /** consume dirty rectangles of the terrain */
  sync() {
    const d = this.t.dirty;
    if (!d.length) return;
    const set = new Set<THREE.Mesh>();
    for (const r of d) {
      for (let cz = Math.floor(Math.max(0, r.z0 - 1) / CH); cz <= Math.floor(Math.min(N - 1, r.z1 + 1) / CH); cz++)
        for (let cx = Math.floor(Math.max(0, r.x0 - 1) / CH); cx <= Math.floor(Math.min(N - 1, r.x1 + 1) / CH); cx++) set.add(this.chunks[cz * NC + cx]);
    }
    d.length = 0;
    for (const m of set) this.updateChunk(m);
    this.updateWater();
  }

  setSeason(s: number) { if (s !== this.season) { this.season = s; for (const m of this.chunks) this.updateChunk(m, true); } }

  private updateChunk(m: THREE.Mesh, colorsOnly = false) {
    const t = this.t, { cx, cz } = m.userData as { cx: number; cz: number };
    const g = m.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position.array as Float32Array, nor = g.attributes.normal.array as Float32Array, col = g.attributes.color.array as Float32Array;
    const n = CH + 1, s = this.season;
    const tmp = new THREE.Color();
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const vx = cx * CH + x, vz = cz * CH + z, i = z * n + x;
      const hgt = t.hv(vx, vz);
      pos[i * 3 + 1] = hgt;
      const gx = (t.hv(vx + 1, vz) - t.hv(vx - 1, vz)) / (2 * CELL), gz = (t.hv(vx, vz + 1) - t.hv(vx, vz - 1)) / (2 * CELL);
      if (!colorsOnly) { const l = Math.hypot(gx, 1, gz); nor[i * 3] = -gx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = -gz / l; }
      const ci = clamp(vz, 0, N - 1) * N + clamp(vx, 0, N - 1);
      const temp = t.temp[ci], moist = t.moist[ci], slope = Math.hypot(gx, gz);
      const r = hash01(vx, vz, 3);
      // grass by climate + season
      tmp.copy(PAL.grass[s]).lerp(PAL.dry[s], clamp((temp - 0.55) * 2.2 + (0.5 - moist), 0, 1));
      tmp.lerp(PAL.lush[s], clamp((moist - 0.55) * 2, 0, 0.8));
      if (temp < 0.3) tmp.lerp(PAL.alpine, (0.3 - temp) * 2.5);
      tmp.multiplyScalar(0.94 + r * 0.1);
      // beach / underwater
      if (hgt < WATER_LEVEL + 1.8) {
        const near = t.nearWater(clamp(vx, 0, N - 1), clamp(vz, 0, N - 1), 2);
        if (near || hgt < WATER_LEVEL) {
          const sand = temp > 0.35 ? PAL.sand : PAL.wetSand;
          tmp.lerp(sand, smoothstep(WATER_LEVEL + 1.8, WATER_LEVEL + 0.6, hgt));
          if (hgt < WATER_LEVEL - 0.2) tmp.copy(PAL.wetSand).lerp(PAL.mud, smoothstep(0, 6, WATER_LEVEL - hgt));
        }
      }
      // rock on steep slopes
      tmp.lerp(r > 0.5 ? PAL.rock : PAL.rock2, smoothstep(0.55, 1.0, slope));
      // snow: high and cold, much more in winter
      const snowLine = s === 0 ? 0.48 : s === 3 ? 0.16 : s === 1 ? 0.13 : 0.08;
      const snowAmt = smoothstep(snowLine, snowLine - 0.1, temp) * (1 - smoothstep(0.9, 1.4, slope)) * (hgt > WATER_LEVEL + 0.5 ? 1 : 0);
      if (snowAmt > 0) tmp.lerp(PAL.snow, snowAmt);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.attributes.color.needsUpdate = true;
    if (!colorsOnly) { g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox(); }
  }

  private updateWater() {
    const pos = this.water.geometry.attributes.position.array as Float32Array;
    const dep = this.waterDepth.array as Float32Array;
    for (let i = 0; i < dep.length; i++) {
      const x = pos[i * 3], z = pos[i * 3 + 2];
      const inside = x >= 0 && z >= 0 && x <= WORLD && z <= WORLD;
      dep[i] = inside ? WATER_LEVEL - this.t.heightAt(x, z) : 30;
    }
    this.waterDepth.needsUpdate = true;
  }
}
