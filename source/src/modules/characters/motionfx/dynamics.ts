import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, fore, upper } from '../rig.ts';
import { Spring } from './additive.ts';
import { addBend, clamp, damp, ease, wrap } from './pose.ts';

export class Dynamics {
  private roll = new Spring(); private pitch = new Spring(); private twist = new Spring(); private squat = new Spring(); private fling = new Spring(); private sway = new Spring();
  private all = [this.roll, this.pitch, this.twist, this.squat, this.fling, this.sway];
  private spin = 0; private vel = 0; private accel = 0; private peak = 0; private back = 0;
  drift = 0;
  backward = false;
  crisp = false;
  bankK = 1;
  private grace = 0;
  moved = false;

  reset(vel: number) {
    for (const s of this.all) s.clear();
    this.spin = this.accel = this.peak = this.drift = this.back = this.grace = 0; this.backward = false; this.vel = vel;
  }

  calm() { this.accel = this.peak = this.vel = 0; }

  land(hard: number) { 
    if (this.crisp) { this.squat.v += hard * (this.vel > 1 ? 26 : 34); this.pitch.v += hard * 10; this.fling.v += hard * 25; return; }
    this.squat.v += hard * 30; this.pitch.v += hard * 22; this.fling.v += hard * 45;
  }

  update(dt: number, grade: number, turned: number, vel: number, moving: boolean, lead: number | null, turn: number, push: number, steered: boolean, heading: number) {
    if (this.crisp) return this.quick(dt, grade, turned, vel, moving, turn, push, steered, heading);
    this.spin += (clamp(turned / dt, -10, 10) - this.spin) * damp(9, dt);
    this.accel += (clamp((vel - this.vel) / dt, -30, 30) - this.accel) * damp(7, dt);
    this.vel = vel;
    this.peak = Math.max(vel, this.peak - dt * 10);
    const bank = clamp(Math.atan((vel * this.spin) / 9.81) * 0.5, -0.26, 0.26);
    this.roll.step(dt, 11, 0.8, steered ? turn * 0.26 : moving ? bank : 0);
    const drive = (this.accel > 0 ? this.accel * 0.013 : this.accel * 0.011 * ease(0.5, 4, this.peak + 1.5)) * (this.backward ? -0.5 : 1);
    this.pitch.step(dt, 12, 0.55, steered ? push * 0.22 : clamp(drive + (moving ? clamp(grade * 0.35, -0.08, 0.14) : 0), -0.18, 0.26));
    const brake = moving || this.peak > 1 ? clamp((-this.accel - 6) / 14) * ease(1.5, 4.5, this.peak) : 0;
    this.squat.step(dt, 14, 0.7, brake * 0.09 + (moving ? Math.abs(this.roll.x) * 0.12 : 0));
    this.fling.step(dt, 10, 0.6, brake * 0.3);
    this.sway.step(dt, 8, 0.4, clamp(-this.accel * 0.018, -0.25, 0.4));
    this.twist.step(dt, 13, 0.9, lead ?? (steered ? turn * 0.45 : moving ? clamp(this.spin * 0.11, -0.5, 0.5) : 0));
    const away = Math.abs(heading);
    this.back += ((moving && away > (this.backward ? 1.5 : 1.9) ? 1 : 0) - this.back) * damp(this.backward ? 14 : 7, dt);
    if (this.back > 0.7) this.backward = true; else if (this.back < 0.3) this.backward = false;
    const off = this.backward ? wrap(heading - Math.PI) : heading;
    this.drift += ((moving && Math.abs(off) < 1.9 ? clamp(off, -0.9, 0.9) * ease(0.4, 1.5, vel) : 0) - this.drift) * damp(Math.abs(off) > 0.6 ? 8 : 5, dt);
  }

