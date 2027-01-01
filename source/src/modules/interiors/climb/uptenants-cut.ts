import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, area, cleanPoly, edgeDist, inPoly, inRect, inset, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

export interface Stretch { a: XZ; b: XZ; len: number;   n: XZ }

export function stretches(A: Polygon, B: Polygon, least = 1.2): Stretch[] {
  const out: Stretch[] = [];
  if (!overlaps(inset(rectOf(A[0]), -0.6), rectOf(B[0]))) return out;
  A.forEach((ring, ri) => {
    const sg = (area(ring) > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < ring.length; i++) {
      const u = ring[i], v = ring[(i + 1) % ring.length], len = Math.hypot(v[0] - u[0], v[1] - u[1]);
      if (len < least) continue;
      const dx = (v[0] - u[0]) / len, dz = (v[1] - u[1]) / len, n: XZ = [dz * sg, -dx * sg];
      const steps = Math.max(2, Math.ceil(len / 0.3));
      let from = -1;
      for (let k = 0; k <= steps; k++) {
        const t = ((k + 0.5) / steps) * len, x = u[0] + dx * t, z = u[1] + dz * t;
        const on = k < steps && (inPoly(B, x + n[0] * 0.35, z + n[1] * 0.35) || inPoly(B, x + n[0] * 0.7, z + n[1] * 0.7));
        if (on && from < 0) from = k;
        if (!on && from >= 0) {
          const s0 = (from / steps) * len, s1 = (k / steps) * len;
          if (s1 - s0 >= least) out.push({ a: [u[0] + dx * s0, u[1] + dz * s0], b: [u[0] + dx * s1, u[1] + dz * s1], len: s1 - s0, n });
          from = -1;
        }
      }
    }
  });
  return out.sort((p, q) => q.len - p.len);
}
export const along = (s: Stretch, t: number, off = 0): XZ => [s.a[0] + ((s.b[0] - s.a[0]) * t) / s.len + s.n[0] * off, s.a[1] + ((s.b[1] - s.a[1]) * t) / s.len + s.n[1] * off];

export function inner(p: Polygon): Rect {
  const b = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(b) * 0.98) return b;
  const cell = Math.max(0.25, Math.sqrt(rArea(b) / 6000)), g = new Grid(b, cell, 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: Math.min(b.x1, g.x0 + q[2] * cell), z1: Math.min(b.z1, g.z0 + q[3] * cell) } : b;
}
export const breadth = (p: Polygon) => { const r = inner(p); return Math.min(rw(r), rd(r)); };

export function union(parts: Polygon[]): Polygon | null {
  if (parts.length === 1) return parts[0];
  const pts = parts.flat(2), b = rectOf(pts);
  const P = new Partition(rPoly(b), pts.map((q) => q[0]), pts.map((q) => q[1]));
  const got = (P.merge(P.pieces.map((c) => (parts.some((m) => inPoly(m, c.cx, c.cz)) ? 1 : -1))).get(1) ?? []).sort((m, n) => polyArea(n) - polyArea(m));
  return got[0] && got.slice(1).every((q) => polyArea(q) < 0.5) ? cleanPoly(got[0], 0.01) : null;
}

export class Field {
  G: Grid; lab: Int32Array;
  constructor(polys: (Polygon | null)[], cell = 0.5) {
    const live = polys.map((p, i) => ({ p, i, a: p ? polyArea(p) : 0 })).filter((q) => q.p).sort((m, n) => n.a - m.a);
    const box = rectOf(live.flatMap((q) => q.p![0]));
    this.G = new Grid(box, Math.max(cell, Math.sqrt(rArea(box) / 40000)), 4);
    this.lab = new Int32Array(this.G.n).fill(-1);
    for (const q of live) this.G.fill(q.p!, (k) => (this.lab[k] = q.i));
  }
  at(p: XZ) { const k = this.G.idx(p[0], p[1]); return k < 0 ? -1 : this.lab[k]; }
}

export interface Ask {
  from: { k: number; c: number }[];
  goal: (i: number) => boolean;
  cost: (i: number) => number;
  width: number;
  most: number;
  avoid?: XZ[];
}

