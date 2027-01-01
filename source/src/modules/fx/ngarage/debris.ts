import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Effects, RGB } from '../effects.ts';
import { CHIP } from '../pool.ts';

const TRIM: RGB = [0.07, 0.07, 0.075], GLASS: RGB = [0.32, 0.4, 0.42];
const CARRY = 7;

export function carry(v: Vehicle, other: Vehicle | undefined, ox: number, oz: number, vx: number, vz: number) {
  let x: number, z: number;
  if (other) {
    const a = v.speed || 0, b = other.speed || 0;
    x = (-Math.sin(v.yaw) * a - Math.sin(other.yaw) * b) * 0.3;
    z = (-Math.cos(v.yaw) * a - Math.cos(other.yaw) * b) * 0.3;
  } else {
    const slide = (vz * ox - vx * oz) * 0.4;
    x = -oz * slide - ox * 0.6; z = ox * slide - oz * 0.6;
  }
  const l = Math.hypot(x, z), k = l > CARRY ? CARRY / l : 1;
  return { x: x * k, z: z * k };
}

export function fragments(fx: Effects, at: V3, floor: number, count: number, sx: number, sz: number, sev: number, c: { x: number; z: number }, paint: RGB | undefined) {
  const n = Math.max(1, fx.n(count));
  fx.spawned.debris += n;
  for (let i = 0; i < n; i++) {
    const pick = fx.rand(), glass = pick < 0.25, body = !glass && pick < 0.55 && paint;
    const q = fx.chip(at.x + fx.sym(0.2), Math.max(floor + 0.25, at.y + fx.sym(0.15)), at.z + fx.sym(0.2), floor, glass ? CHIP.shard : body ? CHIP.panel : CHIP.chunk, glass ? GLASS : body ? paint : TRIM, glass ? fx.r(0.015, 0.03) : fx.r(0.03, 0.07));
    const sp = fx.r(0.5, 2.6) * (0.7 + sev * 0.6), k = fx.r(0.4, 1.2);
    q.vel(c.x * k + sx * sp + fx.sym(0.8), fx.r(0, 1.6) * (0.6 + sev * 0.5), c.z * k + sz * sp + fx.sym(0.8));
    q.bounce = 0.25; q.rest = fx.r(8, 14);
    fx.chips.spawn(q);
  }
}
