import type { Polygon, XZ } from '../../../core/data.ts';
import { area, cleanPoly, Grid, maxRect, polyArea, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

const TOL = 0.015;

export function square(p: Polygon) {
  if (p.length !== 1) return false;
  const r = p[0];
  return r.every((a, i) => { const b = r[(i + 1) % r.length]; return Math.abs(a[0] - b[0]) < 0.004 || Math.abs(a[1] - b[1]) < 0.004; });
}

export function join(polys: Polygon[]): Polygon | null {
  if (polys.length === 1) return polys[0];
  if (!polys.every(square)) return null;
  const rings = polys.map((p) => (area(p[0]) < 0 ? p[0].slice().reverse() : p[0]));
  const axis = (k: 0 | 1) => {
    const all = rings.flat().map((q) => q[k]).sort((a, b) => a - b), out: number[] = [];
    for (const v of all) if (!out.length || v - out[out.length - 1] > TOL) out.push(v);
    return out;
  };
  const X = axis(0), Z = axis(1), at = (A: number[], v: number) => { let i = 0; while (i + 1 < A.length && A[i + 1] <= v + TOL) i++; return i; };
  const W = X.length, edges = new Map<number, number>();
  const put = (a: number, b: number) => { if (!edges.delete(b * 1e6 + a)) edges.set(a * 1e6 + b, b); };
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    let x = at(X, a[0]), z = at(Z, a[1]);
    const x1 = at(X, b[0]), z1 = at(Z, b[1]);
    while (x !== x1 || z !== z1) {
      const nx = x + Math.sign(x1 - x), nz = z + Math.sign(z1 - z);
      put(z * W + x, nz * W + nx); x = nx; z = nz;
    }
  }
  const next = new Map<number, number>();
  for (const [k, b] of edges) { const a = Math.floor(k / 1e6); if (next.has(a)) return null; next.set(a, b); }
  if (!next.size) return null;
  const start = next.keys().next().value!, ring: XZ[] = [];
  for (let k: number | undefined = start; k !== undefined && (k !== start || !ring.length); k = next.get(k)) {
    ring.push([X[k % W], Z[Math.floor(k / W)]]);
    if (ring.length > next.size) return null;
  }
  if (ring.length !== next.size) return null;
  const out = cleanPoly([ring], 0.005), want = polys.reduce((s, p) => s + polyArea(p), 0);
  return out && Math.abs(polyArea(out) - want) < want * 0.02 + 0.2 ? out : null;
}

export function halve(p: Polygon, alongX: boolean, v: number): [Polygon, Polygon] | null {
  const P = new Partition(p, alongX ? [v] : [], alongX ? [] : [v]);
  const m = P.merge(P.pieces.map((q) => ((alongX ? q.cx : q.cz) < v ? 0 : 1))), a = m.get(0), b = m.get(1);
  return a?.length === 1 && b?.length === 1 ? [a[0], b[0]] : null;
}

export function body(p: Polygon): Rect {
  const b = rectOf(p[0]);
  if (polyArea(p) > rArea(b) * 0.98) return b;
  const c = Math.max(0.2, Math.sqrt(rArea(b) / 6000)), g = new Grid(b, c, 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? { x0: g.x0 + q[0] * c, z0: g.z0 + q[1] * c, x1: Math.min(b.x1, g.x0 + q[2] * c), z1: Math.min(b.z1, g.z0 + q[3] * c) } : b;
}
export const narrow = (p: Polygon) => { const b = body(p); return Math.min(rw(b), rd(b)); };

export function shared(A: Polygon, B: Polygon): { a: XZ; b: XZ; len: number } | null {
  let best: { a: XZ; b: XZ; len: number } | null = null;
  const r = A[0], s = B[0];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.5) continue;
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
    for (let j = 0; j < s.length; j++) {
      const u = s[j], v = s[(j + 1) % s.length];
      const off = (o: XZ) => Math.abs((o[0] - p[0]) * -dz + (o[1] - p[1]) * dx), t = (o: XZ) => (o[0] - p[0]) * dx + (o[1] - p[1]) * dz;
      if (off(u) > 0.05 || off(v) > 0.05) continue;
      const t0 = Math.max(0, Math.min(t(u), t(v))), t1 = Math.min(L, Math.max(t(u), t(v)));
      if (t1 - t0 > (best?.len ?? 0)) best = { a: [p[0] + dx * t0, p[1] + dz * t0], b: [p[0] + dx * t1, p[1] + dz * t1], len: t1 - t0 };
    }
  }
  return best;
}
