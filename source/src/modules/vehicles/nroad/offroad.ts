import { underfoot } from '../../../core/paved-floors.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import { clamp, follow, ramp, torque } from '../drive/tune.ts';
import { TUNES, tuneOf, type Tune } from '../handling/profiles.ts';
import { halfTrack, type Spec } from '../specs.ts';
import { Slopes } from './slopes.ts';
import type { Car } from '../vehicle.ts';

export interface Ground {
  slow: number;
  roll: number;
  slip: number;
  stir: number;
  wave: number;
}

const g = (slow: number, roll: number, slip: number, stir: number, wave: number): Ground => ({ slow, roll, slip, stir, wave });
const PAVED = g(0, 0, 0, 0, 8);
export const GROUNDS: Record<string, Ground> = {
  grass: g(0.15, 0.75, 0.04, 0.7, 9),
  dirt: g(0.14, 0.7, 0.01, 1, 7),
  gravel: g(0.06, 0.3, 0.02, 0.6, 4.5),
  mulch: g(0.2, 1, 0.02, 0.4, 8),
  sand: g(0.3, 1.5, 0.03, 0.3, 10),
  snow: g(0.2, 0.9, 0.02, 0.3, 10),
};

const APT = new Map<Tune, number>([
  [TUNES.sedan, 1], [TUNES.hatchback, 1.05], [TUNES.taxi, 1.05], [TUNES.sports, 1.3], [TUNES.police, 0.8],
  [TUNES.suv, 0.6], [TUNES.pickup, 0.5], [TUNES.van, 1.1], [TUNES.ambulance, 1.1],
  [TUNES.truck, 1], [TUNES.firetruck, 1], [TUNES.bus, 1], [TUNES.cart, 0.5],
]);
export const aptness = (s: Spec) => { const u = tuneOf(s); return APT.get(u) ?? clamp(u.rough, 0.5, 1.3); };

export function resistance(v: number, slow: number, roll: number, accel: number, top: number, bias: number) {
  if (slow <= 1e-4) return 0;
  const f = 1 - Math.min(0.5, slow), hold = accel * torque(f, bias), x = v / (top * f);
  const low = Math.min(roll, hold * 0.6, accel * 0.16) * (0.35 + 0.65 * ramp(v, 6, 20)) * ramp(v, 0.5, 3);
  return x <= 1 ? low + (hold - low) * x ** 4 : hold + Math.min(3, (x - 1) * 12 * Math.min(1, slow * 10));
}

export class Offroad {
  grip = 1;
  drag = 0;
  stir = 0; wave = 8;
  private want = g(0, 0, 0, 0, 8); private now = g(0, 0, 0, 0, 8);
  readonly slopes = new Slopes();
  private apt: number; private fresh = true;
  due = 0;

  constructor(s: Spec) { this.apt = aptness(s); }

  reset() { Object.assign(this.now, PAVED); this.grip = 1; this.drag = this.stir = 0; this.fresh = true; this.due = 0; this.slopes.reset(); }

  sense(left: string, right: string, packed = 1) {
    const a = GROUNDS[left] ?? PAVED, b = GROUNDS[right] ?? PAVED, w = this.want;
    w.slow = ((a.slow + b.slow) / 2) * this.apt * packed; w.roll = ((a.roll + b.roll) / 2) * this.apt * packed;
    w.slip = ((a.slip + b.slip) / 2) * this.apt; w.stir = ((a.stir + b.stir) / 2) * (0.5 + 0.5 * this.apt);
    if (a.stir || b.stir) w.wave = (a.stir * a.wave + b.stir * b.wave) / (a.stir + b.stir);
  }

  step(dt: number, v: number, accel: number, top: number, bias: number, grounded: boolean) {
    const n = this.now, w = this.want;
    if (this.fresh) { Object.assign(n, w); this.fresh = false; }
    else if (grounded) {
      const on = w.slow + w.slip + w.stir > n.slow + n.slip + n.stir, k = on ? 3.5 : 2.2;
      n.slow = follow(n.slow, w.slow, k, dt); n.roll = follow(n.roll, w.roll, k, dt);
      n.slip = follow(n.slip, w.slip, on ? 5 : 2.5, dt); n.stir = follow(n.stir, w.stir, 5, dt);
      if (w.stir) n.wave = follow(n.wave, w.wave, 3, dt);
      if (!w.slow && !w.slip && !w.stir && n.slow + n.slip + n.stir < 1e-3) Object.assign(n, PAVED);
    }
    this.grip = 1 - n.slip; this.stir = grounded ? n.stir : 0; this.wave = n.wave;
    this.drag = grounded ? resistance(v, n.slow, n.roll, accel, top, bias) : 0;
  }

  lean(...a: Parameters<Slopes['step']>) {
    a[8] += this.drag;
    this.slopes.step(...a);
    this.grip *= this.slopes.grip; this.drag += this.slopes.drag;
    return this.drag;
  }
}

export function senseGround(ctx: Ctx, v: Car, c: Chassis) {
  const O = c.arcade?.offroad, W = ctx.services.world;
  if (!O || !W) return;
  if (O.due-- > 0) return;
  O.due = 5;
  const { x, y, z } = v.cur, q = v.curQ, half = halfTrack(v.spec);
  const rx = 1 - 2 * (q.y * q.y + q.z * q.z), rz = 2 * (q.x * q.z - q.w * q.y);
  const lx = x - rx * half, lz = z - rz * half, qx = x + rx * half, qz = z + rz * half;
  const left = underfoot(ctx.services, W.surfaceAt(lx, lz, y), lx, y, lz), right = underfoot(ctx.services, W.surfaceAt(qx, qz, y), qx, y, qz);
  let packed = 1;
  if ((GROUNDS[left] || GROUNDS[right]) && y - ctx.geo.height(x, z) < 3) {
    const r = ctx.geo.nearestRoad(x, z, 8);
    if (r && r.dist < r.road.width / 2) packed = 0.4;
  }
  O.sense(left, right, packed);
}
