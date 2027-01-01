import { dist, edgePoint, isStreet, type RoadGraph, type Snap } from '../nav.ts';

export interface Meeting { x: number; z: number; dx: number; dz: number; len: number; edge: Snap; side: (Snap & { fwd: boolean }) | null; name?: string }

export function meetings(g: RoadGraph, from: Snap, fwd: boolean, lo: number, hi: number): Meeting[] {
  const out: Meeting[] = [];
  let e = from.edge, s = from.s, len = 0, f = fwd;
  for (let i = 0; i < 60; i++) {
    const end = f ? e.len : 0;
    len += Math.abs(end - s);
    if (len > hi) break;
    const n = f ? e.b : e.a, q = edgePoint(e, end), k = f ? 1 : -1, node = g.nodes[n];
    const next = g.ahead({ edge: e, s: end, dist: 0, ...q }, f, 0.5, true);
    const onward = next && next.edge !== e ? next : null;
    if (len >= lo) {
      for (const o of node.edges) {
        if (o === e || o === onward?.edge || !isStreet(o.road) || o.road.tunnel) continue;
        const os = o.a === n ? 0 : o.len, arm = { edge: o, s: os, dist: 0, ...edgePoint(o, os) };
        const side = g.ahead(arm, o.a === n, 45, true);
        if (!side || dist(side.x, side.z, node.x, node.z) < 22 || side.edge.road.tunnel) continue;
        out.push({ x: node.x, z: node.z, dx: q.dx * k, dz: q.dz * k, len, edge: { edge: e, s: end, dist: 0, ...q }, side, name: o.road.name });
        break;
      }
    }
    if (!onward) break;
    e = onward.edge; f = onward.fwd; s = f ? 0 : e.len;
  }
  return out;
}
