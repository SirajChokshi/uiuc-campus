import { Vector3 } from 'three';
import { GROUP, type Physics } from '../../../core/physics.ts';
import { approach, clamp } from '../drive/tune.ts';
import type { Spec } from '../specs.ts';

const DOWN = { x: 0, y: -1, z: 0 }, UP = new Vector3(0, 1, 0);
const axis = new Vector3(), side = new Vector3(), spin = new Vector3(), o = { x: 0, y: 0, z: 0 };

export class Rocker {
  private charge = 0;
  private last = 0;
  private idle = 0; private lain = 0;
  private way = 0; private t = 0;
  private reach: number; private half: number; private lift: number;
  private p: Physics;

  constructor(p: Physics, s: Spec) {
    this.p = p;
    this.half = s.h / 2 - Math.min(0.9, s.r + 0.12);
    this.reach = Math.hypot(s.w, s.h) / 2;
    this.lift = Math.max(s.w, s.h) + 1;
  }

  reset() { this.charge = this.last = this.idle = this.lain = this.way = this.t = 0; }
  get rolling() { return this.way !== 0; }

  step(dt: number, steer: number, pos: Vector3, fwd: Vector3, up: Vector3, vel: Vector3, w: Vector3): boolean {
    if (!this.way && up.y > 0.5) { this.reset(); return false; }
    const fl = Math.hypot(fwd.x, fwd.z);
    if (fl < 0.5) { this.reset(); return false; }
    axis.set(fwd.x / fl, 0, fwd.z / fl);
    side.crossVectors(axis, UP);
    const off = Math.atan2(up.dot(side), up.y);

    if (this.way) {
      this.t += dt;
      let left = -off;
      if (left * this.way < 0 && Math.abs(left) > 2.5) left += this.way * 2 * Math.PI;
      if (up.y > 0.95 || this.t > 1.6) { this.reset(); w.multiplyScalar(0.3); return true; }
      const floor = this.floor(pos);
      if (floor === null) { this.reset(); return false; }
      const mid = pos.y + up.y * this.half, want = floor + this.reach + 0.1;
      const rate = this.way * clamp(Math.abs(left) * 7, 2, 5);
      w.copy(axis).multiplyScalar(rate);
      vel.x *= 0.9; vel.z *= 0.9;
      vel.y = clamp((want - mid) * 10, -3, 7) + 9.81 * dt;
      return true;
    }

    if (Math.hypot(vel.x, vel.z) > 4) { this.reset(); return false; }
    if ((this.lain += dt) < 0.4) return false;
    const k = Math.abs(steer) > 0.4 ? Math.sign(steer) : 0;
    this.idle += dt;
    if (this.idle > 1.5) this.charge = this.last = 0;
    if (!k) return false;
    if (this.floor(pos) === null) return false;
    if (k !== this.last) {
      this.charge = this.last ? this.charge + 1 : 0;
      this.last = k; this.idle = 0;
      vel.y = Math.max(vel.y, 1.2 + 0.6 * this.charge);
      if (this.charge >= (up.y < -0.5 ? 2 : 1)) {
        this.way = Math.abs(off) > 2.6 ? k : -Math.sign(off);
        this.t = 0;
        return true;
      }
    }
    const most = 0.25 + 0.2 * this.charge, now = w.dot(axis);
    const tipped = up.y < 0 ? -(Math.PI - Math.abs(off)) * Math.sign(off) : 0;
    const goal = tipped * k > most ? 0 : k * (1.5 + this.charge);
    spin.copy(w).addScaledVector(axis, approach(now, goal, dt * 20) - now);
    w.copy(spin);
    return true;
  }

  private floor(pos: Vector3) {
    o.x = pos.x; o.y = pos.y + 0.5; o.z = pos.z;
    const hit = this.p.raycast(o, DOWN, this.lift + 1.5, GROUP.ground | GROUP.static);
    return hit ? hit.point.y : null;
  }
}
