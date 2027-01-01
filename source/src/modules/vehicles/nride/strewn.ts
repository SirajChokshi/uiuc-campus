import { GROUP, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { RideChassis } from '../twowheel/chassis.ts';
import type { Car } from '../vehicle.ts';

interface Open { v: Car; body: RAPIER.RigidBody; hull: RAPIER.Collider; was: number; bumped: boolean; seen: boolean }

export const bumpCost = (speed: number) => Math.min(2, Math.max(0, speed) * 0.18);
const TOUCH = 2.3;

export class Strewn {
  private ctx: Ctx;
  private open: Open[] = [];

  constructor(ctx: Ctx) { this.ctx = ctx; }

  update(spills: readonly { v: Car }[]) {
    if (!spills.length && !this.open.length) return;
    const me = this.ctx.services.vehicles?.current as Car | null | undefined;
    const c = me?.alive && me.chassis instanceof RideChassis ? me.chassis : null;
    for (const o of this.open) o.seen = false;
    if (me && c) {
      const reach = TOUCH + 0.5 + Math.abs(c.speed) * 0.15;
      for (const { v } of spills) {
        const b = v.body;
        if (v === me || !b?.isValid() || v.driver !== 'none' || Math.abs(v.roll) < 1.1) continue;
        const d = Math.hypot(v.position.x - me.position.x, v.position.z - me.position.z);
        if (d > reach + 0.5 || Math.abs(v.position.y - me.position.y) > 1.5) continue;
        const o = this.open.find((q) => q.v === v && q.body === b);
        if (o) { o.seen = true; continue; }
        if (d > reach) continue;
        const hull = b.collider(0), was = hull.collisionGroups();
        hull.setCollisionGroups((was & ~GROUP.vehicle) >>> 0);
        this.open.push({ v, body: b, hull, was, bumped: false, seen: true });
      }
    }
    for (let i = this.open.length - 1; i >= 0; i--) {
      const o = this.open[i], v = o.v;
      if (!v.alive || !o.hull.isValid() || v.body !== o.body) { this.open.splice(i, 1); continue; }
      const dx = me ? v.position.x - me.position.x : 99, dz = me ? v.position.z - me.position.z : 0, d = Math.hypot(dx, dz);
      if (!o.seen && !(c && v !== me && d < TOUCH)) { o.hull.setCollisionGroups(o.was); this.open.splice(i, 1); continue; }
      if (o.bumped || !c || !me) continue;
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), half = v.spec.l / 2;
      const along = Math.max(-half, Math.min(half, dx * fx + dz * fz));
      if (Math.hypot(dx - fx * along, dz - fz * along) > 0.8 || Math.abs(v.position.y - me.position.y) > 0.8) continue;
      o.bumped = true;
      const cost = bumpCost(c.speed);
      if (cost < 0.3 || c.ask.down) continue;
      c.ask.shove += cost;
      this.ctx.input?.rumble(0.3, 100);
      this.ctx.services.audio?.play('crash_bike', { at: { x: v.position.x, y: v.position.y + 0.3, z: v.position.z }, volume: 0.3, pitch: 1.25 });
    }
  }
}
