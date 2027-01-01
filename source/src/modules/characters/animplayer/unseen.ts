import type { Shift } from '../locoroot/shift.ts';
import type { Animator } from '../motion.ts';
import type { Rig } from '../rig.ts';

const GAP = 0.2;
const HOLD = 1 / 240;

export const unseen = (a: Animator, dt: number) => dt > GAP && a.hero && (a.ctl?.intent?.left ?? 0) > 0;

export function reappear(a: Animator, data: Float32Array, rig: Rig, x: number, z: number, facing: number, pose: (dt: number) => Shift | undefined) {
  const shift = pose(1 / 30), ctl = a.ctl?.intent;
  if (shift && ctl && a.moving) shift.sense(a, ctl, rig, data, HOLD, x, z, facing, 0, false, 0, 0, null);
  pose(HOLD);
}
