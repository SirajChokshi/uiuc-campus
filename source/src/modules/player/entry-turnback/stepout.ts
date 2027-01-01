import { wrapAngle } from '../../../core/geo.ts';
import { reflect } from '../../characters/cabinfit/fit.ts';
import type { Animator } from '../../characters/motion.ts';
import type { Rig } from '../../characters/rig.ts';

interface Gait { aim: number | null; rest(yaw: number): void }

let plain: object | null = null;
let steered = false;

export function plainClimb(body: object, own: boolean) { plain = own ? null : body; steered = false; }

export function handOver(body: object, over: boolean, walking: boolean, car: number, yaw: number, gait: Gait) {
  if (plain !== body) return yaw;
  if (walking) steered = true;
  if (!over || walking || !steered) return yaw;
  steered = false;
  const to = wrapAngle(car);
  gait.rest(to); gait.aim = null;
  return to;
}

export function reflectOut(a: Animator, poses: Float32Array, src: Rig, to: Rig) {
  if (!plain || !a.hero || !a.leaving?.clip.door || a.cur.clip.door || a.cur.clip.name === 'drive') return false;
  reflect(src.read(poses, a.rowA), to);
  to.blend(src.read(poses, a.rowB), a.mix).fk();
  return true;
}
