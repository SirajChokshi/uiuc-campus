import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { type Rig, foot, shin, sx, thigh, toe } from '../rig.ts';
import { clamp } from './curves.ts';

const e = new Euler(), q = new Quaternion(), q2 = new Quaternion();
const was = new Vector3(), dir = new Vector3(), side = new Vector3(), mid = new Vector3(), end = new Vector3(), t1 = new Vector3(), t2 = new Vector3();
export const UP = new Vector3(0, 1, 0);

export function bendMore(r: Rig, i: number, lean: number, turn = 0, tilt = 0) {
  r.local[i].multiply(q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ')));
}
export function turnMore(r: Rig, i: number, x: number, y = 0, z = 0) { r.local[i].multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))); }

export function soften(d: number, max: number, band = 0.035) {
  const a = max - band;
  return d <= a ? d : a + band * (1 - Math.exp(-(d - a) / band));
}

export function solveLeg(r: Rig, s: number, target: Vector3, pole: Vector3, k: number) {
  const a = thigh(s), b = shin(s), c = foot(s), o = r.at[a], l1 = r.len(a, b), l2 = r.len(b, c);
  was.subVectors(r.at[c], o).normalize();
  side.subVectors(r.at[b], o); side.addScaledVector(was, -side.dot(was));
  side.addScaledVector(pole, 0.02 + 0.5 * k);
  dir.subVectors(target, o);
  const d = clamp(dir.length(), 0.12, (l1 + l2) * 0.9995);
  dir.normalize();
  side.addScaledVector(dir, -side.dot(dir)).normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
  mid.copy(o).addScaledVector(dir, along).addScaledVector(side, h);
  end.copy(o).addScaledVector(dir, d);
  r.setWorld(a, q.setFromUnitVectors(t1.subVectors(r.at[b], o).normalize(), t2.subVectors(mid, o).normalize()).multiply(r.world[a]));
  r.fk1(b); r.fk1(c);
  r.setWorld(b, q.setFromUnitVectors(t1.subVectors(r.at[c], r.at[b]).normalize(), t2.subVectors(end, r.at[b]).normalize()).multiply(r.world[b]));
  r.fk1(c);
}

export function fromBall(r: Rig, s: number, o: Quaternion, out: Vector3) { return out.subVectors(r.rest[foot(s)], r.rest[toe(s)]).applyQuaternion(o); }

export function pitched(out: Quaternion, base: Quaternion, pitch: number, yaw = 0) {
  out.copy(base).multiply(q2.setFromAxisAngle(RIGHT, pitch));
  if (yaw) out.premultiply(q2.setFromAxisAngle(UP, yaw));
  return out;
}
const RIGHT = new Vector3(1, 0, 0);
export const flat = (out: Quaternion, s: number, pitch: number) => out.setFromEuler(e.set(pitch, -sx(s) * 0.06, 0, 'YXZ'));

export function swingTo(out: Vector3, a: Vector3, b: Vector3, k: number) {
  const la = a.length(), lb = b.length();
  t1.copy(a).divideScalar(la || 1); t2.copy(b).divideScalar(lb || 1);
  return out.lerpVectors(t1, t2, k).normalize().multiplyScalar(la + (lb - la) * k);
}
