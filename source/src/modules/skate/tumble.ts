import type { Anim } from '../characters/api.ts';
import { clamp, smooth, wrap } from './ride.ts';

const fx = (yaw: number) => -Math.sin(yaw), fz = (yaw: number) => -Math.cos(yaw);

export interface Fall {
  reason: string; hard: boolean; back: boolean; speed: number; seconds: number;
  yaw: number; chest: number;
}
export interface Act {
  clips: { at: number; name: Anim; seconds: number }[];
  face: number;
  seconds: number;
}

export function actFor(f: Fall, length: (a: Anim) => number, sideways: boolean): Act {
  const has = (a: Anim) => length(a) > 0;
  const one = (name: Anim, face = f.yaw): Act => {
    const seconds = f.hard ? Math.min(f.seconds, Math.max(1.15, length(name) * 1.45)) : f.seconds;
    return { face, seconds, clips: [{ at: 0, name, seconds: seconds * (f.hard ? 0.88 : 0.92) }] };
  };
  const pick = (a: Anim, b: Anim): Anim => (has(a) ? a : b);
  if (f.reason === 'drop') return one(pick('land_hard', 'jump_land'), sideways ? f.chest : f.yaw);
  if (f.hard && !f.back && f.speed > 5.5 && has('roll')) return one('roll');
  const way = f.back ? f.yaw + Math.PI : f.yaw, face = sideways ? f.chest : f.yaw;
  const rel = wrap(way - face), side = (['forward', 'left', 'back', 'right'] as const)[(Math.round(rel / (Math.PI / 2)) + 4) % 4];
  if (!f.hard) {
    const w: Anim = `wobble_${side}`;
    return has(w) ? one(w, face) : one(f.back || f.reason === 'person' || f.reason === 'hit' ? pick('stagger', 'hit') : pick('stumble', 'hit'));
  }
  const down: Anim = `tumble_${side}`, up: Anim = `tumble_${side}_up`;
  if (has(down) && has(up)) {
    const a = length(down), rise = (f.seconds * a) / (a + length(up));
    return { face, seconds: f.seconds, clips: [{ at: 0, name: down, seconds: rise + 0.05 }, { at: rise, name: up, seconds: f.seconds - rise + 0.12 }] };
  }
  return one(f.back ? pick('stagger', 'hit') : pick('roll', 'hit'));
}

export interface Lot {
  ground(x: number, top: number, z: number, depth: number): number;
  blocked(x: number, y: number, z: number, dx: number, dz: number, d: number): boolean;
}

export class LooseBoard {
  x = 0; y = 0; z = 0; gy = 0;
  yaw = 0;
  roll = 0; lift = 0;
  private vx = 0; private vy = 0; private vz = 0; private spin = 0;
  private flips = 0; private sign = 1;
  private home = -1;
  private hx = 0; private hy = 0; private hz = 0; private hyaw = 0;
  struck = 0;

  launch(at: { x: number; y: number; z: number }, yaw: number, f: Fall, sign: number) {
    const a = f.back ? f.yaw + Math.PI - sign * 0.9 : f.yaw + sign * 0.35;
    const sp = f.back ? 2.6 : clamp(f.speed * 0.9, 2, 7);
    Object.assign(this, { x: at.x, y: at.y, z: at.z, gy: at.y, yaw, vx: fx(a) * sp, vz: fz(a) * sp, vy: f.hard ? 2.4 : 1, spin: sign * (f.hard ? 6 : 3), flips: f.hard ? 1 : 0, sign, home: -1, roll: 0, lift: 0, struck: 0 });
  }

  step(dt: number, t: number, end: number, lot: Lot, to: { x: number; y: number; z: number }, yaw: number) {
    this.struck = 0;
    const back = Math.min(0.5, end * 0.45), from = end - back;
    const want = this.flips * Math.PI * smooth(0.02, Math.min(0.4, from), t);
    if (this.home >= 0 || t >= from) {
      if (this.home < 0) { this.hx = this.x - to.x; this.hy = this.y - to.y; this.hz = this.z - to.z; this.hyaw = wrap(this.yaw - yaw); }
      this.home = clamp((t - from) / back);
      const u = smooth(0, 1, this.home), rest = 1 - u;
      this.x = to.x + this.hx * rest; this.z = to.z + this.hz * rest; this.y = to.y + this.hy * rest;
      this.yaw = yaw + this.hyaw * rest;
      this.gy = this.y;
    } else if (dt > 0) {
      const sp = Math.hypot(this.vx, this.vz);
      if (sp > 0.05) {
        const dx = this.vx / sp, dz = this.vz / sp, d = sp * dt;
        if (lot.blocked(this.x, this.y + 0.15, this.z, dx, dz, d + 0.35)) { this.vx *= -0.35; this.vz *= -0.35; this.struck = sp * 0.5; }
        else { this.x += dx * d; this.z += dz * d; }
        if (Math.hypot(this.x - to.x, this.z - to.z) > 1.8) { const k = Math.exp(-8 * dt); this.vx *= k; this.vz *= k; }
      }
      const g = lot.ground(this.x, Math.max(this.y, to.y) + 0.4, this.z, 8);
      this.gy = Number.isNaN(g) ? Math.min(this.gy, to.y) : g;
      this.vy -= 16 * dt; this.y += this.vy * dt;
      if (this.y <= this.gy) {
        if (this.vy < -1.5) this.struck = -this.vy;
        const k = Math.exp(-2.6 * dt);
        this.y = this.gy; this.vy = this.vy < -2 ? -this.vy * 0.28 : 0; this.vx *= k; this.vz *= k; this.spin *= Math.exp(-5 * dt);
      }
      this.yaw = wrap(this.yaw + this.spin * dt);
    }
    const righted = this.flips * Math.PI * smooth(0, 0.6, this.home);
    this.roll = this.sign * (want + righted);
    this.lift = 0.03 * Math.sin(Math.abs(this.roll) / 2) + 0.08 * Math.abs(Math.sin(this.roll));
  }
}
