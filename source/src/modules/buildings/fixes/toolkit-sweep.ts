import type { Seg } from '../gable.ts';
import { at, type MeshBuf, type P3 } from '../mesh.ts';
import type { Edge } from '../poly.ts';

export type P2 = [number, number];

export function runsOf(segs: Seg[], s0 = -Infinity, s1 = Infinity): P2[][] {
  const out: P2[][] = [];
  let cur: P2[] | undefined;
  for (const k of segs) {
    const a = Math.max(k.s0, s0), b = Math.min(k.s1, s1);
    if (b - a < 1e-3) continue;
    const Y = (s: number) => k.y0 + ((k.y1 - k.y0) * (s - k.s0)) / (k.s1 - k.s0);
    const p: P2 = [a, Y(a)], q: P2 = [b, Y(b)], last = cur?.[cur.length - 1];
    if (!cur || !last || a < last[0] - 0.02 || a > last[0] + 0.05 || Math.abs(p[1] - last[1]) > 0.15) {
      if (cur && last && a < last[0] - 0.02) continue;
      out.push((cur = [p, q]));
      continue;
    }
    const prev = cur[cur.length - 2], turn = Math.abs((last[0] - prev[0]) * (q[1] - last[1]) - (last[1] - prev[1]) * (q[0] - last[0])) / Math.max(1e-6, Math.hypot(prev[0] - q[0], prev[1] - q[1]));
    if (turn < 0.004) cur[cur.length - 1] = q; else cur.push(q);
  }
  return out;
}

function mitres(path: P2[]): P2[] {
  const n = path.slice(1).map((q, i): P2 => {
    const p = path[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
  });
  return path.map((_, i): P2 => {
    const a = n[Math.max(0, i - 1)], b = n[Math.min(n.length - 1, i)], k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
  });
}

export function sweepOn(b: MeshBuf, e: Edge, path: P2[], prof: P2[], plumb = false, caps = true) {
  if (path.length < 2) return;
  const m = mitres(path);
  if (plumb) for (const i of [0, path.length - 1]) m[i] = [0, -1 / Math.max(0.4, -m[i][1])];
  const P = (i: number, j: number): P3 => at(e, path[i][0] + m[i][0] * prof[j][0], path[i][1] + m[i][1] * prof[j][0], prof[j][1]);
  for (let i = 0; i < path.length - 1; i++) {
    const dx = path[i + 1][0] - path[i][0], dy = path[i + 1][1] - path[i][1], l = Math.hypot(dx, dy);
    if (l < 1e-4) continue;
    for (let j = 0; j < prof.length - 1; j++) {
      const dd = prof[j + 1][0] - prof[j][0], dout = prof[j + 1][1] - prof[j][1];
      const ns = (-dy / l) * dout, ny = (dx / l) * dout;
      b.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], e.tx * ns + e.nx * dd, ny, e.tz * ns + e.nz * dd);
    }
  }
  if (!caps) return;
  for (const [i, k] of [[0, 1], [path.length - 1, path.length - 2]]) {
    const dx = path[i][0] - path[k][0], dy = path[i][1] - path[k][1];
    const base = Math.min(...prof.map((p) => p[1]));
    const ring = prof.map((_, j) => P(i, j));
    if (prof[prof.length - 1][1] > base) ring.push(at(e, path[i][0] + m[i][0] * prof[prof.length - 1][0], path[i][1] + m[i][1] * prof[prof.length - 1][0], base));
    for (let j = 1; j < ring.length - 1; j++) b.faceTo([ring[0], ring[j], ring[j + 1]], e.tx * dx, plumb ? 0 : dy, e.tz * dx);
  }
}

export function heightAt(path: P2[], s: number): number {
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], q = path[i];
    if (q[0] - p[0] > 1e-6 && s >= p[0] - 1e-6 && s <= q[0] + 1e-6) return p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0]);
  }
  return -Infinity;
}
