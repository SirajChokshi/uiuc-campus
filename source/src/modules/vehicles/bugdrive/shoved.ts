import type { Physics } from '../../../core/physics.ts';
import type { Chassis, Controls } from '../chassis.ts';
import { Driver } from '../drive/controller.ts';

const AFTER = 4;
const SCRUB = 9;

export class Knocked extends Driver {
  private readonly own: Chassis;
  private since = Infinity;
  private readonly out = { x: 0, y: 0, z: 0 };

  constructor(p: Physics, c: Chassis) { super(p, c); this.own = c; }

  override reset() { super.reset(); this.since = Infinity; }
  override crashed() { super.crashed(); this.since = 0; }

  override step(dt: number, k: Controls, surface: number, health: number) {
    if ((this.since += dt) > AFTER) { super.step(dt, k, surface, health); return; }
    const c = this.own, b = c.body, l = b.linvel(), q = b.rotation(), x0 = l.x, z0 = l.z;
    super.step(dt, k, surface, health);
    if (c.grounded < 2 || c.drift > 0 || c.water > 0 || c.touch!.since < 0.4) return;
    let fx = -2 * (q.x * q.z + q.w * q.y), fz = 2 * (q.x * q.x + q.y * q.y) - 1;
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const along = x0 * fx + z0 * fz, side = z0 * fx - x0 * fz, hs = Math.hypot(along, side);
    if (hs > 6 || Math.abs(side) < 0.3 || Math.abs(side) <= Math.abs(along)) return;
    const post = c.preVel, was = Math.abs(side), left = Math.abs(post.z * fx - post.x * fz);
    const cut = Math.max(0, was - SCRUB * dt), now = post.x * fx + post.z * fz;
    const bent = Math.max(0, Math.abs(now) - Math.abs(along) - (k.throttle ? 12 * dt : 0));
    if (bent <= 1e-4 && left >= cut - 1e-3) return;
    const keep = now - Math.sign(now) * bent, s = Math.sign(side) * cut;
    this.out.x = post.x = fx * keep - fz * s; this.out.y = post.y; this.out.z = post.z = fz * keep + fx * s;
    b.setLinvel(this.out, false);
  }
}
