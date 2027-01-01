import { wrapAngle } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Boom, Clear } from '../camrig/boom.ts';
import { clamp, damp, ramp } from '../camrig/math.ts';

const AHEAD = 0.45;
const SWING = 1.3;
const GENTLE = 2.5, MOST = 24;

const vec = (): V3 => ({ x: 0, y: 0, z: 0 });

export class Early {
  private yaw = 0;
  private rate = 0;
  private since = 1;
  private pull = 0;
  private free: number[] = [];
  private when: number[] = [];
  private count = 0;
  private age = 0;
  private left = Infinity;
  private o = vec();
  private d = vec();

  private reset() { this.rate = this.pull = this.count = 0; this.since = 1; }

  follow(boom: Boom, dt: number, from: V3, yaw: number, pitch: number, len: number, room: number, vel: V3, size: V3, clear: Clear, snap: boolean, left = Infinity) {
    this.left = left;
    const to = this.room(dt, from, yaw, pitch, len, room, boom.reach, vel, Math.min(size.z, size.x * 2) / 2, clear, snap);
    if (to < room && to < boom.reach) {
      return boom.follow(to, to, dt, false, len);
    }
    return boom.follow(room, room, dt, snap, len);
  }

  private room(dt: number, from: V3, yaw: number, pitch: number, len: number, room: number, reach: number, vel: V3, nose: number, clear: Clear, snap: boolean) {
    if (snap) { this.reset(); this.yaw = yaw; return room; }
    if (dt <= 0) return Math.min(room, reach);
    const r = clamp(wrapAngle(yaw - this.yaw) / dt, -8, 8);
    this.yaw = yaw;
    this.rate += (r - this.rate) * damp(Math.abs(r) > Math.abs(this.rate) ? 30 : 10, dt);
    this.since += dt; this.age += dt;
    if (this.since >= 0.03) { this.since = this.age = 0; this.scout(from, yaw, pitch, len, room, vel, nose, clear); }

    const now = Math.min(room, reach);
    let goal = room, need = 0;
    for (let i = 0; i < this.count; i++) {
      const t = Math.max(0.05, this.when[i] - this.age), f = this.free[i];
      if (f >= now) continue;
      goal = Math.min(goal, f);
      need = Math.max(need, (now - f) / t);
    }
    if (need < GENTLE && this.pull === 0) return room;
    if (need <= 0) { this.pull = 0; return room; }
    const want = Math.min(MOST, need * 1.3 + 1);
    this.pull = Math.min(want, this.pull + (50 + need * 10) * dt);
    return Math.max(goal, now - this.pull * dt);
  }

  private scout(from: V3, yaw: number, pitch: number, len: number, room: number, vel: V3, nose: number, clear: Clear) {
    this.count = 0;
    const speed = Math.hypot(vel.x, vel.z), spin = Math.abs(this.rate);
    const turning = spin > 0.25, o = this.o, d = this.d;
    const wx = speed > 1 ? vel.x / speed : 0, wz = speed > 1 ? vel.z / speed : 0;
    const across = speed > 1 ? Math.abs(wx * Math.cos(yaw) - wz * Math.sin(yaw)) * speed : 0;
    const back = speed > 1 ? (wx * Math.sin(yaw) + wz * Math.cos(yaw)) * speed : 0;
    const moving = across > 1.5 || back > 1.5;
    if (!turning && !moving) return;
    const span = turning ? Math.min(AHEAD, SWING / spin) : AHEAD;
    let stride = 0;
    if (speed > 1) {
      d.x = wx; d.y = 0; d.z = wz;
      stride = Math.max(0, clear(from, d, speed * span + nose) - nose);
    }
    const n = Math.round(clamp(Math.max((spin * span) / 0.15, ((stride * across) / Math.max(speed, 1)) / 0.8), 2, 8));
    const c = Math.cos(pitch), up = Math.sin(pitch);
    for (let k = 1; k <= n; k++) {
      const t = (span * k) / n, m = Math.min(stride, speed * t), a = yaw + (turning ? clamp(this.rate * t, -this.left, this.left) : 0);
      o.x = from.x + wx * m; o.y = from.y + (speed > 1 ? (vel.y * m) / speed : 0); o.z = from.z + wz * m;
      d.x = Math.sin(a) * c; d.y = up; d.z = Math.cos(a) * c;
      const f = clear(o, d, len);
      if (f >= len - 1e-3) continue;
      if (!turning && room < len - 1e-3 && f > room - (Math.max(0, back) * t) / c - 0.3) continue;
      this.free[this.count] = f + ramp(0.3, AHEAD, t) * 0.6;
      this.when[this.count++] = t;
    }
  }
}