  private quick(dt: number, grade: number, turned: number, vel: number, moving: boolean, turn: number, push: number, steered: boolean, heading: number) {
    this.spin += (clamp(turned / dt, -60, 60) - this.spin) * damp(12, dt);
    if (moving && this.vel <= 0) this.grace = 0.35;
    this.grace = Math.max(0, this.grace - dt);
    const gain = clamp((vel - this.vel) / dt, -150, 150);
    this.accel += ((moving ? gain : 0) - this.accel) * damp(10, dt);
    this.vel = vel;
    this.peak = moving ? Math.max(vel, this.peak - dt * 10) : Math.max(0, this.peak - dt * 20);
    const away = Math.abs(heading);
    const carve = moving && this.grace <= 0 ? 1 - ease(0.35, 0.8, away) : 0;
    const rate = Math.sign(this.spin) * Math.max(0, Math.abs(this.spin) - 0.4);
    const bank = clamp(Math.atan((vel * clamp(rate, -7, 7)) / 9.81) * 0.3, -0.14, 0.14) * carve;
    this.roll.step(dt, 16, 1, steered ? turn * 0.16 : bank * this.bankK);
    const drive = clamp(this.accel * 0.005, -0.07, 0.11) * (1 - ease(0.6, 1.2, away));
    this.pitch.step(dt, 16, 0.9, steered ? push * 0.14 : clamp(drive + (moving ? clamp(grade * 0.2, -0.05, 0.08) : 0), -0.14, 0.18));
    const brake = moving ? clamp((-this.accel - 10) / 20) * ease(2.5, 6, this.peak) : 0;
    this.squat.step(dt, 20, 0.9, brake * 0.05);
    this.fling.step(dt, 14, 0.8, 0);
    this.sway.step(dt, 12, 0.7, clamp(-this.accel * 0.008, -0.12, 0.18));
    this.twist.step(dt, 16, 1, steered ? turn * 0.3 : moving ? clamp(this.spin * 0.06, -0.25, 0.25) : 0);
    this.back += ((moving && vel > 0.8 && away > (this.backward ? 1.5 : 2.3) ? 1 : 0) - this.back) * damp(this.backward ? 12 : 2.5, dt);
    if (this.back > 0.6) this.backward = true; else if (this.back < 0.3) this.backward = false;
    const off = this.backward ? wrap(heading - Math.PI) : heading;
    this.drift += ((moving && Math.abs(off) < 1.9 && Math.abs(this.spin) < 2.5 ? clamp(off, -0.6, 0.6) * ease(0.3, 0.6, Math.abs(off)) * ease(0.6, 1.5, vel) : 0) - this.drift) * damp(4, dt);
  }

  apply(R: Rig) {
    this.moved = false;
    const roll = this.roll.x, pitch = this.pitch.x, lead = this.twist.x, sq = Math.max(0, this.squat.x), fl = Math.max(0, this.fling.x), sw = this.sway.x, dr = this.drift * 0.6;
    if (Math.abs(roll) + Math.abs(pitch) + Math.abs(lead) + sq + fl + Math.abs(sw) + Math.abs(dr) < 0.004) return false;
    this.moved = true;
    R.root.y -= Math.min(sq, 0.25);
    addBend(R, HIPS, pitch * 0.45, dr, -roll * 0.55);
    R.root.x -= Math.sin(roll) * 0.75;
    R.root.z += pitch * (pitch < 0 ? 0.2 : 0.06);
    addBend(R, SPINE, pitch * 0.35, lead * 0.2 - dr * 0.5, -roll * 0.25);
    addBend(R, CHEST, pitch * 0.3, lead * 0.25 - dr * 0.4, -roll * 0.25);
    addBend(R, NECK, -pitch * 0.25, lead * 0.25, roll * 0.15);
    addBend(R, HEAD, -pitch * 0.25, lead * 0.3 - dr * 0.1, roll * 0.25);
    if (fl > 0.01 || Math.abs(sw) > 0.01) for (let s = 0; s < 2; s++) { addBend(R, upper(s), -0.5 * fl - sw, 0, s ? -fl : fl); addBend(R, fore(s), -0.6 * fl - Math.max(0, sw) * 0.6); }
    return Math.abs(roll) + Math.abs(pitch) + Math.abs(dr) + sq > 0.006;
  }
}
export const headingOf = (dx: number, dz: number, face: number) => wrap(Math.atan2(-dx, -dz) - face);
