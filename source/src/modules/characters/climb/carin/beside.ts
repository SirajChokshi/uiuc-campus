import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Car } from '../../../vehicles/vehicle.ts';
import type { Animator } from '../../motion.ts';
import { clamp, ease } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, fore, hand, upper, type Rig } from '../../rig.ts';
import { tornOff } from '../../../vehicles/entry-cover/torn.ts';
import { CARS, holdHand, swung } from './fit.ts';
import { worksDoor } from '../../../vehicles/entry-hands/mine.ts';
import { reaching } from './handle.ts';
import { handsOf } from './hands.ts';

type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;
interface Beside { car: Car; leaf: Leaf; left: number; t: number }
let now: Beside | null = null;

export function besideCar(car: unknown, entering: boolean, left: number, side: number) {
  const v = car as Car;
  if (!entering) { now = null; return; }
  if (now?.car === v) { now.left = left; return; }
  if (!CARS.has(v.kind) || !v.doors) { now = null; return; }
  const seat = v.cabin?.seats[0]?.at ?? v.seat;
  const leaf = v.doors.of(seat);
  if (!leaf || tornOff(v, leaf.id) || leaf.plan.slide || leaf.plan.side !== side || seat.y > 1.05) { now = null; return; }
  now = { car: v, leaf, left, t: 0 };
}
export const leaveCar = () => { now = null; };

const at = new Vector3(), goal = new Vector3(), tmp = new Vector3(), q = new Quaternion(), e = new Euler(), sw = { x: 0, z: 0 };
const add = (r: Rig, i: number, lean: number, turn = 0) => { r.local[i].multiply(q.setFromEuler(e.set(-lean, turn, 0, 'YXZ'))); };

export function besidePose(a: Animator, r: Rig, dt: number, x: number, y: number, z: number, face: number) {
  const b = now;
  if (!b || reaching(b.car) || worksDoor(b.car)) return;
  const enter = a.clip('car_enter');
  if (!enter || !handsOf(enter.clip) || !b.car.alive) { now = null; return; }
  if (a.cur.clip.door || a.cur.clip.name === 'drive') return;
  b.t += Math.min(dt, 0.1);
  const w = ease(0, 0.18, b.t) * (1 - ease(0.3, 0.6, b.left));
  if (w < 0.01) return;
  const p = b.leaf.plan, side = p.side, inner = side < 0 ? 1 : 0, H = b.leaf.handle, s = a.size > 0 ? a.size : 1;
  swung(p, b.leaf.open, H.x + side * 0.06, H.z, sw);
  b.car.object.updateWorldMatrix(true, false);
  at.set(sw.x, H.y + 0.02, sw.z).applyMatrix4(b.car.object.matrixWorld);
  const dx = at.x - x, dz = at.z - z, c = Math.cos(face), n = Math.sin(face);
  goal.set((dx * c - dz * n) / s, (at.y - y) / s, (dx * n + dz * c) / s);

  const H0 = r.at[HIPS], toward = clamp(Math.atan2(-(goal.x - H0.x), -(goal.z - H0.z)), -0.8, 0.8);
  add(r, SPINE, 0.06 * w, toward * 0.2 * w);
  add(r, CHEST, 0.04 * w, toward * 0.25 * w);
  add(r, NECK, 0.08 * w, toward * 0.15 * w);
  add(r, HEAD, 0.08 * w, toward * 0.15 * w);
  r.fk();
  const sh = r.at[upper(inner)], L = (r.len(upper(inner), fore(inner)) + r.len(fore(inner), hand(inner))) * 0.92;
  tmp.subVectors(goal, sh);
  const d = tmp.length();
  if (d > L) goal.copy(sh).addScaledVector(tmp, L / d);
  holdHand(r, inner, goal, w * (1 - ease(2, 3.2, d / L)));
  r.fk();
}
