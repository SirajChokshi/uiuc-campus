import type { Polygon, XZ } from '../../../core/data.ts';
import { Cells } from '../climb/necks-shape.ts';
import { cleanPoly, inPoly, inset, overlaps, polyArea, rectOf, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';
import { sharedEdges, union } from './foyers-geom.ts';

export const THIN = 1.25;

export interface Parts {   body: Polygon | null; arms: Polygon[] }

export function partsOf(p: Polygon, least = 0.6): Parts | null {
  const C = new Cells(p, p, []);
  if (!C.ok) return null;
  const n = C.lab.length, lab = new Uint8Array(n), thin = new Uint8Array(n);
  const stops = (v: number[]) => [...new Set(v.flatMap((q) => [q, q - THIN]).filter((q) => q >= v[0] - 0.01 && q + THIN <= v[v.length - 1] + 0.01).map((q) => Math.round(q * 100) / 100))].sort((m, o) => m - o);
  const span = (v: number[], q: number) => { let i = 0; while (i < v.length - 1 && v[i + 1] <= q + 0.02) i++; let j = i; while (j < v.length - 1 && v[j] < q + THIN - 0.02) j++; return [i, j]; };
  const X = stops(C.xs).map((q) => span(C.xs, q)), Z = stops(C.zs).map((q) => span(C.zs, q));
  for (const [j0, j1] of Z) for (const [i0, i1] of X) {
    let ok = true;
    for (let y = j0; y < j1 && ok; y++) for (let x = i0; x < i1; x++) if (!C.lab[y * C.W + x]) { ok = false; break; }
    if (ok) for (let y = j0; y < j1; y++) for (let x = i0; x < i1; x++) lab[y * C.W + x] = 1;
  }
  for (let k = 0; k < n; k++) if (C.lab[k] && !lab[k]) thin[k] = 1;
  const parts = C.parts(lab, 1).sort((m, o) => C.sum(o) - C.sum(m));
  if (!parts.length) return { body: null, arms: [p] };
  const of = new Int32Array(n).fill(-1);
  parts.forEach((g, i) => { for (const k of g) of[k] = i; });
  const seen = new Uint8Array(n), arms: number[][] = [], out = C.lab.slice();
  const main = C.sum(parts[0]);
  for (let k = 0; k < n; k++) {
    if (!thin[k] || seen[k]) continue;
    const g = C.group(k, (m) => !!thin[m], seen), by = new Set<number>();
    for (const c of g) for (let e = 0; e < 4; e++) { const m = C.nb(c, e); if (m >= 0 && of[m] >= 0) by.add(of[m]); }
    const big = [...by].filter((i) => C.sum(parts[i]) >= Math.min(6, main * 0.3));
    if (big.length > 1 || !big.includes(0) || C.sum(g) < least || g.some((c) => !out[c])) continue;
    for (const i of by) if (i) g.push(...parts[i]);
    if (g.some((c) => !out[c])) continue;
    arms.push(g);
    for (const c of g) out[c] = 0;
  }
  if (!arms.length) return { body: p, arms: [] };
  if (C.parts(out, 1).length !== 1) return { body: p, arms: [] };
  const body = C.outline(out, 1), list: Polygon[] = [];
  if (!body) return null;
  for (const g of arms) {
    const l = new Uint8Array(n);
    for (const c of g) l[c] = 2;
    const m = C.outline(l, 2);
    if (!m) return null;
    list.push(m);
  }
  return { body, arms: list };
}

export const near = (a: Rect, b: Rect, d = 0.3) => overlaps(inset(a, -d), b);
export const sum = (l: Polygon[]) => l.reduce((s, m) => s + polyArea(m), 0);

export function one(list: Polygon[]): Polygon | null {
  if (list.length === 1) return list[0];
  const u = union(list), want = sum(list);
  return u.length && sum(u.slice(1)) < 0.3 && Math.abs(polyArea(u[0]) - want) < Math.max(0.4, want * 0.01) ? u[0] : null;
}

export interface Seam { at: XZ; len: number;   n: XZ }

export function seamsOf(a: Polygon, b: Polygon) {
  const box = rectOf(a[0]);
  return near(box, rectOf(b[0])) ? sharedEdges(a, b, (x, z) => inPoly(b, x, z), inset(rectOf(b[0]), -0.3)) : [];
}
export const shared = (a: Polygon, b: Polygon) => seamsOf(a, b).reduce((s, e) => s + e.len, 0);

export function doorway(a: Polygon, b: Polygon, toward?: XZ, least = 1.4, deep = 1.3, back = 1.1): Seam | null {
  let best: Seam | null = null, top = -Infinity;
  for (const e of seamsOf(a, b)) {
    if (e.len < least - 0.02) continue;
    const steps = Math.max(2, Math.round(e.len / 0.1)), at = (t: number): XZ => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    const ok = (q: XZ) => inPoly(a, q[0] - e.n[0] * deep, q[1] - e.n[1] * deep) && inPoly(a, q[0] - e.n[0] * 0.6, q[1] - e.n[1] * 0.6) && inPoly(b, q[0] + e.n[0] * back, q[1] + e.n[1] * back) && inPoly(b, q[0] + e.n[0] * 0.5, q[1] + e.n[1] * 0.5);
    for (let k = 0, s = 0; k <= steps; k++) {
      if (k < steps && ok(at((k + 0.5) / steps))) continue;
      const len = ((k - s) / steps) * e.len;
      if (len >= least - 0.02) {
        const t0 = s / steps, t1 = k / steps, half = Math.min(len, 1.6) / 2 / e.len;
        let t = (t0 + t1) / 2;
        if (toward) {
          const u = ((toward[0] - e.a[0]) * (e.b[0] - e.a[0]) + (toward[1] - e.a[1]) * (e.b[1] - e.a[1])) / (e.len * e.len);
          t = Math.min(t1 - half, Math.max(t0 + half, u));
        }
        const q = at(t), v = Math.min(len, 4) - (toward ? Math.hypot(q[0] - toward[0], q[1] - toward[1]) * 0.5 : 0);
        if (v > top) { top = v; best = { at: q, len, n: e.n }; }
      }
      s = k + 1;
    }
  }
  return best;
}

export function shareOut(m: Polygon, taker: (x: number, z: number) => number, cuts: number[][]): { given: Map<number, Polygon[]>; left: Polygon[] } {
  const b = rectOf(m[0]), pts = m.flat(), inside = (v: number, lo: number, hi: number) => v > lo + 0.05 && v < hi - 0.05;
  const P = new Partition(m, [...pts.map((q) => q[0]), ...cuts[0].filter((v) => inside(v, b.x0, b.x1))], [...pts.map((q) => q[1]), ...cuts[1].filter((v) => inside(v, b.z0, b.z1))]);
  const run = (x: number, z: number, dx: number, dz: number) => { let s = 0; while (s < 3 && inPoly(m, x + dx * (s + 0.05), z + dz * (s + 0.05))) s += 0.05; return s; };
  const lab = P.pieces.map((c) => {
    const [e, w, s, n] = [run(c.cx, c.cz, 1, 0), run(c.cx, c.cz, -1, 0), run(c.cx, c.cz, 0, 1), run(c.cx, c.cz, 0, -1)];
    const across = e + w < s + n ? [[c.cx + e + 0.2, c.cz], [c.cx - w - 0.2, c.cz]] : [[c.cx, c.cz + s + 0.2], [c.cx, c.cz - n - 0.2]];
    for (const [x, z] of across) { const t = taker(x, z); if (t >= 0) return t; }
    return 1e6;
  });
  for (let again = true; again;) {
    again = false;
    P.pieces.forEach((c, i) => { if (lab[i] !== 1e6) return; const o = c.nb.find((q) => lab[q.p] !== 1e6); if (o) { lab[i] = lab[o.p]; again = true; } });
  }
  const given = new Map<number, Polygon[]>(), left: Polygon[] = [];
  for (const [k, l] of P.merge(lab)) { const t = l.map((q) => cleanPoly(q, 0.01)).filter((q): q is Polygon => !!q); if (k === 1e6) left.push(...t); else given.set(k, t); }
  return { given, left };
}
