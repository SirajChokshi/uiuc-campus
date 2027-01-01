import type { Object3D } from 'three/webgpu';
import { NB, Rig } from '../rig.ts';

const W = NB * 8, DUR = 0.2;

interface Drawn { rig: Rig; from?: Rig; t?: number; src?: Object3D }
const drawn = new WeakMap<Object3D, Drawn>();

export function resume(to: Object3D, from: Object3D) {
  const a = drawn.get(to), b = drawn.get(from);
  if (!a || !b) return;
  (a.from ??= new Rig(b.rig.rest.flatMap((p) => p.toArray()))).copy(b.rig);
  a.t = -1; a.src = from;
}

export function resuming(o: Object3D) {
  const a = drawn.get(o), src = a?.t === -1 ? a.src : undefined;
  if (a && src) { a.src = undefined; a.t = undefined; }
  return src;
}

export function resumed(joints: ArrayLike<number>, o: Object3D, table: Float32Array, row: number, dt: number) {
  let d = drawn.get(o);
  if (!d) drawn.set(o, (d = { rig: new Rig(joints) }));
  const R = d.rig.read(table, row);
  if (d.t === undefined || !d.from) return;
  d.t = d.t < 0 ? 0 : d.t + Math.max(dt, 0) / DUR;
  if (d.t >= 1) { d.t = undefined; return; }
  R.blend(d.from, 1 - d.t * d.t * (3 - 2 * d.t)).fk().write(table, row * W);
}
