import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { clamp, damp, ramp, Spring } from '../camrig/math.ts';

const CLIMB = 0.7, WIDEN = 12;
const LOWEST = 0.42;
const SKYLINE = 0.8;
const TIP = 0.4;
const UP = { x: 0, y: 1, z: 0 };

export function pressure(reach: number, len: number, length: number) {
  const half = length / 2, roomy = Math.min(len, half + (length >= 7 ? 4 : 3.2));
  return (1 - ramp(half + 0.5, Math.max(half + 1, roomy), reach)) * ramp(0.3, 1.5, len - reach);
}

export class Pressed {
  depth = 0; climb = 0; tip = 0;
  private deep = new Spring();
  private dir = new THREE.Vector3();

  frame(cam: THREE.Camera, at: V3, size: V3, reach: number, len: number, fov: number, free: (from: V3, dir: V3, dist: number) => number, dt: number, snap: boolean, look: number, aside: number) {
    const want = size.z > 2.8 ? pressure(reach, len, size.z) * (1 - aside) : 0;
    if (snap) { this.deep.set(want); this.climb = this.tip = 0; }
    else if (!want && !this.depth && !this.climb && !this.tip) return fov;
    this.depth = snap ? want : this.deep.to(want, want > this.depth ? 0.2 : 0.45, dt);
    if (!want && this.depth < 0.003) this.depth = this.deep.set(0);
    const p = cam.position, long = size.z >= 7;

    const rise = long ? 0 : CLIMB * this.depth, climb = rise > 0.01 ? free(p, UP, rise) : 0;
    this.climb = snap || climb <= this.climb ? climb : this.climb + (climb - this.climb) * damp(12, dt);

    const out = fov + WIDEN * this.depth * (long ? 0.7 : 1), half = Math.tan((out * Math.PI) / 360);
    const d = cam.getWorldDirection(this.dir), now = Math.asin(clamp(-d.y, -1, 1));
    const flat = Math.max(0.5, Math.hypot(at.x - p.x, at.z - p.z));
    p.y += this.climb;
    const to = Math.atan2(p.y - (at.y + size.y * 0.5), flat);
    const aim = Math.min(to - Math.atan(LOWEST * half), Math.atan(SKYLINE * half));
    const tip = clamp(aim - now + Math.min(0, look) * 2, 0, TIP) * ramp(0, 0.35, this.depth);
    this.tip = snap ? tip : this.tip + (tip - this.tip) * damp(tip > this.tip ? 10 : 6, dt);
    if (!tip && this.tip < 0.001) this.tip = 0;
    if (this.tip) cam.rotateX(-this.tip);
    return out;
  }
}