export function route(F: Field, q: Ask): { pts: XZ[]; to: number; cost: number } | null {
  const { G, lab } = F, W = G.w, r = Math.max(1, Math.floor(q.width / 2 / G.cell - 0.2));
  const price = new Map<number, number>(), isGoal = new Map<number, boolean>();
  const cost = (i: number) => { if (i < 0) return Infinity; let c = price.get(i); if (c === undefined) price.set(i, (c = q.cost(i))); return c; };
  const goal = (i: number) => { if (i < 0) return false; let c = isGoal.get(i); if (c === undefined) isGoal.set(i, (c = q.goal(i))); return c; };
  const step = new Float64Array(G.n).fill(Infinity), ring = [-r, r, -r * W, r * W, -r * W - r, -r * W + r, r * W - r, r * W + r];
  const far = Math.min(r + 2, 3 + r), edge = [-far, far, -far * W, far * W];
  for (let k = 0; k < G.n; k++) {
    const c = cost(lab[k]);
    if (c === Infinity) continue;
    let ok = true;
    for (const o of ring) { const j = lab[k + o] ?? -1; if (j !== lab[k] && cost(j) === Infinity && !goal(j)) { ok = false; break; } }
    if (!ok) continue;
    if (q.avoid?.some((a) => Math.hypot(a[0] - G.cx(k), a[1] - G.cz(k)) < q.width / 2 + 1.4)) continue;
    step[k] = c * (edge.some((o) => lab[k + o] !== lab[k]) ? 0.85 : 1.3);
  }
  const D = [1, -1, W, -W], dist = new Float64Array(G.n * 4).fill(Infinity), prev = new Int32Array(G.n * 4).fill(-1);
  const heap: [number, number][] = [];
  const push = (d: number, s: number) => { let i = heap.push([d, s]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= d) break; heap[i] = heap[p]; i = p; } heap[i] = [d, s]; };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
  const loose = (k: number) => { if (k >= 0 && k < G.n && step[k] === Infinity && cost(lab[k]) < Infinity && !q.avoid?.some((a) => Math.hypot(a[0] - G.cx(k), a[1] - G.cz(k)) < q.width / 2 + 1.4)) step[k] = cost(lab[k]) * 2; };
  for (const { k } of q.from) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) loose(k + a + b * W);
  for (let k = 0; k < G.n; k++) if (goal(lab[k])) for (const o of [1, -1, W, -W]) if (cost(lab[k + o] ?? -1) < Infinity) for (let d = 1; d <= r; d++) loose(k + o * d);
  for (const { k, c } of q.from) {
    if (k < 0 || lab[k] < 0) continue;
    for (let d = 0; d < 4; d++) if (c < dist[k * 4 + d]) { dist[k * 4 + d] = c; push(c, k * 4 + d); }
  }
  let end = -1, to = -1;
  while (heap.length) {
    const [d, s] = pop();
    if (d > dist[s]) continue;
    if (d > q.most * 4) break;
    const k = s >> 2, dir = s & 3;
    if (prev[s] >= 0) for (const o of [D[dir], ...D]) if (goal(lab[k + o])) { end = s; to = lab[k + o]; break; }
    if (end >= 0) break;
    for (let e = 0; e < 4; e++) {
      const m = k + D[e];
      if (step[m] === Infinity || m < 0 || m >= G.n) continue;
      const nd = d + step[m] * G.cell + (e !== dir && prev[s] >= 0 ? 8 : 0) + (lab[m] !== lab[k] ? 3 : 0), t = m * 4 + e;
      if (nd < dist[t]) { dist[t] = nd; prev[t] = s; push(nd, t); }
    }
  }
  if (end < 0) return null;
  const pts: XZ[] = [];
  for (let s = end; s >= 0; s = prev[s]) pts.push([G.cx(s >> 2), G.cz(s >> 2)]);
  pts.reverse();
  const out = pts.filter((p, i) => i === 0 || i === pts.length - 1 || !((pts[i - 1][0] === p[0] && p[0] === pts[i + 1][0]) || (pts[i - 1][1] === p[1] && p[1] === pts[i + 1][1])));
  let len = 0;
  for (let i = 1; i < out.length; i++) len += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
  return len <= q.most ? { pts: out, to, cost: dist[end] } : null;
}

