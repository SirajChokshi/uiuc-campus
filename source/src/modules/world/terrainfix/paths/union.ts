import type { XZ } from '../../../../core/data.ts';
import { area, clipHalf, inRing } from '../../util.ts';

interface Piece { r: XZ[];   h: number[]; x0: number; z0: number; x1: number; z1: number }

const EPS = 2e-4;

function pieceOf(ring: XZ[]): Piece | null {
  const a = area(ring);
  if (Math.abs(a) < 1e-5) return null;
  const r = a < 0 ? [...ring].reverse() : ring, h: number[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]);
    if (l < 1e-7) continue;
    const nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l;
    h.push(nx, nz, nx * p[0] + nz * p[1]);
  }
  return h.length < 9 ? null : { r, h, x0, z0, x1, z1 };
}

const meets = (a: Piece, b: Piece) => a.x0 <= b.x1 + EPS && a.x1 >= b.x0 - EPS && a.z0 <= b.z1 + EPS && a.z1 >= b.z0 - EPS;

function hidden(B: Piece, px: number, pz: number, dx: number, dz: number, first: boolean): [number, number] | null {
  let t0 = 0, t1 = 1;
  const h = B.h;
  for (let i = 0; i < h.length; i += 3) {
    const d0 = h[i] * px + h[i + 1] * pz - h[i + 2], v = h[i] * dx + h[i + 1] * dz, d1 = d0 + v;
    if (Math.abs(d0) < EPS && Math.abs(d1) < EPS) {
      if (!first && h[i] * -dz + h[i + 1] * dx > 0) return null;
      continue;
    }
    if (Math.abs(v) < 1e-12) { if (d0 < 0) return null; continue; }
    const t = -d0 / v;
    if (v > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

export interface Shape { outer: XZ[]; holes: XZ[][] }

export function unionOf(rings: XZ[][]): Shape[] | null {
  const P: Piece[] = [];
  for (const r of rings) { const p = pieceOf(r); if (p) P.push(p); }
  const segs: [number, number, number, number][] = [];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], near: number[] = [];
    for (let j = 0; j < P.length; j++) if (j !== i && meets(A, P[j])) near.push(j);
    for (let k = 0; k < A.r.length; k++) {
      const [px, pz] = A.r[k], [qx, qz] = A.r[(k + 1) % A.r.length], dx = qx - px, dz = qz - pz, l = Math.hypot(dx, dz);
      if (l < 1e-7) continue;
      let free: [number, number][] = [[0, 1]];
      for (const j of near) {
        const cut = hidden(P[j], px, pz, dx, dz, j < i);
        if (!cut) continue;
        const next: [number, number][] = [];
        for (const [a, b] of free) {
          if (cut[1] <= a || cut[0] >= b) { next.push([a, b]); continue; }
          if (cut[0] > a) next.push([a, cut[0]]);
          if (cut[1] < b) next.push([cut[1], b]);
        }
        free = next;
        if (!free.length) break;
      }
      for (const [a, b] of free) if ((b - a) * l > 1e-5) segs.push([px + dx * a, pz + dz * a, px + dx * b, pz + dz * b]);
    }
  }
  return chain(segs);
}

function chain(segs: [number, number, number, number][]): Shape[] | null {
  const used = new Uint8Array(segs.length), rings: XZ[][] = [];
  const G = 0.5, grid = new Map<number, number[]>(), key = (i: number, j: number) => (i + 50000) * 100000 + j + 50000;
  segs.forEach((s, i) => { const k = key(Math.floor(s[0] / G), Math.floor(s[1] / G)), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
  const TOL = 0.01;
  for (let i0 = 0; i0 < segs.length; i0++) {
    if (used[i0]) continue;
    used[i0] = 1;
    const ring: XZ[] = [[segs[i0][0], segs[i0][1]]];
    let i = i0;
    for (;;) {
      const x = segs[i][2], z = segs[i][3];
      let best = -1, bd = Math.hypot(x - segs[i0][0], z - segs[i0][1]);
      if (bd > TOL || ring.length < 2) bd = TOL; else best = i0;
      const ci = Math.floor(x / G), cj = Math.floor(z / G);
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
        const l = grid.get(key(a, b));
        if (l) for (const j of l) {
          if (used[j]) continue;
          const d = Math.hypot(segs[j][0] - x, segs[j][1] - z);
          if (d < bd) { bd = d; best = j; }
        }
      }
      if (best < 0) return null;
      if (best === i0) break;
      used[best] = 1; i = best;
      ring.push([segs[i][0], segs[i][1]]);
    }
    const r = tidy(ring);
    if (r.length >= 3 && Math.abs(area(r)) > 1e-3) rings.push(r);
  }
  const out: Shape[] = rings.filter((r) => area(r) > 0).sort((a, b) => area(a) - area(b)).map((outer) => ({ outer, holes: [] }));
  for (const r of rings) {
    if (area(r) > 0) continue;
    const o = out.find((s) => inRing(s.outer, r[0][0], r[0][1]));
    if (!o) return null;
    o.holes.push(r);
  }
  return out;
}

function tidy(r: XZ[]): XZ[] {
  let out = r;
  for (let pass = 0; pass < 3; pass++) {
    const next: XZ[] = [];
    for (let i = 0; i < out.length; i++) {
      const a = next[next.length - 1] ?? out[out.length - 1], b = out[i], c = out[(i + 1) % out.length];
      const ux = c[0] - a[0], uz = c[1] - a[1], l = Math.hypot(ux, uz);
      if (l > 1e-6 && Math.abs((b[0] - a[0]) * uz - (b[1] - a[1]) * ux) / l < 0.002 && (b[0] - a[0]) * ux + (b[1] - a[1]) * uz > 0 && (c[0] - b[0]) * ux + (c[1] - b[1]) * uz > 0) continue;
      next.push(b);
    }
    if (next.length === out.length) break;
    out = next;
  }
  return out;
}

export function apart(rings: XZ[][]): XZ[][] {
  const P: Piece[] = [], out: XZ[][] = [];
  for (const r of rings) {
    const A = pieceOf(r);
    if (!A) continue;
    let parts: number[][][] = [A.r];
    for (const B of P) {
      if (!meets(A, B)) continue;
      const next: number[][][] = [];
      for (let q of parts) {
        let inner = q;
        for (let i = 0; i < B.h.length && inner.length > 2; i += 3) inner = clipHalf(inner, B.h[i], B.h[i + 1], B.h[i + 2]);
        if (inner.length < 3 || Math.abs(area(inner as XZ[])) < 1e-6) { next.push(q); continue; }
        for (let i = 0; i < B.h.length && q.length > 2; i += 3) {
          const rest = clipHalf(q, -B.h[i], -B.h[i + 1], -B.h[i + 2]);
          if (rest.length > 2 && Math.abs(area(rest as XZ[])) > 1e-5) next.push(rest);
          q = clipHalf(q, B.h[i], B.h[i + 1], B.h[i + 2]);
        }
      }
      parts = next;
    }
    P.push(A);
    for (const q of parts) out.push(q as XZ[]);
  }
  return out;
}
