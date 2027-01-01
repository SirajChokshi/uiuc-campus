import type { Controls } from '../chassis.ts';
import type { Spec } from '../specs.ts';
import type { Tune } from './profiles.ts';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export class Drift {
  amount = 0;
  dir = 0;
  pulling = false;
  leaving = false;
  trim = 0;
  bend = 0; yaw = 0; push = 0;
  private kick = 0;
  private grace = 0;
  private against = 0;
  private held = 0;
  private goal = 0;
  private out = 0;

  reset() { this.amount = this.dir = this.kick = this.grace = this.against = this.held = this.goal = this.trim = this.bend = this.out = 0; this.pulling = this.leaving = false; }

  update(dt: number, k: Controls, u: Tune, drive: number, v: number, angle: number, onGround: boolean) {
    this.kick = Math.max(0, this.kick - dt);
    const side = Math.abs(k.steer) > 0.2 ? Math.sign(k.steer) : 0;
    if (k.handbrake && u.angle > 0 && v > 5.5 && side && onGround && (this.amount < 0.1 || this.dir !== side)) {
      this.kick = this.dir && this.dir !== side ? 0.45 : 0.35;
      this.dir = side; this.grace = 0; this.against = 0; this.held = 0; this.trim = 1; this.goal = angle * side; this.leaving = false; this.out = 0;
    }
    if (!this.dir) return;
    const into = clamp(k.steer, -1, 1) * this.dir;
    this.trim = approach(this.trim, into, (into < this.trim ? 3.2 : 4.5) * dt);
    this.pulling = v > 4.5 && (k.handbrake || this.kick > 0) && (u.thrust > 0 || this.held < 1.1);
    if (this.pulling) {
      this.amount = Math.min(1, this.amount + dt * 7 * Math.sqrt(u.agile));
      this.leaving = false; this.grace = 0.25; this.against = this.out = 0;
      this.held += dt;
      return;
    }
    if (onGround) {
      this.against = into < -0.3 ? this.against + dt : Math.max(0, this.against - dt * 2);
      const powered = u.thrust > 0 && drive > 0.3 && v > 7;
      if (powered && into > 0.15) this.grace = 0.32; else this.grace -= dt;
      if (!this.leaving && (!powered || this.grace <= 0 || this.against > 0.4 || (this.held > 0.5 && angle * this.dir < 0.05))) this.leaving = true;
      if (into > 0.15 && !this.leaving) this.held += dt;
    }
    if (!this.leaving) { this.amount = Math.min(1, this.amount + dt * 2); return; }
    const back = Math.abs(angle) < 0.1 || v < 4.5 || (this.out += dt) > 1;
    if (back) this.amount = Math.max(0, this.amount - dt * 5);
    if (this.amount === 0) this.reset();
  }

  steer(dt: number, s: Spec, u: Tune, drive: number, hs: number, angle: number, g: number, top: number, boost: boolean, ask: number, hold: number) {
    const d = this.dir, a = angle * d, calm = clamp((hs - 14) / 24, 0, 1);
    const deep = u.angle * (1 - 0.35 * calm);
    const grip = (g * 1.2) / Math.max(5, hs), most = Math.min(1.8 * u.carve, grip * (this.pulling ? 1.9 : 1.55 + 0.2 * clamp(1 - (hs - 8) / 14, 0, 1)) * u.carve);
    let want = 0;
    if (this.pulling) want = deep * 1.05;
    else if (!this.leaving) want = deep * (0.3 + 0.65 * (this.trim * 0.5 + 0.5) + 0.1 * Math.max(0, this.trim));
    this.goal = approach(this.goal, want, dt * (this.leaving ? 2 + Math.max(0, -this.trim) * 0.8 : 2 + u.agile * 0.8));
    const bite = clamp(0.45 + a / (deep * 0.7), 0, 1);
    let curve = d * most * bite * (this.pulling ? 1 : 0.6 + 0.4 * this.trim);
    if (this.leaving) curve = clamp(ask * 1.1 + angle, -grip * 1.4, grip * 1.4);
    this.bend += (curve * hold - this.bend) * Math.min(1, dt * 9);
    const gain = this.pulling ? 7 : 5.5;
    this.yaw = clamp(this.bend + (this.goal * d - angle) * gain * Math.sqrt(u.agile), -3.2, 3.2);
    const tail = u.thrust > 0 ? u.thrust : 0.5;
    const thrust = drive > 0 && hs < top ? s.accel * tail * drive * (this.pulling ? 0.6 : 1) * (boost ? 1.5 : 1) * (1 - (hs / top) ** 2) : 0;
    const drag = (this.pulling ? (u.thrust > 0 ? 2.5 + hs * 0.12 : 4.5) : drive > 0 ? 0.6 : 1.6) + Math.abs(a) * (2.5 + hs * 0.2);
    this.push = (thrust - drag) * hold;
  }

  from(rate: number) { this.bend = rate; }
}
