import { ShapeUtils, Vector2 } from 'three';
import type { Polygon, XZ } from '../../core/data.ts';
import { inPolygon, ringArea } from '../../core/geo.ts';

export type Ring = XZ[];

export function segDist(px: number, pz: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-12;
  const t = Math.min(1, Math.max(0, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return { d: Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t), t };
}

export function distToRing(r: Ring, x: number, z: number) {
  let m = Infinity, a = r[r.length - 1];
  for (let i = 0; i < r.length; i++) {
    const b = r[i], ax = a[0], az = a[1], dx = b[0] - ax, dz = b[1] - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-12);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
    if (d < m) m = d;
    a = b;
  }
  return Math.sqrt(m);
}

export function cleanRing(src: Ring, tol = 0.05): Ring {
  let r: Ring = [];
  for (const p of src) {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const q = r[r.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > tol) r.push([p[0], p[1]]);
  }
  while (r.length > 2 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) <= tol) r.pop();
  let changed = true;
  while (changed && r.length > 3) {
    changed = false;
    const out: Ring = [];
    for (let i = 0; i < r.length; i++) {
      const a = out[out.length - 1] ?? r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const keep = r.length - (i - out.length) <= 3 || segDist(b[0], b[1], a, c).d > tol;
      if (keep) out.push(b); else changed = true;
    }
    r = out;
  }
  return r;
}

export function simplifyRing(r: Ring, tol: number): Ring {
  if (r.length <= 4) return r;
  let far = 0, fd = -1;
  for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(r.length); keep[0] = keep[far] = 1;
  const stack: [number, number][] = [[0, far], [far, r.length]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let m = tol, k = -1;
    for (let q = i + 1; q < j; q++) { const d = segDist(r[q][0], r[q][1], r[i], r[j % r.length]).d; if (d > m) { m = d; k = q; } }
    if (k >= 0) { keep[k] = 1; stack.push([i, k], [k, j]); }
  }
  const out = r.filter((_, i) => keep[i]);
  return out.length >= 3 && Math.abs(ringArea(out)) > Math.abs(ringArea(r)) * 0.7 ? out : r;
}

export function normalize(poly: Polygon, tol = 0.05): Polygon {
  const out: Polygon = [];
  (poly ?? []).forEach((src, i) => {
    const r = cleanRing(src ?? [], tol), a = r.length >= 3 ? ringArea(r) : 0;
    if (Math.abs(a) < (i ? 2 : 0.5)) { if (!i) out.length = 0; return; }
    if (i && !out.length) return;
    if ((i === 0) === (a > 0)) r.reverse();
    out.push(r);
  });
  return out;
}

export function despike(poly: Polygon): Polygon {
  const r = poly[0], n = r.length;
  const kept = r.filter((p, i) => {
    const a = r[(i + n - 1) % n], c = r[(i + 1) % n], ux = a[0] - p[0], uz = a[1] - p[1], vx = c[0] - p[0], vz = c[1] - p[1];
    return ux * vx + uz * vz < 0.99 * Math.hypot(ux, uz) * Math.hypot(vx, vz);
  });
  if (kept.length === n) return poly;
  const out = normalize([kept, ...poly.slice(1)]);
  return out.length ? out : poly;
}

export const polyArea = (p: Polygon) => -p.reduce((s, r) => s + ringArea(r), 0);

export function areaCentroid(r: Ring): XZ {
  let a = 0, x = 0, z = 0;
  const [ox, oz] = r[0];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    const px = p[0] - ox, pz = p[1] - oz, qx = q[0] - ox, qz = q[1] - oz, c = px * qz - qx * pz;
    a += c; x += (px + qx) * c; z += (pz + qz) * c;
  }
  return Math.abs(a) < 1e-9 ? [ox, oz] : [ox + x / (3 * a), oz + z / (3 * a)];
}

export function triangulate(poly: Polygon): [XZ, XZ, XZ][] {
  const v = poly.map((r) => r.map(([x, z]) => new Vector2(x, z)));
  const flat = poly.flat();
  return ShapeUtils.triangulateShape(v[0], v.slice(1)).map(([a, b, c]) => {
    const A = flat[a], B = flat[b], C = flat[c];
    const cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    return cr < 0 ? [A, B, C] : [A, C, B];
  });
}

