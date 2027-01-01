
import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import { pt2 } from '../mesh.ts';
import type { Edge } from '../poly.ts';

const REACH = 2.5;

function crossings(ways: Road[], e: Edge, out: number, r: number): [number, number][] {
  const local = (p: XZ): XZ => [(p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz, (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz - out];
  const spans: [number, number][] = [];
  for (const w of ways) {
    const W = w.width > 0 ? w.width : 2, keep = (isDrivable(w) ? Math.min(W / 2, 3.5) : Math.min(1.1, W / 2) + 0.25) + r, n = w.points.length;
    for (let i = 1; i < n; i++) {
      const a = local(w.points[i - 1]), b = local(w.points[i]), ds = b[0] - a[0], dO = b[1] - a[1], L = Math.hypot(ds, dO);
      if (L < 0.01 || Math.abs(dO) / L < 0.6) continue;
      const t = -a[1] / dO;
      if (t < (i === 1 ? -REACH / L : 0) || t > 1 + (i === n - 1 ? REACH / L : 0)) continue;
      const s = a[0] + ds * t, half = keep / (Math.abs(dO) / L);
      spans.push([s - half, s + half]);
    }
  }
  return spans;
}

export function clearWalks(at: number[], e: Edge, out: number, r: number, lo: number, hi: number, ways: Road[], open: (p: XZ) => boolean): number[] {
  if (at.length < 2 || !ways.length) return at;
  const spans = crossings(ways, e, out, r);
  const hit = (s: number) => spans.find(([a, b]) => s > a && s < b);
  if (!spans.length || !at.some(hit)) return at;
  const gap = (at[at.length - 1] - at[0]) / (at.length - 1), room = Math.max(2 * r + 0.6, Math.min(1.5, gap * 0.45));
  const res = [...at];
  for (let i = 0; i < res.length; i++) {
    const s = res[i], k = hit(s);
    if (!k) continue;
    const prev = res[i - 1] ?? -Infinity, next = res[i + 1] ?? Infinity;
    const fits = (t: number) => t >= lo && t <= hi && t - prev >= room && next - t >= room && !hit(t) && open(pt2(e, t, out));
    const to = [k[0] - 0.01, k[1] + 0.01].sort((p, q) => Math.abs(p - s) - Math.abs(q - s)).find(fits);
    if (to !== undefined) res[i] = to;
    else if (res.length > 2) { res.splice(i, 1); i--; }
  }
  return res;
}
