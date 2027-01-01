import type { XZ } from '../../core/data.ts';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrap = (a: number) => {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
};
export const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const turnAngle = (ax: number, az: number, bx: number, bz: number) => Math.atan2(az * bx - ax * bz, ax * bx + az * bz);

export interface Sample { x: number; z: number; dx: number; dz: number }
export const sample = (): Sample => ({ x: 0, z: 0, dx: 0, dz: -1 });

export class Path {
  readonly pts: Float64Array;
  readonly cum: Float64Array;
  readonly len: number;
  private last = 0;

  constructor(points: ArrayLike<number>) {
    const out: number[] = [];
    for (let i = 0; i + 1 < points.length; i += 2) {
      const n = out.length;
      if (n && Math.hypot(points[i] - out[n - 2], points[i + 1] - out[n - 1]) < 0.02) continue;
      out.push(points[i], points[i + 1]);
    }
    if (out.length < 4) {
      const lastLen = points.length;
      const dx = lastLen >= 4 ? points[lastLen - 2] - out[0] : 0, dz = lastLen >= 4 ? points[lastLen - 1] - out[1] : -1;
      const d = Math.hypot(dx, dz) || 1;
      out.push(out[0] + (dx / d) * 0.02, out[1] + ((Math.hypot(dx, dz) ? dz : -1) / d) * 0.02);
    }
    this.pts = Float64Array.from(out);
    this.cum = new Float64Array(this.pts.length / 2);
    for (let i = 1; i < this.cum.length; i++)
      this.cum[i] = this.cum[i - 1] + Math.hypot(this.pts[2 * i] - this.pts[2 * i - 2], this.pts[2 * i + 1] - this.pts[2 * i - 1]);
    this.len = this.cum[this.cum.length - 1];
  }

  static fromXZ(p: XZ[]) { return new Path(p.flat()); }

  seg(s: number) {
    const c = this.cum;
    let lo = 0, hi = c.length - 2;
    if (hi <= 0 || (c[this.last] <= s && s < c[this.last + 1])) return hi <= 0 ? 0 : this.last;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (c[m] <= s) lo = m; else hi = m - 1;
    }
    return (this.last = lo);
  }

  at(s: number, o: Sample, lat = 0): Sample {
    s = clamp(s, 0, this.len);
    const i = this.seg(s), p = this.pts, l = this.cum[i + 1] - this.cum[i] || 1e-6;
    const dx = (p[2 * i + 2] - p[2 * i]) / l, dz = (p[2 * i + 3] - p[2 * i + 1]) / l, t = s - this.cum[i];
    o.dx = dx; o.dz = dz;
    o.x = p[2 * i] + dx * t - dz * lat;
    o.z = p[2 * i + 1] + dz * t + dx * lat;
    return o;
  }

  project(x: number, z: number): { s: number; dist: number; lat: number } {
    const p = this.pts;
    let best = Infinity, bs = 0, bl = 0;
    for (let i = 0; i < this.cum.length - 1; i++) {
      const ax = p[2 * i], az = p[2 * i + 1], l = this.cum[i + 1] - this.cum[i] || 1e-6;
      const dx = (p[2 * i + 2] - ax) / l, dz = (p[2 * i + 3] - az) / l;
      const rx = x - ax, rz = z - az, t = clamp(rx * dx + rz * dz, 0, l);
      const ex = rx - dx * t, ez = rz - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; bs = this.cum[i] + t; bl = -rx * dz + rz * dx; }
    }
    return { s: bs, dist: Math.sqrt(best), lat: bl };
  }

  slice(s0: number, s1: number, lat = 0): number[] {
    const a = this.at(s0, sample()), b = this.at(s1, sample());
    const line: number[] = [a.x, a.z];
    for (let i = this.seg(s0) + 1; i < this.cum.length - 1 && this.cum[i] < s1 - 0.05; i++)
      if (this.cum[i] > s0 + 0.05) line.push(this.pts[2 * i], this.pts[2 * i + 1]);
    line.push(b.x, b.z);
    if (!lat) return line;
    return offsetLine(line, lat);
  }
}

function offsetLine(line: number[], lat: number): number[] {
  const n = line.length / 2, out: number[] = [], dirs: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = line[2 * i + 2] - line[2 * i], dz = line[2 * i + 3] - line[2 * i + 1], l = Math.hypot(dx, dz) || 1;
    dirs.push(dx / l, dz / l);
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 2, i);
    let mx = dirs[2 * a] + dirs[2 * b], mz = dirs[2 * a + 1] + dirs[2 * b + 1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-3) { mx = dirs[2 * b]; mz = dirs[2 * b + 1]; } else { mx /= ml; mz /= ml; }
    const k = lat / Math.max(0.6, mx * dirs[2 * b] + mz * dirs[2 * b + 1]);
    const x = line[2 * i] - mz * k, z = line[2 * i + 1] + mx * k;
    const m = out.length;
    if (i > 0 && i < n - 1 && (x - out[m - 2]) * dirs[2 * a] + (z - out[m - 1]) * dirs[2 * a + 1] < 0.3) continue;
    out.push(x, z);
    if (i === n - 1 && m > 2 && (x - out[m - 2]) * dirs[2 * a] + (z - out[m - 1]) * dirs[2 * a + 1] < 0.3) {
      out.splice(m - 2, 2);
    }
  }
  return out;
}