export interface Edge { a: XZ; b: XZ; len: number; tx: number; tz: number; nx: number; nz: number }

export function edgesOf(r: Ring): Edge[] {
  return r.map((a, i) => {
    const b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
    return { a, b, len, tx, tz, nx: -tz, nz: tx };
  });
}

export const isConvex = (e0: Edge, e1: Edge) => e0.tx * e1.tz - e0.tz * e1.tx < 0;

export function offsetRing(r: Ring, d: number): Ring {
  const e = edgesOf(r), n = r.length;
  return r.map((p, i) => {
    const e0 = e[(i + n - 1) % n], e1 = e[i];
    const k = d / Math.max(0.35, 1 + e0.nx * e1.nx + e0.nz * e1.nz);
    return [p[0] + (e0.nx + e1.nx) * k, p[1] + (e0.nz + e1.nz) * k];
  });
}

export interface OBB { cx: number; cz: number; ux: number; uz: number; hl: number; hw: number }

export function obbAlong(r: Ring, ux: number, uz: number): OBB {
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, z] of r) {
    const a = x * ux + z * uz, b = -x * uz + z * ux;
    a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
  }
  const a = (a0 + a1) / 2, b = (b0 + b1) / 2;
  return { cx: a * ux - b * uz, cz: a * uz + b * ux, ux, uz, hl: (a1 - a0) / 2, hw: (b1 - b0) / 2 };
}

export function obb(r: Ring): OBB {
  const bins = new Map<number, number>();
  const es = edgesOf(r);
  for (const e of es) {
    const ang = ((Math.atan2(e.tz, e.tx) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    const k = Math.round((ang / (Math.PI / 2)) * 90) % 90;
    bins.set(k, (bins.get(k) ?? 0) + e.len);
  }
  let best = 0, bw = -1;
  for (const [k, w] of bins) { const s = w + 0.5 * ((bins.get((k + 1) % 90) ?? 0) + (bins.get((k + 89) % 90) ?? 0)); if (s > bw) { bw = s; best = k; } }
  const target = (best / 90) * (Math.PI / 2);
  let sx = 0, sz = 0;
  for (const e of es) {
    const ang = Math.atan2(e.tz, e.tx);
    let diff = (ang - target) % (Math.PI / 2);
    if (diff > Math.PI / 4) diff -= Math.PI / 2; if (diff < -Math.PI / 4) diff += Math.PI / 2;
    if (Math.abs(diff) < 0.03) { sx += Math.cos(target + diff) * e.len; sz += Math.sin(target + diff) * e.len; }
  }
  const l = Math.hypot(sx, sz) || 1;
  const o = obbAlong(r, sx / l, sz / l);
  return o.hl >= o.hw ? o : { cx: o.cx, cz: o.cz, ux: -o.uz, uz: o.ux, hl: o.hw, hw: o.hl };
}

export const obbPoint = (o: OBB, a: number, b: number): XZ => [o.cx + o.ux * a - o.uz * b, o.cz + o.uz * a + o.ux * b];
export const obbLocal = (o: OBB, p: XZ): XZ => { const x = p[0] - o.cx, z = p[1] - o.cz; return [x * o.ux + z * o.uz, -x * o.uz + z * o.ux]; };
export const rectRing = (o: OBB, a0: number, b0: number, a1: number, b1: number): Ring => [obbPoint(o, a0, b0), obbPoint(o, a0, b1), obbPoint(o, a1, b1), obbPoint(o, a1, b0)];

export function clip<T extends number[]>(pts: T[], f: (p: T) => number): T[] {
  const out: T[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push(a.map((v, k) => v + (b[k] - v) * t) as T); }
  }
  return out;
}

export function interiorPoint(poly: Polygon): { p: XZ; r: number } {
  const clear = (x: number, z: number) => Math.min(...poly.map((r) => distToRing(r, x, z)));
  const c = areaCentroid(poly[0]);
  let best = { p: c, r: inPolygon(poly, c[0], c[1]) ? clear(c[0], c[1]) : -1 };
  const o = obb(poly[0]);
  if (best.r > o.hw * 0.8) return best;
  const n = 9;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = obbPoint(o, ((i + 0.5) / n * 2 - 1) * o.hl, ((j + 0.5) / n * 2 - 1) * o.hw);
    if (!inPolygon(poly, p[0], p[1])) continue;
    const r = clear(p[0], p[1]);
    if (r > best.r) best = { p, r };
  }
  if (best.r < 0) {
    const t = triangulate(poly)[0];
    if (t) { const p: XZ = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3]; best = { p, r: clear(p[0], p[1]) }; }
    else best.r = 0;
  }
  return best;
}

