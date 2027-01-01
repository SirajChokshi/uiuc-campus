import type { MeshBuf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import { MARK_STEP } from './brickwork-kit.ts';

export interface Sheet { t: number; v: number; id: number; bay: number; x: number; z: number; nx: number; nz: number; len: number; y0: number; y1: number; c: number; s: number }

export function sheets(m: MeshBuf, from: number, to: number, glazed = false): Sheet[] {
  const out: Sheet[] = [], f = m.f, I = m.idx;
  for (let t = from; t + 5 < to; t += 3) {
    const v = I[t];
    if (glazed && !(f[v * 10 + 9] > 0)) continue;
    if (I[t + 1] !== v + 1 || I[t + 2] !== v + 2 || I[t + 3] !== v || I[t + 4] !== v + 2 || I[t + 5] !== v + 3) continue;
    const a = v * 10;
    if (f[a + 4] !== 0 || f[a + 1] !== f[a + 11] || f[a + 21] !== f[a + 31] || f[a] !== f[a + 30] || f[a + 2] !== f[a + 32] || f[a + 21] <= f[a + 1]) continue;
    const nx = f[a + 3], nz = f[a + 5], len = (f[a + 10] - f[a]) * nz - (f[a + 12] - f[a + 2]) * nx;
    if (len < 1e-3 || Math.abs((f[a + 10] - f[a]) * nx + (f[a + 12] - f[a + 2]) * nz) > 2e-3) continue;
    const c = v * 4;
    out.push({ t, v, id: f[a + 9], bay: f[a + 8], x: f[a], z: f[a + 2], nx, nz, len, y0: f[a + 1], y1: f[a + 21], c: (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2], s: m.c[c + 3] });
    t += 3;
  }
  return out;
}

function onPlane(q: Sheet, e: Edge) {
  if (q.nx * e.nx + q.nz * e.nz < 0.999) return NaN;
  const dx = q.x - e.a[0], dz = q.z - e.a[1];
  return Math.abs(dx * e.nx + dz * e.nz) > 0.004 ? NaN : dx * e.tx + dz * e.tz;
}

const load = (m: MeshBuf, q: Sheet) => { m.col = q.c; m.surf = q.s; m.bay = q.bay; m.style = q.id; };

export interface Grid { e: Edge; a: number; bw: number; i0: number; i1: number; y0: number; fh: number; rows: number }

export function markGrid(m: MeshBuf, list: Sheet[], G: Grid, bits: Uint8Array) {
  const W = G.i1 - G.i0, tol = 0.006;
  for (const q of list) {
    if (q.id <= 0 || q.id >= 2 ** 18 || !Number.isInteger(q.id) || Math.abs(q.bay - G.bw) > 1e-3) continue;
    const s0 = onPlane(q, G.e), s1 = s0 + q.len;
    if (Number.isNaN(s0) || q.y0 < G.y0 - tol || q.y1 > G.y0 + G.rows * G.fh + tol || s0 < G.a + G.i0 * G.bw - tol || s1 > G.a + G.i1 * G.bw + tol) continue;
    const X = (i: number) => G.a + (G.i0 + i) * G.bw, Y = (j: number) => G.y0 + j * G.fh;
    const i0 = Math.max(0, Math.floor((s0 + tol - X(0)) / G.bw)), i1 = Math.min(W, Math.ceil((s1 - tol - X(0)) / G.bw));
    const j0 = Math.max(0, Math.floor((q.y0 + tol - G.y0) / G.fh)), j1 = Math.min(G.rows, Math.ceil((q.y1 - tol - G.y0) / G.fh));
    if (i1 <= i0 || j1 <= j0) continue;
    const cx = (i: number) => (i === i0 ? s0 : i === i1 ? s1 : X(i)), cy = (j: number) => (j === j0 ? q.y0 : j === j1 ? q.y1 : Y(j));
    const at = (i: number, j: number) => bits[j * W + i];
    let same = true, some = false;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const b = at(i, j);
      if (b !== at(i0, j0)) same = false;
      if (b) some = true;
    }
    if (!some) continue;
    if (same) { q.id += at(i0, j0) / MARK_STEP; for (let k = 0; k < 4; k++) m.f[(q.v + k) * 10 + 9] = q.id; continue; }
    const u0 = m.f[q.v * 10 + 6], v0 = m.f[q.v * 10 + 7], base = q.id;
    load(m, q); q.id = -1;
    let reuse = true;
    const put = (a: number, b: number, l: number, h: number, mark: number) => {
      m.style = base + mark / MARK_STEP;
      const P = (s: number, y: number) => { const d = s - s0; return m.v(q.x + q.nz * d, y, q.z - q.nx * d, q.nx, 0, q.nz, u0 + d, v0 + y - q.y0); };
      const k = P(cx(a), cy(l)); P(cx(b), cy(l)); P(cx(b), cy(h)); P(cx(a), cy(h));
      if (reuse) { m.idx.set([k, k + 1, k + 2, k, k + 2, k + 3], q.t); reuse = false; } else m.q(k, k + 1, k + 2, k + 3);
    };
    const rowAt = (j: number) => { const r: number[] = []; for (let i = i0; i < i1;) { let z = i + 1; while (z < i1 && at(z, j) === at(i, j)) z++; r.push(i, z, at(i, j)); i = z; } return r; };
    for (let j = j0, r = rowAt(j0); j < j1;) {
      let h = j + 1, next: number[] = [];
      for (; h < j1; h++) { next = rowAt(h); if (next.join() !== r.join()) break; }
      for (let k = 0; k < r.length; k += 3) put(r[k], r[k + 1], j, h, r[k + 2]);
      j = h; r = next;
    }
  }
}