export function smoothLine(line: number[], radius: number): number[] {
  const n = line.length / 2;
  if (n < 3) return line;
  const out = [line[0], line[1]];
  for (let i = 1; i < n - 1; i++) {
    const x = line[2 * i], z = line[2 * i + 1];
    const ix = x - line[2 * i - 2], iz = z - line[2 * i - 1], ox = line[2 * i + 2] - x, oz = line[2 * i + 3] - z;
    const li = Math.hypot(ix, iz), lo = Math.hypot(ox, oz);
    if (li < 1e-6 || lo < 1e-6) continue;
    const ang = Math.abs(turnAngle(ix / li, iz / li, ox / lo, oz / lo));
    if (ang < 0.06) { out.push(x, z); continue; }
    const r = Math.min(radius, li * 0.5, lo * 0.5), k = clamp(Math.ceil(ang * 8), 3, 10);
    const ax = x - (ix / li) * r, az = z - (iz / li) * r, bx = x + (ox / lo) * r, bz = z + (oz / lo) * r;
    for (let j = 0; j <= k; j++) {
      const t = j / k, u = 1 - t;
      out.push(u * u * ax + 2 * u * t * x + t * t * bx, u * u * az + 2 * u * t * z + t * t * bz);
    }
  }
  out.push(line[2 * n - 2], line[2 * n - 1]);
  return out;
}

export function bezier(a: Sample, b: Sample): Path {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const ang = Math.abs(turnAngle(a.dx, a.dz, b.dx, b.dz));
  let k = d * 0.38;
  if (ang > 0.2 && ang < 2.6) k = ((4 / 3) * Math.tan(ang / 4) * d) / (2 * Math.sin(ang / 2));
  if (ang >= 2.6) k = Math.max(d * 1.1, 4.5);
  let k1 = k, k2 = k;
  const den = a.dx * b.dz - a.dz * b.dx;
  if (ang > 0.5 && ang < 2.6) {
    const rx = b.x - a.x, rz = b.z - a.z, t1 = (rx * b.dz - rz * b.dx) / den, t2 = (a.dx * rz - a.dz * rx) / den;
    if (t1 > 0.5 && t2 > 0.5 && t1 < d * 1.6 && t2 < d * 1.6) {
      const f = ((4 / 3) * Math.tan(ang / 4)) / Math.tan(ang / 2);
      const avg = Math.sqrt(t1 * t2), w = 0.18;
      k1 = (t1 * (1 - w) + avg * w) * f * 1.04; k2 = (t2 * (1 - w) + avg * w) * f * 1.04;
    } else { k1 = k2 = Math.min(k, d * 0.45); }
  }
  const c1x = a.x + a.dx * k1, c1z = a.z + a.dz * k1, c2x = b.x - b.dx * k2, c2z = b.z - b.dz * k2;
  const n = clamp(Math.ceil((d + ang * 8) / 0.9), 3, 40), pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    pts.push(w0 * a.x + w1 * c1x + w2 * c2x + w3 * b.x, w0 * a.z + w1 * c1z + w2 * c2z + w3 * b.z);
  }
  return new Path(pts);
}

export interface Bend { s: number; v: number }

export function bends(p: Path, acc: number, vmax: number): Bend[] {
  const out: Bend[] = [], q = p.pts, c = p.cum, n = c.length;
  for (let i = 1; i < n - 1; i++) {
    let a = i - 1, b = i + 1;
    while (a > 0 && c[i] - c[a] < 3) a--;
    while (b < n - 1 && c[b] - c[i] < 3) b++;
    const ia = a + 1, ib = b - 1;
    const ax = q[2 * ia] - q[2 * a], az = q[2 * ia + 1] - q[2 * a + 1], bx = q[2 * b] - q[2 * ib], bz = q[2 * b + 1] - q[2 * ib + 1];
    const ang = Math.abs(turnAngle(ax, az, bx, bz));
    if (ang < 0.05) continue;
    const span = Math.max(1, (c[b] + c[ib]) / 2 - (c[a] + c[ia]) / 2);
    const v = Math.max(2.2, Math.sqrt((acc * span) / ang));
    if (v >= vmax) continue;
    const last = out[out.length - 1];
    if (last && c[i] - last.s < 8) { if (v < last.v) { last.v = v; last.s = c[i]; } } else out.push({ s: c[i], v });
  }
  return out;
}
