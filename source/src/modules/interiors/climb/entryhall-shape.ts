import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, area, cleanPoly, edgeDist, inPoly, inRect, maxRect, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const tidy = (list: Polygon[] | undefined) => (list ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((a, b) => polyArea(b) - polyArea(a));

export function breadth(p: Polygon) {
  const box = rectOf(p[0]), g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 5000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

export function carve(p: Polygon, rects: Rect[], seed: XZ, keep: (q: Polygon) => boolean) {
  const Q = new Partition(p, rects.flatMap((r) => [r.x0, r.x1]), rects.flatMap((r) => [r.z0, r.z1]));
  const lab = Q.pieces.map((c) => (rects.some((r) => inRect(r, c.cx, c.cz)) ? 1 : 0));
  const first = Q.merge(lab), taken = tidy(first.get(1)), left = tidy(first.get(0));
  const way = taken.find((q) => inPoly(q, seed[0], seed[1]));
  if (!way) return null;
  const rest = left.filter(keep), scrap = left.filter((q) => !rest.includes(q));
  if (!scrap.length && taken.length === 1) return { way, rest, strips: [] as Polygon[], folded: 0 };
  const strips = scrap.filter((q) => { const b = rectOf(q[0]); return Math.min(b.x1 - b.x0, b.z1 - b.z0) < 1.6 || (seams(q, way)[0]?.len ?? 0) < 1.6; });
  const fold = scrap.filter((q) => !strips.includes(q));
  const again = Q.pieces.map((c) => (inPoly(way, c.cx, c.cz) || fold.some((q) => inPoly(q, c.cx, c.cz)) ? 1 : strips.some((q) => inPoly(q, c.cx, c.cz)) ? -1 : 0));
  const m = Q.merge(again), now = tidy(m.get(1)).find((q) => inPoly(q, seed[0], seed[1]));
  if (!now) return null;
  return { way: now, rest: tidy(m.get(0)).filter((q) => polyArea(q) > 1), strips, folded: polyArea(now) - polyArea(way) };
}

export function join(a: XZ[], b: XZ[]): Polygon | null {
  const A = area(a) < 0 ? a.slice().reverse() : a, B = area(b) < 0 ? b.slice().reverse() : b;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
    const p = A[i], q = A[(i + 1) % A.length], r = B[j], s = B[(j + 1) % B.length], len = gap(p, q);
    if (len < 0.5) continue;
    const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, t = (v: XZ) => (v[0] - p[0]) * dx + (v[1] - p[1]) * dz, side = (v: XZ) => Math.abs((v[0] - p[0]) * dz - (v[1] - p[1]) * dx);
    if (side(r) > 0.05 || side(s) > 0.05 || t(r) < t(s) || Math.min(len, t(r)) - Math.max(0, t(s)) < 0.5) continue;
    const out: XZ[] = [];
    for (let k = 1; k <= A.length; k++) out.push(A[(i + k) % A.length]);
    if (t(s) > 0.05) out.push(s);
    for (let k = 2; k <= B.length; k++) out.push(B[(j + k) % B.length]);
    if (t(r) > len - 0.05) out.push(r);
    const c = cleanPoly([out], 0.05);
    return c && Math.abs(polyArea(c) - Math.abs(area(A)) - Math.abs(area(B))) < 0.5 ? c : null;
  }
  return null;
}

export interface Seam { a: XZ; b: XZ; len: number;   n: XZ }

export function seams(p: Polygon, q: Polygon): Seam[] {
  const out: Seam[] = [];
  for (const ring of p) for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = gap(u, v);
    if (len < 1) continue;
    const dx = (v[0] - u[0]) / len, dz = (v[1] - u[1]) / len;
    const mx = (u[0] + v[0]) / 2, mz = (u[1] + v[1]) / 2, sg = inPoly(p, mx - dz * 0.1, mz + dx * 0.1) ? -1 : 1, n: XZ = [-dz * sg, dx * sg];
    const steps = Math.ceil(len / 0.2), st = len / steps;
    let from = -1;
    for (let k = 0; k <= steps; k++) {
      const t = (k + 0.5) * st, on = k < steps && inPoly(q, u[0] + dx * t + n[0] * 0.25, u[1] + dz * t + n[1] * 0.25);
      if (on && from < 0) from = k;
      if (!on && from >= 0) {
        const l = (k - from) * st;
        if (l >= 1) out.push({ a: [u[0] + dx * from * st, u[1] + dz * from * st], b: [u[0] + dx * k * st, u[1] + dz * k * st], len: l, n });
        from = -1;
      }
    }
  }
  return out.sort((m, n) => n.len - m.len);
}

export function along(s: Seam, want?: XZ, margin = 0.8): XZ {
  const dx = (s.b[0] - s.a[0]) / s.len, dz = (s.b[1] - s.a[1]) / s.len, m = Math.min(margin, s.len / 2);
  const t = want ? Math.min(s.len - m, Math.max(m, (want[0] - s.a[0]) * dx + (want[1] - s.a[1]) * dz)) : s.len / 2;
  return [s.a[0] + dx * t, s.a[1] + dz * t];
}
