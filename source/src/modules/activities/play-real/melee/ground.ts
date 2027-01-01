import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';

const SOLID = GROUP.static | GROUP.prop, WALLS = SOLID | GROUP.vehicle, FLOORS = GROUP.ground | GROUP.static, DOWN = { x: 0, y: -1, z: 0 };

export class Ground {
  private ctx: Ctx;
  private o = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private wall(p: V3, dx: number, dz: number, len: number, up: number, mask: number = WALLS) {
    const P = this.ctx.physics;
    if (!P?.raycast || len < 1e-4) return false;
    this.o.x = p.x; this.o.y = p.y + up; this.o.z = p.z; this.d.x = dx; this.d.z = dz;
    return !!P.raycast(this.o, this.d, len, mask);
  }
  floor(x: number, y: number, z: number): number | undefined {
    const P = this.ctx.physics;
    if (!P?.raycast) return y;
    this.o.x = x; this.o.y = y + 0.5; this.o.z = z;
    return P.raycast(this.o, DOWN, 1.4, FLOORS)?.point.y;
  }
  clear(p: V3, x: number, z: number) {
    const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz);
    if (l < 0.05) return true;
    if (this.wall(p, dx / l, dz / l, l, 0.6) || this.wall(p, dx / l, dz / l, l, 1.25)) return false;
    if (this.floor(p.x, p.y, p.z) === undefined) return true;
    let y = p.y;
    for (let s = Math.min(1.5, l); ; s = Math.min(l, s + 1.5)) {
      const f = this.floor(p.x + (dx / l) * s, y, p.z + (dz / l) * s);
      if (f === undefined) return false;
      y = f;
      if (s >= l) return true;
    }
  }
  slide(p: V3, vx: number, vz: number, dt: number) { p.x += vx * dt; p.z += vz * dt; }
  carry(p: V3, vx: number, vz: number, dt: number, thrown = false) {
    const sp = Math.hypot(vx, vz);
    if (sp < 1e-3) return;
    const dx = vx / sp, dz = vz / sp, len = sp * dt;
    if (this.wall(p, dx, dz, len + 0.28, 0.9, thrown ? SOLID : WALLS)) return;
    const x = p.x + vx * dt, z = p.z + vz * dt, here = this.floor(p.x, p.y, p.z), f = this.floor(x, p.y, z);
    if (here !== undefined && f === undefined) return;
    p.x = x; p.z = z;
    if (f !== undefined && here !== undefined && Math.abs(here - p.y) < 0.45) p.y += (f - p.y) * Math.min(1, dt * 14);
  }
}
