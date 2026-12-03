// Renderer, sky, sun/moon, day-night cycle, fog, shadows and graphics quality.

import * as THREE from 'three';
import { WORLD, CELL } from '../config';
import { nightUniform } from './geo';
import { clamp, smoothstep } from '../core/rng';
import { Post } from './post';
import { cloudUniforms } from './geo';

export type Quality = 'niedrig' | 'mittel' | 'hoch' | 'ultra';

export class SceneCtx {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 1, 14000);
  sun = new THREE.DirectionalLight(0xffffff, 2.6);
  hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5b6b3a, 0.9);
  sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  fog = new THREE.Fog(0xbfd4e6, 900, 5200);
  outer: THREE.Mesh;
  quality: Quality = 'hoch';
  night = 0;
  sunDir = new THREE.Vector3();
  horizon = new THREE.Color();
  light = 1;
  outerSea = false;
  /** weather (smoothed): cloud cover, fog, rain, snow, lightning flash */
  wx = { cloud: 0, fog: 0, rain: 0, snow: 0, flash: 0 };
  post: Post;
  usePost = true;
  time = 0;

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = this.fog;
    this.post = new Post(this.renderer);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(11000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 0.3 }, uCloudCol: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight; uniform float uTime; uniform float uCloud; uniform vec3 uCloudCol; varying vec3 vDir;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
        void main(){
          vec3 d = normalize(vDir);
          float y = max(d.y, 0.0);
          vec3 col = mix(uHor, uTop, pow(y, 0.55));
          if (d.y < 0.0) col = uHor * (1.0 + d.y * 0.6);
          float s = max(dot(d, normalize(uSun)), 0.0);
          col += uSunCol * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.35) * (1.0 - uNight);
          vec3 g = floor(d * 260.0);
          float st = step(0.9965, h(g)) * uNight * smoothstep(0.05, 0.3, d.y);
          col += vec3(st);
          // drifting clouds, lit by the sun, thicker with cloud cover
          if (d.y > 0.0) {
            vec2 cp = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.012, uTime * 0.005);
            float n = fbm(cp);
            float cov = mix(0.62, 0.22, uCloud);
            float a = smoothstep(cov, cov + 0.28, n) * smoothstep(0.0, 0.18, d.y);
            float lit = 0.75 + 0.35 * pow(s, 4.0) + 0.25 * (n - cov);
            vec3 cc = uCloudCol * lit + uSunCol * pow(s, 6.0) * 0.6 * (1.0 - uNight);
            col = mix(col, cc, a * 0.92);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.scene.add(this.sky, this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6; this.sun.shadow.radius = 3;
    // ground beyond the map edge so the horizon never ends in the void
    // four slabs around the map (a square ring), so nothing is visible below the horizon but land or sea
    const E = WORLD * 5, parts: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d] of [[-E / 2, WORLD / 2, E, WORLD + 2 * E], [WORLD + E / 2, WORLD / 2, E, WORLD + 2 * E], [WORLD / 2, -E / 2, WORLD, E], [WORLD / 2, WORLD + E / 2, WORLD, E]]) {
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, 0, z); parts.push(g);
    }
    const og = mergeGeos(parts);
    this.outer = new THREE.Mesh(og, new THREE.MeshStandardMaterial({ color: 0x5e7a45, roughness: 1 }));
    this.outer.receiveShadow = true;
    this.scene.add(this.outer);
    this.setQuality('hoch');
  }

  setQuality(q: Quality) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    const touch = matchMedia('(pointer: coarse)').matches;
    const scale = { niedrig: touch ? 0.9 : 0.75, mittel: touch ? 1.3 : 1, hoch: 1.5, ultra: 2 }[q];
    this.usePost = q !== 'niedrig' && this.post.ok;
    this.post.configure({ bloom: true, levels: q === 'mittel' ? 4 : q === 'hoch' ? 5 : 6, start: q === 'mittel' ? 4 : 2, samples: q === 'mittel' && touch ? 2 : 4, dof: q === 'hoch' || q === 'ultra' });
    this.renderer.shadowMap.type = q === 'hoch' || q === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.prMax = Math.min(dpr, scale); this.renderer.setPixelRatio(this.prMax);
    const sm = { niedrig: 0, mittel: 1024, hoch: 2048, ultra: 4096 }[q];
    this.renderer.shadowMap.enabled = sm > 0;
    this.sun.castShadow = sm > 0;
    if (sm) { this.sun.shadow.mapSize.set(sm, sm); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget; }
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
  }

  /** adaptive resolution: lower the render resolution when frames get slow, raise it again when there is headroom */
  autoRes = true; prMax = 1; fps = 60; private resT = 0; private shadowS = 0;
  adapt(dt: number) {
    if (dt <= 0 || dt > 0.5) return;
    this.fps += (1 / dt - this.fps) * 0.05;
    if (!this.autoRes || (this.resT += dt) < 2.5) return;
    this.resT = 0;
    const pr = this.renderer.getPixelRatio();
    if (this.fps < 27 && pr > 0.65) this.renderer.setPixelRatio(Math.max(0.65, pr * 0.88));
    else if (this.fps > 52 && pr < this.prMax - 0.01) this.renderer.setPixelRatio(Math.min(this.prMax, pr * 1.1));
  }
  /** particle budget by quality (rain, snow) */
  get fxScale() { return { niedrig: 0.3, mittel: 0.55, hoch: 0.85, ultra: 1 }[this.quality]; }

  resize(w: number, h: number) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  /** tod: hours (0..24); season 0..3; target: what the camera looks at; dist: camera distance (shadow frustum size) */
  updateDayNight(tod: number, season: number, target: THREE.Vector3, dist: number) {
    const dayLen = [10, 13, 16, 12][season];                 // hours of daylight
    const rise = 12 - dayLen / 2;
    const ph = (tod - rise) / dayLen;                        // 0..1 during the day
    const maxEl = [0.62, 0.85, 1.05, 0.7][season];   // winter sun a bit higher: low sun made the whole day look like dusk          // radians
    let el: number, az: number;
    if (ph >= 0 && ph <= 1) { el = Math.sin(ph * Math.PI) * maxEl; az = Math.PI * (0.5 + ph); }
    else { const nph = ((tod - rise - dayLen + 24) % 24) / (24 - dayLen); el = -Math.sin(nph * Math.PI) * 0.6; az = Math.PI * (1.5 + nph); }
    this.sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    const day = smoothstep(-0.08, 0.18, el);
    this.night = 1 - smoothstep(-0.12, 0.08, el);
    this.light = day;
    nightUniform.value = this.night;
    // sun / moon light
    const low = smoothstep(0.35, 0.02, el);
    const winter = season === 0 ? 1 : 0;
    const sunCol = new THREE.Color(1, 0.93, 0.8).lerp(new THREE.Color(0.96, 0.97, 1), winter * 0.6).lerp(new THREE.Color(1, 0.6, 0.32), low * day * (1 - winter * 0.45));
    const W = this.wx, dim = 1 - W.cloud * 0.68;
    if (day > 0.02) {
      this.sun.color.copy(sunCol); this.sun.intensity = (3.3 + winter * 0.35) * day * dim;
      this.sun.position.copy(this.sunDir).multiplyScalar(2500).add(target);
    } else { // moon
      this.sun.color.setRGB(0.55, 0.65, 0.95); this.sun.intensity = 0.35;
      this.sun.position.set(-this.sunDir.x, Math.abs(this.sunDir.y) + 0.4, -this.sunDir.z).normalize().multiplyScalar(2500).add(target);
    }
    this.sun.target.position.copy(target);
    this.hemi.intensity = (0.28 + 0.62 * day) * (1 - W.cloud * 0.1) + W.cloud * 0.45 * day + W.flash * 3 + winter * 0.22 * day; // winter: bright, snowy sky light
    this.hemi.color.setRGB(0.72, 0.85, 1).lerp(new THREE.Color(0.25, 0.3, 0.5), 1 - day);
    this.hemi.groundColor.setRGB(0.42, 0.36, 0.22).multiplyScalar(0.4 + 0.6 * day);
    // fog / horizon colour
    const dayH = new THREE.Color(0xa9d4f0), duskH = new THREE.Color(0xe7b48d), nightH = new THREE.Color(0x0d1626);
    this.horizon.copy(dayH).lerp(duskH, low * day * 0.85 * (1 - winter * 0.5)).lerp(nightH, this.night);
    if (season === 0) this.horizon.lerp(new THREE.Color(0xd5dde6), 0.25 * day);
    this.horizon.lerp(new THREE.Color(0.62, 0.66, 0.7).multiplyScalar(0.25 + 0.75 * day), Math.max(W.cloud * 0.75, W.fog * 0.9));
    this.fog.color.copy(this.horizon);
    const su = this.sky.material.uniforms;
    su.uHor.value.copy(this.horizon);
    su.uTop.value.setRGB(0.12, 0.42, 0.86).lerp(new THREE.Color(0.32, 0.38, 0.6), low * day * 0.6).lerp(new THREE.Color(0.01, 0.02, 0.06), this.night);
    su.uTop.value.lerp(new THREE.Color(0.42, 0.46, 0.52).multiplyScalar(0.2 + 0.8 * day), W.cloud * 0.85);
    if (W.flash > 0) { su.uTop.value.lerp(new THREE.Color(0.85, 0.88, 1), W.flash); su.uHor.value.lerp(new THREE.Color(0.8, 0.82, 0.95), W.flash * 0.7); }
    su.uTime.value = this.time; su.uCloud.value = W.cloud;
    su.uCloudCol.value.setRGB(1, 0.98, 0.96).lerp(new THREE.Color(1, 0.78, 0.62), low * day * 0.7).multiplyScalar(0.12 + 0.95 * day).lerp(new THREE.Color(0.55, 0.57, 0.62).multiplyScalar(0.2 + 0.8 * day), W.cloud * 0.7);
    cloudUniforms.uCloudSh.value = (0.32 + 0.3 * smoothstep(0.1, 0.45, W.cloud) - 0.55 * smoothstep(0.7, 1, W.cloud)) * day;
    cloudUniforms.uCloudCov.value = W.cloud;
    this.post.bloomStrength = 0.32 + this.night * 0.3; this.post.threshold = 1.05 + this.night * 0.1; this.post.focus = this.camera.position.distanceTo(target);
    su.uSun.value.copy(this.sunDir); su.uSunCol.value.copy(sunCol).multiplyScalar(1 - W.cloud * 0.95); su.uNight.value = this.night;
    this.sky.position.copy(this.camera.position);
    this.fog.near = (900 + dist * 1.5) * (1 - W.fog * 0.92) * (1 - W.rain * 0.3); this.fog.far = (4200 + dist * 4) * (1 - W.fog * 0.82) * (1 - W.rain * 0.35 - W.snow * 0.3);
    this.renderer.toneMappingExposure = 1.0 + this.night * 0.35 + (season === 0 ? 0.1 * this.light : 0);
    // shadow frustum follows the camera target
    // shadow area in coarse steps with hysteresis: a smoothly zooming camera (main menu) no longer
    // changes the shadow-map scale every frame, which made all shadow edges crawl and flicker
    const want = clamp(dist * 0.9, 90, 900);
    if (want > this.shadowS || want < this.shadowS * 0.75) this.shadowS = Math.min(900, Math.ceil(want / 60) * 60);
    const S = this.shadowS;
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.near = 10; sc.far = 6000; sc.updateProjectionMatrix();
    // snap target to shadow texels to reduce shimmering
    const texel = (2 * S) / (this.sun.shadow.mapSize.x || 1024);
    this.sun.target.position.x = Math.round(target.x / texel) * texel; this.sun.target.position.z = Math.round(target.z / texel) * texel;
    const om = this.outer.material as THREE.MeshStandardMaterial;
    if (this.outerSea) { om.color.setHex(0x1d6a9a); om.roughness = 0.35; om.metalness = 0.1; }
    else { om.color.setHex([0x7f8466, 0x5f9443, 0x557f3a, 0x7d7440][season]); om.roughness = 1; om.metalness = 0; }
    void CELL;
  }

  render() {
    if (this.usePost) {
      try { this.post.render(this.scene, this.camera); return; } catch (e) { console.warn('post off', e); this.usePost = false; this.post.ok = false; }
    }
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }
}

function mergeGeos(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  let o = 0;
  for (const g of gs) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index!.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + o);
    o += p.length / 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
