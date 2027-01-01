import type { V3 } from '../../../core/physics.ts';
import { clamp, ease, mix } from '../jumpb/arc.ts';

const severity = (over: number) => clamp(over / 5, 0, 1);

export const recoverFor = (over: number) => mix(0.4, 0.85, severity(over));
export const braceFor = (over: number) => recoverFor(over) + 0.25;

export class Roll {
  private t = 0;
  private time = 0.6;
  private entry = 4;
  private mid = 4;
  private out = 3.5;
  private stuck = 0;
  private air = 0;
  private speed = 0;
  cut = false;
  on = false;
  get into() { return this.t; }

  start(pace: number, over: number) {
    const s = severity(over);
    this.t = this.stuck = this.air = 0; this.cut = false; this.on = true;
    this.entry = this.speed = clamp(pace, 3, 9);
    this.mid = clamp(this.entry * mix(0.85, 0.7, s), 3.4, 5.6);
    this.out = clamp(this.entry * mix(0.8, 0.62, s), 3, 5.4);
    this.time = mix(0.66, 0.56, ease(3.5, 7.5, this.entry)) + 0.08 * s;
    return this.time;
  }

  drive(v: V3, fx: number, fz: number, got: number, grounded: boolean, dt: number) {
    if (this.t > 0.05) this.stuck = got < this.speed * 0.45 ? this.stuck + dt : 0;
    this.air = grounded ? 0 : this.air + dt;
    if (this.stuck > 0.08 || this.air > 0.15) { this.cut = true; this.on = false; return 0; }
    this.t += dt;
    const u = this.t / this.time;
    this.speed = mix(mix(this.entry, this.mid, ease(0, 0.3, u)), this.out, ease(0.55, 1, u));
    v.x = fx * this.speed; v.z = fz * this.speed;
    this.on = this.t < this.time;
    return Math.max(0, this.time - this.t);
  }
}

const rolls = new WeakMap<object, Roll>();
export function rollOf(owner: object) {
  let r = rolls.get(owner);
  if (!r) rolls.set(owner, (r = new Roll()));
  return r;
}
