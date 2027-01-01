import { WORLD, type Happening, type V3 } from './controls.ts';
import { wrap } from './pose.ts';

const CURIOUS = new Set(['idle', 'idle2', 'idle3', 'idle4', 'hands_on_hips', 'sit', 'sit_ground', 'sit_ground2', 'sit_ground3', 'talk', 'wave', 'phone_call']);
const near = (a: V3, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

export class Attention {
  private on: Happening | null = null; private seen = -1; private until = 0; private rest = 0; private watch = 0; private cool = 0;
  private out = { x: 0, y: 0, z: 0 };
  private r: number;
  jolt: { x: number; z: number; k: number } | null = null;
  constructor(seed: number) { this.r = (seed * 104729) % 1; }

  reset() { this.on = this.jolt = null; this.watch = 0; this.seen = WORLD.count; }

  target(dt: number, x: number, y: number, z: number, face: number, hero: boolean, clip: string, speed: number): V3 | null {
    if (!WORLD.alive || (hero ? WORLD.scripted : !WORLD.rich)) { this.jolt = null; return null; }
    const T = WORLD.time, free = CURIOUS.has(clip) || (speed > 0 && speed < (hero ? 0 : 5.5));
    this.jolt = null;
    if (this.seen !== WORLD.count) for (const h of WORLD.happenings) {
      if (h.id <= this.seen) continue;
      const p = h.follow ?? h, d = near(p, x, z);
      if (Math.abs(h.y - y) > 5 || d > h.reach) continue;
      if (d < 0.7 && !hero) { if (h.hit) this.jolt = h.hit; continue; }
      if (!free || d < 0.7) continue;
      if (h.alarm ? !hero && this.r < 0.15 : (T < this.rest && !this.on) || (!hero && this.r > 0.75)) continue;
      if (this.facing(p, x, z, face) > (hero ? 1.7 : 2.2)) continue;
      if (h.alarm && !hero && d < 8 && speed < 3 && !this.on?.alarm) this.jolt = { x: p.x, z: p.z, k: 0.3 };
      this.on = h; this.until = h.until + this.r; this.rest = this.until + 2;
    }
    this.seen = WORLD.count;
    if (!free) { this.on = null; this.watch = 0; return null; }
    if (this.on && T < this.until) {
      const h = this.on, p = h.follow;
      this.out.x = p ? p.x : h.x; this.out.z = p ? p.z : h.z; this.out.y = p ? p.y + (h.alarm ? 1.2 : 1.6) : h.y;
      return this.out;
    }
    this.on = null;
    const P = WORLD.hero;
    if (hero || !P || Math.abs(P.y - y) > 2) return null;
    const greet = clip === 'wave' || clip === 'talk', d = near(P, x, z), reach = greet || WORLD.heroSpeed > 5 ? 6 : 4;
    this.cool -= dt;
    if (this.watch > 0) {
      this.watch = d > reach + 1 || this.facing(P, x, z, face) > 2.1 ? 0 : greet ? 0.5 : this.watch - dt;
    } else if (d < reach && (greet ? this.facing(P, x, z, face) < 0.6 : this.r < 0.7 && this.cool <= 0 && this.facing(P, x, z, face) < 1.6)) {
      this.watch = 1.5 + this.r * 3; this.cool = 8 + this.r * 10;
    }
    if (this.watch <= 0) return null;
    this.out.x = P.x; this.out.y = P.y + 1.6; this.out.z = P.z;
    return this.out;
  }
  private facing(p: V3, x: number, z: number, face: number) { return Math.abs(wrap(Math.atan2(x - p.x, z - p.z) - face)); }
}
