import { furnKeep, type FurnKeep } from '../../../core/furn-keep.ts';
import type { V3 } from '../../../core/physics.ts';

const PACE = 2.4;
type Move = (x: number, y: number, z: number) => V3;

export class KeepOff {
  private k: FurnKeep | undefined;
  private way: { x: number; z: number } | null = null;
  private left = 0;
  private stuck = 0;
  private top = 0;
  private x0 = 0; private y0 = 0; private z0 = 0;
  readonly out = { x: 0, y: 0, z: 0, grounded: false, on: false };

  reset() { this.way = null; this.left = this.stuck = 0; }

  private onto(x: number, y: number, z: number) {
    const k = this.k!;
    return k.holds(this.x0 + x, this.y0 + y, this.z0 + z) || k.holds(this.x0 + x, this.y0, this.z0 + z);
  }

  before(world: object, f: V3, dx: number, dz: number, dt: number, grounded: boolean, off: boolean) {
    const o = this.out, k = (this.k = off ? undefined : furnKeep.get(world));
    o.x = dx; o.z = dz; o.on = false;
    if (!k) return o;
    this.x0 = f.x; this.y0 = f.y; this.z0 = f.z;
    const perched = k.holds(f.x, f.y, f.z);
    if (perched && !this.way) this.top = f.y;
    if (perched || (this.way && f.y > this.top - 0.5 && k.holds(f.x - this.way.x * 0.1, this.top, f.z - this.way.z * 0.1))) {
      if (!this.way || --this.left <= 0) {
        const w = k.off(f.x, f.y + 0.15, f.z) ?? k.off(f.x, f.y, f.z);
        if (w && (!this.way || this.stuck > 5 || w.x * this.way.x + w.z * this.way.z > 0)) this.way = w;
        this.left = 12;
      }
      if (this.stuck > 60) this.way = null;
    } else { this.way = null; this.stuck = 0; }
    if (this.way) { o.x = this.way.x * PACE * dt; o.z = this.way.z * PACE * dt; o.on = true; return o; }
    if (perched) return o;
    o.on = true;
    if (!this.onto(dx, 0, dz)) return o;
    if (!this.onto(dx, 0, 0)) o.z = 0;
    else if (!this.onto(0, 0, dz)) o.x = 0;
    else o.x = o.z = 0;
    return o;
  }

  after(mx: number, my: number, mz: number, dy: number, dt: number, was: boolean, grounded: boolean, move: Move, landed: () => boolean) {
    const o = this.out, k = this.k;
    o.x = mx; o.y = my; o.z = mz; o.grounded = grounded;
    if (!k || !o.on) return o;
    if (this.way) {
      if (Math.hypot(mx, mz) < PACE * dt * 0.3) { this.stuck++; this.left = 0; }
      return o;
    }
    if (!this.onto(mx, my, mz)) return o;
    let x = mx, z = mz;
    if (!this.onto(mx, my, 0)) z = 0;
    else if (!this.onto(0, my, mz)) x = 0;
    else x = z = 0;
    if (k.holds(this.x0 + x, this.y0 + my, this.z0 + z) && !was) {
      const e = move(x, dy, z);
      if (!this.onto(e.x, e.y, e.z)) { o.x = e.x; o.y = e.y; o.z = e.z; o.grounded = landed(); return o; }
      const w = k.off(this.x0, this.y0 + my, this.z0);
      if (w && my < 0) {
        const g = move(w.x * PACE * dt, my, w.z * PACE * dt);
        o.x = g.x; o.y = g.y; o.z = g.z; o.grounded = landed();
        this.way = w; this.left = 12;
        return o;
      }
    }
    if (was && this.onto(x, my, z)) { o.x = o.y = o.z = 0; o.grounded = true; return o; }
    o.x = x; o.z = z;
    return o;
  }
}
