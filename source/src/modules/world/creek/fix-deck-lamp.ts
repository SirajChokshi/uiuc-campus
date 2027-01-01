import type { Prop, Road, WorldData, XZ } from '../../../core/data.ts';
import { dist, inPoly, segDist } from '../util.ts';

const MOUTH = 2.5;
const ROOM = 0.7;

const walks = (r: Road) => r?.kind === 'footway' || r?.kind === 'cycleway' || r?.kind === 'path';

export function clearCreekMouths(data: WorldData, _entries: unknown, params: URLSearchParams) {
  if (params.has('raw') || data.manifest?.fixture || !data.roads || !data.areas || !data.props) return;
  const water = data.areas.filter((a) => a?.kind === 'water' && a.polygon?.[0]?.length >= 3);
  const creek = water.filter((a) => /boneyard/i.test(a.name ?? ''));
  if (!creek.length) return;
  const moved = new Map<Prop, XZ>(), all = data.props.filter((q) => q?.kind === 'lamp' && q.at && !q.landmark);
  for (const r of data.roads) {
    if (!r?.bridge || !walks(r) || !(r.points?.length >= 2)) continue;
    const p = r.points, n = p.length;
    const by = (q: XZ, e: XZ) => Math.abs(q[0] - e[0]) < MOUTH + 2 && Math.abs(q[1] - e[1]) < MOUTH + 2;
    const lamps = all.filter((q) => by(q.at, p[0]) || by(q.at, p[n - 1]));
    if (!lamps.length || !creek.some((a) => a.polygon[0].some((q) => dist(q, p[0]) < 40))) continue;
    for (const [end, prev] of [[p[0], p[1]], [p[n - 1], p[n - 2]]]) {
      const l = dist(end, prev) || 1, dx = (end[0] - prev[0]) / l, dz = (end[1] - prev[1]) / l;
      for (const q of lamps) {
        const x = q.at[0] - end[0], z = q.at[1] - end[1], out = x * dx + z * dz, off = -x * dz + z * dx;
        if (moved.has(q) || out < -0.5 || out > MOUTH || Math.abs(off) > r.width / 2) continue;
        const side = off < 0 ? -1 : 1;
        const near = data.roads.filter((o) => o?.points?.some((v, i) => i > 0 && segDist(end[0], end[1], o.points[i - 1], v) < 30));
        const pools = water.filter((a) => a.polygon[0].some((v) => dist(v, end) < 200)), wet = (x: number, z: number) => pools.some((a) => inPoly(a.polygon, x, z));
        const gap = (x: number, z: number) => Math.min(...near.map((o) => Math.min(...o.points.slice(1).map((v, i) => segDist(x, z, o.points[i], v))) - o.width / 2));
        const others = data.props.filter((t) => t !== q && t?.at && Math.abs(t.at[0] - end[0]) < 10 && Math.abs(t.at[1] - end[1]) < 10);
        search: for (const back of [0, 0.3, 0.6, 0.9]) for (let o = r.width / 2 + ROOM; o < r.width / 2 + 4; o += 0.2) for (const s of [side, -side]) {
          const X = end[0] + dx * (out + back) - dz * o * s, Z = end[1] + dz * (out + back) + dx * o * s;
          if (gap(X, Z) < ROOM || wet(X, Z) || wet(X - dx * 1.2, Z - dz * 1.2)) continue;
          if (others.some((t) => dist(t.at, [X, Z]) < 1.2)) continue;
          if (data.buildings?.some((b) => b?.polygon?.[0]?.length >= 3 && Math.abs(b.polygon[0][0][0] - X) < 300 && Math.abs(b.polygon[0][0][1] - Z) < 300 && inPoly(b.polygon, X, Z))) continue;
          moved.set(q, [X, Z]);
          break search;
        }
      }
    }
  }
  if (moved.size) data.props = data.props.map((q) => (moved.has(q) ? { ...q, at: moved.get(q)! } : q));
}
