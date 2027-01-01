import { Quaternion, Vector3 } from 'three/webgpu';
import { turnBy } from '../../motionfx/additive.ts';
import { HIPS, type Rig } from '../../rig.ts';

const q = new Quaternion(), ax = new Vector3(), UP = new Vector3(0, 1, 0);

export class Mass {
  x = 0; v = 0;
  step(to: number, w: number, zeta: number, dt: number) {
    if (dt <= 0) return this.x;
    const n = Math.min(12, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((to - this.x) * w * w - 2 * zeta * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  lag(to: number, w: number, zeta: number, dt: number) { return this.step(to, w, zeta, dt) - to; }
  clear(x = 0) { this.x = x; this.v = 0; }
}

export const soft = (x: number, most: number) => most * Math.tanh(x / most);

export function tip(R: Rig, b: number, right: number, ahead: number) {
  const m = Math.hypot(right, ahead);
  if (m < 1e-5) return;
  q.setFromAxisAngle(ax.set(-ahead / m, 0, -right / m), m);
  turn(R, b, q);
}
export function yaw(R: Rig, b: number, by: number) { if (Math.abs(by) > 1e-5) turn(R, b, q.setFromAxisAngle(UP, by)); }
export function turn(R: Rig, b: number, by: Quaternion) {
  if (b === HIPS) { R.local[HIPS].premultiply(by); R.fk(); } else turnBy(R, b, by);
}
export function about(R: Rig, b: number, x: number, y: number, z: number, by: number) {
  if (Math.abs(by) > 1e-5) turn(R, b, q.setFromAxisAngle(ax.set(x, y, z), by));
}
