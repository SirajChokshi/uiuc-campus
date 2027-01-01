import type { Vector3 } from 'three';
import { clamp, ramp, wrap } from '../drive/tune.ts';
import { jolt, type Springs } from './springs.ts';

const yawOf = (x: number, z: number) => Math.atan2(-x, -z);

export class Flight {
  readonly k: Springs;
  load = 0;
  shove = 0;
  nose = 0; cant = 0;
  rough = 0;
  clean = false;
  private owed = 0;

  constructor(k: Springs) { this.k = k; }

  reset() { this.clean = false; this.load = this.shove = this.nose = this.cant = this.rough = this.owed = 0; }

  get trim() { return 0.24 * (0.4 + 0.6 * this.k.level); }
  get trimRate() { return 0.9 * this.k.level; }
  curve(authority: number) { return 0.2 * Math.min(1.1, authority); }
  lead(authority: number) { return 0.32 * clamp(authority, 0.5, 1.1); }

  land(air: number, vel: Vector3, fwd: Vector3, right: Vector3, floor: Vector3 | null) {
    this.clean = !!floor;
    if (!floor) { this.nose = this.cant = this.rough = this.owed = 0; return; }
    this.nose = floor.dot(fwd); this.cant = floor.dot(right);
    const hs = Math.hypot(vel.x, vel.z), fall = -vel.y;
    const askew = hs > 5 ? Math.abs(wrap(yawOf(fwd.x, fwd.z) - yawOf(vel.x, vel.z))) : 0;
    const down = ramp(-this.nose, 0.1, 0.22), back = ramp(this.nose, 0.12, 0.24), across = ramp(askew, 0.15, 0.4);
    const real = ramp(air, 0.4, 0.8) * ramp(fall, 2, 5);
    this.rough = Math.max(down, back * 0.6, across * 0.6) * real;
    this.owed = (Math.max(0.17 * down, 0.08 * back, 0.06 * across) + 0.12 * ramp(fall, 14, 22)) * real;
  }

  scrub(dt: number, vel: Vector3) {
    if (this.owed <= 0) return;
    const lost = Math.min(this.owed, 0.6 * dt);
    this.owed -= lost;
    vel.x *= 1 - lost; vel.z *= 1 - lost;
  }

  curb(speed: number) { return jolt(this.k, speed); }

  pushed(dv: number) { this.shove = clamp(this.shove + dv, -6, 6); }
  take() { const s = this.shove; this.shove = 0; return s; }
}
