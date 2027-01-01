import type { V3 } from '../../../core/physics.ts';
import { clears } from '../ncam/over.ts';
import { clamp, damp, ramp, Spring } from './math.ts';

export type Clear = (from: V3, dir: V3, dist: number) => number;

const RISES = [0.18, 0.34, 0.5];

export class Boom {
  reach = 3;
  lift = 0;
  private rise = new Spring();
  private goal = 0;
  private held = 0;
  private soft = 0;
  private softGoal = 0;
  private since = 0;
  private open = false;
  due(dt: number) { return this.since + dt > 0.07; }
  private d: V3 = { x: 0, y: 0, z: 0 };
  private o: V3 = { x: 0, y: 0, z: 0 };

  aim<T extends V3>(out: T, yaw: number, pitch: number): T {
    const c = Math.cos(pitch);
    out.x = Math.sin(yaw) * c; out.y = Math.sin(pitch); out.z = Math.cos(yaw) * c;
    return out;
  }

  reset() { this.lift = this.rise.set(0); this.goal = 0; this.held = 0; this.soft = this.softGoal = 0; this.since = 1; }

  climb(from: V3, yaw: number, pitch: number, len: number, clear: Clear, dt: number, snap: boolean) {
    if (snap || (this.since += dt) > 0.07) {
      this.since = 0;
      const room = clear(from, this.aim(this.d, yaw, pitch), len), good = Math.min(len - 0.3, 2.4);
      if (room >= Math.min(len - 0.05, 2.8) || pitch > 0.5) this.goal = 0;
      else if (!(this.goal > 0 && this.holds(clear(from, this.aim(this.d, yaw, pitch + this.goal), len), good, room, pitch))) {
        this.goal = 0;
        for (const r of RISES) {
          const free = clear(from, this.aim(this.d, yaw, pitch + r), len);
          if (free >= good && clears(room, pitch, free, r)) { this.goal = r; break; }
        }
      }
    }
    this.lift = snap ? this.rise.set(this.goal) : this.rise.to(this.goal, this.goal > this.lift ? 0.22 : 0.6, dt);
    if (this.lift < 0.002 && !this.goal) this.lift = this.rise.set(0);
    return this.lift;
  }

  private holds(free: number, good: number, room: number, pitch: number) { return free > good - 0.4 && free > room + 0.4 && clears(room, pitch, free, this.goal, 0.15); }

  foresee(from: V3, yaw: number, pitch: number, len: number, room: number, turn: number, vx: number, vz: number, clear: Clear, dt: number) {
    const ahead = 0.22, swing = clamp(turn * ahead, -0.35, 0.35), step = Math.hypot(vx, vz) * ahead;
    if (Math.abs(swing) < 0.04 && step < 0.15) this.softGoal = 0;
    else {
      let free = room;
      for (let i = 1; i <= 2; i++) {
        const t = i / 2;
        let ox = 0, oz = 0;
        if (step >= 0.15) {
          const m = Math.hypot(vx, vz);
          this.d.x = vx / m; this.d.y = 0; this.d.z = vz / m;
          const s = Math.min(step * t, clear(from, this.d, step * t));
          ox = this.d.x * s; oz = this.d.z * s;
        }
        this.o.x = from.x + ox; this.o.y = from.y; this.o.z = from.z + oz;
        const f = clear(this.o, this.aim(this.d, yaw + swing * t, pitch), len);
        free = Math.min(free, Math.max(f + (t - 0.5) * 0.8, Math.min(room, 1.5)));
      }
      this.softGoal = Math.max(0, room - free);
    }
    if (dt <= 0) return Math.min(room, Math.max(room - this.soft, Math.min(room, 1.5)));
    this.soft += (this.softGoal - this.soft) * damp(this.softGoal > this.soft ? 12 : 5, dt);
    return Math.min(room, Math.max(room - this.soft, Math.min(room, 1.5)));
  }

  follow(hard: number, room: number, dt: number, snap: boolean, len = Infinity) {
    const open = this.open;
    this.open = hard >= len - 1e-6;
    if (snap) { this.reach = hard; this.held = 0; return hard; }
    if (open && this.open && room >= hard - 1e-6) { this.reach = hard; this.held = 0; return hard; }
    if (hard <= this.reach + 0.01) { this.reach = hard; this.held = 0; return hard; }
    if (room < this.reach - 0.02) { this.reach += (room - this.reach) * damp(12, dt); this.held = 0.15; return this.reach; }
    if ((this.held += dt) > 0.15) this.reach += Math.max(0, room - this.reach) * damp(3.5 * (0.4 + 0.6 * ramp(0.15, 0.6, this.held)), dt);
    this.open = false;
    return this.reach;
  }
}

export interface Hull { x: number; y: number; z: number; yaw: number; hw: number; hl: number; h: number }

export function hullHit(b: Hull, from: V3, dir: V3, dist: number) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), ox = from.x - b.x, oz = from.z - b.z;
  let t0 = 0, t1 = dist, inside = true;
  for (let a = 0; a < 3; a++) {
    let o: number, d: number, lo: number, hi: number;
    if (a === 0) { o = ox * c - oz * s; d = dir.x * c - dir.z * s; lo = -b.hw; hi = b.hw; }
    else if (a === 1) { o = from.y - b.y; d = dir.y; lo = 0; hi = b.h; }
    else { o = ox * s + oz * c; d = dir.x * s + dir.z * c; lo = -b.hl; hi = b.hl; }
    if (o < lo || o > hi) inside = false;
    if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return dist; continue; }
    let n = (lo - o) / d, f = (hi - o) / d;
    if (n > f) { const t = n; n = f; f = t; }
    if (n > t0) t0 = n;
    if (f < t1) t1 = f;
    if (t0 > t1) return dist;
  }
  return inside ? dist : t0;
}
