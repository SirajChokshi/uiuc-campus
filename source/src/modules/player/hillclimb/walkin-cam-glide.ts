

import { clamp, wrap } from './walkin-cam-gate.ts';

export interface Pose { x: number; y: number; z: number; toe: number; pitch: number; fov: number }
export const pose = (): Pose => ({ x: 0, y: 1.6, z: 0, toe: 0, pitch: 0, fov: 60 });
export const copy = (o: Pose, p: Pose) => { o.x = p.x; o.y = p.y; o.z = p.z; o.toe = p.toe; o.pitch = p.pitch; o.fov = p.fov; return o; };

export class Ease {
  x = 0; v = 0;
  set(x: number) { this.x = x; this.v = 0; return x; }
  to(goal: number, rate: number, top: number, acc: number, dt: number) {
    const d = goal - this.x, m = Math.abs(d);
    const want = Math.sign(d) * Math.min(top, m * rate, Math.sqrt(2 * acc * 0.8 * m));
    this.v += clamp(want - this.v, -acc * dt, acc * dt);
    const step = this.v * dt;
    if (Math.sign(step) === Math.sign(d) && Math.abs(step) >= m) { this.x = goal; this.v = step === 0 ? 0 : d / dt * 0.5; return this.x; }
    return (this.x += step);
  }
}

export interface Pace { rate: number; top: number; acc: number }
export const CALM: Pace = { rate: 4.5, top: 4.2, acc: 14 };
export const HURRY: Pace = { rate: 7, top: 5.5, acc: 26 };

export class Glide {
  readonly now = pose();
  private vx = 0; private vy = 0; private vz = 0;
  private toe = new Ease(); private pitch = new Ease(); private fov = new Ease();

  set(p: Pose) { copy(this.now, p); this.vx = this.vy = this.vz = 0; this.toe.set(p.toe); this.pitch.set(p.pitch); this.fov.set(p.fov); }

  turn(yaw: number, pitch: number) {
    const n = this.now;
    if (yaw) {
      const c = Math.cos(yaw), s = Math.sin(yaw), x = n.x, z = n.z, vx = this.vx, vz = this.vz;
      n.x = x * c + z * s; n.z = z * c - x * s;
      this.vx = vx * c + vz * s; this.vz = vz * c - vx * s;
    }
    if (pitch) n.pitch = this.pitch.x += pitch;
  }

  gap(g: Pose) { return Math.hypot(g.x - this.now.x, g.y - this.now.y, g.z - this.now.z); }
  settled(g: Pose, slack = 1) {
    const n = this.now;
    return this.gap(g) < 0.03 * slack && Math.abs(wrap(g.toe - n.toe)) < 0.004 * slack && Math.abs(g.pitch - n.pitch) < 0.004 * slack && Math.abs(g.fov - n.fov) < 0.15 * slack;
  }

  step(g: Pose, p: Pace, dt: number) {
    if (dt <= 0) return this.now;
    const n = this.now;
    let dx = g.x - n.x, dy = g.y - n.y, dz = g.z - n.z;
    const r0 = Math.hypot(n.x, n.z), r1 = Math.hypot(g.x, g.z);
    let dist = Math.hypot(dx, dy, dz);
    if (r0 > 0.6 && r1 > 0.6) {
      const a0 = Math.atan2(n.x, n.z), da = wrap(Math.atan2(g.x, g.z) - a0), arc = Math.abs(da) * (r0 + r1) / 2;
      if (Math.abs(da) > 0.05) {
        dist = Math.hypot(arc, r1 - r0, dy);
        const k = Math.min(1, 0.4 / Math.max(dist, 1e-3)), a = a0 + da * k, r = r0 + (r1 - r0) * k;
        dx = Math.sin(a) * r - n.x; dz = Math.cos(a) * r - n.z; dy *= k;
      }
    }
    const l = Math.hypot(dx, dy, dz);
    const sp = Math.min(p.top, dist * p.rate, Math.sqrt(2 * p.acc * 0.8 * dist));
    const k = l > 1e-6 ? sp / l : 0;
    let ax = dx * k - this.vx, ay = dy * k - this.vy, az = dz * k - this.vz;
    const am = Math.hypot(ax, ay, az), most = p.acc * dt;
    if (am > most) { ax *= most / am; ay *= most / am; az *= most / am; }
    this.vx += ax; this.vy += ay; this.vz += az;
    n.x += this.vx * dt; n.y += this.vy * dt; n.z += this.vz * dt;
    if (dist < 0.004 && Math.hypot(this.vx, this.vy, this.vz) < 0.2) { n.x = g.x; n.y = g.y; n.z = g.z; this.vx = this.vy = this.vz = 0; }
    n.toe = this.toe.to(this.toe.x + wrap(g.toe - this.toe.x), 5, 1.2, 5, dt);
    n.pitch = this.pitch.to(g.pitch, 5, 1.2, 5, dt);
    n.fov = this.fov.to(g.fov, 4, 22, 70, dt);
    return n;
  }
}
