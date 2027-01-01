import type { Road, XZ } from '../../../core/data.ts';
import { dist, isStreet, Path, type Edge, type Obstacles, type RoadGraph } from '../nav.ts';

interface Walker { position: { x: number; z: number }; path: Path | null; s: number; goal: XZ; barred: boolean }

const WIDTH: Record<string, number> = { primary: 14, secondary: 12, tertiary: 10, residential: 8, busway: 7 };
const street = (e: Edge) => { const r: Road = e.road; return (isStreet(r) || r.kind === 'busway') && !r.tunnel; };

export function onStreet(roads: RoadGraph, x: number, z: number) {
  const s = roads.snap(x, z, 12, street);
  return !!s && s.dist < (s.edge.road.width || WIDTH[s.edge.road.kind] || 8) / 2;
}

export function exposure(roads: RoadGraph, pts: XZ[]) {
  let total = 0, run = 0, longest = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(l / 2));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      if (onStreet(roads, ax + (bx - ax) * t, az + (bz - az) * t)) { total += l / n; run += l / n; longest = Math.max(longest, run); } else run = 0;
    }
  }
  return { total, longest };
}

export function walkBeat(c: Walker, cx: number, cz: number, r: number, walks: RoadGraph, roads: RoadGraph, obs: Obstacles, rng: () => number) {
  const { x, z } = c.position, from = walks.snap(x, z, 25);
  if (!from || !obs.clear(x, z, from.x, from.z, 0.35)) return false;
  const comp = walks.comp(from.edge);
  let best: XZ[] | null = null, low = Infinity;
  for (let i = 0, tried = 0; i < 10 && tried < 5; i++) {
    const a = rng() * Math.PI * 2, k = r * (0.4 + rng() * 0.6);
    const to = walks.snap(cx + Math.cos(a) * k, cz + Math.sin(a) * k, 30, (e) => walks.comp(e) === comp);
    if (!to) continue;
    const d = dist(x, z, to.x, to.z);
    if (d < 10 || !obs.free(to.x, to.z, 0.5) || onStreet(roads, to.x, to.z)) continue;
    tried++;
    const way = walks.route(from, to);
    if (way.length < 2) continue;
    const pts: XZ[] = from.dist > 0.5 ? [[x, z], ...way] : way;
    const len = new Path(pts).len;
    if (len > Math.max(60, d * 2.2)) continue;
    const { total, longest } = exposure(roads, pts);
    if (longest > 22) continue;
    const score = total * 4 + (len - d) * 0.5;
    if (score < low) { low = score; best = pts; }
    if (total === 0) break;
  }
  if (!best) return false;
  for (let i = 1; i < best.length; i++) if (obs.crosses(best[i - 1][0], best[i - 1][1], best[i][0], best[i][1], false)) return false;
  c.path = new Path(best); c.s = 0; c.goal = best[best.length - 1]; c.barred = false;
  return true;
}
