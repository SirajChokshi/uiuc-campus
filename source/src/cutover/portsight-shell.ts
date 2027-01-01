import type { Patch, Shell } from '../core/enclosure.ts';
import type { Beside } from '../core/occlusion.ts';

interface HomeWalls { view?: { patches?: { t: Float32Array; box: Float64Array; two: boolean; n: number }[]; tris?: number } }
const STRIDE = 14;
const LEAST = 0.02;

const made = new WeakMap<object, Patch>();

function plain(p: NonNullable<NonNullable<HomeWalls['view']>['patches']>[number]): Patch {
  let q = made.get(p);
  if (q) return q;
  let n = 0;
  while (n < p.n && p.t[n * STRIDE + 13] >= LEAST) n++;
  const t = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) t[i * 9 + k] = p.t[i * STRIDE + k];
  made.set(p, (q = { t, box: p.box, two: p.two }));
  return q;
}

export class HomeShell {
  private of: Beside | null = null;
  private rev = -1;
  private shell: Shell | null = null;

  get(B: Beside): Shell | null {
    if (B === this.of && B.revision === this.rev) return this.shell;
    this.of = B; this.rev = B.revision; this.shell = null;
    const list = (B as unknown as HomeWalls).view?.patches;
    if (!Array.isArray(list) || list.some((p) => !(p.t instanceof Float32Array) || p.t.length !== p.n * STRIDE)) return null;
    const patches = list.map(plain).filter((p) => p.t.length), box = Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
    let tris = 0;
    for (const p of patches) {
      tris += p.t.length / 9;
      for (let d = 0; d < 3; d++) { box[d] = Math.min(box[d], p.box[d]); box[d + 3] = Math.max(box[d + 3], p.box[d + 3]); }
    }
    return (this.shell = tris ? { patches, box, tris } : null);
  }

  drop() { this.of = null; this.shell = null; }
}
