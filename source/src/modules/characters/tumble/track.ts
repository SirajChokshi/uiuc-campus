import { Quaternion, Vector3 } from 'three/webgpu';
import type { TumbleWay } from './names.ts';
import { HEAD, NB, Rig } from '../rig.ts';

export type Pose = (r: Rig, t: number) => void;
export const WAYS: Record<TumbleWay, [number, number]> = { forward: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };
export const ways = Object.keys(WAYS) as TumbleWay[];

export const spare = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
export function sample(r: Rig, pose: Pose, t: number) { pose(r.reset(), t); return r.fk(); }

const W = NB * 4 + 3, O = NB * 4;
export class Frames {
  readonly n: number;
  readonly d: Float32Array;
  constructor(n: number) { this.n = n; this.d = new Float32Array((n + 1) * W); }
  set(f: number, r: Rig) { for (let i = 0; i < NB; i++) r.local[i].toArray(this.d, f * W + i * 4); r.root.toArray(this.d, f * W + O); }
  lift(f: number, dy: number) { this.d[f * W + O + 1] += dy; }
  get(r: Rig, t: number) {
    const x = Math.min(this.n, Math.max(0, t * this.n)), i = Math.min(this.n - 1, Math.floor(x)), u = x - i, a = i * W, b = a + W, d = this.d;
    for (let k = 0; k < NB; k++) r.local[k].slerpQuaternions(qa.fromArray(d, a + k * 4), qb.fromArray(d, b + k * 4), u);
    r.root.set(d[a + O] + (d[b + O] - d[a + O]) * u, d[a + O + 1] + (d[b + O + 1] - d[a + O + 1]) * u, d[a + O + 2] + (d[b + O + 2] - d[a + O + 2]) * u);
  }
  soften(from: number, to: number) {
    const s = this.d.slice();
    for (let f = Math.max(1, from); f <= Math.min(this.n - 1, to); f++) for (let k = 1; k < NB; k++) {
      const o = f * W + k * 4;
      qa.fromArray(s, o - W).slerp(qb.fromArray(s, o + W), 0.5);
      qb.fromArray(s, o).slerp(qa, 0.5).toArray(this.d, o);
    }
  }
  get pose(): Pose { return (r, t) => this.get(r, t); }
}
const qa = new Quaternion(), qb = new Quaternion();

const GIRTH = [0.11, 0.11, 0.12, 0.08, 0.1, 0.07, 0.1, 0.07, 0.05, 0.04, 0.03, 0.1, 0.07, 0.05, 0.04, 0.03, 0.1, 0.07, 0.05, 0.025, 0.1, 0.07, 0.05, 0.025];
const skull = new Vector3();
export const girth = (i: number) => GIRTH[i];

export function clearance(r: Rig, trunk = false) {
  let lo = r.carry(HEAD, 0, r.rest[HEAD].y + 0.08, 0, skull).y - 0.11;
  for (let i = 0; i < NB; i++) if (!trunk || GIRTH[i] > 0.07 || i === 7 || i === 12) lo = Math.min(lo, r.at[i].y - GIRTH[i]);
  return lo;
}

const d0 = new Vector3(), d1 = new Vector3(), pole = new Vector3(), jt = new Vector3(), end = new Vector3(), rq = new Quaternion();
export function reach(r: Rig, a: number, target: Vector3, hint: Vector3) {
  const b = a + 1, c = a + 2, o = r.at[a], l1 = r.len(a, b), l2 = r.len(b, c);
  d1.subVectors(target, o);
  const d = Math.min((l1 + l2) * 0.995, Math.max(0.15, d1.length()));
  d1.normalize();
  pole.copy(hint).addScaledVector(d1, -hint.dot(d1));
  if (pole.lengthSq() < 1e-8) pole.set(0.1, 1, 0.05).addScaledVector(d1, -d1.y);
  pole.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  jt.copy(d1).multiplyScalar(along).addScaledVector(pole, h).normalize();
  end.copy(o).addScaledVector(d1, d);
  r.setWorld(a, rq.setFromUnitVectors(d0.subVectors(r.at[b], o).normalize(), jt).multiply(r.world[a]));
  r.fk(b);
  r.setWorld(b, rq.setFromUnitVectors(d0.subVectors(r.at[c], r.at[b]).normalize(), end.sub(r.at[b]).normalize()).multiply(r.world[b]));
  r.fk(c);
}
export function bendOf(r: Rig, a: number, out: Vector3, fallback: number) {
  d0.subVectors(r.at[a + 2], r.at[a]).normalize();
  out.subVectors(r.at[a + 1], r.at[a]); out.addScaledVector(d0, -out.dot(d0));
  return out.addScaledVector(jt.set(0, 0, fallback).applyQuaternion(r.world[a]), 0.02).normalize();
}