export function leaving(F: Field, set: (i: number) => boolean, cost: (i: number) => number, width: number, extra: (i: number) => number = () => 0) {
  const { G, lab } = F, W = G.w, r = Math.ceil(width / 2 / G.cell), out: { k: number; c: number }[] = [];
  const D = [1, -1, W, -W];
  for (let k = 0; k < G.n; k++) {
    const i = lab[k];
    if (i < 0 || !set(i) || (k + ((k / W) | 0)) % 2) continue;
    for (const o of D) {
      const j = lab[k + o];
      if (j === undefined || j < 0 || set(j) || cost(j) === Infinity) continue;
      for (let d = r; d >= 1; d--) { const m = k + o * d; if (lab[m] >= 0 && cost(lab[m]) < Infinity) { out.push({ k: m, c: extra(i) + (r - d) }); break; } }
    }
  }
  return out;
}

export function band(F: Field, pts: XZ[], width: number, soft: (i: number) => boolean, polys: (Polygon | null)[]): Rect[] {
  const h = width / 2, xs: number[] = [], zs: number[] = [];
  for (const p of polys) if (p) for (const q of p[0]) { xs.push(q[0]); zs.push(q[1]); }
  const snap = (v: number, ls: number[], tol = 0.6) => { let b = v, d = tol; for (const l of ls) if (Math.abs(l - v) < d) { d = Math.abs(l - v); b = l; } return b; };
  const legs = pts.length === 1 ? [[pts[0], pts[0]]] : pts.slice(1).map((p, i) => [pts[i], p]);
  return legs.map(([a, b], n) => {
    const r = rectOf([a, b]), ax = rw(r) >= rd(r) ? 0 : 1, side = 1 - ax;
    const c: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], here = F.at(c);
    const probe = (s: number, d: number): XZ => (side ? [c[0], c[1] + s * d] : [c[0] + s * d, c[1]]);
    const reach = (s: number) => { for (let d = 0.25; d < h + 2.6; d += 0.25) { const i = F.at(probe(s, d)); if (i !== here) return { d, i }; } return { d: Infinity, i: here }; };
    const lo = reach(-1), hi = reach(1);
    let mid = c[side];
    const near = lo.d <= hi.d ? -1 : 1, hit = near < 0 ? lo : hi;
    if (hit.d < Infinity && hit.d - h < 2.2 && (legs.length === 1 || Math.abs(hit.d - h) < 1.3 || n === 0)) {
      const wall = snap(c[side] + near * hit.d, side ? zs : xs, 0.4);
      if (Math.abs(hit.d - h) < (n === 0 && legs.length > 1 ? 1.6 : 2.2)) mid = wall - near * h;
    } else {
      const s0 = snap(mid - h, side ? zs : xs, 0.3);
      mid = s0 + h;
    }
    const q: Rect = side ? { x0: r.x0 - h - 0.3, x1: r.x1 + h + 0.3, z0: mid - h, z1: mid + h } : { x0: mid - h, x1: mid + h, z0: r.z0 - h - 0.3, z1: r.z1 + h + 0.3 };
    const other = near < 0 ? hi : lo;
    if (other.d < Infinity && other.d + (mid - c[side]) * near - h < 1.6 && soft(here)) {
      const wall = snap(c[side] - near * other.d, side ? zs : xs, 0.4);
      if (side) { if (near < 0) q.z1 = Math.max(q.z1, wall); else q.z0 = Math.min(q.z0, wall); } else if (near < 0) q.x1 = Math.max(q.x1, wall); else q.x0 = Math.min(q.x0, wall);
    }
    return q;
  });
}

export interface Carved { pass: Polygon; left: Map<number, Polygon | null>; scraps: Map<number, Polygon[]> }

