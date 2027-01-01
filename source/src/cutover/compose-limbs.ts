import * as THREE from 'three/webgpu';
import { CHEST, HEAD, HIPS, NB, SPINE, foot, fore, hand, shin, thigh, toe, upper } from '../modules/characters/rig.ts';
import type { Any } from './api.ts';
import { LIMBS, LIMB } from './compose-limbs-wgsl.ts';



const ROW = 48;
const REACH = 0.3;

type End = [bone: number, dx?: number, dy?: number, dz?: number];
const PARTS: [number, End, End, number][] = [
  [HEAD, [HEAD, 0, 0.02, 0], [HEAD, 0, 0.12, -0.01], 0.11],
  [CHEST, [CHEST, -0.07, 0.2, 0], [CHEST, 0.07, 0.2, 0], 0.13],
  [SPINE, [SPINE, -0.06, 0.08, -0.02], [SPINE, 0.06, 0.08, -0.02], 0.13],
  [HIPS, [HIPS, -0.07, 0, 0], [HIPS, 0.07, 0, 0], 0.13],
];
for (const s of [0, 1]) PARTS.push(
  [upper(s), [upper(s)], [fore(s)], 0.055],
  [fore(s), [fore(s)], [hand(s), 0, -0.1, 0], 0.05],
  [thigh(s), [thigh(s), 0, -0.05, 0], [shin(s)], 0.085],
  [shin(s), [shin(s)], [foot(s)], 0.065],
  [foot(s), [foot(s), 0, -0.04, 0.03], [toe(s), 0, 0, -0.05], 0.055],
);

const q = new THREE.Quaternion(), t = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
const root = new THREE.Matrix4(), m = new THREE.Matrix4();
const mats = () => PARTS.map(() => new THREE.Matrix4());
const row = (U: Float32Array, o: number, M: THREE.Matrix4, r: number) => { const e = M.elements; U[o] = e[r]; U[o + 1] = e[4 + r]; U[o + 2] = e[8 + r]; U[o + 3] = e[12 + r]; };

export class Limbs {
  readonly count = Math.min(LIMBS, PARTS.length);
  readonly box = new THREE.Box3();
  private now = mats();
  private was = mats();
  private ends = new Float64Array(PARTS.length * 6);
  private who: Any = null;
  private seen = -9;
  private known = false;
  private r = new Float64Array(PARTS.length);

  follow(ch: Any, frame: number): boolean {
    this.known = false;
    const R = ch?.R, M = ch?.m, H: THREE.Object3D | undefined = ch?.holder;
    if (!R?.livePoses || !R.data || !M || !H?.visible || ch.shared || !ch.shown || !ch.object?.parent || !ch.object.visible) { this.seen = -9; return false; }
    const J: ArrayLike<number> = R.joints, d: Float32Array = R.data, o = M.slot * ROW, size = d[o + 7], D = R.detail;
    let P: Float32Array = R.livePoses, at = d[o + 4] * NB * 8;
    if (d[o + 6] < 0 && D?.table && D.slots?.length) {
      const rows = (D.rows - D.first) / D.slots.length, k = (D.first + ((-d[o + 6] - 1) % 16) * rows) * NB * 8;
      if (Number.isInteger(k) && k + NB * 8 <= D.table.length) { P = D.table; at = k; }
    }
    if (!J || J.length < NB * 3 || !(size > 0) || !(at >= 0) || at + NB * 8 > P.length) { this.seen = -9; return false; }
    const swap = this.was; this.was = this.now; this.now = swap;
    root.makeRotationY(d[o + 3]).scale(v.setScalar(size)).setPosition(d[o], d[o + 1], d[o + 2]).premultiply(H.matrixWorld);
    this.box.makeEmpty();
    for (let i = 0; i < this.count; i++) {
      const [b, A, B, r] = PARTS[i], k = at + b * 8;
      const W = this.now[i].compose(t.set(P[k + 4], P[k + 5], P[k + 6]), q.set(P[k], P[k + 1], P[k + 2], P[k + 3]), one).premultiply(root);
      for (let e = 0; e < 2; e++) {
        const [j, x = 0, y = 0, z = 0] = e ? B : A;
        v.set(J[j * 3] + x, J[j * 3 + 1] + y, J[j * 3 + 2] + z).applyMatrix4(W).toArray(this.ends, i * 6 + e * 3);
        this.box.expandByPoint(v);
      }
      this.r[i] = r * size;
    }
    const a = this.was[0].elements, c = this.now[0].elements;
    this.known = this.seen === frame - 1 && this.who === M && Math.hypot(a[12] - c[12], a[13] - c[13], a[14] - c[14]) < 4 && Number.isFinite(this.box.min.x);
    this.seen = frame; this.who = M;
    return this.known;
  }

  write(U: Float32Array, at: number, prev: THREE.Matrix4): number {
    if (!this.known) return 0;
    for (let i = 0; i < this.count; i++, at += LIMB * 4) {
      for (let k = 0; k < 3; k++) { U[at + k] = this.ends[i * 6 + k]; U[at + 4 + k] = this.ends[i * 6 + 3 + k]; }
      U[at + 3] = this.r[i]; U[at + 7] = REACH;
      m.copy(this.now[i]).invert().premultiply(this.was[i]).premultiply(prev);
      row(U, at + 8, m, 0); row(U, at + 12, m, 1); row(U, at + 16, m, 3);
    }
    return this.count;
  }
}
