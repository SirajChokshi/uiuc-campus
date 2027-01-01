import type { V3 } from '../../../core/physics.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp, damp, Spring } from '../camrig/math.ts';

const AHEAD = 0.8;
const EVERY = 0.05;
const HOLD = 0.4;
const FLOOR = 0.04, MOST = 0.3;
const SPARE = 0.02;
const ROCK = 0.035;

const vec = (): V3 => ({ x: 0, y: 0, z: 0 });

export class Duck {
  dip = 0;
  private eased = new Spring();
  private goal = Infinity;
  private held = 0;
  private since = 1;
  private slope = 0;
  private o = vec();
  private d = vec();

  reset() { this.dip = this.eased.set(0); this.goal = Infinity; this.held = this.slope = 0; this.since = 1; }

  pitch(dt: number, from: V3, yaw: number, pitch: number, len: number, vel: V3, size: V3, clear: Clear, snap: boolean) {
    if (snap) this.reset();
    if (size.z < 2.8) return pitch;
    this.since += dt;
    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 2) this.slope += (clamp(vel.y / speed, -0.2, 0.2) - this.slope) * damp(1.5, dt);
    if (snap || this.since >= EVERY) {
      const gap = snap ? 0 : this.since;
      this.since = 0;
      const want = this.scout(from, yaw, pitch, len, vel, size, clear, snap);
      if (want <= this.goal && want < Infinity) { this.goal = want; this.held = HOLD; }
      else if ((this.held -= gap) <= 0) this.goal = want;
    }
    const dip = clamp(pitch - this.goal, 0, Math.max(0, Math.min(MOST, pitch - FLOOR)));
    if (!dip && !this.dip) return pitch;
    this.dip = snap ? this.eased.set(dip) : this.eased.to(dip, dip > this.dip ? 0.2 : 0.7, dt);
    if (!dip && this.dip < 0.001) this.dip = this.eased.set(0);
    return pitch - this.dip;
  }

  private aim(yaw: number, pitch: number) {
    const c = Math.cos(pitch);
    this.d.x = Math.sin(yaw) * c; this.d.y = Math.sin(pitch); this.d.z = Math.cos(yaw) * c;
    return this.d;
  }

  private need(o: V3, yaw: number, pitch: number, len: number, clear: Clear, rock = 0) {
    const most = Math.min(MOST, pitch - FLOOR);
    if (most < 0.02) return Infinity;
    if (clear(o, this.aim(yaw, pitch + rock), len) >= len - 1e-3) return Infinity;
    if (clear(o, this.aim(yaw, pitch - most), len) < len - 1e-3) return Infinity;
    let lo = -rock, hi = most;
    for (let i = 0; i < 5; i++) {
      const mid = (lo + hi) / 2;
      if (clear(o, this.aim(yaw, pitch - mid), len) < len - 1e-3) lo = mid; else hi = mid;
    }
    return pitch - Math.min(most, hi + SPARE);
  }

  private scout(from: V3, yaw: number, pitch: number, len: number, vel: V3, size: V3, clear: Clear, snap: boolean) {
    const o = this.o, d = this.d;
    let dip = this.need(from, yaw, pitch, len, clear);
    const speed = Math.hypot(vel.x, vel.z);
    if (snap || speed < 2) return dip;
    const wx = vel.x / speed, wz = vel.z / speed;
    if (wx * Math.sin(yaw) + wz * Math.cos(yaw) > -0.85) return dip;
    const nose = size.z / 2;
    d.x = wx; d.y = 0; d.z = wz;
    const stride = Math.max(0, clear(from, d, speed * AHEAD + nose) - nose);
    const n = clamp(Math.ceil(stride / 3), 2, 6);
    for (let k = 1; k <= n && stride > 0.5; k++) {
      const m = (stride * k) / n;
      o.x = from.x + wx * m; o.y = from.y + this.slope * m; o.z = from.z + wz * m;
      dip = Math.min(dip, this.need(o, yaw, pitch, len, clear, ROCK));
    }
    return dip;
  }
}
