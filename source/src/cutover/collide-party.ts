import { Quaternion, Vector3 } from 'three/webgpu';
import type { RAPIER } from '../core/physics.ts';
import type { Solid } from './collide-format.ts';

export interface PartyCut {
  own: ReadonlySet<string>;
  box: readonly number[];
  cut(P: ArrayLike<number>, a: number, b: number, c: number): readonly (readonly (readonly number[])[])[] | null;
}

export function isNeighbour(s: Solid, layer: string, own: ReadonlySet<string>) {
  if (s.sensor || s.home !== undefined) return false;
  if (s.id !== undefined && own.has(s.id)) return false;
  if (s.hides?.length) return !s.hides.some((h) => own.has(h));
  return layer === 'buildings' || layer === 'landmarks' || layer === 'heroes';
}

const BOX = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
const SIDES = 12;

function surface(s: Solid): { pos: Float32Array; idx: Uint32Array; t: number[]; q: number[] } {
  const I = [0, 0, 0, 1];
  if (s.box) {
    const [x, y, z, a, b, c, ...q] = s.box, pos: number[] = [];
    for (const k of [-1, 1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(i * a, k * b, j * c);
    return { pos: Float32Array.from(pos), idx: Uint32Array.from(BOX), t: [x, y, z], q };
  }
  if (s.cyl) {
    const [x, y, z, r, h] = s.cyl, pos: number[] = [], idx: number[] = [];
    for (const k of [-1, 1]) for (let i = 0; i < SIDES; i++) pos.push(r * Math.cos((i / SIDES) * 2 * Math.PI), k * h, r * Math.sin((i / SIDES) * 2 * Math.PI));
    for (let i = 0; i < SIDES; i++) {
      const j = (i + 1) % SIDES;
      idx.push(i, j, j + SIDES, i, j + SIDES, i + SIDES);
      if (i && j) idx.push(0, j, i, SIDES, SIDES + i, SIDES + j);
    }
    return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), t: [x, y, z], q: I };
  }
  const p = s.pose;
  return { pos: s.pos!, idx: s.idx!, t: p ? p.slice(0, 3) : [0, 0, 0], q: p ? p.slice(3, 7) : I };
}

export function cutSolid(s: Solid, C: PartyCut) {
  const { pos, idx, t, q } = surface(s), turned = q[0] !== 0 || q[1] !== 0 || q[2] !== 0, moved = turned || t[0] !== 0 || t[1] !== 0 || t[2] !== 0;
  const Q = new Quaternion(q[0], q[1], q[2], q[3]), v = new Vector3();
  let W = pos;
  if (moved) {
    W = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      v.set(pos[i], pos[i + 1], pos[i + 2]).applyQuaternion(Q);
      W[i] = v.x + t[0]; W[i + 1] = v.y + t[1]; W[i + 2] = v.z + t[2];
    }
  }
  const B = C.box, keep: number[] = [], more: number[] = [], n = pos.length / 3;
  let took = false;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const off = (W[a * 3] < B[0] && W[b * 3] < B[0] && W[c * 3] < B[0]) || (W[a * 3] > B[3] && W[b * 3] > B[3] && W[c * 3] > B[3])
      || (W[a * 3 + 2] < B[2] && W[b * 3 + 2] < B[2] && W[c * 3 + 2] < B[2]) || (W[a * 3 + 2] > B[5] && W[b * 3 + 2] > B[5] && W[c * 3 + 2] > B[5])
      || (W[a * 3 + 1] < B[1] && W[b * 3 + 1] < B[1] && W[c * 3 + 1] < B[1]) || (W[a * 3 + 1] > B[4] && W[b * 3 + 1] > B[4] && W[c * 3 + 1] > B[4]);
    const left = off ? null : C.cut(W, a, b, c);
    if (!left) { keep.push(a, b, c); continue; }
    took = true;
    for (const F of left) {
      const o = n + more.length / 3;
      for (const f of F) for (let k = 0; k < 3; k++) more.push(pos[a * 3 + k] * (1 - f[3] - f[4]) + pos[b * 3 + k] * f[3] + pos[c * 3 + k] * f[4]);
      for (let k = 1; k + 1 < F.length; k++) keep.push(o, o + k, o + k + 1);
    }
  }
  if (!took) return null;
  const all = new Float32Array(pos.length + more.length);
  all.set(pos); all.set(more, pos.length);
  return { pos: all, idx: Uint32Array.from(keep) };
}

interface Held { was: RAPIER.Shape; now: RAPIER.Shape | null; empty: boolean }

export class PartyCuts {
  now: PartyCut | null = null;
  private held = new Map<RAPIER.Collider, Held>();

  get size() { return this.held.size; }

  emptied(c: RAPIER.Collider) { return !!this.held.get(c)?.empty; }

  take(c: RAPIER.Collider, s: Solid, layer: string, R: typeof RAPIER) {
    if (!this.now || this.held.has(c) || !isNeighbour(s, layer, this.now.own)) return false;
    const left = cutSolid(s, this.now);
    if (!left) return false;
    const was = c.shape;
    if (!left.idx.length) { this.held.set(c, { was, now: null, empty: true }); return true; }
    c.setShape(new R.TriMesh(left.pos, left.idx));
    this.held.set(c, { was, now: c.shape, empty: false });
    return true;
  }

  forget(c: RAPIER.Collider) { this.held.delete(c); }

  give() {
    for (const [c, h] of this.held) if (h.now && c.isValid() && c.shape === h.now) c.setShape(h.was);
    this.held.clear();
  }
}
