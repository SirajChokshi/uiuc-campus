import { Quaternion, Vector3 } from 'three/webgpu';
import type { Locomotion } from '../../locoroot/locomotion.ts';
import type { Animator } from '../../motion.ts';
import { ease } from '../../motionfx/pose.ts';
import type { Rig } from '../../rig.ts';
import { sx } from '../../rig.ts';

const five = () => Array.from({ length: 5 }, () => new Quaternion());

export class ArmAsk {
  k = 0;
  readonly q = five();
  readonly under = five();
  via = 0;
  left = 1;
  swing = 0; lift = 0; bend = 0;
  clear() { this.k = this.via = this.swing = this.lift = this.bend = 0; this.left = 1; }
}

export function share(A: ArmAsk, i: number) {
  const lag = i < 2 ? 0 : i === 2 ? 0.1 : 0.2;
  return ease(lag, 0.8 + lag, A.k) * A.left;
}

const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), q = new Quaternion();
export function via(A: ArmAsk, s: number, i: number, out: Quaternion) {
  if (!A.via || A.k <= 0 || A.k >= 1) return out;
  const m = Math.sin(Math.PI * A.k) * A.via * A.left;
  if (i === 1) out.premultiply(q.setFromAxisAngle(X, 0.1 * m)).premultiply(q.setFromAxisAngle(Z, sx(s) * 0.12 * m));
  else if (i === 2) out.multiply(q.setFromAxisAngle(X, 0.2 * m));
  return out;
}

export class Link {
  own = 0;
  readonly arms = [new ArmAsk(), new ArmAsk()];
  feet: ((R: Rig, ankle: Vector3[], sole: Quaternion[], loco: Locomotion) => void) | null = null;
}

const links = new WeakMap<Animator, Link>();
export const linkOf = (a: Animator): Link | undefined => links.get(a);
export function link(a: Animator, l: Link) { links.set(a, l); }

export function drift(A: ArmAsk, s: number, i: number, out: Quaternion, way = 1) {
  if (i === 1 && way > 0) out.premultiply(q.setFromAxisAngle(X, A.swing)).premultiply(q.setFromAxisAngle(Z, sx(s) * A.lift));
  else if (i === 1) out.premultiply(q.setFromAxisAngle(Z, -sx(s) * A.lift)).premultiply(q.setFromAxisAngle(X, -A.swing));
  else if (i === 2) out.multiply(q.setFromAxisAngle(X, way * A.bend));
  return out;
}
export const drifting = (A: ArmAsk) => A.swing !== 0 || A.lift !== 0 || A.bend !== 0;
