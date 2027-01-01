// The plain arithmetic behind falling rain, after src/modules/render/features/rainfall.
import { smooth } from './r-wet-core.js';

/** Metres per second at which drops fall. */
export const FALL = 10;
export const NEAR = [21, 16, 21], FAR = [84, 30, 84];
/** Drift wraps here, a whole number of both boxes at every fall speed. */
export const WRAP = 33600;

export function gust(t) {
  const g = 0.5 + 0.27 * Math.sin(t * 0.83) + 0.15 * Math.sin(t * 1.97 + 1.3) + 0.12 * Math.sin(t * 0.31 + 4) + 0.06 * Math.sin(t * 4.1 + 2);
  return Math.min(1, Math.max(0, g));
}
export const carry = (storm, g) => 0.21 + storm * (0.03 + 0.2 * g);
export const darkness = (night) => smooth(0.15, 0.75, night);
export const reach = (rain, storm) => smooth(0.2, 0.65, rain) * (0.6 + 0.4 * storm);
/** 0..1 how far storm gusts and curtains reshape the rain. */
export const squall = (storm, dark) => smooth(0.1, 0.9, storm) * (1 - 0.65 * dark);

/** Velocity of the eye that streaks lean against. Walking pace is ignored, as are jumps. */
export class Motion {
  v = [0, 0, 0];
  last = [NaN, NaN, NaN];
  cut = true;
  step(x, y, z, dt) {
    const L = this.last, dx = x - L[0], dy = y - L[1], dz = z - L[2];
    L[0] = x; L[1] = y; L[2] = z;
    const moved = Math.hypot(dx, dy, dz);
    this.cut = !(moved < 90 * Math.max(dt, 1 / 60) + 1);
    if (this.cut) { this.v.fill(0); return; }
    if (dt <= 0) return;
    const speed = moved / dt, k = (0.75 * smooth(4, 10, speed) * Math.min(1, 28 / Math.max(speed, 1e-3))) / dt;
    const e = 1 - Math.exp(-dt * 5);
    this.v[0] += (dx * k - this.v[0]) * e; this.v[1] += (dy * k - this.v[1]) * e; this.v[2] += (dz * k - this.v[2]) * e;
  }
}

export const BANDS = [
  { want: 3, from: 24, to: 65, speed: 3, life: 7, width: 14, height: 30, gain: 1 },
  { want: 2, from: 70, to: 150, speed: 5, life: 9, width: 30, height: 64, gain: 1 },
];
export const CURTAINS = 16;
const GAP = 0.42, LEAVE = 0.65, RAYS = 16, STRIDE = 8, LIMIT = 160;
const envelope = (u) => smooth(0, 0.25, u) * smooth(1, LEAVE, u);
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Distant curtains of storm rain, each born at a fixed place in view and swept downwind while it swells and thins. */
export class Curtains {
  list = Array.from({ length: CURTAINS }, () => ({ x: 0, y: 0, z: 0, width: 1, height: 1, alpha: 0, seed: 0, band: 0, age: 0, life: 1, gain: 1, speed: 0, alive: false }));
  wait = 0; fresh = true; walled = 0; ground = 0; most = 1;
  runs = new Float32Array(RAYS); aims = new Float32Array(RAYS); have = [0, 0];
  constructor(rng) { this.rng = rng; }
  clear() { for (const c of this.list) { c.alive = false; c.alpha = 0; } this.fresh = true; this.wait = 0; }

  run(x, z, dx, dz, most, stride = STRIDE) {
    const B = this.blocked;
    if (!B) return most;
    let under = B(x, z);
    for (let d = stride; d <= most; d += stride) {
      const hit = B(x + dx * d, z + dz * d);
      if (hit && !under) return d - stride;
      under = hit;
    }
    return most;
  }

