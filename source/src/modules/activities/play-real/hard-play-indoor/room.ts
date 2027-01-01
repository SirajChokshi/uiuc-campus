import { GROUP, type V3 } from '../../../../core/physics.ts';

const SOLID = GROUP.static | GROUP.prop, FLOORS = GROUP.ground | GROUP.static, DOWN = { x: 0, y: -1, z: 0 };
const LOW = 0.25, HIGH = 1.3;
const OVER = 1.55;
const GIRTH = 0.3;
const REACH = 2.2;

export interface Rays { raycast(origin: V3, dir: V3, maxDist: number, mask?: number): { dist: number; point: V3 } | null }

const o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 };

export class Room {
  private P: Rays;
  constructor(P: Rays) { this.P = P; }

  filled(x: number, y: number, z: number) {
    o.x = x; o.y = y + HIGH; o.z = z;
    return !!this.P.raycast(o, DOWN, HIGH - LOW, SOLID);
  }
  blocked(a: V3, dx: number, dz: number, len: number, up: number) {
    if (len < 1e-4) return false;
    o.x = a.x; o.y = a.y + up; o.z = a.z; d.x = dx; d.z = dz;
    return !!this.P.raycast(o, d, len, SOLID);
  }
  floor(x: number, y: number, z: number) {
    o.x = x; o.y = y + 0.4; o.z = z;
    return this.P.raycast(o, DOWN, 0.9, FLOORS)?.point.y;
  }
  open(x: number, y: number, z: number) {
    if (this.filled(x, y, z)) return false;
    const a = { x, y, z };
    for (let i = 0; i < 8; i++) {
      const dx = Math.cos(i * Math.PI / 4), dz = Math.sin(i * Math.PI / 4);
      if (this.blocked(a, dx, dz, GIRTH, 0.5) || this.blocked(a, dx, dz, GIRTH, 1.1)) return false;
    }
    return true;
  }
  walk(a: V3, x: number, z: number) {
    const dx = x - a.x, dz = z - a.z, l = Math.hypot(dx, dz);
    return l < 0.05 || !(this.blocked(a, dx / l, dz / l, l, 0.45) || this.blocked(a, dx / l, dz / l, l, 0.75) || this.blocked(a, dx / l, dz / l, l, 1.25));
  }

  beside(seat: V3, yaw: number, me: V3, others: readonly V3[] = []): V3 | null {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (!this.filled(seat.x, seat.y, seat.z) && !this.filled(seat.x - fx * 0.25, seat.y, seat.z - fz * 0.25)) return null;
    let best: V3 | null = null, low = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = yaw + (i * Math.PI) / 8, dx = -Math.sin(a), dz = -Math.cos(a);
      for (let s = 0.5; s <= REACH; s += 0.1) {
        if (s >= low) break;
        const x = seat.x + dx * s, z = seat.z + dz * s;
        if (this.blocked(seat, dx, dz, s, OVER)) break;
        if (!this.open(x, seat.y, z)) continue;
        const y = this.floor(x, seat.y, z);
        if (y === undefined || Math.abs(y - seat.y) > 0.35) break;
        let cost = s + 0.5 * Math.max(0, dx * fx + dz * fz);
        cost += Math.max(0, 0.9 - Math.hypot(x - me.x, z - me.z)) * 3;
        for (const q of others) cost += Math.max(0, 0.8 - Math.hypot(x - q.x, z - q.z)) * 2;
        if (cost < low) { low = cost; best = { x, y, z }; }
        if (cost === s || s > 1.6) break;
      }
    }
    return best;
  }
}
