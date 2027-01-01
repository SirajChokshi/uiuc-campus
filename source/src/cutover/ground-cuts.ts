import type { XZ } from '../core/data.ts';
import type { GroundCut, GroundCuts } from '../modules/world/api.ts';
import { Grid, bbox, edgeDist, inRing } from '../modules/world/util.ts';

export type Piece = [ring: XZ[], y0: number, y1: number, ox: number, oz: number, ux: number, uz: number, len: number];
export interface CutData { list: (GroundCut & { key: string })[]; parts: { cut: number; piece: Piece; over?: Piece[] }[]; keep: XZ[][] }

interface Floor { ring: XZ[]; b: ReturnType<typeof bbox>; planes: number[]; p: Piece }
const floor = (p: Piece): Floor => {
  const ring = p[0], planes: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    planes.push(nx, nz, nx * a[0] + nz * a[1]);
  }
  return { ring, b: bbox(ring), planes, p };
};
function inside(f: Floor, x: number, z: number, pad = 1e-6) {
  const b = f.b, q = f.planes;
  if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) return false;
  for (let i = 0; i < q.length; i += 3) if (q[i] * x + q[i + 1] * z < q[i + 2] - pad) return false;
  return true;
}
function height({ p: [, y0, y1, ox, oz, ux, uz, len] }: Floor, x: number, z: number) {
  if (y0 === y1) return y0;
  const t = ((x - ox) * ux + (z - oz) * uz) / len;
  return y0 + (y1 - y0) * (t < 0 ? 0 : t > 1 ? 1 : t);
}

export class BakedCuts implements GroundCuts {
  readonly list: GroundCut[];
  readonly keys: string[];
  y = 0.5; n = 0;
  private grid = new Grid<{ f: Floor; n: number; over: Floor[] }>(16);
  private keep = new Grid<{ r: XZ[]; b: ReturnType<typeof bbox> }>(32);
  private box = [Infinity, Infinity, -Infinity, -Infinity];

  constructor(d: CutData) {
    this.list = d.list.map(({ key: _, ...c }) => c); this.keys = d.list.map((c) => c.key);
    for (const c of d.list) { const b = bbox(c.polygon), B = this.box; B[0] = Math.min(B[0], b.minX - 1); B[1] = Math.min(B[1], b.minZ - 1); B[2] = Math.max(B[2], b.maxX + 1); B[3] = Math.max(B[3], b.maxZ + 1); }
    for (const q of d.parts) { const f = floor(q.piece); this.grid.addB({ f, n: q.cut, over: (q.over ?? []).map(floor) }, f.b, 1.5); }
    for (const r of d.keep) { const b = bbox(r); this.keep.addB({ r, b }, b, 2); }
  }
  probe(x: number, z: number) {
    const B = this.box;
    if (x < B[0] || x > B[2] || z < B[1] || z > B[3]) return false;
    const l = this.grid.at(x, z);
    let hit = false;
    for (let i = 0; i < l.length; i++) {
      const q = l[i];
      if (!inside(q.f, x, z) || (q.over.length && q.over.some((o) => inside(o, x, z, 0)))) continue;
      const v = height(q.f, x, z);
      if (!hit || v < this.y - 0.05) { this.y = v; this.n = q.n; hit = true; }
    }
    return hit;
  }
  at(x: number, z: number) { return this.probe(x, z) ? { cut: this.list[this.n], y: this.y } : undefined; }
  clears(x: number, z: number, m = 0.5) {
    for (const { r, b } of this.keep.at(x, z)) if (x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m && (inRing(r, x, z) || (m > 0 && edgeDist([r], x, z) < m))) return true;
    if (m > 1.5) return this.grid.near(x, z, m).some(({ f }) => inside(f, x, z) || edgeDist([f.ring], x, z) < m);
    for (const { f } of this.grid.at(x, z)) {
      const b = f.b;
      if (x < b.minX - m || x > b.maxX + m || z < b.minZ - m || z > b.maxZ + m) continue;
      if (inside(f, x, z) || (m > 0 && edgeDist([f.ring], x, z) < m)) return true;
    }
    return false;
  }
}
