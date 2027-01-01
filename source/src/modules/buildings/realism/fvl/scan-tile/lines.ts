import { SURF, mixc, shade, type MeshBuf, type P3, type Surf } from '../../../mesh.ts';
import { clip } from '../../../poly.ts';
import { FIN, LEAN, add3, cross3, dot3, len3, norm3, sub3 } from '../../roofwork-kit.ts';
import type { Rhythm } from '../../roofwork-relief.ts';
import type { Slope } from '../../roofwork-slope.ts';

type UV = [number, number];
interface Sheet { put(pts: UV[], lift: number[], tone: number[], leanU: number, leanV: number, col: number): void }

export const PAN = 0.4064;
const PIXEL = 0.0011;
export const GONE = 18, WHOLE = 32;
const PIECE = 2;

export function onGrid(s: number, r: Rhythm | undefined): Rhythm | undefined {
  if (s !== SURF.seam) return r;
  return { kind: 'seams', w: PAN * 6, h: PAN * 6, step: PAN, phase: 0, count: 6, joints: [], thick: 0.03, vary: 0 };
}

export function seamsSeen(s: Slope, cx: number, cy: number, cz: number) {
  const cu = cx * s.t[0] + cz * s.t[2], cv = cx * s.b[0] + cy * s.b[1] + cz * s.b[2];
  const h = cx * s.n[0] + cy * s.n[1] + cz * s.n[2] - s.o;
  return (u: number, v: number) => {
    if (h <= 0) return 0;
    const du = u - cu, d = Math.hypot(du, v - cv, h), along = du / d;
    const seen = Math.sqrt(Math.max(0, 1 - along * along)) * Math.min(1, 0.4 + (h / d) * 2.5);
    const t = Math.max(0, Math.min(1, ((PAN * seen) / (d * PIXEL) - GONE) / (WHOLE - GONE)));
    return t * t * (3 - 2 * t);
  };
}

export function* drawSeams(sh: Sheet, s: Slope, r: Rhythm, region: UV[], cx: number, cy: number, cz: number, fade: (u: number, v: number) => number, col: number): Generator<void> {
  const reach = PAN / (GONE * PIXEL), h = cx * s.n[0] + cy * s.n[1] + cz * s.n[2] - s.o;
  if (h <= 0 || h >= reach) return;
  const cu = cx * s.t[0] + cz * s.t[2], cv = cx * s.b[0] + cy * s.b[1] + cz * s.b[2], rad = Math.sqrt(reach * reach - h * h);
  for (let k = 0; k < 8; k++) { const a = Math.cos(k * 0.7854), b = Math.sin(k * 0.7854); region = clip(region, (q: UV) => rad - ((q[0] - cu) * a + (q[1] - cv) * b)); }
  if (region.length < 3) return;
  const seen = seamsSeen(s, cx, cy, cz), at = (u: number, v: number) => Math.min(seen(u, v), fade(u, v));
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of region) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const prof = [[-0.022, 0, -0.8, 0.9], [-0.008, 1, -0.4, 1.04], [0.008, 1, 0.4, 1.04], [0.022, 0, 0.8, 0.9]];
  const n = Math.max(1, Math.ceil((v1 - v0) / PIECE));
  for (let j = 0; j < n; j++) {
    const a = v0 + ((v1 - v0) * j) / n, b = v0 + ((v1 - v0) * (j + 1)) / n;
    const band = clip(clip(region, (q: UV) => q[1] - a), (q: UV) => b - q[1]);
    if (band.length < 3) continue;
    for (let i = Math.floor(u0 / PAN); i <= Math.ceil(u1 / PAN); i++) {
      const c = i * PAN, fa = at(c, a), fb = at(c, b), f = (fa + fb) / 2;
      if (f <= 0.02) continue;
      for (let k = 0; k < 3; k++) {
        const [oa, la, ka, ta] = prof[k], [ob, lb, kb, tb] = prof[k + 1], A = c + oa, B = c + ob;
        const p = clip(clip(band, (q: UV) => q[0] - A), (q: UV) => B - q[0]);
        if (p.length < 3) continue;
        const x = p.map((q) => (q[0] - A) / (B - A)), w = p.map((q) => fa + ((fb - fa) * (q[1] - a)) / (b - a));
        sh.put(p, x.map((t, m) => 0.002 + r.thick * w[m] * (la + (lb - la) * t)), x.map((t, m) => 1 + w[m] * (ta + (tb - ta) * t - 1)), ((ka + kb) / 2) * f, 0, col);
      }
    }
    if (j % 3 === 2) yield;
  }
}

