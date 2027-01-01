import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import { Reach, type Net } from './net.ts';

interface Way { pts: XZ[]; s: number[]; len: number; to: XZ }

const KEEP = 48;
const FOLLOW = 9;

const copy = (p: XZ): XZ => [p[0], p[1]];
const keyOf = (a: XZ, b: XZ) => `${Math.round(a[0] * 2)},${Math.round(a[1] * 2)},${Math.round(b[0] * 2)},${Math.round(b[1] * 2)}`;

export function stitch(a: XZ, line: XZ[], b: XZ): XZ[] {
  const out: XZ[] = [copy(a)];
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    if (i === 0 && line.length > 1 && dist(a, p) < 8) continue;
    if (i === line.length - 1 && line.length > 1 && dist(b, p) < 8) continue;
    if (dist(out[out.length - 1], p) < 1) continue;
    out.push(copy(p));
  }
  if (out.length > 1 && dist(out[out.length - 1], b) < 1) out.pop();
  if (dist(out[out.length - 1], b) > 0.01 || out.length === 1) out.push(copy(b));
  return out;
}

export class Paths {
  private net: () => Net;
  private reach?: Reach;
  private ways = new Map<string, Way>();
  private recent: Way[] = [];

  constructor(net: () => Net) { this.net = net; }

  remember(a: XZ, b: XZ, pts: XZ[]) {
    const s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i - 1], pts[i]));
    const w: Way = { pts, s, len: s[s.length - 1], to: copy(b) };
    const k = keyOf(a, b);
    this.ways.delete(k); this.ways.set(k, w);
    if (this.ways.size > KEEP) this.ways.delete(this.ways.keys().next().value!);
    this.recent.unshift(w);
    if (this.recent.length > 8) this.recent.pop();
    return w;
  }

  private compute(a: XZ, b: XZ): Way {
    const N = this.net(), d = dist(a, b);
    if (N.empty || d < 1) return this.remember(a, b, [copy(a), copy(b)]);
    const A = N.snap(a)!, B = N.snap(b)!;
    const R = (this.reach ??= new Reach(N));
    N.reach(R, A, d * 3 + 600, false, B);
    if (!Number.isFinite(R.len(B))) N.reach(R, A, Infinity, false, B);
    const line = R.points(B);
    return this.remember(a, b, line.length ? stitch(a, line, b) : [copy(a), copy(b)]);
  }

  private follow(a: XZ, b: XZ): { w: Way; i: number; s: number; off: number } | null {
    for (const w of this.recent) {
      if (Math.abs(w.to[0] - b[0]) > 0.5 || Math.abs(w.to[1] - b[1]) > 0.5) continue;
      let best = FOLLOW, bi = -1, bs = 0;
      for (let i = 0; i < w.pts.length - 1; i++) {
        const p = w.pts[i], q = w.pts[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = w.s[i + 1] - w.s[i];
        if (l <= 0) continue;
        const t = Math.min(1, Math.max(0, ((a[0] - p[0]) * dx + (a[1] - p[1]) * dz) / (l * l)));
        const off = Math.hypot(p[0] + dx * t - a[0], p[1] + dz * t - a[1]);
        if (off < best) { best = off; bi = i; bs = w.s[i] + t * l; }
      }
      if (bi >= 0) return { w, i: bi, s: bs, off: best };
    }
    return null;
  }

  metres(a: XZ, b: XZ): number {
    if (dist(a, b) < 1) return dist(a, b);
    const w = this.ways.get(keyOf(a, b));
    if (w) return w.len;
    const f = this.follow(a, b);
    return f ? f.w.len - f.s + f.off : this.compute(a, b).len;
  }

  path(a: XZ, b: XZ): XZ[] {
    if (dist(a, b) < 1) return [copy(a), copy(b)];
    const w = this.ways.get(keyOf(a, b));
    if (w) return w.pts.map(copy);
    const f = this.follow(a, b);
    if (!f) return this.compute(a, b).pts.map(copy);
    const out: XZ[] = [copy(a)];
    for (let i = f.i + 1; i < f.w.pts.length; i++) if (i === f.w.pts.length - 1 || f.w.s[i] - f.s > 3) out.push(copy(f.w.pts[i]));
    return out;
  }
}
