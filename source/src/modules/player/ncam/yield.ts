import type { V3 } from '../../../core/physics.ts';
import { hullHit, type Clear, type Hull } from '../camrig/boom.ts';
import { passes, type Mover } from '../camrig/traffic.ts';

const AHEAD = 0.9;
const PACE = 4.5;
const STEPS = 6;

export class Yield {
  count = 0;
  private hulls: Hull[] = [];
  private when: number[] = [];
  private base: Clear = (_f, _d, l) => l;

  gather(all: readonly Mover[] | undefined, at: V3, vel: V3) {
    this.count = 0;
    if (!all) return;
    for (let i = 0; i < all.length; i++) {
      const o = all[i], sp = o.speed;
      if (Math.abs(sp) < 1 || o.size.y < 2.1 || o.size.z < 2.8 || passes(o)) continue;
      const p = o.position, reach = 8 + o.size.z / 2 + Math.abs(sp) * AHEAD;
      if (Math.abs(p.x - at.x) > reach || Math.abs(p.z - at.z) > reach || Math.abs(p.y - at.y) > 2.5) continue;
      const vx = -Math.sin(o.yaw) * sp - vel.x, vz = -Math.cos(o.yaw) * sp - vel.z;
      const hw = o.size.x / 2 + 0.3, hl = o.size.z / 2 + 0.3;
      const first = this.count, c = Math.cos(o.yaw), n = Math.sin(o.yaw);
      for (let k = 1; k <= STEPS; k++) {
        const t = (AHEAD * k) / STEPS, b = this.slot();
        b.x = p.x + vx * t; b.y = p.y; b.z = p.z + vz * t; b.yaw = o.yaw; b.hw = hw; b.hl = hl + (Math.abs(sp) * AHEAD) / STEPS / 2; b.h = o.size.y + 0.2;
        const ox = at.x - b.x, oz = at.z - b.z;
        if (Math.abs(ox * c - oz * n) < hw && Math.abs(ox * n + oz * c) < b.hl) { this.count = first; break; }
        this.when[this.count++] = t;
      }
    }
  }

  private slot() { return (this.hulls[this.count] ??= { x: 0, y: 0, z: 0, yaw: 0, hw: 0, hl: 0, h: 0 }); }

  limit(from: V3, dir: V3, room: number, lead = 0.15) {
    for (let i = 0; i < this.count; i++) {
      const slack = Math.max(0, this.when[i] - lead) * PACE;
      if (slack >= room) continue;
      const d = hullHit(this.hulls[i], from, dir, room - slack);
      if (d + slack < room) room = d + slack;
    }
    return room;
  }

  around(clear: Clear): Clear {
    if (!this.count) return clear;
    this.base = clear;
    return this.wrapped;
  }
  private wrapped: Clear = (from, dir, dist) => {
    let d = this.base(from, dir, dist);
    for (let i = 0; i < this.count; i++) if (this.when[i] <= 0.5) d = hullHit(this.hulls[i], from, dir, d);
    return d;
  };
}
