import type { Bounds } from '../../../core/data.ts';
import type { Layout } from '../layout.ts';
import { fillPoly } from '../site.ts';

export class GroundsField {
  readonly wide: Uint8Array;
  readonly W: number; readonly H: number; readonly cell: number; readonly box: Bounds;

  constructor(layout: Pick<Layout, 'site' | 'trees'>, most = 640) {
    const b = (this.box = layout.site.bounds), sx = b.maxX - b.minX, sz = b.maxZ - b.minZ;
    this.cell = Math.max(4, Math.max(sx, sz) / most);
    this.W = Math.max(1, Math.ceil(sx / this.cell)); this.H = Math.max(1, Math.ceil(sz / this.cell));
    const { W, H, cell } = this, n = W * H;
    const care = new Uint8Array(n).fill(90), wood = new Uint8Array(n);
    const S = Math.max(W, H), sq = new Uint8Array(S * S).fill(90), sw = new Uint8Array(S * S);
    for (const a of [...layout.site.areaInfo].sort((p, q) => q.size - p.size)) {
      fillPoly(a.area.polygon, b.minX, b.minZ, S, cell, sq, Math.round(careOf(a.ground, a.area.name) * 255));
      if (a.ground === 'wood') fillPoly(a.area.polygon, b.minX, b.minZ, S, cell, sw, 255);
    }
    for (let j = 0; j < H; j++) { care.set(sq.subarray(j * S, j * S + W), j * W); wood.set(sw.subarray(j * S, j * S + W), j * W); }
    const can = new Float32Array(n);
    for (const t of layout.trees) {
      const R = Math.max(cell * 0.75, t.radius), cx = (t.x - b.minX) / cell - 0.5, cz = (t.z - b.minZ) / cell - 0.5;
      const e = (R * 1.3) / cell, area = Math.min(1, (t.radius / R) ** 2);
      for (let j = Math.max(0, Math.ceil(cz - e)); j <= Math.min(H - 1, cz + e); j++) for (let i = Math.max(0, Math.ceil(cx - e)); i <= Math.min(W - 1, cx + e); i++) {
        const q = ((i - cx) ** 2 + (j - cz) ** 2) / (e * e);
        if (q < 1) can[j * W + i] += (1 - q) * area;
      }
    }
    this.wide = new Uint8Array(n * 4);
    for (let o = 0; o < n; o++) this.wide.set([Math.min(255, can[o] * 230), care[o], wood[o], 255], o * 4);
  }
}

export function careOf(ground: string, name?: string) {
  if (ground === 'wood') return 0;
  if (ground === 'turf') return 1;
  if (ground === 'blocked') return 0.5;
  if (name && /\bquad(rangle)?\b|playing field|athletic/i.test(name)) return 1;
  if (ground === 'park' || ground === 'lawn' || ground === 'garden') return 0.6;
  return 0.35;
}
