
import type { MeshBuf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import type { Pen } from '../realism/facades-mesh.ts';

export interface Rect { s0: number; s1: number; y0: number; y1: number }

const EPS = 1e-4;
const TOL = 2e-3;

export const meet = (a: Rect, b: Rect, pad = EPS) => a.s0 < b.s1 - pad && a.s1 > b.s0 + pad && a.y0 < b.y1 - pad && a.y1 > b.y0 + pad;

export function less(r: Rect, gone: readonly Rect[]): Rect[] {
  let out = [r];
  for (const c of gone) {
    if (!out.some((o) => meet(o, c))) continue;
    out = out.flatMap((o) => {
      if (!meet(o, c)) return [o];
      const a = Math.max(o.s0, c.s0), b = Math.min(o.s1, c.s1), l: Rect[] = [];
      if (a - o.s0 > EPS) l.push({ s0: o.s0, s1: a, y0: o.y0, y1: o.y1 });
      if (o.s1 - b > EPS) l.push({ s0: b, s1: o.s1, y0: o.y0, y1: o.y1 });
      if (c.y0 - o.y0 > EPS) l.push({ s0: a, s1: b, y0: o.y0, y1: c.y0 });
      if (o.y1 - c.y1 > EPS) l.push({ s0: a, s1: b, y0: c.y1, y1: o.y1 });
      return l;
    });
  }
  return out;
}

export function side(p: number[][], axis: number, at: number, dir: number) {
  const out: number[][] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = (a[axis] - at) * dir, db = (b[axis] - at) * dir;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db), c = a.map((v, k) => v + (b[k] - v) * t); c[axis] = at; out.push(c); }
  }
  return out;
}

function trim(m: MeshBuf, e: Edge, v0: number, i0: number, gone: readonly Rect[]) {
  const f = m.f, S = (v: number) => (f[v * 10] - e.a[0]) * e.tx + (f[v * 10 + 2] - e.a[1]) * e.tz;
  const box: Rect = { s0: Infinity, s1: -Infinity, y0: Infinity, y1: -Infinity };
  for (let v = v0; v < m.nv; v++) { const s = S(v), y = f[v * 10 + 1]; box.s0 = Math.min(box.s0, s); box.s1 = Math.max(box.s1, s); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y); }
  if (!gone.some((g) => meet(g, box, -TOL))) return;
  const idx = m.idx.slice(i0, m.ni), V = f.slice(v0 * 10, m.nv * 10), C = m.c.slice(v0 * 4, m.nv * 4);
  const corner = (v: number) => [S(v), f[v * 10 + 1], ...V.subarray((v - v0) * 10, (v - v0) * 10 + 10)];
  const shapes: { p: number[][]; v: number }[] = [];
  for (let t = 0; t < idx.length;) {
    const quad = t + 5 < idx.length && idx[t] === idx[t + 3] && idx[t + 2] === idx[t + 4];
    shapes.push({ v: idx[t], p: (quad ? [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]] : [idx[t], idx[t + 1], idx[t + 2]]).map(corner) });
    t += quad ? 6 : 3;
  }
  m.nv = v0; m.ni = i0;
  const { col, surf, bay, style } = m;
  for (const { p, v } of shapes) {
    const k = (v - v0) * 4;
    m.col = (C[k] << 16) | (C[k + 1] << 8) | C[k + 2]; m.surf = C[k + 3]; m.bay = p[0][10]; m.style = p[0][11];
    const r: Rect = { s0: Math.min(...p.map((c) => c[0])), s1: Math.max(...p.map((c) => c[0])), y0: Math.min(...p.map((c) => c[1])), y1: Math.max(...p.map((c) => c[1])) };
    const flatS = r.s1 - r.s0 < TOL, flatY = r.y1 - r.y0 < TOL;
    const ns = p[0][5] * e.tx + p[0][7] * e.tz, ny = p[0][6];
    if (flatS) { r.s0 = r.s1 = (r.s0 + r.s1) / 2 + (ns < 0 ? -TOL : TOL); r.s0 -= EPS * 2; r.s1 += EPS * 2; }
    if (flatY) { r.y0 = r.y1 = (r.y0 + r.y1) / 2 + (ny < 0 ? -TOL : TOL); r.y0 -= EPS * 2; r.y1 += EPS * 2; }
    const hit = gone.filter((g) => meet(g, r, flatS || flatY ? EPS : TOL));
    for (const q of hit.length ? less(r, hit) : [r]) {
      let c = p;
      if (!flatS && q.s0 > r.s0) c = side(c, 0, q.s0, 1);
      if (!flatS && q.s1 < r.s1) c = side(c, 0, q.s1, -1);
      if (!flatY && q.y0 > r.y0) c = side(c, 1, q.y0, 1);
      if (!flatY && q.y1 < r.y1) c = side(c, 1, q.y1, -1);
      if (c.length < 3) continue;
      const n = m.nv;
      for (const o of c) m.v(o[2], o[3], o[4], o[5], o[6], o[7], o[8], o[9]);
      for (let i = 1; i < c.length - 1; i++) m.tri(n, n + i, n + i + 1);
    }
  }
  m.col = col; m.surf = surf; m.bay = bay; m.style = style;
}

type Any = (...a: number[]) => void;
const WRAPPED = ['front', 'quad', 'corners', 'poly', 'run', 'loop'] as const;

export function clipPen<T>(P: Pen, gone: readonly Rect[], lay: () => T): T {
  if (!gone.length) return lay();
  const pen = P as unknown as Record<string, Any>, own = WRAPPED.filter((k) => Object.hasOwn(pen, k)), was = Object.fromEntries(WRAPPED.map((k) => [k, pen[k]]));
  let busy = false;
  const after = (k: string): Any => (...a) => {
    if (busy) return was[k].apply(P, a);
    busy = true;
    const m = P.m, v0 = m.nv, i0 = m.ni;
    try { was[k].apply(P, a); } finally { busy = false; }
    if (m.nv > v0) trim(m, P.e, v0, i0, gone);
  };
  for (const k of WRAPPED) pen[k] = after(k);
  const front = was.front as unknown as Pen['front'];
  P.front = (s0, s1, y0, y1, o = 0, a0 = 1, a1 = a0) => {
    if (busy) return front.call(P, s0, s1, y0, y1, o, a0, a1);
    const r = { s0, s1, y0, y1 };
    busy = true;
    try {
      if (!gone.some((g) => meet(g, r))) front.call(P, s0, s1, y0, y1, o, a0, a1);
      else for (const q of less(r, gone)) front.call(P, q.s0, q.s1, q.y0, q.y1, o, a0 + ((a1 - a0) * (q.y0 - y0)) / (y1 - y0), a0 + ((a1 - a0) * (q.y1 - y0)) / (y1 - y0));
    } finally { busy = false; }
  };
  try { return lay(); } finally { for (const k of WRAPPED) if (own.includes(k)) pen[k] = was[k]; else delete pen[k]; }
}
