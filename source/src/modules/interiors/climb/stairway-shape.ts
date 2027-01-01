import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, area, cleanPoly, inRect, inRing, maxRect, overlaps, polyArea, rArea, rd, rectOf, rw, segDist, straighten, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

export function split(p: Polygon, rects: Rect[]): { inside: Polygon[]; outside: Polygon[] } | null {
  const box = rectOf(p[0]), near = rects.filter((q) => overlaps(q, box));
  if (!near.length) return null;
  const P = new Partition(p, near.flatMap((q) => [q.x0, q.x1]), near.flatMap((q) => [q.z0, q.z1]));
  let hit = 0;
  const lab = P.pieces.map((c) => { if (!near.some((q) => inRect(q, c.cx, c.cz))) return 0; hit += c.area; return 1; });
  if (hit < 0.05) return null;
  const m = P.merge(lab), tidy = (l: Polygon[] = []) => l.map((q) => cleanPoly(q, 0.01)).filter((q): q is Polygon => !!q);
  return { inside: tidy(m.get(1)), outside: tidy(m.get(0)) };
}

export function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 4000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

export function seams(a: Polygon, b: Polygon, tol = 0.08): { a: XZ; b: XZ; mid: XZ; len: number }[] {
  const out: { a: XZ; b: XZ; mid: XZ; len: number }[] = [];
  if (!overlaps(grow(rectOf(a[0]), tol), rectOf(b[0]))) return out;
  for (const r of a) for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.05) continue;
    const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
    for (const s of b) for (let j = 0; j < s.length; j++) {
      const c = s[j], d = s[(j + 1) % s.length];
      const off = (v: XZ) => Math.abs((v[0] - p[0]) * -uz + (v[1] - p[1]) * ux), on = (v: XZ) => (v[0] - p[0]) * ux + (v[1] - p[1]) * uz;
      if (off(c) > tol || off(d) > tol) continue;
      const t0 = Math.max(0, Math.min(on(c), on(d))), t1 = Math.min(L, Math.max(on(c), on(d)));
      if (t1 - t0 < 0.05) continue;
      const at = (t: number): XZ => [p[0] + ux * t, p[1] + uz * t];
      out.push({ a: at(t0), b: at(t1), mid: at((t0 + t1) / 2), len: t1 - t0 });
    }
  }
  return out.sort((m, n) => n.len - m.len);
}

export const grow = (r: Rect, d: number): Rect => ({ x0: r.x0 - d, z0: r.z0 - d, x1: r.x1 + d, z1: r.z1 + d });

export function join(parts: Polygon[]): Polygon | null {
  if (parts.length === 1) return parts[0];
  if (!parts.length) return null;
  const tol = 0.03, verts: XZ[] = [];
  const weld = (v: XZ) => {
    for (let i = 0; i < verts.length; i++) if (Math.abs(verts[i][0] - v[0]) < tol && Math.abs(verts[i][1] - v[1]) < tol) return i;
    return verts.push([v[0], v[1]]) - 1;
  };
  const rings = parts.flatMap((p) => (cleanPoly(p, 0.005) ?? []).map((r) => r.map(weld)));
  const edges = new Map<string, [number, number]>();
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    if (a === b) continue;
    const on: [number, number][] = [[0, a], [1, b]];
    verts.forEach((v, k) => {
      if (k === a || k === b) return;
      const s = segDist(v[0], v[1], verts[a], verts[b]);
      if (s.d < tol && s.t > 0 && s.t < 1) on.push([s.t, k]);
    });
    on.sort((m, n) => m[0] - n[0]);
    for (let k = 0; k + 1 < on.length; k++) {
      const u = on[k][1], w = on[k + 1][1];
      if (u === w) continue;
      if (!edges.delete(`${w},${u}`)) { if (edges.has(`${u},${w}`)) return null; edges.set(`${u},${w}`, [u, w]); }
    }
  }
  const from = new Map<number, number[]>();
  for (const [u, w] of edges.values()) from.set(u, [...(from.get(u) ?? []), w]);
  const outers: XZ[][] = [], holes: XZ[][] = [];
  for (const start of from.keys()) while (from.get(start)!.length) {
    const ring: XZ[] = [];
    let v = start;
    do {
      ring.push(verts[v]);
      const next = from.get(v)?.pop();
      if (next === undefined) return null;
      v = next;
    } while (v !== start);
    const r = straighten(ring, 0.01);
    if (r.length < 3) continue;
    (area(r) > 0 ? outers : holes).push(r);
  }
  if (outers.length !== 1 || holes.some((h) => !inRing(outers[0], h[0][0], h[0][1]))) return null;
  const out = cleanPoly([outers[0], ...holes], 0.01);
  const want = parts.reduce((s, p) => s + polyArea(p), 0);
  return out && Math.abs(polyArea(out) - want) < Math.max(0.3, want * 0.02) ? out : null;
}

export function squareFront(p: Polygon, at: XZ, n: XZ, half: number): Polygon {
  if (p.length > 1) return p;
  const ax = n[0] ? 0 : 1, sg = n[ax];
  const depth = (v: XZ) => (v[ax] - at[ax]) * sg;
  const front = p[0].filter((v) => depth(v) < 2.2 && Math.abs(v[1 - ax] - at[1 - ax]) <= half + 0.6);
  if (front.length <= 2) return p;
  const d = Math.max(...front.map(depth));
  if (d < 0.05) return p;
  const c = at[ax] + sg * d, b = grow(rectOf(p[0]), 1);
  const off: Rect = ax ? (sg > 0 ? { ...b, z1: c } : { ...b, z0: c }) : sg > 0 ? { ...b, x1: c } : { ...b, x0: c };
  const parts = split(p, [off]);
  return parts?.outside.length === 1 ? parts.outside[0] : p;
}