export interface Wing { a0: number; b0: number; a1: number; b1: number }

export function wings(poly: Polygon, o: OBB, tol = 0.6): Wing[] | null {
  const loc: Polygon = poly.map((r) => r.map((p) => obbLocal(o, p)));
  let total = 0, skew = 0;
  for (const r of loc) for (const e of edgesOf(r)) { total += e.len; if (Math.min(Math.abs(e.tx), Math.abs(e.tz)) > 0.12) skew += e.len; }
  if (skew > total * 0.12) return null;
  const axis = (k: number) => {
    const vs = loc.flat().map((p) => p[k]).sort((a, b) => a - b), out: number[] = [];
    let s = vs[0], sum = 0, n = 0;
    for (const v of vs) { if (v - s > tol) { out.push(sum / n); s = v; sum = n = 0; } sum += v; n++; }
    out.push(sum / n);
    return out;
  };
  const A = axis(0), B = axis(1), na = A.length - 1, nb = B.length - 1;
  if (na < 1 || nb < 1 || na * nb > 1600) return null;
  const occ = new Uint8Array(na * nb), cov = new Uint8Array(na * nb);
  let left = 0;
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) if (inPolygon(loc, (A[i] + A[i + 1]) / 2, (B[j] + B[j + 1]) / 2)) { occ[i * nb + j] = 1; left++; }
  if (!left) return null;
  const pre = (g: (k: number) => number) => {
    const P = new Float64Array((na + 1) * (nb + 1));
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) P[(i + 1) * (nb + 1) + j + 1] = g(i * nb + j) + P[i * (nb + 1) + j + 1] + P[(i + 1) * (nb + 1) + j] - P[i * (nb + 1) + j];
    return (i0: number, j0: number, i1: number, j1: number) => P[i1 * (nb + 1) + j1] - P[i0 * (nb + 1) + j1] - P[i1 * (nb + 1) + j0] + P[i0 * (nb + 1) + j0];
  };
  const cnt = pre((k) => occ[k]);
  const full = (i0: number, j0: number, i1: number, j1: number) => cnt(i0, j0, i1, j1) === (i1 - i0) * (j1 - j0);
  const cands: number[][] = [];
  for (let i0 = 0; i0 < na; i0++) for (let j0 = 0; j0 < nb; j0++) {
    if (!occ[i0 * nb + j0]) continue;
    let jmax = nb;
    for (let i1 = i0 + 1; i1 <= na; i1++) {
      let j1 = j0;
      while (j1 < jmax && occ[(i1 - 1) * nb + j1]) j1++;
      jmax = j1;
      if (j1 === j0) break;
      const grow = (i0 > 0 && full(i0 - 1, j0, i0, j1)) || (j0 > 0 && full(i0, j0 - 1, i1, j0)) || (i1 < na && full(i1, j0, i1 + 1, j1));
      if (!grow) cands.push([i0, j0, i1, j1]);
    }
  }
  const out: Wing[] = [];
  const cellA = (k: number) => { const i = Math.floor(k / nb), j = k % nb; return (A[i + 1] - A[i]) * (B[j + 1] - B[j]); };
  while (left > 0 && out.length < 14) {
    const free = pre((k) => (occ[k] && !cov[k] ? cellA(k) : 0));
    let best: number[] | null = null, bs = 0;
    for (const c of cands) {
      const f = free(c[0], c[1], c[2], c[3]);
      if (f <= 0) continue;
      const w = A[c[2]] - A[c[0]], h = B[c[3]] - B[c[1]];
      const s = f + 0.25 * w * h + Math.min(w, h) * 2;
      if (s > bs) { bs = s; best = c; }
    }
    if (!best) break;
    for (let i = best[0]; i < best[2]; i++) for (let j = best[1]; j < best[3]; j++) if (!cov[i * nb + j]) { cov[i * nb + j] = 1; left--; }
    out.push({ a0: A[best[0]], b0: B[best[1]], a1: A[best[2]], b1: B[best[3]] });
  }
  return left > 0 ? null : out;
}