export function markClipped(m: MeshBuf, from: number, to: number, G: Grid, bits: Uint8Array) {
  const e = G.e, W = G.i1 - G.i0, s0 = G.a + G.i0 * G.bw;
  for (let t = from; t < to; t += 3) {
    const f = m.f, a = m.idx[t] * 10, id = f[a + 9];
    if (id <= 0 || id >= 2 ** 18 || !Number.isInteger(id) || Math.abs(f[a + 8] - G.bw) > 1e-3 || f[a + 3] * e.nx + f[a + 5] * e.nz < 0.999) continue;
    const off = (f[a] - e.a[0]) * e.nx + (f[a + 2] - e.a[1]) * e.nz;
    if (off < -0.005 || off > 0.05) continue;
    const v = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    let s = 0, y = 0;
    for (const k of v) { s += ((f[k * 10] - e.a[0]) * e.tx + (f[k * 10 + 2] - e.a[1]) * e.tz) / 3; y += f[k * 10 + 1] / 3; }
    const i = Math.floor((s - s0) / G.bw), j = Math.floor((y - G.y0) / G.fh);
    if (i < 0 || i >= W || j < 0 || j >= G.rows || !bits[j * W + i]) continue;
    const c = v[0] * 4;
    m.col = (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2]; m.surf = m.c[c + 3]; m.bay = f[a + 8]; m.style = id + bits[j * W + i] / MARK_STEP;
    for (let n = 0; n < 3; n++) { const q = Array.from(m.f.subarray(v[n] * 10, v[n] * 10 + 8)); m.idx[t + n] = m.v(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]); }
  }
}

interface EdgeRow { gone: Sheet[]; q: Sheet;   from: number }

export function easeCorner(m: MeshBuf, left: Sheet[], right: Sheet[], a: Edge, b: Edge, lo: number, hi: number, w: number, clear: (q: Sheet) => number, gr: number) {
  const tol = 0.004;
  const rowsOf = (list: Sheet[], e: Edge, first: boolean) => {
    const near: [Sheet, number][] = [];
    for (const q of list) { const d = first ? e.len - onPlane(q, e) - q.len : onPlane(q, e); if (Math.abs(d) < w + tol) near.push([q, d]); }
    const rows: EdgeRow[] = [];
    for (const [q0, d0] of near.filter((x) => Math.abs(x[1]) < tol).sort((x, y) => x[0].y0 - y[0].y0)) {
      const row: EdgeRow = { gone: [], q: q0, from: d0 };
      for (;;) {
        const { q, from } = row, bare = clear(q);
        if (bare < 0.01) return undefined;
        if (q.len > w - from + 0.01 && from + bare >= w + 0.01) break;
        if (q.id || bare < q.len || from + q.len > w + 0.01) return undefined;
        const next = near.find(([n, d]) => Math.abs(d - from - q.len) < tol && Math.abs(n.y0 - q.y0) < tol && Math.abs(n.y1 - q.y1) < tol);
        if (!next) return undefined;
        row.gone.push(q); [row.q, row.from] = next;
      }
      rows.push(row);
    }
    if (!rows.length || rows[0].q.y0 > lo || rows[rows.length - 1].q.y1 < hi) return undefined;
    return rows.every((r, i) => !i || Math.abs(rows[i - 1].q.y1 - r.q.y0) < tol) ? rows : undefined;
  };
  const L = rowsOf(left, a, true), R = L && rowsOf(right, b, false);
  if (!L || !R) return;
  const top = L[L.length - 1].q.y1;
  if (Math.abs(top - R[R.length - 1].q.y1) > tol) return;
  const mx = a.nx + b.nx, mz = a.nz + b.nz, ml = Math.hypot(mx, mz) || 1;
  const ax = a.b[0] - a.tx * w, az = a.b[1] - a.tz * w, bx = b.a[0] + b.tx * w, bz = b.a[1] + b.tz * w, cx = (ax + bx) / 2, cz = (az + bz) / 2;
  const strip = ({ gone, q, from }: EdgeRow, first: boolean) => {
    const k0 = (q.v + (first ? 1 : 0)) * 10, k1 = (q.v + (first ? 2 : 3)) * 10, f = m.f, cut = w - from, d = first ? -cut : cut;
    const ua = f[k0 + 6] + d, low = f[k0 + 7], high = f[k1 + 7], ex = first ? ax : bx, ez = first ? az : bz;
    for (const k of [k0, k1]) { f[k] = ex; f[k + 2] = ez; f[k + 6] = ua; }
    for (const g of gone) for (let i = 0; i < 6; i++) m.idx[g.t + i] = g.v;
    q.len -= cut;
    if (!first) { q.x = bx; q.z = bz; }
    m.col = q.c; m.surf = q.s; m.style = 0; m.bay = q.id ? gr : q.bay;
    const uc = ua + (first ? 1 : -1) * Math.hypot(cx - ex, cz - ez), n = first ? a : b;
    const E = (y: number, v: number) => m.v(ex, y, ez, n.nx, 0, n.nz, ua, v);
    const C = (y: number, v: number) => m.v(cx, y, cz, mx / ml, 0, mz / ml, uc, v);
    if (first) m.q(E(q.y0, low), C(q.y0, low), C(q.y1, high), E(q.y1, high));
    else m.q(C(q.y0, low), E(q.y0, low), E(q.y1, high), C(q.y1, high));
  };
  for (const r of L) strip(r, true);
  for (const r of R) strip(r, false);
  m.faceTo([[ax, top, az], [a.b[0], top, a.b[1]], [bx, top, bz]], 0, -1, 0);
}
