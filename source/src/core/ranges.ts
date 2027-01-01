import type * as THREE from 'three/webgpu';

export interface Part { start: number; end: number;   box: Float64Array }

export const partsOf = new WeakMap<THREE.BufferGeometry, readonly Part[]>();

export function touch(b: THREE.BufferAttribute | THREE.InterleavedBuffer, at: number, n: number) {
  if (b.updateRanges.length > 64) { b.clearUpdateRanges(); b.addUpdateRange(0, b.array.length); } else b.addUpdateRange(at, n);
  b.needsUpdate = true;
}

export class Ranges {
  readonly size: number;
  private holes: { at: number; n: number }[];
  used = 0;

  constructor(size: number) { this.size = size; this.holes = size > 0 ? [{ at: 0, n: size }] : []; }

  take(n: number) {
    const at = this.find(n);
    if (at < 0 || n === 0) return at;
    const i = this.holes.findIndex((h) => h.at === at), h = this.holes[i];
    if (h.n === n) this.holes.splice(i, 1); else { h.at += n; h.n -= n; }
    this.used += n;
    return at;
  }

  find(n: number) {
    if (n === 0) return 0;
    let at = -1, best = Infinity;
    for (const h of this.holes) {
      if (h.n < n) continue;
      const d = h.n;
      if (d < best) { best = d; at = h.at; }
    }
    return at;
  }

  clone() { const r = new Ranges(this.size); r.holes = this.holes.map((h) => ({ ...h })); r.used = this.used; return r; }

  give(at: number, n: number) {
    if (n <= 0) return;
    this.used -= n;
    const H = this.holes;
    let i = 0;
    while (i < H.length && H[i].at < at) i++;
    const a = H[i - 1], b = H[i], left = !!a && a.at + a.n === at, right = !!b && at + n === b.at;
    if (left && right) { a.n += n + b.n; H.splice(i, 1); } else if (left) a.n += n; else if (right) { b.at = at; b.n += n; } else H.splice(i, 0, { at, n });
  }
}
