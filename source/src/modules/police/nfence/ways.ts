
import type { XZ } from '../../../core/data.ts';
import { dist, edgePoint, isStreet, Path, type Edge, type RoadGraph, type Snap } from '../nav.ts';

const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function bearing(way: Path, at: XZ, back = 35) {
  const q = way.at(Math.max(0, way.len - back));
  return Math.atan2(q.z - at[1], q.x - at[0]);
}

export interface Entry { snap: Snap; fwd: boolean; way: Path; from: number }

export function otherSide(G: RoadGraph, goal: Snap, at: XZ, taken: number[], r0: number, r1: number, ok: (x: number, z: number) => boolean, rng: () => number): Entry | null {
  const k = G.comp(goal.edge);
  const order = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2 + rng() * 0.3)
    .map((a) => ({ a, gap: Math.min(...taken.map((t) => turn(a, t))) })).filter((o) => o.gap > 1.2).sort((m, n) => n.gap - m.gap);
  let best: Entry | null = null, low = Infinity, tried = 0;
  const used = new Set<Edge>();
  for (const { a } of order) for (const r of [r0, (r0 + r1) / 2, r1]) {
    if (tried >= 9) return best;
    const s = G.snap(at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, 45, (e) => G.comp(e) === k && isStreet(e.road) && !e.road.tunnel && !e.road.bridge);
    if (!s || used.has(s.edge) || dist(s.x, s.z, at[0], at[1]) < r0 * 0.7 || !ok(s.x, s.z)) continue;
    used.add(s.edge); tried++;
    const pts = G.route(s, goal, { wrongWay: 4 });
    if (pts.length < 2) break;
    const way = new Path(pts);
    if (way.len > r1 * 1.35 + 20) break;
    const from = bearing(way, at), gap = Math.min(...taken.map((t) => turn(from, t)));
    if (gap < 1.1) break;
    const q = way.at(0), fwd = q.dx * s.dx + q.dz * s.dz > 0;
    if (s.edge.road.oneway && !fwd) break;
    const cost = way.len - Math.min(gap, 2.4) * 15;
    if (cost < low) { low = cost; best = { snap: s, fwd, way, from }; }
    break;
  }
  return best;
}

export interface Exit { pts: XZ[]; edges: Edge[]; end: XZ; score: number }
interface Leg { e: Edge; f: boolean; s: number; run: number; legs: { e: Edge; f: boolean; s: number }[]; cost: number }

export function wayOut(G: RoadGraph, from: Snap, fwd: boolean, shun: XZ[], taken: Set<Edge>, len = 300): Exit | null {
  if (from.edge.road.oneway && !fwd) return null;
  const far = (x: number, z: number) => { let m = Infinity; for (const p of shun) m = Math.min(m, dist(x, z, p[0], p[1])); return m; };
  const d0 = far(from.x, from.z);
  let open: Leg[] = [{ e: from.edge, f: fwd, s: from.s, run: fwd ? from.edge.len - from.s : from.s, legs: [{ e: from.edge, f: fwd, s: from.s }], cost: 0 }];
  const ends: Leg[] = [];
  for (let depth = 0; depth < 40 && open.length; depth++) {
    const grown: Leg[] = [];
    for (const L of open) {
      if (L.run >= len) { ends.push(L); continue; }
      const n = L.f ? L.e.b : L.e.a, k = L.f ? 1 : -1, end = edgePoint(L.e, L.f ? L.e.len : 0);
      let any = false;
      for (const o of G.nodes[n].edges) {
        if ((o.road.oneway && o.a !== n) || o.road.tunnel || L.legs.some((q) => q.e === o)) continue;
        const g = o.a === n, m = g ? 1 : -1, q = edgePoint(o, g ? Math.min(8, o.len) : Math.max(0, o.len - 8));
        const dot = (q.dx * end.dx + q.dz * end.dz) * m * k;
        if (dot < -0.5) continue;
        const mid = edgePoint(o, o.len / 2), tip = edgePoint(o, g ? o.len : 0), close = Math.min(far(mid.x, mid.z), far(tip.x, tip.z));
        let cost = L.cost + (isStreet(o.road) ? 0 : 60 + o.len) + (taken.has(o) ? 12 + o.len * 0.3 : 0) + (dot < 0.7 ? 6 : 0);
        if (close < Math.min(60, d0 + 10)) cost += (Math.min(60, d0 + 10) - close) * 3;
        grown.push({ e: o, f: g, s: g ? 0 : o.len, run: L.run + o.len, legs: [...L.legs, { e: o, f: g, s: g ? 0 : o.len }], cost });
        any = true;
      }
      if (!any) ends.push(L);
    }
    const rate = (L: Leg) => { const t = edgePoint(L.e, L.f ? L.e.len : 0); return far(t.x, t.z) - L.cost; };
    open = grown.sort((a, b) => rate(b) - rate(a)).slice(0, 8);
  }
  ends.push(...open);
  let best: Exit | null = null;
  for (const L of ends) {
    if (L.run < 40) continue;
    const pts: XZ[] = [[from.x, from.z]];
    let run = 0;
    for (const { e, f, s } of L.legs) {
      const stop = Math.min(f ? e.len - s : s, len - run), part = e.pts.filter((_, j) => (f ? e.cum[j] > s + 0.5 && e.cum[j] < s + stop : e.cum[j] < s - 0.5 && e.cum[j] > s - stop));
      const t = edgePoint(e, f ? s + stop : s - stop);
      pts.push(...(f ? part : part.reverse()), [t.x, t.z]);
      run += stop;
    }
    const end = pts[pts.length - 1], score = far(end[0], end[1]) - L.cost - (len - run) * 0.5;
    if (!best || score > best.score) best = { pts, edges: L.legs.map((q) => q.e), end, score };
  }
  return best;
}
