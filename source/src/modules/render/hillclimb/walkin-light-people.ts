
import * as THREE from 'three/webgpu';
import { ease, lerp } from './walkin-light-ease.ts';

type V4 = { value: THREE.Vector4 };
export type PeopleU = Record<'key' | 'fill' | 'up' | 'tint' | 'bounce' | 'sunward' | 'sunC', V4>;
const NAMES = ['key', 'fill', 'up', 'tint', 'bounce', 'sunward', 'sunC'] as const;
const VIEW = new Set<string>(['key', 'fill', 'up']);

export class PeopleBlend {
  private U: PeopleU;
  private from = NAMES.map(() => new THREE.Vector4());
  private last = NAMES.map(() => new THREE.Vector4());
  private seen = false;
  private t = 1;
  private v = new THREE.Vector3();
  constructor(U: PeopleU) { this.U = U; }

  get busy() { return this.t < 1; }
  start() { if (!this.seen) return; this.last.forEach((l, i) => this.from[i].copy(l)); this.t = 0; }
  stop() { this.t = 1; }

  apply(cam: THREE.Camera, dt: number, seconds: number) {
    if (this.t < 1) this.t = Math.min(1, this.t + Math.max(0, dt) / seconds);
    const k = ease(this.t), v = this.v;
    NAMES.forEach((n, i) => {
      const u = this.U[n].value, a = this.from[i], l = this.last[i];
      if (VIEW.has(n)) {
        v.set(u.x, u.y, u.z).transformDirection(cam.matrixWorld);
        if (k < 1) {
          v.set(lerp(a.x, v.x, k), lerp(a.y, v.y, k), lerp(a.z, v.z, k));
          if (v.lengthSq() < 1e-4) v.set(0, 1, 0);
          v.normalize(); l.set(v.x, v.y, v.z, lerp(a.w, u.w, k));
          v.transformDirection(cam.matrixWorldInverse); u.set(v.x, v.y, v.z, l.w);
        } else l.set(v.x, v.y, v.z, u.w);
        return;
      }
      if (k < 1) u.set(lerp(a.x, u.x, k), lerp(a.y, u.y, k), lerp(a.z, u.z, k), lerp(a.w, u.w, k));
      l.copy(u);
    });
    this.seen = true;
  }
}
