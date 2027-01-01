
import { mixc, shade, type MeshBuf } from '../../../mesh.ts';
import { hash, leanOf } from '../../roofwork-kit.ts';
import type { Rhythm } from '../../roofwork-relief.ts';
import type { Slope } from '../../roofwork-slope.ts';

class Ring {
  p = new Float64Array(64);
  n = 0;
  push(u: number, v: number) {
    if (this.n * 2 === this.p.length) { const q = new Float64Array(this.p.length * 2); q.set(this.p); this.p = q; }
    this.p[this.n * 2] = u; this.p[this.n * 2 + 1] = v; this.n++;
  }
  from(pts: readonly (readonly number[])[]) { this.n = 0; for (const q of pts) this.push(q[0], q[1]); return this; }
  cut(src: Ring, k: number, at: number, dir: number, gap = 0) {
    this.n = 0;
    const P = src.p, n = src.n;
    if (!n) return this;
    let fa = dir > 0 ? P[k] - at - gap : at - gap - P[k];
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = (i + 1 === n ? 0 : i + 1) * 2, fb = dir > 0 ? P[b + k] - at - gap : at - gap - P[b + k];
      if (fa >= 0) this.push(P[a], P[a + 1]);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); this.push(P[a] + (P[b] - P[a]) * t, P[a + 1] + (P[b + 1] - P[a + 1]) * t); }
      fa = fb;
    }
    return this;
  }
}

const LIP = 0.008, GAP = 0.003;
const region = new Ring(), half = new Ring(), band = new Ring(), upper = new Ring(), lower = new Ring(), body = new Ring(), edge = new Ring();
const cuts: number[] = [];

function put(m: MeshBuf, s: Slope, R: Ring, butt: boolean, a: number, step: number, th: number, f: number, leanU: number, leanV: number, col: number) {
  const n0 = R.n, P = R.p;
  if (n0 < 3) return;
  const { n, t, b, o } = s;
  let area = 0;
  for (let i = 0; i < n0; i++) { const j = i + 1 === n0 ? 0 : i + 1; area += P[i * 2] * P[j * 2 + 1] - P[j * 2] * P[i * 2 + 1]; }
  m.bay = leanOf(leanU, leanV);
  const rev = area < 0, st = m.nv, flat = butt ? shade(col, 1 - 0.12 * f) : 0;
  m.room(st + n0, m.ni + (n0 - 2) * 3);
  for (let k = 0; k < n0; k++) {
    const i = (rev ? n0 - 1 - k : k) * 2, u = P[i], v = P[i + 1];
    let lift: number;
    if (butt) { lift = 0.002 + (th + 0.001) * Math.max(0, (v - a) / LIP); m.col = flat; }
    else {
      const up = Math.max(0, Math.min(1, (v - a - LIP) / (step - LIP)));
      lift = 0.003 + th * (1 - up); m.col = shade(col, 1 + f * (0.01 - 0.07 * up));
    }
    const d = o + lift;
    m.v(t[0] * u + b[0] * v + n[0] * d, b[1] * v + n[1] * d, t[2] * u + b[2] * v + n[2] * d, n[0], n[1], n[2], u, v);
  }
  for (let i = 1; i < n0 - 1; i++) m.tri(st, st + i, st + i + 1);
}

export function shingleCourse(m: MeshBuf, s: Slope, r: Rhythm, col: number, outline: readonly (readonly number[])[], j: number, cu: number, cv: number, rad: number, keep?: (u: number, v: number) => number) {
  const a = r.phase + j * r.step, b = a + r.step;
  band.cut(half.cut(region.from(outline), 1, a, 1), 1, b, -1);
  if (band.n < 3) return;
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < band.n; i++) { const x = band.p[i * 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  if (x1 - x0 < 0.04) return;
  upper.cut(band, 1, a + LIP, 1); lower.cut(band, 1, a + LIP, -1);
  const J = r.joints[((j % r.count) + r.count) % r.count];
  cuts.length = 0;
  for (let k = Math.floor(x0 / r.w) - 1; k <= Math.floor(x1 / r.w) + 1; k++) for (let i = 0; i < J.length; i++) cuts.push(k * r.w + J[i]);
  for (let i = 0; i < cuts.length - 1; i++) {
    const p0 = cuts[i], p1 = cuts[i + 1];
    if (p1 <= x0 || p0 >= x1) continue;
    const du = (p0 + p1) / 2 - cu, dv = a - cv, f = Math.min(Math.max(0, Math.min(1, (1 - Math.hypot(du, dv) / rad) / 0.35)), keep ? keep((p0 + p1) / 2, a) : 1);
    if (f <= 0) continue;
    const key = Math.round(p0 * 50), h1 = hash(key, j), h2 = hash(j, key, 1), h3 = hash(key, j, 2);
    const th = r.thick * f * (0.6 + h2 * 0.8), lean = (h3 - 0.5) * 0.1 * f;
    const c = shade(mixc(col, h1 < 0.5 ? 0x8a7a6a : 0x6a7480, Math.abs(h1 - 0.5) * r.vary * 2 * f), 1 + (h2 - 0.5) * r.vary * f);
    put(m, s, body.cut(half.cut(upper, 0, p0, 1, GAP), 0, p1, -1, GAP), false, a, r.step, th, f, lean * 0.6, 0.03 * f + (h1 - 0.5) * 0.03 * f, c);
    put(m, s, edge.cut(half.cut(lower, 0, p0, 1, GAP), 0, p1, -1, GAP), true, a, r.step, th, f, lean, -0.5 * f, c);
  }
}
