import type { Polygon, XZ } from '../../core/data.ts';
import { clip, edgesOf, triangulate, type Edge } from './poly.ts';

export interface Piece { pts: XZ[];   f: ((p: XZ) => number)[]; minX: number; maxX: number; minZ: number; maxZ: number }

export function piece(pts: XZ[]): Piece {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  const sg = a < 0 ? -1 : 1;
  const f = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1e-9;
    return ([x, z]: XZ) => (sg * (dx * (z - p[1]) - dz * (x - p[0]))) / l;
  });
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  return { pts, f, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

export const inPiece = (k: Piece, x: number, z: number, pad = 0) => x > k.minX - pad && x < k.maxX + pad && z > k.minZ - pad && z < k.maxZ + pad && k.f.every((f) => f([x, z]) > -pad);

function cutEdge(e: Edge, k: Piece): [number, number] | null {
  if (Math.max(e.a[0], e.b[0]) < k.minX || Math.min(e.a[0], e.b[0]) > k.maxX || Math.max(e.a[1], e.b[1]) < k.minZ || Math.min(e.a[1], e.b[1]) > k.maxZ) return null;
  let t0 = 0, t1 = 1;
  for (const f of k.f) {
    const a = f(e.a), b = f(e.b);
    if (a < 0 && b < 0) return null;
    if (a < 0) t0 = Math.max(t0, a / (a - b)); else if (b < 0) t1 = Math.min(t1, a / (a - b));
  }
  return t1 > t0 ? [t0 * e.len, t1 * e.len] : null;
}

export function union(l: [number, number][], gap = 0.02): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...l].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

export const cutSpans = (e: Edge, ks: Piece[]) => union(ks.map((k) => cutEdge(e, k)).filter((s): s is [number, number] => !!s));

export function outside(a: number, b: number, spans: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let s = a;
  for (const [p, q] of spans) { if (q <= s) continue; if (p >= b) break; if (p > s) out.push([s, p]); s = q; }
  if (s < b) out.push([s, b]);
  return out;
}

function intersect(sub: XZ[], k: Piece) {
  let r = sub;
  for (const f of k.f) { r = clip(r, f); if (r.length < 3) return null; }
  return r;
}
function subtract(subs: XZ[][], k: Piece): XZ[][] {
  const out: XZ[][] = [];
  for (const s of subs) {
    if (!intersect(s, k)) { out.push(s); continue; }
    let rest = s;
    for (const f of k.f) {
      const o = clip(rest, (p) => -f(p));
      if (o.length >= 3) out.push(o);
      rest = clip(rest, f);
      if (rest.length < 3) break;
    }
  }
  return out;
}

export const meet = (a: Piece[], b: Piece[]) => a.some((p) => b.some((q) => p.minX < q.maxX && p.maxX > q.minX && p.minZ < q.maxZ && p.maxZ > q.minZ && !!intersect(p.pts, q)));

export function cover(poly: Polygon, ks: Piece[], less: Piece[] = []): XZ[][] {
  const out: XZ[][] = [];
  for (const t of triangulate(poly)) ks.forEach((k, i) => {
    if (!t.some((p) => p[0] >= k.minX) || !t.some((p) => p[0] <= k.maxX) || !t.some((p) => p[1] >= k.minZ) || !t.some((p) => p[1] <= k.maxZ)) return;
    const r = intersect(t, k);
    if (!r) return;
    let subs = [r];
    for (let j = 0; j < i; j++) subs = subtract(subs, ks[j]);
    for (const o of less) subs = subtract(subs, o);
    out.push(...subs);
  });
  return out;
}

export function linings(poly: Polygon, ks: Piece[], less: Piece[] = []): { e: Edge; s0: number; s1: number }[] {
  const tris: Piece[] = triangulate(poly).map(piece), out: { e: Edge; s0: number; s1: number }[] = [];
  ks.forEach((k, i) => {
    for (const raw of edgesOf(k.pts)) {
      const mid: XZ = [(raw.a[0] + raw.b[0]) / 2 + raw.nx * 0.01, (raw.a[1] + raw.b[1]) / 2 + raw.nz * 0.01];
      const e: Edge = inPiece(k, mid[0], mid[1]) ? raw : { a: raw.b, b: raw.a, len: raw.len, tx: -raw.tx, tz: -raw.tz, nx: -raw.nx, nz: -raw.nz };
      const others = [...ks.filter((_, j) => j !== i), ...less];
      const o = 0.06, back: Edge = { ...e, a: [e.a[0] - e.nx * o, e.a[1] - e.nz * o], b: [e.b[0] - e.nx * o, e.b[1] - e.nz * o] };
      const open = cutSpans(back, others);
      for (const [a, b] of cutSpans(back, tris)) for (const [s0, s1] of outside(a, b, open)) if (s1 - s0 > 0.03) out.push({ e, s0, s1 });
    }
  });
  return out;
}

export function corridor(path: XZ[], hw: number, ext0: number, ext1: number): Piece[] {
  const out: Piece[] = [], n = path.length;
  const dirs: XZ[] = [];
  for (let i = 0; i < n - 1; i++) { const dx = path[i + 1][0] - path[i][0], dz = path[i + 1][1] - path[i][1], l = Math.hypot(dx, dz) || 1; dirs.push([dx / l, dz / l]); }
  const mitre = (i: number): XZ | null => {
    const a = dirs[i - 1], b = dirs[i], d = 1 + a[0] * b[0] + a[1] * b[1];
    return d < 1.2 ? null : [(-(a[1] + b[1]) * hw) / d, ((a[0] + b[0]) * hw) / d];
  };
  for (let i = 0; i < n - 1; i++) {
    const w: XZ = [-dirs[i][1] * hw, dirs[i][0] * hw], A = path[i], B = path[i + 1];
    const a: XZ = i === 0 ? [A[0] - dirs[i][0] * ext0, A[1] - dirs[i][1] * ext0] : A, b: XZ = i === n - 2 ? [B[0] + dirs[i][0] * ext1, B[1] + dirs[i][1] * ext1] : B;
    const m0 = (i > 0 && mitre(i)) || w, m1 = (i < n - 2 && mitre(i + 1)) || w;
    out.push(piece([[a[0] + m0[0], a[1] + m0[1]], [b[0] + m1[0], b[1] + m1[1]], [b[0] - m1[0], b[1] - m1[1]], [a[0] - m0[0], a[1] - m0[1]]]));
    if (i > 0 && !mitre(i)) out.push(piece(Array.from({ length: 8 }, (_, k): XZ => [A[0] + Math.cos(k * 0.7854) * hw * 1.08, A[1] + Math.sin(k * 0.7854) * hw * 1.08])));
  }
  return out;
}

export function straighten(path: XZ[], tol = 0.3): XZ[] {
  if (path.length < 3) return path;
  const A = path[0], B = path[path.length - 1], dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz) || 1e-9;
  let k = 0, md = tol;
  for (let i = 1; i < path.length - 1; i++) { const d = l < 0.5 ? Math.hypot(path[i][0] - A[0], path[i][1] - A[1]) : Math.abs((path[i][0] - A[0]) * dz - (path[i][1] - A[1]) * dx) / l; if (d > md) { md = d; k = i; } }
  return k ? [...straighten(path.slice(0, k + 1), tol).slice(0, -1), ...straighten(path.slice(k), tol)] : [A, B];
}
