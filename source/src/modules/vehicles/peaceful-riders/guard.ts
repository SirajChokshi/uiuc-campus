import { yawForward } from '../../../core/geo.ts';
import type { Car } from '../vehicle.ts';
import { hasRider, ridersMayBeRunOver } from './rules.ts';

const CLEAR = 0.6, SLOW = 12, LEVEL = 2.5;
const vel = { x: 0, y: 0, z: 0 };
const riders: Car[] = [];

function reach(v: Car, x: number, z: number) {
  const [fx, fz] = yawForward(v.yaw);
  return (Math.abs(fx * x + fz * z) * v.spec.l + Math.abs(fz * x - fx * z) * v.spec.w) / 2;
}

export const closingLimit = (gap: number) => (gap <= CLEAR ? 0 : Math.sqrt(2 * SLOW * (gap - CLEAR)));

export class RiderGuard {
  private n = 0;

  begin(all: readonly Car[]) {
    this.n = 0;
    if (ridersMayBeRunOver()) return;
    for (let i = 0; i < all.length; i++) if (hasRider(all[i])) riders[this.n++] = all[i];
  }

  hold(v: Car, dt: number) {
    const b = v.body;
    if (!this.n || !b?.isValid() || hasRider(v)) return;
    const l = b.linvel();
    let vx = l.x, vz = l.z, held = false;
    for (let i = 0; i < this.n; i++) {
      const r = riders[i], dx = r.position.x - v.position.x, dz = r.position.z - v.position.z;
      if (Math.abs(r.position.y - v.position.y) > LEVEL) continue;
      const d = Math.hypot(dx, dz), most = (v.spec.l + r.spec.l) / 2 + 4 + Math.hypot(vx, vz) * 1.2;
      if (d > most || d < 1e-3) continue;
      const ux = dx / d, uz = dz / d;
      const [rx, rz] = yawForward(r.yaw), wx = rx * r.speed, wz = rz * r.speed;
      const closing = (vx - wx) * ux + (vz - wz) * uz;
      if (closing <= 0) continue;
      const side = Math.abs((vx - wx) * uz - (vz - wz) * ux);
      const gap = d - reach(v, ux, uz) - reach(r, ux, uz);
      const wide = reach(v, uz, -ux) + reach(r, uz, -ux) + 0.3;
      if (side * Math.max(0, gap) / closing > wide) continue;
      const limit = Math.min(closingLimit(gap), Math.max(0, gap - CLEAR) / Math.max(dt, 1e-3));
      if (closing <= limit) continue;
      const cut = closing - limit;
      vx -= ux * cut; vz -= uz * cut;
      held = true;
    }
    if (!held) return;
    vel.x = vx; vel.y = l.y; vel.z = vz;
    b.setLinvel(vel, true);
    const c = v.chassis;
    if (c) { c.preVel.set(vx, l.y, vz); c.speed = -Math.sin(v.yaw) * vx - Math.cos(v.yaw) * vz; }
  }

  end() { riders.length = this.n; }
}
