import type { Polygon, XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, inRect, polyArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';
import { breadth, join, seams, split } from './stairway-shape.ts';

export { breadth, join, split };
export type Seam = ReturnType<typeof seams>[number];

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
export const total = (l: Polygon[]) => l.reduce((s, p) => s + polyArea(p), 0);
export const short = (r: Rect) => Math.min(rw(r), rd(r));
export const seam = (a: Polygon, b: Polygon, tol = 0.2): Seam | undefined => seams(a, b, tol)[0];

export function onSeam(s: Seam, want: XZ, m = 0.8): XZ {
  const k = Math.min(m, s.len / 2), ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[1] - s.a[1]) / s.len;
  const t = Math.min(s.len - k, Math.max(k, (want[0] - s.a[0]) * ux + (want[1] - s.a[1]) * uz));
  return [s.a[0] + ux * t, s.a[1] + uz * t];
}
export function outOf(s: Seam, from: Polygon): XZ {
  const n: XZ = [-(s.b[1] - s.a[1]) / s.len, (s.b[0] - s.a[0]) / s.len];
  return inPoly(from, s.mid[0] + n[0] * 0.25, s.mid[1] + n[1] * 0.25) ? [-n[0], -n[1]] : n;
}

export class Bay {
  o: XZ; n: XZ;
  constructor(o: XZ, n: XZ) { this.o = o; this.n = n; }
  pt(s: number, t: number): XZ { return [this.o[0] + this.n[1] * s + this.n[0] * t, this.o[1] - this.n[0] * s + this.n[1] * t]; }
  st([x, z]: XZ): XZ { const dx = x - this.o[0], dz = z - this.o[1]; return [dx * this.n[1] - dz * this.n[0], dx * this.n[0] + dz * this.n[1]]; }
  rect(s0: number, s1: number, t0: number, t1: number): Rect { return rectOf([this.pt(s0, t0), this.pt(s1, t1)]); }
  box(r: Rect): [number, number, number, number] {
    const a = this.st([r.x0, r.z0]), b = this.st([r.x1, r.z1]);
    return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  }
}

export function carve(p: Polygon, rects: Rect[], thin: number): { inside: Polygon[]; outside: Polygon[] } | null {
  const box = rectOf(p[0]), near = rects.filter((q) => q.x0 < box.x1 && box.x0 < q.x1 && q.z0 < box.z1 && box.z0 < q.z1);
  if (!near.length) return null;
  const P = new Partition(p, near.flatMap((q) => [q.x0, q.x1]), near.flatMap((q) => [q.z0, q.z1]));
  let hit = 0;
  const lab = P.pieces.map((c) => { if (!near.some((q) => inRect(q, c.cx, c.cz))) return 0; hit += c.area; return 1; });
  if (hit < 0.05) return null;
  const first = P.merge(lab), inside = first.get(1) ?? [], outside = first.get(0) ?? [];
  if (!outside.length) return { inside, outside };
  const strips: Rect[] = [];
  const e = 1;
  for (const q of near) {
    const x0 = Math.max(q.x0, box.x0 - e), x1 = Math.min(q.x1, box.x1 + e), z0 = Math.max(q.z0, box.z0 - e), z1 = Math.min(q.z1, box.z1 + e);
    const sides: [Rect, number][] = [
      [{ x0: box.x0 - e, x1: q.x0, z0, z1 }, q.x0 - box.x0], [{ x0: q.x1, x1: box.x1 + e, z0, z1 }, box.x1 - q.x1],
      [{ x0, x1, z0: box.z0 - e, z1: q.z0 }, q.z0 - box.z0], [{ x0, x1, z0: q.z1, z1: box.z1 + e }, box.z1 - q.z1],
    ];
    for (const [s, d] of sides) if (d > 0.02 && d < thin) strips.push(s);
  }
  if (!strips.length) return { inside, outside };
  const all = [...near, ...strips];
  const again = split(p, all);
  if (!again) return { inside, outside };
  if (again.inside.length > inside.length) return { inside, outside };
  return again;
}

export function trim(p: Polygon, w: number, keep: (t: Polygon) => boolean = () => false): { body: Polygon; tails: Polygon[] } | null {
  const r = p[0];
  if (p.length > 1 || r.length <= 4 || r.length > 40) return null;
  if (r.some((a, i) => { const b = r[(i + 1) % r.length]; return Math.abs(a[0] - b[0]) > 0.02 && Math.abs(a[1] - b[1]) > 0.02; })) return null;
  const lines = (k: number) => r.map((v) => v[k]).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.02);
  const xs = lines(0), zs = lines(1), W = xs.length - 1, H = zs.length - 1;
  const on = (i: number, j: number) => m[j * W + i];
  const m = new Uint8Array(W * H), fat = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) m[j * W + i] = +inPoly(p, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
  for (let j0 = 0; j0 < H; j0++) for (let i0 = 0; i0 < W; i0++) {
    if (!on(i0, j0)) continue;
    let i1 = W, from = j0;
    for (let j1 = j0; j1 < H; j1++) {
      let i = i0;
      while (i < i1 && on(i, j1)) i++;
      i1 = i;
      if (xs[i1] - xs[i0] < w) break;
      if (zs[j1 + 1] - zs[j0] >= w) for (; from <= j1; from++) fat.fill(1, from * W + i0, from * W + i1);
    }
  }
  const cut: Rect[] = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (on(i, j) && !fat[j * W + i]) cut.push({ x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] });
  if (!cut.length) return null;
  const s = split(p, cut);
  if (!s || s.outside.length !== 1) return null;
  const tails = s.inside.filter((t) => { const b = rectOf(t[0]); return Math.max(rw(b), rd(b)) > 1.2 && !keep(t); });
  if (!tails.length) return null;
  const body = tails.length === s.inside.length ? s.outside[0] : join([s.outside[0], ...s.inside.filter((t) => !tails.includes(t))]);
  return body ? { body, tails } : null;
}
