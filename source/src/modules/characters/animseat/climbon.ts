import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { HIPS, NB, Rig } from '../rig.ts';

const W = NB * 8;
const DUR = 0.45, PATIENCE = 1000, FURTHEST = 2.5;
const PINNED = 0.1;

interface Drawn { row: Float32Array; at: Matrix4; size: number }
interface Climb { from: Drawn; t: number; until: number; local: Matrix4 | null; a?: Rig; b?: Rig }

const followed = new WeakMap<Object3D, Drawn>();
const due = new Map<Object3D, Climb>();
const climbing = new WeakMap<Object3D, Climb>();
let busy = 0;
const now = new Matrix4(), m = new Matrix4(), p = new Vector3(), s = new Vector3(), q = new Quaternion();

export function followAfoot(o: Object3D | undefined) {
  if (o && !followed.has(o)) { followed.set(o, { row: new Float32Array(W), at: new Matrix4(), size: 0 }); busy++; }
}
export function unfollow(o: Object3D | undefined) { if (o && followed.delete(o)) busy--; }

export function climbOn(vehicle: Object3D, from: Object3D | undefined) {
  const d = from && followed.get(from);
  if (!d?.size) return;
  const t = performance.now();
  for (const [v, c] of due) if (t > c.until) { due.delete(v); busy--; }
  if (!due.has(vehicle)) busy++;
  due.set(vehicle, { from: d, t: 0, until: t + PATIENCE, local: null });
}

export function carryOn(joints: ArrayLike<number>, o: Object3D, table: Float32Array, row: number, size: number, lift: number, turn: number, dt: number) {
  if (!busy) return;
  const d = followed.get(o), c = d ? undefined : climbing.get(o) ?? take(o);
  if (!d && !c) return;
  now.makeRotationY(turn).scale(s.setScalar(size)).setPosition(0, lift, 0).premultiply(o.matrixWorld);
  if (d) { d.row.set(table.subarray(row * W, row * W + W)); d.at.copy(now); d.size = size; return; }
  const C = c!, F = C.from;
  const a = (C.a ??= new Rig(joints)).read(F.row, 0), b = (C.b ??= new Rig(joints)).read(table, row);
  if (C.t < PINNED || !C.local) {
    m.copy(now).invert().multiply(F.at);
    p.copy(a.at[HIPS]).applyMatrix4(m);
    if (!C.local && p.distanceTo(b.at[HIPS]) * size > FURTHEST) C.t = DUR;
    (C.local ??= new Matrix4()).copy(m);
  }
  if (C.t >= DUR) { climbing.delete(o); busy--; return; }
  C.local.decompose(s, q, p);
  a.root.copy(a.at[HIPS]).applyMatrix4(C.local).sub(a.rest[HIPS]);
  a.local[HIPS].premultiply(q);
  const u = C.t / DUR;
  a.blend(b, u * u * (3 - 2 * u)).fk().write(table, row * W);
  C.t += Math.min(Math.max(dt, 0), 0.1);
}

function take(o: Object3D) {
  const c = due.size && o.parent ? due.get(o.parent) : undefined;
  if (!c) return undefined;
  due.delete(o.parent!);
  if (performance.now() > c.until) { busy--; return undefined; }
  climbing.set(o, c);
  return c;
}