export function carve(polys: (Polygon | null)[], rects: Rect[], soft: (i: number) => boolean, spare: (i: number) => boolean): Carved | null {
  const left = new Map<number, Polygon | null>(), scraps = new Map<number, Polygon[]>(), took: Polygon[] = [];
  const boxes = polys.map((p) => (p ? rectOf(p[0]) : null)), areas = polys.map((p) => (p ? polyArea(p) : 0));
  for (let i = 0; i < polys.length; i++) {
    const p = polys[i];
    if (!p || !rects.some((s) => overlaps(inset(s, 0.05), boxes[i]!))) continue;
    const over = polys.map((o, j) => j).filter((j) => j !== i && polys[j] && areas[j] < areas[i] && overlaps(inset(boxes[j]!, 0.1), boxes[i]!) && rects.some((s) => overlaps(s, boxes[j]!)) && inPoly(p, (boxes[j]!.x0 + boxes[j]!.x1) / 2, (boxes[j]!.z0 + boxes[j]!.z1) / 2));
    const lines = [...rects, ...over.map((j) => boxes[j]!)];
    const P = new Partition(p, lines.flatMap((s) => [s.x0, s.x1]), lines.flatMap((s) => [s.z0, s.z1]));
    const lab = P.pieces.map((c) => (over.some((j) => inPoly(polys[j]!, c.cx, c.cz)) ? -1 : rects.some((s) => inRect(s, c.cx, c.cz)) ? 1 : 0));
    const cut = P.pieces.reduce((s, c, k) => s + (lab[k] === 1 ? c.area : 0), 0);
    if (cut < 0.15) continue;
    if (cut < 2.5 && rects.length > 1 && rects.every((s) => { const b = boxes[i]!; return Math.min(Math.min(s.x1, b.x1) - Math.max(s.x0, b.x0), Math.min(s.z1, b.z1) - Math.max(s.z0, b.z0)) < 1; })) continue;
    if (!soft(i)) continue;
    const rest = (P.merge(lab).get(0) ?? []).map((m) => ({ m, a: polyArea(m), ok: polyArea(m) >= 5 && breadth(m) >= 1.8 })).sort((m, n) => +n.ok - +m.ok || n.a - m.a);
    const keep = rest[0]?.ok ? rest[0] : null;
    if (!keep && !spare(i)) return null;
    const big = rest.filter((o) => o !== keep && o.ok);
    if (big.length) scraps.set(i, big.map((o) => o.m));
    const got = P.merge(P.pieces.map((c, k) => (lab[k] < 0 ? -1 : (keep && inPoly(keep.m, c.cx, c.cz)) || big.some((o) => inPoly(o.m, c.cx, c.cz)) ? 0 : 1)));
    took.push(...(got.get(1) ?? []));
    left.set(i, keep ? keep.m : null);
  }
  if (!took.length) return null;
  const pass = union(took);
  return pass && breadth(pass) >= 1.4 ? { pass, left, scraps } : null;
}

export function doorway(A: Polygon, B: Polygon, w = 1.5, want?: XZ, taken: XZ[] = []): { at: XZ; w: number; len: number } | null {
  let best: { at: XZ; w: number; len: number } | null = null, bs = -Infinity;
  for (const s of stretches(A, B, 1.25)) {
    const width = Math.min(w, s.len - 0.3), m = width / 2 + 0.15;
    const ts = want ? [Math.min(s.len - m, Math.max(m, segDist(want[0], want[1], s.a, s.b).t * s.len))] : [];
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) ts.push(Math.min(s.len - m, Math.max(m, f * s.len)));
    for (const t of ts) {
      const deep = [-0.4, 0.4].every((o) => [0.6, 1.2].every((d) => inPoly(A, ...along(s, t + o * width, -d)) && inPoly(B, ...along(s, t + o * width, d))));
      const at = along(s, t);
      if (taken.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < width + 0.4)) continue;
      const sc = (deep ? 20 : 0) + Math.min(s.len, 8) * 0.5 - (want ? Math.hypot(want[0] - at[0], want[1] - at[1]) : Math.abs(t / s.len - 0.5) * 2);
      if (sc > bs) { bs = sc; best = { at, w: Math.max(1.2, width), len: s.len }; }
    }
  }
  return best;
}
export const onEdge = (p: Polygon, at: XZ, tol = 0.8) => edgeDist(p, at[0], at[1]) < tol;
