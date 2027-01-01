import { Quaternion, Vector3 } from 'three/webgpu';
import { NB, PARENT, Rig } from '../../rig.ts';

const W = NB * 8, EASE = 0.3;
const q = new Quaternion(), v = new Vector3(), ID = new Quaternion();
let a: Rig | null = null, b: Rig | null = null, joints: ArrayLike<number> | null = null;

export function laneJoints(j: ArrayLike<number>) { if (joints !== j) { joints = j; a = new Rig(j); b = new Rig(j); } }

export class Offsets {
  off = Array.from({ length: NB }, () => new Quaternion());
  shift = Array.from({ length: NB }, () => new Vector3());
  copy() { const o = new Offsets(); for (let i = 0; i < NB; i++) { o.off[i].copy(this.off[i]); o.shift[i].copy(this.shift[i]); } return o; }
}

const local = (r: Rig, i: number, out: Vector3) => {
  const p = PARENT[i];
  if (p < 0) return out.copy(r.root);
  return out.subVectors(r.at[i], r.at[p]).applyQuaternion(q.copy(r.world[p]).invert());
};

function offsets(from: Float32Array, f: number, to: Float32Array, t: number, o: Offsets) {
  if (!a || !b) return false;
  a.read(from, f / W); b.read(to, t / W);
  for (let i = 0; i < NB; i++) {
    local(b, i, o.shift[i]).sub(local(a, i, v));
    o.off[i].multiplyQuaternions(b.local[i], q.copy(a.local[i]).invert());
  }
  return true;
}

const was = Array.from({ length: NB }, () => new Vector3());
export function lay(table: Float32Array, o: number, d: Offsets, k: number) {
  if (!a) return;
  a.read(table, o / W);
  for (let i = 0; i < NB; i++) local(a, i, was[i]);
  for (let i = 0; i < NB; i++) {
    const p = PARENT[i];
    v.copy(was[i]).addScaledVector(d.shift[i], k);
    a.local[i].premultiply(q.copy(ID).slerp(d.off[i], k));
    if (p < 0) { a.world[0].copy(a.local[0]); a.at[0].copy(a.rest[0]).add(v); }
    else { a.world[i].multiplyQuaternions(a.world[p], a.local[i]); a.at[i].copy(v).applyQuaternion(a.world[p]).add(a.at[p]); }
  }
  a.write(table, o);
}

export class LaneCarry {
  readonly now = new Offsets();
  private diff = new Offsets();
  private t = 1; private owed = false;
  private freed: readonly number[] = [];
  private rows = new Float32Array(NB * 16);
  private noted = false;
  seen = false;

  reset() { this.t = 1; this.owed = this.seen = this.noted = false; }
  swap() { if (this.seen) { this.read(); this.t = 0; this.owed = true; } }
  read() {
    if (this.noted) return this.now;
    this.noted = offsets(this.rows, 0, this.rows, NB * 8, this.now);
    for (const f of this.freed) { this.now.off[f].identity(); this.now.shift[f].set(0, 0, 0); }
    return this.now;
  }
  apply(table: Float32Array, src: number, out: number, freed: readonly number[], dt: number) {
    if (this.t < 1) {
      if (this.owed) {
        this.owed = false;
        for (let i = 0; i < NB; i++) { this.diff.off[i].copy(this.now.off[i]); this.diff.shift[i].copy(this.now.shift[i]); }
        offsets(table, src, table, out, this.now);
        for (let i = 0; i < NB; i++) { this.diff.off[i].multiply(q.copy(this.now.off[i]).invert()); this.diff.shift[i].sub(this.now.shift[i]); }
        for (const f of [...freed, ...this.freed]) { this.diff.off[f].identity(); this.diff.shift[f].set(0, 0, 0); }
      }
      this.t += Math.max(0, dt) / EASE;
      const u = Math.min(1, this.t), k = 1 - u * u * (3 - 2 * u);
      if (k > 0) {
        lay(table, out, this.diff, k);
        for (const f of freed) for (let c = 0; c < 8; c++) table[out + f * 8 + c] = table[out + PARENT[f] * 8 + c];
      }
    }
    for (let i = 0; i < NB * 8; i++) { this.rows[i] = table[src + i]; this.rows[NB * 8 + i] = table[out + i]; }
    this.seen = true; this.noted = false;
    this.freed = freed;
  }
}
