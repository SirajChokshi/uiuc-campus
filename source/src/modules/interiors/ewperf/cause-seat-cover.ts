import type { Polygon, XZ } from '../../../core/data.ts';

const GAP = 0.9;
const SNAP = 0.01;

interface Edge { xa: number; xb: number; za: number; zb: number; of: number }
interface Trap { x0: number; x1: number; a0: number; a1: number; b0: number; b1: number }

const zAt = (e: Edge, x: number) => e.za + ((e.zb - e.za) * (x - e.xa)) / (e.xb - e.xa);
const flat = (t: Trap) => Math.abs(t.a0 - t.a1) < SNAP && Math.abs(t.b0 - t.b1) < SNAP;

export function coverOf(polys: Polygon[]): XZ[][] {
  const edges: Edge[] = [], cuts: number[] = [];
  polys.forEach((p, of) => {
    for (const r of p) for (let i = 0; i < r.length; i++) {
      let [xa, za] = r[i], [xb, zb] = r[(i + 1) % r.length];
      cuts.push(xa);
      if (xa > xb) [xa, za, xb, zb] = [xb, zb, xa, za];
      if (xb - xa > 1e-6) edges.push({ xa, xb, za, zb, of });
    }
  });
  cuts.sort((m, n) => m - n);
  const xs: number[] = [];
  for (const c of cuts) if (!xs.length || c - xs[xs.length - 1] > SNAP) xs.push(c);
  if (xs.length && cuts[cuts.length - 1] > xs[xs.length - 1]) xs[xs.length - 1] = cuts[cuts.length - 1];
  edges.sort((m, n) => m.xa - n.xa);

  const done: Trap[] = [];
  let open: Trap[] = [], live: Edge[] = [], next = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], xm = (x0 + x1) / 2;
    while (next < edges.length && edges[next].xa < xm) live.push(edges[next++]);
    live = live.filter((e) => e.xb > xm);
    const hits = live.map((e) => ({ e, z: zAt(e, xm) })).sort((m, n) => m.z - n.z);
    const inside = new Set<number>(), spans: Trap[] = [];
    for (let k = 0; k + 1 < hits.length; k++) {
      const A = hits[k].e, B = hits[k + 1].e;
      if (!inside.delete(A.of)) inside.add(A.of);
      if (!inside.size) continue;
      const t = { x0, x1, a0: zAt(A, x0), a1: zAt(A, x1), b0: zAt(B, x0), b1: zAt(B, x1) }, last = spans[spans.length - 1];
      if (last && Math.max(t.a0 - last.b0, t.a1 - last.b1) < GAP) { last.b0 = t.b0; last.b1 = t.b1; } else spans.push(t);
    }
    const now: Trap[] = [];
    for (const t of spans) {
      if (Math.max(t.b0 - t.a0, t.b1 - t.a1) < SNAP) continue;
      t.a0 = Math.min(t.a0, t.b0); t.a1 = Math.min(t.a1, t.b1);
      const k = flat(t) ? open.findIndex((o) => flat(o) && Math.abs(o.a1 - t.a0) < SNAP && Math.abs(o.b1 - t.b0) < SNAP) : -1;
      if (k < 0) { now.push(t); continue; }
      const o = open.splice(k, 1)[0];
      o.x1 = x1; o.a0 = o.a1 = Math.min(o.a0, t.a0); o.b0 = o.b1 = Math.max(o.b0, t.b0);
      now.push(o);
    }
    done.push(...open);
    open = now;
  }
  done.push(...open);
  const starts = done.slice().sort((m, n) => m.x0 - n.x0), bridges: Trap[] = [];
  let from = 0;
  for (const t of done.slice().sort((m, n) => m.x1 - n.x1)) {
    while (from < starts.length && starts[from].x0 <= t.x1 + 1e-6) from++;
    for (let k = from; k < starts.length && starts[k].x0 - t.x1 < GAP; k++) {
      const u = starts[k], a = Math.max(t.a1, u.a0), b = Math.min(t.b1, u.b0);
      if (b - a > SNAP) bridges.push({ x0: t.x1, x1: u.x0, a0: a, a1: a, b0: b, b1: b });
    }
  }
  done.push(...bridges);
  return done.map((t) => [[t.x0, t.a0], [t.x1, t.a1], [t.x1, t.b1], [t.x0, t.b0]]);
}
