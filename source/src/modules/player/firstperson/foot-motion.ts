import { clamp, damp, ramp, Spring, Track } from '../camrig/math.ts';

const BELOW = 0.25, ABOVE = 0.25;

export class Ride {
  y = 0;
  grade = 0;
  private t = new Track();
  private last = 0;
  private rise = 0;
  private run = 0;
  private air = 0;

  set(y: number) { this.y = this.last = this.t.set(y); this.grade = this.rise = this.run = this.air = 0; return y; }

  update(y: number, run: number, grounded: boolean, dt: number) {
    if (dt <= 0) return this.y;
    const d = y - this.last;
    this.last = y;
    if (grounded) {
      if (this.air > 0.15) { this.rise = this.run = 0; this.t.v = 0; }
      else {
        const keep = Math.exp(-(run * 0.9 + dt * 0.8));
        this.rise = this.rise * keep + clamp(d, -0.5, 0.5); this.run = this.run * keep + run;
      }
      this.grade += (clamp(this.rise / Math.max(this.run, 0.6), -0.8, 0.8) - this.grade) * damp(4, dt);
      this.air = 0;
      const off = Math.abs(y - this.t.x);
      this.y = this.t.to(y, 0.14 + 0.04 * ramp(0.02, 0.15, off), dt, 0.95, 7, 6);
      const held = clamp(this.y, y - BELOW, y + ABOVE);
      if (held !== this.y) this.y = this.t.x = held;
    } else {
      this.air += dt;
      this.grade *= 1 - damp(3, dt);
      const off = (this.y - (y - d)) * (1 - damp(12, dt));
      this.y = this.t.set(y + off);
    }
    return this.y;
  }
}

export interface Posture { up: number; fwd: number; nod: number; roll: number }

const arc = (k: number) => Math.sin(Math.PI * clamp(k, 0, 1));

export function crossing(kind: 'vault' | 'mantle', k: number, height: number, out: Posture) {
  const h = clamp(height, 0.3, 2.2);
  if (kind === 'vault') {
    const a = arc(k);
    out.up = -Math.min(0.45, h * 0.4) * a; out.fwd = 0.08 * a; out.nod = 0.1 * a; out.roll = 0.06 * a;
  } else {
    const a = arc(k * 1.05), s = ramp(0.3, 1.2, h);
    out.up = -0.35 * s * a; out.fwd = 0.12 * s * a; out.nod = 0.16 * s * a; out.roll = 0.02 * a;
  }
  return out;
}

export const LOW = 0.8, SEATED = 1.2, GROUNDED = 0.85;
export const AFLOAT = 0.36;

export class Carriage implements Posture {
  up = 0; fwd = 0; nod = 0; roll = 0;
  private s = [new Spring(), new Spring(), new Spring(), new Spring()];
  set() { for (const s of this.s) s.set(0); this.up = this.fwd = this.nod = this.roll = 0; }
  to(p: Posture, time: number, dt: number, cut = false) {
    const [a, b, c, d] = this.s;
    if (cut) { this.up = a.set(p.up); this.fwd = b.set(p.fwd); this.nod = c.set(p.nod); this.roll = d.set(p.roll); return; }
    this.up = a.to(p.up, time, dt); this.fwd = b.to(p.fwd, time, dt); this.nod = c.to(p.nod, time, dt); this.roll = d.to(p.roll, time * 1.3, dt);
  }
}

export const WIDE = 70, RUSH = 5;
export const fovFor = (aspect: number) => WIDE + 8 * (1 - ramp(1, 1.6, aspect || 1.78));
export const lookGain = (pad: boolean) => (pad ? 0.9 : 0.85);
