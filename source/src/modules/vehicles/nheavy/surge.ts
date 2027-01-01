import { approach, clamp, mix, ramp, torque } from '../drive/tune.ts';

const KICK = 0.7, RECHARGE = 3, FADE = 0.35;
const SURGE = 0.9;

export class Surge {
  private charge = 1;
  private kick = 0;
  private flow = 0;
  private on = false;
  private carry = -1;
  kicks = 0; vents = 0;
  private held = 0;

  get busy() { return this.on || this.flow > 0 || this.charge < 1 || this.carry >= 0; }

  reset() { this.charge = 1; this.kick = this.flow = this.held = 0; this.on = false; this.carry = -1; }

  step(dt: number, a: number, on: boolean, gas: number, v: number, accel: number, top: number, bias: number) {
    const live = on && gas > 0;
    if (live && !this.on) {
      this.kick = this.charge; this.held = 0;
      if (this.charge > 0.5 && gas > 0.5) this.kicks++;
    } else if (!live && this.on && this.held > 0.6) this.vents++;
    this.on = live;
    const plainTop = on ? top / 1.25 : top;
    if (live) {
      this.held += dt; this.flow = 1;
      this.kick = approach(this.kick, 0, dt / KICK); this.charge = approach(this.charge, 0, dt / KICK);
      this.carry = v > plainTop ? 0 : -1;
    } else {
      this.kick = 0; this.charge = approach(this.charge, 1, dt / RECHARGE);
      this.flow = gas > 0 && !on ? approach(this.flow, 0, dt / FADE) : 0;
      if (this.carry >= 0) this.carry = v > plainTop - 0.5 ? this.carry + dt : -1;
    }
    if (gas <= 0 || (on ? this.kick <= 0 : this.flow <= 0)) return a;
    const f = Math.max(v, 0), plain = on ? accel / 1.55 : accel;
    const base = plain * torque(f / plainTop, bias), full = plain * 1.55 * torque(f / (plainTop * 1.25), bias), gain = Math.max(0, full - base);
    return on ? a + gas * gain * SURGE * this.kick * this.kick : a + gas * gain * this.flow * this.flow;
  }

  over(v: number, top: number) {
    const plain = 1 + (v - top) * 0.4;
    if (this.carry < 0 || this.on) return plain;
    const soft = clamp(1 + (v - top) * 0.2, 0, 3.2) * ramp(v - top, 0, 1.5);
    return mix(0.3, 1, ramp(this.carry, 0, 1)) * Math.min(plain, soft);
  }
}