export function calmSeams(table: { data: Float32Array; count: number } | undefined) {
  if (!table || SURF.seam >= table.count) return;
  [0.5, 0.6, 0.4, 0.5].forEach((k, i) => { table.data[SURF.seam * 4 + i] *= k; });
}

export const CAP = -(LEAN + 65536 + 16);
export const CAP_HALF = 0.2, CAP_LAP = 0.24;

function quad(m: MeshBuf, p: P3[], n: P3, uv: UV[], col: number, k: number[]) {
  const flip = dot3(cross3(sub3(p[1], p[0]), sub3(p[2], p[0])), n) < 0, st = m.nv;
  for (let j = 0; j < 4; j++) {
    const i = flip ? 3 - j : j, q = p[i];
    m.col = shade(col, k[i]);
    m.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[i][0], uv[i][1]);
  }
  m.tri(st, st + 1, st + 2); m.tri(st, st + 2, st + 3);
}

export function shingleCap(m: MeshBuf, roof: Surf, a: P3, b: P3, sa: Slope, sb: Slope, into: readonly [number, number], vent: boolean, lite: boolean) {
  const L = len3(a, b);
  if (L < 0.05) return;
  if (b[1] < a[1] - 0.05) [a, b] = [b, a];
  const along = norm3(sub3(b, a)), crest = norm3(add3(sa.n, sb.n)), v0 = dot3(a, along);
  const lum = (((roof.c >> 16) & 255) * 0.3 + ((roof.c >> 8) & 255) * 0.59 + (roof.c & 255) * 0.11) / 255;
  const tone = lum < 0.25 ? mixc(roof.c, 0x9a968f, 0.12) : shade(roof.c, 0.92);
  const lift = vent ? 0.065 : 0.05, edge = vent ? 0.05 : 0.03;
  for (const [s, g] of [[sa, 1], [sb, -1]] as [Slope, number][]) {
    let dn = norm3(cross3(s.n, along));
    if ((dn[0] * into[0] + dn[2] * into[1]) * g < 0) dn = [-dn[0], -dn[1], -dn[2]];
    const P = (p: P3, o: number, h: number): P3 => add3(add3(p, dn, o), o ? s.n : crest, h);
    const T = (o: number, t: number): UV => [o * g, v0 + t];
    const face = (o0: number, h0: number, k0: number, o1: number, h1: number, k1: number) =>
      quad(m, [P(a, o0, h0), P(b, o0, h0), P(b, o1, h1), P(a, o1, h1)], s.n, [T(o0, 0), T(o0, L), T(o1, L), T(o1, 0)], tone, [k0, k0, k1, k1]);
    m.paint({ c: tone, s: roof.s }, FIN.courses, CAP);
    if (lite) { face(0, lift, 1.04, CAP_HALF, edge, 0.95); continue; }
    const mid = CAP_HALF * 0.5, hm = edge + (lift - edge) * 0.7;
    face(0, lift, 1.06, mid, hm, 1.02);
    face(mid, hm, 1.02, CAP_HALF, edge, 0.96);
    quad(m, [P(a, CAP_HALF, -0.01), P(b, CAP_HALF, -0.01), P(b, CAP_HALF, edge), P(a, CAP_HALF, edge)], s.n,
      [T(CAP_HALF + 0.05, 0), T(CAP_HALF + 0.05, L), T(CAP_HALF, L), T(CAP_HALF, 0)], tone, vent ? [0.8, 0.8, 0.8, 0.8] : [0.9, 0.9, 0.9, 0.9]);
    m.paint(roof, FIN.slope);
    const q = [P(a, CAP_HALF, 0.02), P(b, CAP_HALF, 0.02), P(b, CAP_HALF + 0.16, 0.02), P(a, CAP_HALF + 0.16, 0.02)];
    quad(m, q, s.n, q.map((p): UV => [p[0] * s.t[0] + p[2] * s.t[2], dot3(p, s.b)]), roof.c, [vent ? 0.76 : 0.82, vent ? 0.76 : 0.82, 1, 1]);
  }
  m.paint(roof);
}
