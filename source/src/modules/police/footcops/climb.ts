
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { approach } from '../driver.ts';
import { clamp, dist } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import { covered } from './porch.ts';
import type { Post, Runner } from './steps.ts';

interface Ascent { y: number; x: number; z: number; off: number; back: boolean; fresh?: boolean }

const FLOOR = GROUP.static | GROUP.ground, SOLID = GROUP.static | GROUP.prop;
const DOWN = { x: 0, y: -1, z: 0 };
export const ASCENT = 20;

export class Climb {
  private ctx: Ctx;
  private h: Post;
  private on = new Map<Runner, Ascent>();
  private shun = new WeakMap<Runner, number>();
  known: (x: number, z: number) => XZ | null = () => null;

  constructor(ctx: Ctx, h: Host) { this.ctx = ctx; this.h = h as Post; }
  reset() { this.shun = new WeakMap(); this.bent?.way.reset(); }

  private floor(x: number, y: number, z: number, up = 0.5) {
    const hit = this.ctx.physics.raycast({ x, y: y + up, z }, DOWN, up + 0.8, FLOOR);
    return hit && hit.dist > 0.01 && hit.normal.y > 0.6 ? hit.point.y : NaN;
  }

  walkable(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const l = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(l / 0.4)), d = { x: (bx - ax) / (l || 1), y: 0, z: (bz - az) / (l || 1) };
    let y = ay;
    for (let i = 0; i < n; i++) {
      const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
      const f = this.floor(ax + ((bx - ax) * (i + 1)) / n, y, az + ((bz - az) * (i + 1)) / n);
      if (Number.isNaN(f) && i > 0) return false;
      if (i % 2 === 0) { const w = this.ctx.physics.raycast({ x, y: y + 1.1, z }, d, Math.min(0.9, l * (1 - i / n)), SOLID); if (w && w.dist > 0.01 && w.normal.y < 0.6) return false; }
      if (!Number.isNaN(f)) y = f;
    }
    return Math.abs(y - by) < 0.8 && by - y < 0.45;
  }

  foot(x: number, y: number, z: number, lx: number, lz: number): XZ | null {
    const l0 = dist(x, z, lx, lz) || 1, d = { x: (lx - x) / l0, y: 0, z: (lz - z) / l0 }, step = 0.4;
    let f = y;
    for (let i = 1, s = step; s <= Math.min(ASCENT - 2, l0 + 14); s = ++i * step) {
      const px = x + d.x * s, pz = z + d.z * s, g = this.floor(px, f, pz, 0.6);
      if (f - g > 0.5) return null;
      if (!Number.isNaN(g)) f = g;
      else if (s > 0.8) return null;
      if (i % 2 === 0) {
        const w = this.ctx.physics.raycast({ x: px - d.x * step * 2, y: f + 1.1, z: pz - d.z * step * 2 }, d, step * 2, SOLID);
        if (w && w.dist > 0.01 && w.normal.y < 0.6) return null;
      }
      if (s < l0) continue;
      if (Math.abs(f - this.h.groundY(px, pz, f)) > 0.3) continue;
      const ex = px + d.x * 0.8, ez = pz + d.z * 0.8;
      const at: XZ | null = s < l0 + step ? [lx, lz] : this.h.obs.free(ex, ez, 0.45) ? [ex, ez] : this.h.obs.free(px, pz, 0.4) ? [px, pz] : null;
      return at && this.walkable(at[0], this.h.groundY(at[0], at[1], f), at[1], x, y, z) ? at : null;
    }
    return null;
  }

  private onto(ox: number, oy: number, oz: number, x: number, y: number, z: number, at: XZ) {
    const l = dist(x, z, at[0], at[1]) || 1, ux = (at[0] - x) / l, uz = (at[1] - z) / l, along = (ox - x) * ux + (oz - z) * uz;
    if (along <= 0 || along > l || y < oy || Math.abs((oz - z) * ux - (ox - x) * uz) > 1.2) return NaN;
    const hit = this.ctx.physics.raycast({ x: ox, y: y + 0.4, z: oz }, DOWN, y + 0.4 - oy, FLOOR);
    if (!hit || hit.dist < 0.01 || hit.normal.y < 0.6 || hit.point.y - oy < 0.2 || hit.point.y - oy > 1.2) return NaN;
    return this.walkable(ox, hit.point.y, oz, x, y, z) ? hit.point.y : NaN;
  }

  forget() { if (this.on.size > 8) for (const c of this.on.keys()) if (!this.h.cops.includes(c)) this.on.delete(c); }

  offer(c: Runner) {
    const p = this.ctx.services.player, o = c.position, q = p.position, now = this.ctx.time;
    if (this.on.has(c) || c.state !== 'chase' || p.mode !== 'foot' || this.h.indoors || p.grounded === false || (this.shun.get(c) ?? 0) > now) return;
    const d = dist(o.x, o.z, q.x, q.z);
    if (d > ASCENT || d < 1.5 || Math.abs(q.y - o.y) > 4 || dist(this.h.known[0], this.h.known[1], q.x, q.z) > 3) return;
    const lifted = Math.abs(q.y - this.h.groundY(q.x, q.z, o.y)) > 0.45, inset = covered(this.h.obs, q.x, q.z) && this.h.obs.inBuilding(q.x, q.z);
    if (!lifted && !inset) return;
    const at = this.known(q.x, q.z), by = at ? dist(o.x, o.z, at[0], at[1]) : Infinity;
    if (d > 12 && by > 3) return;
    if (this.ctx.services.vehicles?.near((o.x + q.x) / 2, (o.z + q.z) / 2, 4).length) { this.shun.set(c, now + 1.5); return; }
    if (this.walkable(o.x, o.y, o.z, q.x, q.y, q.z)) this.on.set(c, { y: o.y, x: o.x, z: o.z, off: 0, back: false, fresh: true });
    else {
      const up = at ? this.onto(o.x, o.y, o.z, q.x, q.y, q.z, at) : NaN;
      if (Number.isNaN(up)) { this.shun.set(c, now + (by < 4 || lifted ? 0.3 : 1.5)); return; }
      this.on.set(c, { y: up, x: at![0], z: at![1], off: 0, back: false, fresh: true });
      o.y = up;
    }
    c.path = null;
  }

  bent?: { move(c: Runner, dt: number): boolean; way: { raised(c: Runner): boolean; reset(): void } };

  move(c: Runner, dt: number) {
    const a = this.on.size ? this.on.get(c) : undefined;
    if (!a) return !!this.bent?.move(c, dt);
    const o = c.position;
    if (a.fresh) { a.fresh = false; o.y = Math.max(o.y, a.y); }
    const p = this.ctx.services.player, q = p.position, flat = this.h.groundY(o.x, o.z, a.y);
    const raised = o.y - flat > 0.3;
    const follow = !a.back && c.state === 'chase' && !this.h.indoors && dist(o.x, o.z, q.x, q.z) < ASCENT + 4 && Math.abs(q.y - o.y) < 4 && (q.y - this.h.groundY(q.x, q.z, a.y) > 0.3 || (covered(this.h.obs, q.x, q.z) && this.h.obs.inBuilding(q.x, q.z)));
    if (c.state === 'hold' && raised) {
      c.speed = 0; this.h.anim(c, 'interact');
      c.ch.object.position.set(o.x, o.y, o.z); c.ch.update(dt);
      return true;
    }
    if (c.state === 'hold' || c.state === 'down' || dist(o.x, o.z, a.x, a.z) > 30) { this.end(c, flat); return false; }
    if (!follow && !raised && !this.h.obs.inBuilding(o.x, o.z)) { this.end(c, flat); return false; }
    const tx = follow ? q.x : a.x, tz = follow ? q.z : a.z, dx = tx - o.x, dz = tz - o.z, l = Math.hypot(dx, dz) || 1e-3;
    const stop = follow ? 1.2 + (c.id % 3) * 0.25 : 0.3;
    if (!follow && l < 0.4) { this.end(c, flat); return false; }
    c.speed = approach(c.speed, l > stop && c.wait <= 0 ? Math.min(5, 1.5 + l) : 0, dt * 12);
    if (c.speed > 0.05) {
      const s = Math.min(l, c.speed * dt), nx = o.x + (dx / l) * s, nz = o.z + (dz / l) * s;
      const f = this.floor(nx, o.y, nz), w = this.ctx.physics.raycast({ x: o.x, y: o.y + 1.1, z: o.z }, { x: dx / l, y: 0, z: dz / l }, 0.45, SOLID);
      if (Number.isNaN(f) || (w && w.dist > 0.01 && w.normal.y < 0.6)) {
        c.speed = 0;
        if ((a.off += dt) > 0.6) {
          this.shun.set(c, this.ctx.time + 3);
          if (!follow || !raised) { this.end(c, flat); return false; }
          a.back = true; a.off = 0;
        }
      } else { a.off = 0; o.x = nx; o.z = nz; o.y += (f - o.y) * Math.min(1, dt * 14); }
    } else { const f = this.floor(o.x, o.y, o.z); if (!Number.isNaN(f)) o.y += (f - o.y) * Math.min(1, dt * 10); }
    const want = Math.atan2(-dx, -dz), t = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
    c.yaw += clamp(t, -8 * dt, 8 * dt);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.barred = false; c.anchor = [o.x, o.z]; c.anchorT = 0; c.path = null;
    if (c.speed > 0.4) this.h.anim(c, c.speed > 2.6 ? 'run' : 'walk', c.speed); else this.h.anim(c, follow ? 'interact' : 'idle');
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw;
    c.ch.update(dt);
    return true;
  }

  raised(c: Runner) { return !!this.bent?.way.raised(c) || this.on.has(c) && c.position.y - this.h.groundY(c.position.x, c.position.z, this.on.get(c)!.y) > 0.3; }

  private end(c: Runner, y: number) { this.on.delete(c); c.position.y = y; c.path = null; c.repath = 0; c.grab = 0; }
}
