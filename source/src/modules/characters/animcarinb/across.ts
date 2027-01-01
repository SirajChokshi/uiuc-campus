import { Matrix4, type Object3D } from 'three/webgpu';
import type { Cabin, CabinSeat } from '../../vehicles/cabinfit/api.ts';
import type { CabinHold } from '../cabinfit/types.ts';
import { NB } from '../rig.ts';
import { slidePose } from '../../vehicles/entry-slide/pose.ts';
import type { Occupant } from '../cabinfit/occupant.ts';
import type { Animator } from '../motion.ts';

type P3 = { x: number; y: number; z: number };

const OVER = 0.45;

interface Crossing {
  by: P3;
  k: number;
}
const crossing = new WeakMap<object, Crossing>();
const shift = new Matrix4();

export function seatClimber(cabin: Cabin | undefined, body: Object3D, seat: CabinSeat, origin: readonly number[], off: P3 | null | undefined, mirror: boolean) {
  if (!cabin) return;
  const home = cabin.seats[0];
  const x = origin[0] + (off?.x ?? 0);
  if (!off || !home || home.yaw || seat.yaw || seat.rear || Math.abs(home.at.x) < 0.2 || x * home.at.x >= 0) {
    cabin.sit(body, seat, { keep: true, mirror });
    return;
  }
  cabin.sit(body, home, { keep: true, mirror });
  crossing.set(body, { by: { x: x - home.at.x, y: origin[1] + off.y - home.at.y, z: origin[2] + off.z - home.at.z }, k: 0 });
}

export function slideAcross(body: object, u: number) {
  const c = crossing.get(body);
  if (!c) return;
  const t = Math.min(1, Math.max(0, u / OVER));
  c.k = 0.75 * t * t * (3 - 2 * t) + 0.25 * t;
}

export function carrySeat(body: object, hold: CabinHold) {
  const c = crossing.get(body);
  if (c && hold.space) hold.toBody.multiply(shift.makeTranslation(c.by.x, c.by.y, c.by.z));
}

export function drawAcross(fitted: boolean, body: object, poses: Float32Array, row: number, size: number, turn: number,
  anim?: Animator, joints?: ArrayLike<number>, baked?: Float32Array, cabin?: Occupant | null) {
  if (anim && joints && baked) fitted = slidePose(fitted, body, poses, row, size, turn, anim, joints, baked, cabin ?? null);
  const c = crossing.get(body);
  if (!c || c.k >= 1) return fitted;
  const left = (1 - c.k) / (size || 1), a = fitted ? 0 : -turn, cs = Math.cos(a), sn = Math.sin(a);
  const x = -c.by.x * left, y = -c.by.y * left, z = -c.by.z * left, dx = x * cs + z * sn, dz = z * cs - x * sn;
  for (let i = row * NB * 8, end = i + NB * 8; i < end; i += 8) { poses[i + 4] += dx; poses[i + 5] += y; poses[i + 6] += dz; }
  return fitted;
}
