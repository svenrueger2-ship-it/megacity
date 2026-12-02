// City-builder camera: orbit around a ground target with smoothing. Presets: bird's eye, city, street.

import * as THREE from 'three';
import { WORLD } from '../config';
import { Terrain } from '../world/terrain';
import { clamp } from '../core/rng';

export type CamPreset = 'vogel' | 'stadt' | 'strasse';

export class CameraCtl {
  target = new THREE.Vector3(WORLD / 2, 0, WORLD / 2);
  dist = 520; yaw = 0.7; pitch = 0.82;
  // smoothed
  private s = { x: WORLD / 2, z: WORLD / 2, dist: 520, yaw: 0.7, pitch: 0.82 };
  minDist = 18; maxDist = 2600;
  /** auto orbit (main menu, photo mode) */
  orbit = 0;

  constructor(public cam: THREE.PerspectiveCamera, public t: Terrain) {}

  pan(dx: number, dz: number) { // screen-space units → world
    const k = this.dist * 0.0016;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.target.x += (-cos * dx - sin * dz) * k;
    this.target.z += (sin * dx - cos * dz) * k;
    this.clampTarget();
  }
  /** move in world metres along the view direction (keyboard) */
  move(fw: number, right: number) {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.target.x += -sin * fw + cos * right; this.target.z += -cos * fw - sin * right;
    this.clampTarget();
  }
  rotate(d: number) { this.yaw += d; }
  tilt(d: number) { this.pitch = clamp(this.pitch + d, 0.1, 1.5); }
  zoom(f: number, toward?: THREE.Vector3) {
    const nd = clamp(this.dist * f, this.minDist, this.maxDist);
    if (toward && f < 1) { const k = 1 - nd / this.dist; this.target.x += (toward.x - this.target.x) * k * 0.6; this.target.z += (toward.z - this.target.z) * k * 0.6; this.clampTarget(); }
    this.dist = nd;
  }
  clampTarget() { this.target.x = clamp(this.target.x, 0, WORLD); this.target.z = clamp(this.target.z, 0, WORLD); }
  preset(p: CamPreset) {
    if (p === 'vogel') { this.pitch = 1.32; this.dist = 1500; }
    else if (p === 'stadt') { this.pitch = 0.72; this.dist = 380; }
    else { this.pitch = 0.16; this.dist = 55; }
  }
  jump(x: number, z: number, dist?: number) { this.target.x = x; this.target.z = z; if (dist) this.dist = dist; this.clampTarget(); }
  snap() { Object.assign(this.s, { x: this.target.x, z: this.target.z, dist: this.dist, yaw: this.yaw, pitch: this.pitch }); }

  update(dt: number) {
    if (this.orbit) this.yaw += this.orbit * dt;
    const k = 1 - Math.pow(0.0005, dt);
    const s = this.s;
    s.x += (this.target.x - s.x) * k; s.z += (this.target.z - s.z) * k;
    s.dist += (this.dist - s.dist) * k; s.yaw += (this.yaw - s.yaw) * k; s.pitch += (this.pitch - s.pitch) * k;
    const ground = Math.max(0, this.t.heightAt(s.x, s.z));
    this.target.y = ground;
    const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
    const px = s.x + Math.sin(s.yaw) * cp * s.dist, pz = s.z + Math.cos(s.yaw) * cp * s.dist;
    let py = ground + sp * s.dist + 1.6;
    const under = Math.max(0, this.t.heightAt(px, pz)) + 3;
    if (py < under) py = under;
    this.cam.position.set(px, py, pz);
    this.cam.lookAt(s.x, ground + Math.min(12, s.dist * 0.02), s.z);
  }
  get smoothDist() { return this.s.dist; }
  get smoothTarget() { return new THREE.Vector3(this.s.x, this.target.y, this.s.z); }
}
