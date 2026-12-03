// Lean post-processing: the scene is rendered into an HDR multisample target, bright parts bloom
// (dual-filter down/up chain), then one final pass does tone mapping, colour grading and vignette.

import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// Bright-pass for the bloom chain. It covers the whole footprint of the (smaller) bloom texel and weights every
// tap by 1/(1+luma) ("Karis average"): single over-bright pixels (window lights, sun glints on water) can no longer
// pop in and out as the camera moves – before, they blew up into large flickering bloom circles.
const PREFILTER = `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uSpan; uniform float uThr; varying vec2 vUv;
vec3 tap(vec2 o, inout float ws){ vec3 c = min(texture2D(tSrc, vUv + uTexel * o).rgb, vec3(16.0)); float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b))); ws += w; return c * w; }
void main(){
  float ws = 0.0; float s = uSpan;
  vec3 c = tap(vec2(-s,-s), ws) + tap(vec2(s,-s), ws) + tap(vec2(-s,s), ws) + tap(vec2(s,s), ws)
         + tap(vec2(0.0,-s), ws) + tap(vec2(0.0,s), ws) + tap(vec2(-s,0.0), ws) + tap(vec2(s,0.0), ws) + tap(vec2(0.0), ws);
  c /= ws;
  float l = max(c.r, max(c.g, c.b));
  float k = clamp(l - uThr, 0.0, 6.0); k = k * k / (k + 0.35);
  gl_FragColor = vec4(c * (k / max(l, 1e-4)), 1.0);
}`;
const DOWN = `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1.0,-1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0,-1.0)).rgb
     + texture2D(tSrc, vUv + uTexel * vec2(-1.0,1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0,1.0)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
const UP = `uniform sampler2D tSrc; uniform sampler2D tAdd; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-2.0,0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(2.0,0.0)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(0.0,-2.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0,2.0)).rgb;
  c += (texture2D(tSrc, vUv + uTexel * vec2(-1.0,-1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0,-1.0)).rgb
      + texture2D(tSrc, vUv + uTexel * vec2(-1.0,1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0,1.0)).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0 + texture2D(tAdd, vUv).rgb, 1.0);
}`;
const FINAL = `uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uBloom;
uniform sampler2D tDepth; uniform sampler2D tBlur; uniform float uDof; uniform float uFocus; uniform float uNear; uniform float uFar; uniform float uSat; uniform float uContrast;
uniform float uVig; uniform vec3 uShadowTint; uniform vec3 uHiTint; uniform float uAspect; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  if (uDof > 0.0) {                                             // tilt-shift style depth of field around the focus distance
    float d = texture2D(tDepth, vUv).r;
    float z = uNear * uFar / (uFar - d * (uFar - uNear));
    float r = abs(z - uFocus) / uFocus;
    float coc = smoothstep(0.45, 1.6, r) * uDof;
    if (coc > 0.002) c = mix(c, texture2D(tBlur, vUv).rgb, coc);
  }
  if (uBloom > 0.0) c += texture2D(tBloom, vUv).rgb * uBloom;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  vec3 g = gl_FragColor.rgb;
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g = mix(vec3(l), g, uSat);                                   // saturation
  g = mix(g, g * uShadowTint, (1.0 - smoothstep(0.0, 0.45, l)) * 0.5); // split toning
  g = mix(g, g * uHiTint, smoothstep(0.5, 1.0, l) * 0.5);
  g = clamp((g - 0.5) * uContrast + 0.5, 0.0, 1.0);            // contrast
  vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
  g *= 1.0 - uVig * smoothstep(0.35, 1.05, length(d));          // vignette
  gl_FragColor = vec4(g, 1.0);
  #include <colorspace_fragment>
}`;

export interface PostOpts { bloom: boolean; levels: number; start: number; samples: number; dof: boolean }

export class Post {
  ok = true;
  opts: PostOpts = { bloom: true, levels: 5, start: 2, samples: 4, dof: false };
  private dofA: THREE.WebGLRenderTarget | null = null; private dofB: THREE.WebGLRenderTarget | null = null;
  /** depth of field strength (0..1) and focus distance (world units) */
  dof = 0.75; focus = 300;
  private scene: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mPre: THREE.ShaderMaterial; private mDown: THREE.ShaderMaterial; private mUp: THREE.ShaderMaterial;
  mFinal: THREE.ShaderMaterial;
  private type: THREE.TextureDataType;
  private w = 0; private h = 0;
  /** grading values (set from the day/night cycle) */
  bloomStrength = 0.55; threshold = 1.0;

  constructor(private r: THREE.WebGLRenderer) {
    const gl = r.getContext();
    const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const half = r.extensions.has('EXT_color_buffer_half_float') || r.extensions.has('EXT_color_buffer_float');
    this.ok = webgl2;
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.scene = new THREE.WebGLRenderTarget(1, 1, { type: this.type, samples: 4, depthBuffer: true });
    this.scene.depthTexture = new THREE.DepthTexture(1, 1);
    const mk = (fs: string, u: Record<string, THREE.IUniform>, toneMapped = false) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped });
    this.mPre = mk(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpan: { value: 0.5 }, uThr: { value: 1 } });
    this.mDown = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mUp = mk(UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mFinal = mk(FINAL, {
      tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.5 }, uSat: { value: 1.05 }, uContrast: { value: 1.05 }, uVig: { value: 0.28 },
      tDepth: { value: null }, tBlur: { value: null }, uDof: { value: 0 }, uFocus: { value: 300 }, uNear: { value: 1 }, uFar: { value: 1000 },
      uShadowTint: { value: new THREE.Vector3(0.94, 1.0, 1.08) }, uHiTint: { value: new THREE.Vector3(1.05, 1.0, 0.93) }, uAspect: { value: 1 },
    }, true);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mFinal);
    this.quad.frustumCulled = false;
  }

  configure(o: PostOpts) {
    this.opts = o;
    this.scene.samples = o.samples;
    this.w = 0; // force reallocation
  }

  private alloc(w: number, h: number) {
    this.w = w; this.h = h;
    this.scene.setSize(w, h);
    for (const t of [...this.down, ...this.up]) t.dispose();
    this.dofA?.dispose(); this.dofB?.dispose(); this.dofA = this.dofB = null;
    this.down = []; this.up = [];
    if (this.opts.dof) {
      const p = { type: this.type, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
      this.dofA = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), p);
      this.dofB = new THREE.WebGLRenderTarget(Math.max(1, w >> 2), Math.max(1, h >> 2), p);
    }
    if (!this.opts.bloom) return;
    let bw = Math.max(1, Math.round(w / this.opts.start)), bh = Math.max(1, Math.round(h / this.opts.start));
    for (let i = 0; i < this.opts.levels; i++) {
      const p = { type: this.type, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
      this.down.push(new THREE.WebGLRenderTarget(bw, bh, p));
      if (i < this.opts.levels - 1) this.up.push(new THREE.WebGLRenderTarget(bw, bh, p));
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
    }
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.render(this.quad, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.r, size = r.getDrawingBufferSize(_v);
    if (size.x !== this.w || size.y !== this.h) this.alloc(size.x, size.y);
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    const bloom = this.opts.bloom && this.down.length > 0;
    if (bloom) {
      const src = this.scene.texture;
      this.mPre.uniforms.tSrc.value = src; this.mPre.uniforms.uTexel.value.set(1 / this.w, 1 / this.h); this.mPre.uniforms.uSpan.value = Math.max(0.5, this.opts.start / 2 - 0.5); this.mPre.uniforms.uThr.value = this.threshold;
      this.pass(this.mPre, this.down[0]);
      for (let i = 1; i < this.down.length; i++) {
        const s = this.down[i - 1];
        this.mDown.uniforms.tSrc.value = s.texture; this.mDown.uniforms.uTexel.value.set(1 / s.width, 1 / s.height);
        this.pass(this.mDown, this.down[i]);
      }
      let cur = this.down[this.down.length - 1];
      for (let i = this.up.length - 1; i >= 0; i--) {
        this.mUp.uniforms.tSrc.value = cur.texture; this.mUp.uniforms.tAdd.value = this.down[i].texture; this.mUp.uniforms.uTexel.value.set(1 / cur.width, 1 / cur.height);
        this.pass(this.mUp, this.up[i]); cur = this.up[i];
      }
      this.mFinal.uniforms.tBloom.value = cur.texture;
    }
    const u = this.mFinal.uniforms;
    const dof = this.opts.dof && this.dofA && this.dofB && this.dof > 0;
    if (dof) {
      this.mDown.uniforms.tSrc.value = this.scene.texture; this.mDown.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
      this.pass(this.mDown, this.dofA!);
      this.mDown.uniforms.tSrc.value = this.dofA!.texture; this.mDown.uniforms.uTexel.value.set(1 / this.dofA!.width, 1 / this.dofA!.height);
      this.pass(this.mDown, this.dofB!);
      const pc = camera as THREE.PerspectiveCamera;
      u.tDepth.value = this.scene.depthTexture; u.tBlur.value = this.dofB!.texture; u.uNear.value = pc.near; u.uFar.value = pc.far; u.uFocus.value = this.focus;
    }
    u.uDof.value = dof ? this.dof : 0;
    u.tScene.value = this.scene.texture; u.uBloom.value = bloom ? this.bloomStrength : 0; u.uAspect.value = this.w / Math.max(1, this.h);
    this.pass(this.mFinal, null);
  }

  dispose() { this.scene.dispose(); for (const t of [...this.down, ...this.up]) t.dispose(); }
}
const _v = new THREE.Vector2();
