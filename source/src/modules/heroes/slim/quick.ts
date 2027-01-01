

import { honour, type Candidate } from '../budget.ts';

export const QUICK = {
  enter: 8, leave: 5,
  soonest: 2.5,
  trail: 6,
  view: (50 * Math.PI) / 180,
  facing: 0.87,
};

const SIN = Math.sin(QUICK.view), COS = Math.cos(QUICK.view);

interface Hero extends Candidate { slots: { has(k: number): boolean } }
interface Ride { speed: number; yaw: number }

function unseen(dx: number, dz: number, r: number, fx: number, fz: number) {
  const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
  return side * COS - along * SIN > r;
}

export class Quick {
  on = false;
  private speed = 0;
  private fx = 0;
  private fz = -1;

  active() { return this.on; }

  follow(v: Ride | null | undefined) {
    const was = this.on, s = v?.speed ?? 0;
    this.on = !!v && s >= (was ? QUICK.leave : QUICK.enter);
    if (this.on) { this.speed = s; this.fx = -Math.sin(v!.yaw); this.fz = -Math.cos(v!.yaw); }
    return was !== this.on;
  }

  passed(h: Candidate, x: number, z: number, cx = this.fx, cz = this.fz) {
    const dx = h.x - x, dz = h.z - z, along = dx * this.fx + dz * this.fz, side = Math.abs(dx * this.fz - dz * this.fx);
    if (along > side) return false;
    const go = QUICK.soonest * this.speed;
    if (along > go) return false;
    const back = go - QUICK.trail, ex = dx - this.fx * back, ez = dz - this.fz * back;
    return unseen(ex, ez, h.radius, this.fx, this.fz) && unseen(ex, ez, h.radius, cx, cz);
  }

  limit<H extends Hero>(order: H[], x: number, z: number, started: (h: H, k: number) => boolean, yaw?: number) {
    honour(order);
    if (!this.on) return;
    const cx = yaw === undefined ? this.fx : -Math.sin(yaw), cz = yaw === undefined ? this.fz : -Math.cos(yaw);
    if (cx * this.fx + cz * this.fz < QUICK.facing) return;
    for (const h of order) {
      const k = h.want;
      if (k < 0 || h.levels[k].tier !== 0 || h.slots.has(k) || started(h, k) || !this.passed(h, x, z, cx, cz)) continue;
      const mid = midOf(h, k);
      if (mid >= 0) h.want = mid;
    }
  }
}

function midOf(h: Candidate, k: number) {
  let mid = k + 1;
  while (mid < h.levels.length && h.broken.has(mid)) mid++;
  return h.levels[mid]?.tier === 1 ? mid : -1;
}
