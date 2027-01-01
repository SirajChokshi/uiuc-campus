import * as THREE from 'three/webgpu';
import type { ArmGoal, Frame } from '../types.ts';
import { REACH, clampReach, orient } from './solve.ts';

export const REST = new THREE.Vector3(0.2, -0.27, 0.06);
export const followPitch = (pitch: number) => pitch * (pitch < 0 ? 0.55 : 0.7);

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const sh = V(), t = V(), sc = V(), off = V(), w = V(), q = Q(), tilt = Q();

export function shoulderFor(f: Frame, side: number, rooted: number, out: THREE.Vector3) {
  const carried = f.view === 'drive' || f.view === 'ride';
  if (carried) f.toWorld.decompose(t, q, sc); else q.setFromAxisAngle(Y, f.yaw);
  tilt.setFromAxisAngle(X, carried ? 0 : followPitch(f.pitch));
  out.set(side ? REST.x : -REST.x, REST.y, REST.z).applyQuaternion(tilt).applyQuaternion(q).add(f.eye);
  return rooted > 0 ? out.lerp(f.shoulders[side], Math.min(1, rooted)) : out;
}

export function clampToReach(f: Frame, side: number, wrist: THREE.Vector3, rooted = 0, share?: number) {
  return clampReach(shoulderFor(f, side, rooted, sh), wrist, f.arms.upper + f.arms.fore, share);
}

export function clampGoal(f: Frame, side: number, g: ArmGoal, share?: number) {
  if (g.anchor === 'grip') off.copy(f.arms.hold(side, g.shape, g.radius).at).applyQuaternion(orient(g.fingers, g.palm, q));
  else off.set(0, 0, 0);
  clampToReach(f, side, w.subVectors(g.at, off), g.rooted, share);
  g.at.addVectors(w, off);
  return g;
}
