import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { clamp, damp, lerp, ramp, Spring } from '../camrig/math.ts';

const SLACK = 0.06;
const CALM = 4.5, QUICK = 9;
const HOLD = 0.5;
const FACE = 0.12;
const FLOOR = -0.12;
const DOWN = 0.85, UP = 0.2;
const AWAY = 1.5;

export interface Look {
  eye: V3; yaw: number;
  pitch: number;
  tall: number;
  idle: number; mouse: boolean;
}

export interface Mark {
  who: object;
  feet: V3; head: V3; chest: V3;
  fallen: boolean;
  urged?: boolean;
}

const past = (v: number, s: number) => Math.sign(v) * Math.max(0, Math.abs(v) - s);

export class Gaze {
  turn = 0;
  dip = 0;
  private who: object | null = null;
  private bearing = 0;
  private quick = 0;
  private rate = new Spring();
  private tilt = new Spring();
  private low = 0;
  private aim: V3 = { x: 0, y: 0, z: 0 };
  private rel: V3 = { x: 0, y: 0, z: 0 };

  reset() { this.who = null; this.turn = this.dip = this.quick = this.low = 0; this.rate.set(0); this.tilt.set(0); }

  get down() { return this.low; }

  update(dt: number, L: Look, m: Mark | null, dodging: boolean) {
    this.turn = 0;
    if (dt <= 0) return this;
    const free = L.mouse ? ramp(0.25, 0.7, L.idle) : ramp(0.1, 0.4, L.idle);
    this.quick = dodging ? HOLD : Math.max(0, this.quick - dt);
    let goal = 0;
    if (!m) { this.who = null; this.low = Math.max(0, this.low - dt * 2); this.rate.set(0); }
    else {
      const fresh = m.who !== this.who;
      this.who = m.who;
      this.low = clamp(this.low + (m.fallen ? dt / 0.35 : -dt / 0.6), 0, 1);
      const f = m.feet, k = fresh ? 1 : damp(lerp(7, 10, this.low), dt), w = lerp(0.25, 0.55, this.low);
      const tx = lerp(m.head.x, m.chest.x, w) - f.x, ty = lerp(m.head.y, m.chest.y, w) - f.y, tz = lerp(m.head.z, m.chest.z, w) - f.z;
      this.rel.x += (tx - this.rel.x) * k; this.rel.y += (ty - this.rel.y) * k; this.rel.z += (tz - this.rel.z) * k;
      const a = this.aim, hold = lerp(0.5, 1, this.low);
      a.x = f.x + this.rel.x * hold; a.y = f.y + this.rel.y; a.z = f.z + this.rel.z * hold;
      const dx = a.x - L.eye.x, dz = a.z - L.eye.z, span = Math.hypot(dx, dz);
      const to = yawFromDir(dx, dz), off = wrapAngle(to - L.yaw);
      const step = fresh ? 0 : clamp(wrapAngle(to - this.bearing), -0.5, 0.5);
      this.bearing = to;
      const q = ramp(0, HOLD * 0.6, this.quick);
      const mine = L.mouse && !m.urged ? 1 - ramp(AWAY, AWAY + 0.5, Math.abs(off)) * (1 - q) : 1;
      const grip = free * mine * ramp(0.2, 0.45, span);
      const carry = step * lerp(0.5, 0.8, q);
      const most = lerp(CALM, QUICK, q), err = past(off - carry, SLACK * (1 - q));
      if (grip <= 0) this.rate.set(0);
      const r = this.rate.to(clamp(err * lerp(4, 7, q), -most, most), lerp(0.18, 0.08, q), dt) * dt;
      const close = Math.abs(r) > Math.abs(off - carry) && r * off > 0 ? off - carry : r;
      this.turn = grip > 0 ? (carry + close) * grip : 0;

      const below = Math.atan2(L.eye.y - a.y, Math.max(span, 0.4));
      const want = below + Math.atan(lerp(FACE, FLOOR, this.low) * L.tall);
      const own = 1 - ramp(0.35, 0.7, Math.abs(L.pitch - 0.05));
      const lim = lerp(0.18, DOWN, this.low);
      goal = clamp(want - L.pitch, -UP, lim) * own * (L.mouse ? 1 - ramp(AWAY, AWAY + 0.5, Math.abs(off)) : 1);
      if (L.mouse && free < 1) goal = lerp(this.tilt.x, goal, free);
    }
    this.dip = this.tilt.to(goal, !m ? 0.5 : this.low > 0 ? 0.22 : 0.4, dt);
    if (!m && Math.abs(this.dip) < 1e-4) this.dip = this.tilt.set(0);
    return this;
  }
}
