import { Matrix4, type Object3D } from 'three/webgpu';
import { NB } from '../rig.ts';

export interface Drawn { row: Float32Array | null; size: number; lift: number; turn: number;   aboard: Matrix4 | null }

const kept = new Map<Object3D, Drawn>();
const W = NB * 8;
let want: Object3D | null = null;

export const within = (o: Object3D | null, top: Object3D) => { for (; o; o = o.parent) if (o === top) return true; return false; };
export function watchRider(carrier: Object3D | null) {
  if (carrier === want) return;
  want = carrier;
  for (const d of kept.values()) d.aboard = null;
}

export function keepDrawn(o: Object3D, table: Float32Array | null, row = 0, size = 1, lift = 0, turn = 0, world = o.matrixWorld) {
  let d = kept.get(o);
  const riding = !!want && within(o.parent, want);
  if (!table && !riding) { if (d) kept.delete(o); return; }
  if (!d) {
    if (kept.size >= 8) kept.delete(kept.keys().next().value!);
    kept.set(o, (d = { row: null, size, lift, turn, aboard: null }));
  }
  if (table) (d.row ??= new Float32Array(W)).set(table.subarray(row * W, row * W + W)); else d.row = null;
  d.size = size; d.lift = lift; d.turn = turn;
  if (riding) (d.aboard ??= new Matrix4()).copy(want!.matrixWorld).invert().multiply(world);
}
export const drawnOf = (o: Object3D) => kept.get(o);
export function riderOf(carrier: Object3D, own: Object3D) {
  if (carrier !== want) return null;
  for (const [o, d] of kept) if (d.aboard && o !== own) return o;
  return kept.get(own)?.aboard ? own : null;
}
