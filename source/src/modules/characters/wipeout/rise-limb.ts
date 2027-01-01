import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, NB, type Rig, foot, hand, shin, thigh, upper } from '../rig.ts';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bump = (t: number) => { const s = Math.sin(Math.PI * clamp(t)); return s * s; };
export const UP = new Vector3(0, 1, 0);

export const LIMBS = [upper(0), upper(1), thigh(0), thigh(1)];
export const isLeg = (l: number) => l >= 2;

export const GIRTH = [0.1, 0.1, 0.1, 0.07, 0.09, 0.05, 0.08, 0.07, 0.045, 0.04, 0.02, 0.08, 0.07, 0.045, 0.04, 0.02, 0.09, 0.06, 0.065, 0.025, 0.09, 0.06, 0.065, 0.025];

const d0 = new Vector3(), d1 = new Vector3(), side = new Vector3(), mid = new Vector3(), end = new Vector3(), u = new Vector3(), w = new Vector3(), ax = new Vector3();
const q = new Quaternion(), keep = new Quaternion();

export function bendOf(r: Rig, a: number, out: Vector3) {
  const o = r.at[a];
  d0.subVectors(r.at[a + 2], o).normalize();
  out.subVectors(r.at[a + 1], o); out.addScaledVector(d0, -out.dot(d0));
  out.addScaledVector(u.set(0, 0, a >= 16 ? -1 : 1).applyQuaternion(r.world[a]), 0.015);
  out.addScaledVector(d0, -out.dot(d0));
  if (out.lengthSq() < 1e-10) out.set(0.3, 0.9, 0.2).addScaledVector(d0, -(0.3 * d0.x + 0.9 * d0.y + 0.2 * d0.z));
  return out.normalize();
}

export function place(r: Rig, a: number, target: Vector3, pole: Vector3) {
  const b = a + 1, c = a + 2, o = r.at[a], l1 = r.len(a, b), l2 = r.len(b, c);
  keep.copy(r.world[c]);
  d1.subVectors(target, o);
  const len = d1.length();
  if (len < 1e-5) return;
  d1.divideScalar(len);
  const d = clamp(len, Math.max(0.12, Math.abs(l1 - l2) + 0.05), (l1 + l2) * 0.999);
  d0.subVectors(r.at[c], o).normalize();
  bendOf(r, a, w);
  q.setFromUnitVectors(d0, d1);
  w.applyQuaternion(q);
  side.copy(pole).addScaledVector(d1, -pole.dot(d1));
  if (side.lengthSq() > 1e-8) {
    side.normalize();
    const ang = Math.atan2(ax.crossVectors(w, side).dot(d1), w.dot(side));
    q.premultiply(spin.setFromAxisAngle(d1, ang));
  } else side.copy(w);
  r.setWorld(a, q.multiply(r.world[a]));
  r.fk1(b); r.fk1(c);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  mid.copy(d1).multiplyScalar(along).addScaledVector(side, h);
  end.copy(o).addScaledVector(d1, d);
  r.setWorld(a, q.setFromUnitVectors(u.subVectors(r.at[b], o).normalize(), mid.normalize()).multiply(r.world[a]));
  r.fk1(b); r.fk1(c);
  r.setWorld(b, q.setFromUnitVectors(u.subVectors(r.at[c], r.at[b]).normalize(), end.sub(r.at[b]).normalize()).multiply(r.world[b]));
  r.fk1(c);
  r.setWorld(c, keep);
  r.fk1(c + 1);
}
const spin = new Quaternion();

export function carryBody(r: Rig, turn: Quaternion, x: number, y: number, z: number) {
  u.copy(r.rest[HIPS]).add(r.root).applyQuaternion(turn);
  r.root.set(u.x + x, u.y + y, u.z + z).sub(r.rest[HIPS]);
  r.local[HIPS].premultiply(turn);
  return r.fk();
}

export function headingOf(r: Rig) {
  u.set(0, 0, -1).applyQuaternion(r.world[HIPS]);
  w.set(0, 1, 0).applyQuaternion(r.world[HIPS]);
  const k = u.y < 0 ? 1 : -1;
  const x = u.x + w.x * k * Math.abs(u.y), z = u.z + w.z * k * Math.abs(u.y);
  return Math.atan2(-x, -z);
}

export type Lying = 'back' | 'front' | 'left' | 'right';
const tq = new Quaternion();
export function lyingOf(r: Rig): Lying {
  tq.slerpQuaternions(r.world[HIPS], r.world[CHEST], 0.5);
  return lyingBy(u.set(0, 0, -1).applyQuaternion(tq).y, w.set(1, 0, 0).applyQuaternion(tq).y);
}
export const lyingBy = (front: number, right: number): Lying => (Math.abs(right) > Math.abs(front) && Math.abs(right) > 0.55 ? (right > 0 ? 'left' : 'right') : front >= 0 ? 'back' : 'front');

export const MATCH = [thigh(0), thigh(1), upper(0), upper(1), HEAD, 8, 13, hand(0), hand(1), shin(0), shin(1), foot(0), foot(1)];
export const WEIGHT = [3, 3, 3, 3, 2, 0.4, 0.4, 0.3, 0.3, 1.2, 1.2, 1, 1];

export function pointsOf(r: Rig, out = new Float64Array(MATCH.length * 3)) {
  MATCH.forEach((j, i) => r.at[j].toArray(out, i * 3));
  return out;
}
export function trunkOf(P: ArrayLike<number>, out: Vector3) {
  out.set(0, 0, 0);
  for (let i = 0; i < 12; i += 3) { out.x += P[i] / 4; out.y += P[i + 1] / 4; out.z += P[i + 2] / 4; }
  return out;
}

const swap = (i: number) => (i < 6 ? i : i < 11 ? i + 5 : i < 16 ? i - 5 : i < 20 ? i + 4 : i - 4);
const spareQ = Array.from({ length: NB }, () => new Quaternion());
export function reflect(r: Rig) {
  for (let i = 0; i < NB; i++) { const s = r.local[i]; spareQ[swap(i)].set(s.x, -s.y, -s.z, s.w); }
  for (let i = 0; i < NB; i++) r.local[i].copy(spareQ[i]);
  r.root.x = -r.root.x - 2 * r.rest[HIPS].x;
  return r.fk();
}
