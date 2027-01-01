import type { V3 } from '../../../core/physics.ts';
import { motionOf } from '../../../core/preload-approach.ts';

export const NEAR = 12;
export const FAR = 36;
const LEAD = 7;
const CONE = 0.7;
const MISS = 3, SPREAD = 0.45;
const SURE = 2;
const BACK = 6;

export interface Door { b: { id: string }; e: { yaw: number; main?: boolean }; at: V3 }

export interface Walker { x: number; z: number; vx: number; vz: number }

const gap = (w: Walker, d: Door) => Math.hypot(d.at.x - w.x, d.at.z - w.z);

export function approachCost(w: Walker, d: Door): number {
  const dx = d.at.x - w.x, dz = d.at.z - w.z, dist = Math.hypot(dx, dz), speed = Math.hypot(w.vx, w.vz);
  if (dist >= FAR || dist < 1e-3 || speed < 1) return Infinity;
  const cos = (dx * w.vx + dz * w.vz) / (dist * speed);
  if (cos < CONE || dist / (cos * speed) > LEAD) return Infinity;
  const miss = dist * Math.sqrt(Math.max(0, 1 - cos * cos));
  if (miss > MISS + SPREAD * dist) return Infinity;
  const fx = -Math.sin(d.e.yaw), fz = -Math.cos(d.e.yaw);
  if (Number.isFinite(fx + fz) && -(dx * fx + dz * fz) / dist < 0) return Infinity;
  return dist + 2 * miss - (d.e.main ? 3 : 0);
}

export class Approach<D extends Door> {
  private chosen: D | null = null;
  private closest = Infinity;
  private next: D | null = null;
  private votes = 0;
  private wasted = 0;
  private rest = 0;
  readonly stats = { early: 0, wasted: 0 };

  pick<T extends D>(w: Walker, doors: Iterable<T>, near: T | undefined, usable: (d: T) => boolean, dt = 0.5): T | undefined {
    this.rest -= dt;
    let held = this.chosen as T | null;
    if (held) {
      const d = gap(w, held);
      this.closest = Math.min(this.closest, d);
      if (near && near.b.id === held.b.id) { this.chosen = null; return near; }
      if (d > this.closest + BACK || d > FAR + 8) { this.drop(); held = null; }
    }
    if (near) {
      if (held && gap(w, near) > 5 && approachCost(w, held) < Infinity) return held;
      if (held) this.drop();
      this.next = null;
      return near;
    }
    if (held) return held;
    if (this.rest > 0) return undefined;
    let best: T | undefined, low = Infinity;
    for (const d of doors) {
      const c = approachCost(w, d);
      if (c < low) { low = c; best = d; }
    }
    if (!best || !usable(best)) { this.next = null; return undefined; }
    this.votes = this.next?.b.id === best.b.id ? this.votes + 1 : 1;
    this.next = best;
    if (this.votes < SURE) return undefined;
    this.chosen = best; this.closest = gap(w, best); this.next = null;
    this.stats.early++;
    return best;
  }

  get holding() { return !!this.chosen; }

  used() { this.chosen = this.next = null; this.wasted = this.rest = 0; }

  private drop() {
    this.chosen = null; this.stats.wasted++;
    if (++this.wasted > 1) this.rest = Math.min(30, 6 * (this.wasted - 1));
  }
}

export function walkerOf(key: object, p: { position: V3; mode?: string }, t: number): Walker {
  const m = motionOf(key, p, t);
  return { x: p.position.x, z: p.position.z, vx: m.vx, vz: m.vz };
}
