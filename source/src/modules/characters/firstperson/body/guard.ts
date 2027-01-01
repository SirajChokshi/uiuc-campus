import * as THREE from 'three/webgpu';
import { CHEST, HIPS, NECK, SPINE, type Rig, shin, thigh } from '../../rig.ts';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion();
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

export function lowness(R: Rig) {
  const drop = R.rest[HIPS].y - R.at[HIPS].y;
  const ahead = ((R.at[thigh(0)].z - R.at[shin(0)].z) + (R.at[thigh(1)].z - R.at[shin(1)].z)) / 2;
  return smooth(0.12, 0.3, drop) * smooth(0.1, 0.25, ahead);
}

const SEATED = /^(sit|seat|lounge|recline|driv|ground_sit|home_(eat|study))/;

export function seated(R: Rig, anim: string, clip: string, way: number, seat: boolean) {
  if (clip === 'stand_up') return way < 0 ? 0 : 1 - smooth(0.05, 0.45, way);
  if (anim === 'car_enter' || anim === 'car_exit') return 0;
  if (clip === 'sit_down') return way < 0 ? 0 : smooth(0.6, 1, way);
  if (SEATED.test(anim)) return seat ? 1 : lowness(R);
  return seat ? lowness(R) : 0;
}

export function lensClear(R: Rig, eye: THREE.Vector3, clear: number, far = 0.9, tip = 0.5, rider = false) {
  const hips = R.at[HIPS], neck = R.at[NECK];
  a.subVectors(neck, hips);
  const len2 = a.lengthSq(), len = Math.sqrt(len2);
  if (len2 < 1e-4) return false;
  if (a.y < 0.5 * len || a.z > tip * len) return false;
  if (neck.distanceTo(eye) > far) return false;
  const t = clamp(b.subVectors(eye, hips).dot(a) / len2, 0, 1);
  if (c.copy(hips).addScaledVector(a, t).distanceTo(eye) < clear) return false;
  if (rider) return true;
  const top = R.rest[NECK].y;
  for (let i = 0; i < 2; i++) {
    const bone = i ? SPINE : CHEST;
    b.subVectors(eye, R.at[bone]).applyQuaternion(q.copy(R.world[bone]).invert()).add(R.rest[bone]);
    const x = Math.abs(b.x), y = b.y - top;
    if (y < -0.06 && x < 0.22 && b.z > -0.2 && b.z < 0.2) return false;
    if (i) continue;
    if (b.z > 0.1 && y < 0.1 && x < 0.6) return false;
    if (y < -0.2) return false;
  }
  return true;
}

export function inSeat(R: Rig, eye: THREE.Vector3, turn: number) {
  const n = R.at[NECK], x = eye.x - n.x, z = eye.z - n.z;
  return Math.abs(turn) < 2.1 && Math.abs(x) < 0.45 && z > -0.55 && z < 0.45;
}

export class Guard {
  private wait = 0;
  reset() { this.wait = 0; }
  pass(ok: boolean, dt: number) {
    if (!ok) { this.wait = 0.15; return false; }
    if (this.wait > 0) { this.wait -= dt; return false; }
    return true;
  }
}
