import type { Soup } from './shape.ts';

export interface StoredSeal { key: string; revision: string; walls?: string; floors?: string }

export function patchSoup(walls: ArrayLike<number>, floors: ArrayLike<number>): Soup {
  const nw = Math.floor(walls.length / 6), nf = Math.floor(floors.length / 7), pos = new Float32Array((nw + nf) * 12), idx = new Uint32Array((nw + nf) * 6);
  let v = 0;
  const quad = (p: number[]) => { pos.set(p, v * 12); const b = v * 4; idx.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], v * 6); v++; };
  for (let k = 0; k < nw * 6; k += 6) { const [ax, az, bx, bz] = [walls[k], walls[k + 1], walls[k + 2], walls[k + 3]], lo = walls[k + 4], hi = walls[k + 5]; quad([ax, lo, az, bx, lo, bz, ax, hi, az, bx, hi, bz]); }
  for (let k = 0; k < nf * 7; k += 7) { const x = floors[k], z = floors[k + 1], s = floors[k + 2]; quad([x, floors[k + 3], z, x + s, floors[k + 4], z, x, floors[k + 5], z + s, x + s, floors[k + 6], z + s]); }
  return { pos, idx };
}

export function join(a: Soup, b: Soup, off: readonly number[] = [0, 0, 0]): Soup {
  if (!b.idx.length) return a;
  const pos = new Float32Array(a.pos.length + b.pos.length), idx = new Uint32Array(a.idx.length + b.idx.length), o = a.pos.length / 3;
  pos.set(a.pos);
  for (let i = 0; i < b.pos.length; i++) pos[a.pos.length + i] = b.pos[i] + off[i % 3];
  idx.set(a.idx);
  for (let i = 0; i < b.idx.length; i++) idx[a.idx.length + i] = b.idx[i] + o;
  return { pos, idx };
}

const UNIT = 0.02;
export function encode(v: ArrayLike<number>) {
  const a = Int16Array.from(v, (x) => Math.round(x / UNIT)), u = new Uint8Array(a.buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
export function decode(s = '') {
  if (!s) return new Float32Array(0);
  const t = atob(s), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return Float32Array.from(new Int16Array(u.buffer), (x) => x * UNIT);
}

export function keyOf(s: Soup) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < s.idx.length; t++) {
    const k = s.idx[t] * 3;
    for (let a = 0; a < 3; a++) { const v = s.pos[k + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  }
  return [s.idx.length / 3, ...lo, ...hi].map((v) => Math.round(v)).join(',');
}
export function fits(st: StoredSeal | undefined, s: Soup, revision: unknown): st is StoredSeal {
  if (!st || typeof revision !== 'string' || !revision || st.revision !== revision) return false;
  const a = st.key.split(',').map(Number), b = keyOf(s).split(',').map(Number);
  return a[0] === b[0] && a.every((v, i) => Math.abs(v - b[i]) <= 1);
}
