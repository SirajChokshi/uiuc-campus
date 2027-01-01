
import type * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';

export interface Reach { cars: number; people: number; bodies: number }
export const REACH: Record<Quality, Reach> = {
  low: { cars: 90, people: 60, bodies: 1 },
  medium: { cars: 120, people: 80, bodies: 2 },
  high: { cars: 150, people: 100, bodies: 3 },
  ultra: { cars: 180, people: 120, bodies: 4 },
};

const MARGIN = 0.3;

export class Cone {
  x = 0; y = 0; z = 0;
  fx = 0; fz = -1;
  private cos = 0; private sin = 1;
  private all = false;

  aim(cam: THREE.PerspectiveCamera) {
    const e = cam.matrixWorld.elements, m = Math.hypot(e[8], e[10]);
    this.x = e[12]; this.y = e[13]; this.z = e[14];
    this.all = m < 0.3;
    if (this.all) return;
    this.fx = -e[8] / m; this.fz = -e[10] / m;
    const half = Math.min(Math.PI, Math.atan(1 / (cam.projectionMatrix?.elements[0] || 1)) + MARGIN);
    this.cos = Math.cos(half); this.sin = Math.sin(half);
  }

  stale(cam: THREE.PerspectiveCamera) {
    const e = cam.matrixWorld.elements, m = Math.hypot(e[8], e[10]) || 1;
    return -(e[8] * this.fx + e[10] * this.fz) / m < 0.97 || Math.abs(e[12] - this.x) + Math.abs(e[14] - this.z) > 1.5;
  }

  holds(dx: number, dz: number, r: number) {
    if (this.all) return true;
    const f = dx * this.fx + dz * this.fz, s = Math.abs(dx * this.fz - dz * this.fx);
    return s * this.cos - f * this.sin <= r;
  }
}

export interface Open {
  sees(x: number, z: number, r: number): boolean;
  readonly sure?: boolean;
  readonly culls?: boolean;
  shows?(x: number, y: number, z: number, r: number, h: number): boolean;
}

export function opens(o: Open, x: number, y: number, z: number, r: number, h: number) {
  return o.sure && o.shows ? o.shows(x, y, z, r, h) : o.sees(x, z, r);
}

export const LINGER = 12;

export class Held<T> {
  private left = new Map<T, number>();
  keep(t: T, now: boolean) {
    if (now) { this.left.set(t, LINGER); return true; }
    const n = this.left.get(t);
    if (n === undefined) return false;
    if (n > 1) { this.left.set(t, n - 1); return true; }
    this.left.delete(t); return false;
  }
  has(t: T) { return this.left.has(t); }
  add(t: T) { this.left.set(t, LINGER); }
  drop(t: T) { this.left.delete(t); }
  clear() { this.left.clear(); }
  prune(here: (t: T) => boolean) { if (this.left.size > 64) for (const t of this.left.keys()) if (!here(t)) this.left.delete(t); }
}

export function inSight(c: Cone, o: Open, x: number, y: number, z: number, r: number, h: number, reach: number, was: boolean) {
  const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
  if (d > reach * 1.5) return false;
  const seen = c.holds(dx, dz, r + 1);
  if (was && seen) return true;
  if (d > reach) return false;
  return (seen && (!o.sure || !!o.culls)) || opens(o, x, y, z, r + (was ? 2.5 : 1.5), h);
}
