import { hash } from '../realism/mf-parts-core.ts';
import { SURF, shade, type MeshBuf, type P3, type Surf } from './_api.ts';

export const SHINGLE: Surf = { c: 0x6a635c, s: SURF.gravel };
const STEP = 0.16, LIFT = 0.012;

type UV = [number, number];
function clip(pts: UV[], f: (p: UV) => number): UV[] {
  const out: UV[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function normalOf(poly: P3[]): P3 {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
  return [nx / l, ny / l, nz / l];
}

export function shingles(m: MeshBuf, poly: P3[], tab = 0, base = SHINGLE.c, contrast = 0.16) {
  const [nx, ny, nz] = normalOf(poly), h = Math.hypot(nx, nz);
  if (h < 0.05) return;
  const tx = nz / h, tz = -nx / h, bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
  const o = poly[0][0] * nx + poly[0][1] * ny + poly[0][2] * nz, d = o + LIFT;
  let uv: UV[] = poly.map((p) => [p[0] * tx + p[2] * tz, p[0] * bx + p[1] * by + p[2] * bz]);
  let area = 0;
  for (let i = 0; i < uv.length; i++) { const a = uv[i], b = uv[(i + 1) % uv.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) uv = uv.reverse();
  const vs = uv.map((p) => p[1]), v0 = Math.min(...vs), v1 = Math.max(...vs);
  m.paint(SHINGLE);
  const put = (pts: UV[], a: number, tone: number) => {
    if (pts.length < 3) return;
    const i0 = m.nv, c = shade(base, tone), lo = shade(c, 1.04), hi = shade(c, 1.04 - contrast);
    for (const [u, v] of pts) {
      const t = Math.min(1, Math.max(0, (v - a) / STEP));
      m.col = t < 0.01 ? lo : t > 0.99 ? hi : shade(c, 1.04 - contrast * t);
      m.v(tx * u + bx * v + nx * d, by * v + ny * d, tz * u + bz * v + nz * d, nx, ny, nz, u * 2.5, v * 2.5);
    }
    for (let i = 1; i < pts.length - 1; i++) m.tri(i0, i0 + i, i0 + i + 1);
  };
  for (let j = Math.floor(v0 / STEP); j * STEP < v1 - 0.01; j++) {
    const a = j * STEP, band = clip(clip(uv, (p) => p[1] - a), (p) => a + STEP - p[1]);
    if (band.length < 3) continue;
    if (!tab) { put(band, a, 0.98 + 0.04 * hash(j, 1.7)); continue; }
    const us = band.map((p) => p[0]), u0 = Math.min(...us), u1 = Math.max(...us), shift = hash(j, 3.1);
    for (let i = Math.floor(u0 / tab - shift); (i + shift) * tab < u1; i++) {
      const p = (i + shift) * tab;
      put(clip(clip(band, (q) => q[0] - p), (q) => p + tab - q[0]), a, 0.95 + 0.1 * hash(i, j));
    }
  }
}

export function cap(m: MeshBuf, a: P3, b: P3, ia: P3, ib: P3, n: P3, w = 0.16, base = SHINGLE.c, crestTone = 1.1) {
  const to = (p: P3, q: P3, lift: number): P3 => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, t = Math.min(0.5, w / l);
    return [p[0] + (q[0] - p[0]) * t + n[0] * lift, p[1] + (q[1] - p[1]) * t + n[1] * lift, p[2] + (q[2] - p[2]) * t + n[2] * lift];
  };
  const crest = (p: P3): P3 => [p[0], p[1] + (LIFT + 0.022) / Math.max(0.5, n[1]), p[2]];
  const P = [crest(a), to(a, ia, LIFT + 0.008), to(b, ib, LIFT + 0.008), crest(b)];
  m.paint(SHINGLE);
  const i0 = m.nv, len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  P.forEach((p, i) => {
    m.col = shade(base, i === 0 || i === 3 ? crestTone : 0.97);
    m.v(p[0], p[1], p[2], n[0], n[1], n[2], (i > 1 ? len : 0) * 2.5, i === 1 || i === 2 ? w * 2.5 : 0);
  });
  const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[3][0] - P[0][0], vy = P[3][1] - P[0][1], vz = P[3][2] - P[0][2];
  if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0) m.q(i0, i0 + 1, i0 + 2, i0 + 3); else m.q(i0, i0 + 3, i0 + 2, i0 + 1);
}

export function caps(m: MeshBuf, f: P3[]) {
  if (f.length !== 4) return;
  const [a, b, c, d] = f, n = normalOf(f);
  cap(m, a, d, b, c, n); cap(m, b, c, a, d, n); cap(m, d, c, a, b, n, 0.14);
}
