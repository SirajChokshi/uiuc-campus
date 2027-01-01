import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { type Rig, foot, hand, thigh, upper } from '../rig.ts';

const dir = new Vector3(), side = new Vector3(), mid = new Vector3(), end = new Vector3(), u = new Vector3(), l = new Vector3();
const u0 = new Vector3(), l0 = new Vector3(), d0 = new Vector3(), s0 = new Vector3(), h0 = new Vector3(), h1 = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3();
const m0 = new Matrix4(), m1 = new Matrix4(), q = new Quaternion();
const FWD = new Vector3(0, 0, -1), BACK = new Vector3(0, 0, 1);

export function bendOf(R: Rig, i: number, out: Vector3) {
  d0.subVectors(R.at[i + 2], R.at[i]).normalize();
  out.subVectors(R.at[i + 1], R.at[i]);
  out.addScaledVector(d0, -out.dot(d0));
  a.copy(i >= thigh(0) ? FWD : BACK).applyQuaternion(R.world[i]);
  out.addScaledVector(a, 0.03);
  return out.addScaledVector(d0, -out.dot(d0)).normalize();
}

function frame(m: Matrix4, d: Vector3, h: Vector3) {
  b.copy(h).addScaledVector(d, -h.dot(d)).normalize();
  return m.makeBasis(c.crossVectors(d, b), d, b);
}

function swing(R: Rig, i: number, from: Vector3, to: Vector3) {
  frame(m0, from, h0).transpose();
  q.setFromRotationMatrix(frame(m1, to, h1).multiply(m0)).multiply(R.world[i]);
  R.setWorld(i, q);
}

export function reachTo(R: Rig, i: number, target: Vector3, pole: Vector3, turn: Quaternion) {
  const o = R.at[i], l1 = R.len(i, i + 1), l2 = R.len(i + 1, i + 2);
  bendOf(R, i, s0);
  h0.crossVectors(d0, s0).normalize();
  u0.subVectors(R.at[i + 1], o).normalize(); l0.subVectors(R.at[i + 2], R.at[i + 1]).normalize();
  dir.subVectors(target, o);
  const d = Math.min(Math.max(dir.length(), 0.12), (l1 + l2) * 0.9995);
  dir.normalize();
  side.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-6) side.copy(s0).addScaledVector(dir, -s0.dot(dir));
  side.normalize();
  h1.crossVectors(dir, side);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
  mid.copy(o).addScaledVector(dir, along).addScaledVector(side, h);
  end.copy(o).addScaledVector(dir, d);
  u.subVectors(mid, o).normalize(); l.subVectors(end, mid).normalize();
  swing(R, i, u0, u); R.fk1(i + 1);
  swing(R, i + 1, l0, l);
  R.turnTo(i + 2, turn);
}

export const LIMBS = [upper(0), upper(1), thigh(0), thigh(1)];
export const ENDS = [hand(0), hand(1), foot(0), foot(1)];
