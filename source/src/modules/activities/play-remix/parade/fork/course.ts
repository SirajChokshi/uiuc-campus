import type { XZ } from '../../../../../core/data.ts';
import { dist, Path, type CoursePoint } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import type { Sites } from '../../../sites.ts';
import type { OnRoute } from '../api.ts';
import { onRoute, smooth } from '../route.ts';

export interface LapGate extends OnRoute { r: number; gold?: XZ; gr: number }
export interface Course { path: Path; gates: LapGate[] }

const tidy = (pts: CoursePoint[]) => pts.filter((q, i) => !i || dist(q.at, pts[i - 1].at) > 1.5);

export function beyond(sites: Sites, route: Path, want: number): CoursePoint[] {
  const g = sites.graph('car');
  if (g.empty) return [];
  const end = route.sample(route.length), back = route.sample(route.length - 20).at;
  let n = g.nearest(end.at);
  if (n < 0) return [];
  const seen = new Set<number>();
  for (let u = Math.max(0, route.length - 400); u < route.length - 12; u += 5) seen.add(g.nearest(route.sample(u).at));
  if (dist(g.nodes[n].at, end.at) > 20 && route.project(g.nodes[n].at).d < 8) {
    seen.add(n);
    const next = g.nodes[n].edges.filter((e) => !seen.has(e.to)).map((e) => e.to).sort((x, y) => dist(g.nodes[x].at, end.at) - dist(g.nodes[y].at, end.at))[0];
    if (next === undefined || dist(g.nodes[next].at, end.at) > 320) return [];
    n = next;
  } else if (dist(g.nodes[n].at, end.at) > 40) return [];
  seen.delete(n);
  const lead = dist(g.nodes[n].at, end.at);
  const t = g.tree(n, want + 200, seen, 60);
  let best = -1, low = Infinity;
  for (const [m, l] of t.len) {
    const len = l + lead;
    if (len < 50 || !sites.inBounds(g.nodes[m].at, 30)) continue;
    const P = g.nodes[m].at, d = dist(P, end.at) || 1;
    const ahead = ((P[0] - end.at[0]) * end.dx + (P[1] - end.at[1]) * end.dz) / d;
    const v = Math.abs(len - want) / 30 - ahead * 2 + (t.cost.get(m)! - l) / 60;
    if (v < low) { low = v; best = m; }
  }
  if (best < 0) return [];
  const ids = t.pathTo(best);
  if (ids.some((i) => seen.has(i))) return [];
  let pts = g.toPath(ids).points;
  while (pts.length && dist(pts[0].at, back) < 22) pts = pts.slice(1);
  if (!pts.length) return [];
  const raw = new Path(tidy([{ at: end.at, width: end.width }, ...pts]));
  if (raw.project(back).d < 10) return [];
  if (kit.cutBacktracks(raw).length < raw.length - 5) return [];
  const cut = raw.length > want ? kit.trim(raw, 0, want) : raw;
  for (let u = 12; u < cut.length - 12; u += 8) if (kit.bendAt(cut, u, 12) > 1.5) return u > 70 ? kit.trim(cut, 0, u - 10).points.slice(1) : [];
  return cut.points.slice(1);
}

export function makeCourse(sites: Sites, route: Path, start: number): Course {
  const own = route.length - start;
  const more = beyond(sites, route, clamp(370 - own, 150, 230));
  const path = smooth(new Path(tidy([...kit.trim(route, start, route.length).points, ...more])), 2);
  const a = 40, b = path.length - (more.length ? 40 : 8), n = clamp(Math.round((b - a) / 40) + 1, 5, 8);
  const gates: LapGate[] = [];
  for (let i = 0; i < n; i++) {
    let u = a + ((b - a) * i) / (n - 1);
    if (i < n - 1) for (const d of [0, 5, -5, 10, -10]) if (kit.bendAt(path, u + d, 8) < 0.2) { u += d; break; }
    const q = onRoute(path, u), room = clamp(q.width / 2 - 2.2, 0, 3.6), sgn = i % 2 ? 1 : -1;
    if (i === n - 1) gates.push({ ...q, r: Math.max(6, q.width / 2 + 1), gr: 0 });
    else if (i % 3 === 1 && room >= 2.4) gates.push({ ...q, at: local(q.at, q.yaw, 0, -sgn * room * 0.5), r: 4, gold: local(q.at, q.yaw, 0, sgn * room), gr: 2.3 });
    else gates.push({ ...q, at: local(q.at, q.yaw, 0, sgn * room * 0.8), r: 3.6, gr: 0 });
  }
  return { path, gates };
}