  step(dt, ex, ez, fx, fz, half, wx, wz, strength) {
    if (strength <= 0.002) { this.clear(); return; }
    const yaw = Math.atan2(fz, fx);
    for (const c of this.list) {
      if (!c.alive) continue;
      c.age += dt; c.x += wx * c.speed * dt; c.z += wz * c.speed * dt;
      if (c.age >= c.life || Math.hypot(c.x - ex, c.z - ez) > BANDS[c.band].to * 1.5) { c.alive = false; c.alpha = 0; }
    }
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.3;
      const have = this.have; have[0] = have[1] = 0;
      for (const c of this.list) if (c.alive && c.age < c.life * LEAVE && Math.abs(turn(Math.atan2(c.z - ez, c.x - ex) - yaw)) < half) have[c.band]++;
      const want = (b) => Math.max(1, Math.round((BANDS[b].want + (this.blocked ? 0 : 1)) * this.most));
      if (have[0] < want(0) || have[1] < want(1)) {
        // With no map of buildings, keep nearer the middle of the view, where streets run.
        const span = half * (this.blocked ? 0.85 : 0.7);
        let shut = 0;
        for (let i = 0; i < RAYS; i++) {
          let a = ((i + this.rng()) / RAYS) * 2 - 1;
          a = (this.blocked ? a : a * (0.4 + 0.6 * Math.abs(a))) * span;
          this.aims[i] = a;
          this.runs[i] = this.run(ex, ez, Math.cos(yaw + a), Math.sin(yaw + a), LIMIT);
          if (this.runs[i] < 60) shut++;
        }
        // Without a map some curtains land behind walls and are faded on the GPU, so more are kept.
        this.walled = this.blocked ? smooth(0.2, 0.6, shut / RAYS) : 0.8;
        for (let b = 0; b < BANDS.length; b++) for (let k = have[b]; k < want(b); k++) {
          if (!this.bear(b, ex, ez, yaw, wx, wz, this.fresh ? 0.22 + (0.3 * (k + this.rng() * 0.5)) / want(b) : 0)) break;
        }
      }
      this.fresh = false;
    }
    for (const c of this.list) {
      if (!c.alive) continue;
      const B = BANDS[c.band], d = Math.hypot(c.x - ex, c.z - ez);
      c.alpha = strength * c.gain * envelope(c.age / c.life) * smooth(B.from * 0.45, B.from * 0.9, d) * smooth(B.to * 1.5, B.to * 1.15, d);
    }
  }

  bear(b, ex, ez, yaw, wx, wz, start) {
    const B = BANDS[b], slot = this.list.find((c) => !c.alive);
    if (!slot) return false;
    let best = 0, bx = 0, bz = 0, ba = 0;
    for (let i = 0; i < RAYS; i++) {
      const end = Math.min(B.to, this.runs[i] - 4);
      if (end < B.from) continue;
      const a = this.aims[i], d = B.from + (end - B.from) * this.rng();
      let gap = 1, apart = 1;
      for (const c of this.list) {
        if (!c.alive || c.age >= c.life * LEAVE) continue;
        const o = Math.abs(turn(Math.atan2(c.z - ez, c.x - ex) - yaw) - a) / GAP;
        if (c.band === b) { gap = Math.min(gap, o); apart = Math.min(apart, Math.abs(Math.hypot(c.x - ex, c.z - ez) - d) / ((B.to - B.from) * 0.3)); }
        else gap = Math.min(gap, o * 1.3);
      }
      const room = Math.max(gap, apart * 0.8 * this.walled);
      if (room < 0.6) continue;
      const score = room + this.rng() * 0.25, x = ex + Math.cos(yaw + a) * d, z = ez + Math.sin(yaw + a) * d;
      if (score > best && !this.blocked?.(x, z)) { best = score; ba = yaw + a; bx = x; bz = z; }
    }
    if (!best) return false;
    const g = this.height?.(bx, bz), y = Number.isFinite(g) ? g : this.ground;
    const life = B.life * (0.8 + 0.4 * this.rng()), full = B.speed * life;
    const free = this.run(bx, bz, wx, wz, full, 4), speed = B.speed * Math.max(0.25, Math.min(1, (free - 2) / full));
    const sx = -Math.sin(ba), sz = Math.cos(ba), wide = B.width * (0.8 + 0.45 * this.rng());
    const clear = Math.min(this.run(bx, bz, sx, sz, wide, 4), this.run(bx, bz, -sx, -sz, wide, 4));
    Object.assign(slot, { x: bx, y, z: bz, band: b, life, age: life * start, speed, width: Math.max(wide * 0.85, Math.min(wide, clear + wide * 0.6)), height: B.height * (0.85 + 0.3 * this.rng()), gain: B.gain * (0.85 + 0.15 * this.rng()) * 0.88, seed: this.rng(), alive: true, alpha: 0 });
    return true;
  }
}
