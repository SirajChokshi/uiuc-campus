import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { addBend, arm, clamp, ease, mix } from '../../characters/motionfx/pose.ts';
import { CHEST, SPINE, fing, fore, hand, sx, upper, type Rig } from '../../characters/rig.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const UP = V(0, 1, 0);

export const FRONT = 0.27, TIP = 0.5, TAIL = -0.1;
export const DROP = 0.085;

export interface Hold { in: number; down: number; curl: number }
export const MADE: Hold = { in: 0.058, down: 0.086, curl: 0.3 }, WORN: Hold = { in: 0.04, down: 0.085, curl: 1 };
let H = MADE;
export const holding = (h: Hold) => { H = h; };

export function fist(r: Rig, s: number, out: Vector3) {
  const w = r.rest[hand(s)], k = r.rest[fing(s)];
  return r.carry(hand(s), w.x - sx(s) * H.in, w.y - H.down * ((w.y - k.y) / 0.1), w.z, out);
}

const wrist = V(), elbow = V(), palm = V(), point = V(), tmp = V(), side = V(), over = V(), dir = V(), rear = V(), fore2 = V(), mid = V();
const q = new Quaternion(), e = new Euler(), V3a = V(), V3b = V();

export function grasp(r: Rig, s: number, k: number, at: Vector3, axis: Vector3, from: Vector3, pole: Vector3, grip = 0.95) {
  palm.copy(from).addScaledVector(axis, -from.dot(axis)).normalize();
  point.crossVectors(axis, palm).multiplyScalar(s ? -1 : 1).normalize();
  const L = (r.rest[hand(s)].y - r.rest[fing(s)].y) / 0.1;
  wrist.copy(at).addScaledVector(point, -H.down * L).addScaledVector(palm, -H.in);
  arm(r, s, k, wrist, pole, palm, point, grip * H.curl);
}

const reach = (r: Rig, s: number) => r.len(upper(s), fore(s)) + r.len(fore(s), hand(s));

export interface Aim { at: Vector3; dir: Vector3 }

export function holdNozzle(r: Rig, k: number, ready: number, want: Vector3 | null, kick: number, out: Aim) {
  const w = ease(0, 1, k), a = ease(0, 1, ready);
  let yaw = -0.12, pitch = -0.32;
  if (want) {
    const ty = clamp(Math.atan2(-want.x, -want.z), -0.7, 0.7), tp = clamp(Math.atan2(want.y, Math.hypot(want.x, want.z)), -0.45, 0.6);
    yaw = mix(yaw, ty, a); pitch = mix(pitch, tp, a);
  }
  addBend(r, SPINE, (0.05 + 0.07 * a) * w, (-0.16 + yaw * 0.25) * w);
  addBend(r, CHEST, (0.02 + 0.04 * a) * w, (-0.16 + yaw * 0.3) * w);
  r.fk();
  q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ'));
  dir.set(0, 0, -1).applyQuaternion(q);
  side.set(1, 0, 0).applyQuaternion(q); over.set(0, 1, 0).applyQuaternion(q);
  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  const at = out.at.set(mid.x + 0.12, mid.y - mix(0.36, 0.28, a), mid.z - mix(0.22, 0.2, a)).addScaledVector(dir, -kick);
  fore2.copy(at).addScaledVector(dir, FRONT);
  const L = reach(r, 0) * 0.93, d = tmp.subVectors(fore2, r.at[upper(0)]).length();
  if (d > L) at.addScaledVector(tmp, -(d - L) / d);
  out.dir.copy(dir);
  rear.copy(at).addScaledVector(over, -DROP).addScaledVector(dir, -0.01);
  grasp(r, 1, w, rear, tmp.copy(over).addScaledVector(dir, 0.25).normalize(), V3a.copy(side).negate(), elbow.set(0.7, -0.6, 0.6), 1);
  fore2.copy(at).addScaledVector(dir, FRONT);
  grasp(r, 0, w, fore2, dir, V3a.copy(side).multiplyScalar(0.8).addScaledVector(over, -0.6), elbow.set(-0.9, -0.9, 0.2), 0.9);
  return out;
}

export function backUp(r: Rig, k: number, want: Vector3, out: Aim) {
  const w = ease(0, 1, k), yaw = clamp(Math.atan2(-want.x, -want.z), -0.6, 0.6);
  addBend(r, SPINE, 0.1 * w, (-0.14 + yaw * 0.3) * w);
  addBend(r, CHEST, 0.06 * w, (-0.14 + yaw * 0.3) * w);
  r.fk();
  q.setFromEuler(e.set(0.15, yaw + 0.12, 0, 'YXZ'));
  dir.set(0, 0, -1).applyQuaternion(q); side.set(1, 0, 0).applyQuaternion(q);
  mid.addVectors(r.at[upper(0)], r.at[upper(1)]).multiplyScalar(0.5);
  out.at.set(mid.x + 0.17, mid.y - 0.36, mid.z - 0.22); out.dir.copy(dir);
  grasp(r, 1, w, rear.copy(out.at).addScaledVector(dir, -0.13), dir, V3a.copy(side).multiplyScalar(-0.5).addScaledVector(UP, -0.85), elbow.set(0.8, -0.5, 0.7));
  grasp(r, 0, w, fore2.copy(out.at).addScaledVector(dir, 0.13), dir, V3b.copy(side).multiplyScalar(0.6).addScaledVector(UP, -0.8), elbow.set(-0.8, -1, 0.1));
  return out;
}

export function carryBag(r: Rig, k: number, swing: number) {
  const w = ease(0, 1, k), sh = r.at[upper(0)], L = reach(r, 0);
  rear.set(sh.x - 0.15, sh.y - L * 0.93 - H.down, sh.z - 0.03 - swing);
  grasp(r, 0, w, rear, V3a.set(0, 0, -1), V3b.set(1, 0, 0), elbow.set(-0.5, 0, 1), 1);
}
