import { wrapAngle } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { lerp, ramp } from '../camrig/math.ts';

interface Hull { readonly position: V3; readonly yaw: number; readonly size: V3 }

const GAP = 0.6;
const N = 6;

export class Around {
  private of: Hull | null = null;
  private turn = 0;
  private hw = 1;
  private hl = 1;

  steer(v: Hull | null, fresh: boolean, anchor: V3, fromAnchor: V3, from: V3, origin: V3, end: V3, t: V3, e: number) {
    if (fresh) this.plan(v, fromAnchor, from, origin, end);
    if (!v || v !== this.of) return;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    let dx = fromAnchor.x + from.x - v.position.x, dz = fromAnchor.z + from.z - v.position.z;
    const x0 = (dx * c - dz * s) / this.hw, z0 = (dx * s + dz * c) / this.hl;
    dx = origin.x + end.x - v.position.x; dz = origin.z + end.z - v.position.z;
    const x1 = (dx * c - dz * s) / this.hw, z1 = (dx * s + dz * c) / this.hl;
    const a0 = Math.atan2(x0, z0), turn = this.turn + wrapAngle(Math.atan2(x1, z1) - a0 - this.turn), a = a0 + turn * e;
    const plain = lerp(size(x0, z0), size(x1, z1), e);
    const r = Math.max(plain, lerp(plain, 1, ramp(0, 0.3, e) * ramp(1, 0.75, e)));
    const ux = Math.sin(a), uz = Math.cos(a), k = r / size(ux, uz);
    const x = ux * k * this.hw, z = uz * k * this.hl;
    t.x = v.position.x + x * c + z * s - anchor.x;
    t.z = v.position.z - x * s + z * c - anchor.z;
    t.y = lerp(fromAnchor.y + from.y, origin.y + end.y, e) - anchor.y;
  }

  private plan(v: Hull | null, fromAnchor: V3, from: V3, origin: V3, end: V3) {
    this.of = null;
    if (!v || v.size.z < 2.8) return;
    this.hw = (v.size.x / 2 + GAP) * 1.08; this.hl = (v.size.z / 2 + GAP) * 1.08;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const lx = (x: number, z: number) => ((x - v.position.x) * c - (z - v.position.z) * s) / this.hw;
    const lz = (x: number, z: number) => ((x - v.position.x) * s + (z - v.position.z) * c) / this.hl;
    const ax = fromAnchor.x + from.x, az = fromAnchor.z + from.z, bx = origin.x + end.x, bz = origin.z + end.z;
    const x0 = lx(ax, az), z0 = lz(ax, az), x1 = lx(bx, bz), z1 = lz(bx, bz);
    if (size(x0, z0) < 0.6 || size(x1, z1) < 0.9) return;
    const r0 = Math.hypot(from.x, from.z), r1 = Math.hypot(end.x, end.z), a0 = Math.atan2(from.x, from.z);
    const turn = wrapAngle(Math.atan2(end.x, end.z) - a0), arc = r0 > 0.5 && r1 > 0.5;
    for (let i = 1; i < 24; i++) {
      const e = i / 24, a = a0 + turn * e, r = lerp(r0, r1, e) + Math.sin(e * Math.PI) * Math.min(1, Math.abs(turn)) * 0.8;
      const x = lerp(fromAnchor.x, origin.x, e) + (arc ? Math.sin(a) * r : lerp(from.x, end.x, e));
      const z = lerp(fromAnchor.z, origin.z, e) + (arc ? Math.cos(a) * r : lerp(from.z, end.z, e));
      const y = lerp(fromAnchor.y + from.y, origin.y + end.y, e) - v.position.y;
      if (y < v.size.y + 0.2 && Math.abs(lx(x, z)) * this.hw < v.size.x / 2 + 0.25 && Math.abs(lz(x, z)) * this.hl < v.size.z / 2 + 0.25) {
        this.of = v;
        this.turn = wrapAngle(Math.atan2(x1, z1) - Math.atan2(x0, z0));
        return;
      }
    }
  }
}

const size = (x: number, z: number) => Math.pow(Math.pow(Math.abs(x), N) + Math.pow(Math.abs(z), N), 1 / N);
