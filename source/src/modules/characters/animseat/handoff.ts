import { Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../motion.ts';
import { NB, Rig } from '../rig.ts';

const carried = new WeakMap<object, object>();

export function carryAboard(ch: object, vehicle: object | null) {
  if (vehicle) carried.set(ch, vehicle); else carried.delete(ch);
}
export const carriedAboard = (ch: object, vehicle: object) => carried.get(ch) === vehicle;

export function keepPace(a: Animator, o: Animator) {
  const name = a.cur.clip.name;
  if (name !== o.cur.clip.name || !name.startsWith('ride')) return false;
  if (a.time !== o.time) { a.time = o.time; a.update(0); }
  return true;
}

const q = new Quaternion();

export class Handoff {
  private from: Rig;
  private root = new Vector3();
  private t = -1;
  private dur = 0.25;

  constructor(joints: ArrayLike<number>) { this.from = new Rig(joints); }

  begin(pose: Rig, dur: number) { this.from.copy(pose); this.t = -1; this.dur = dur; return this; }

  apply(R: Rig, dt: number) {
    const F = this.from;
    if (this.t < 0) {
      this.t = 0;
      for (let i = 0; i < NB; i++) F.local[i].premultiply(q.copy(R.local[i]).invert());
      this.root.subVectors(F.root, R.root);
    } else this.t += Math.max(dt, 0) / this.dur;
    if (this.t >= 1) return false;
    const k = 1 - this.t * this.t * (3 - 2 * this.t);
    for (let i = 0; i < NB; i++) R.local[i].multiply(q.identity().slerp(F.local[i], k));
    R.root.addScaledVector(this.root, k);
    R.fk();
    return true;
  }
}
