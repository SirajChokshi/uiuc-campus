import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { HIPS, NB, Rig } from '../rig.ts';

const DUR = 0.3;

interface Posed { rig: Rig; yaw: number }
const posed = new WeakMap<Object3D, Posed>();
const m = new Matrix4(), p = new Vector3(), s = new Vector3(), q = new Quaternion(), none = new Quaternion();

class Thrown {
  from: Rig;
  was = new Matrix4();
  shift = new Vector3();
  turn = new Quaternion();
  begun = false;
  t = 0;
  constructor({ rig, yaw }: Posed, from: Object3D) {
    this.from = new Rig(rig.rest.flatMap((r) => r.toArray())).copy(rig);
    this.was.makeRotationY(yaw).premultiply(from.matrixWorld);
  }
  apply(R: Rig, o: Object3D) {
    const F = this.from;
    if (!this.begun) {
      this.begun = true;
      m.copy(o.matrixWorld).invert().multiply(this.was).decompose(p, q, s);
      this.shift.copy(F.rest[HIPS]).add(F.root).applyMatrix4(m).sub(R.at[HIPS]);
      this.turn.copy(q).multiply(F.local[HIPS]).multiply(q.copy(R.local[HIPS]).invert());
    }
    const k = (1 - this.t) ** 1.5;
    for (let i = 1; i < NB; i++) R.local[i].slerp(F.local[i], k);
    R.local[HIPS].premultiply(q.slerpQuaternions(none, this.turn, k));
    R.root.addScaledVector(this.shift, k);
    R.fk();
  }
}
const thrown = new WeakMap<Object3D, Thrown>();

export function throwFrom(to: Object3D | undefined, from: Object3D | undefined) {
  const was = from?.visible ? posed.get(from) : undefined;
  if (to && was) thrown.set(to, new Thrown(was, from!));
}

let shaper: ((o: Object3D, live: Posed, dt: number) => void) | null = null;
export const shapeThrown = (f: typeof shaper) => { shaper = f; };

export function carryThrow(o: Object3D, live: Posed, dt: number) {
  if (posed.get(o) !== live) posed.set(o, live);
  shaper?.(o, live, dt);
  const T = thrown.get(o);
  if (!T) return;
  if (T.begun) T.t += Math.max(dt, 0) / DUR;
  if (T.t >= 1) thrown.delete(o); else T.apply(live.rig, o);
}

export const lastPose = (o: Object3D | undefined): Posed | undefined => (o ? posed.get(o) : undefined);
