import type { XZ } from '../../../core/data.ts';
import { dist, Path } from '../graph.ts';
import type { Rng, Roads, Stop } from '../packs/jobs/roads.ts';

type Find = NonNullable<Parameters<Roads['find']>[4]>;

export function wayBetween(roads: Roads, a: XZ, b: XZ): Path | null {
  let pts: XZ[] = [];
  try { pts = roads.router?.(a, b) ?? []; } catch { pts = []; }
  if (pts.length < 2) {
    pts = roads.sites.graph('legal').route(a, b)?.points.map((q) => q.at) ?? [];
    const behind = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) < 0;
    if (pts.length > 1 && behind(a, pts[0], pts[1])) pts.shift();
    if (pts.length > 1 && behind(b, pts[pts.length - 1], pts[pts.length - 2])) pts.pop();
    if (!pts.length) pts = [a, b];
  }
  if (pts.length < 2) return null;
  const all = [a, ...pts, b].filter((p, i, q) => !i || dist(p, q[i - 1]) > 1);
  return all.length > 1 ? new Path(all.map((at) => ({ at, width: 8 }))) : null;
}

const heading = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

export function doublesBack(into: Path, out: Path) {
  const end = into.points[into.points.length - 1].at, u = heading(into.sample(into.length - 25).at, end), v = heading(out.points[0].at, out.sample(25).at);
  return u[0] * v[0] + u[1] * v[1] < -0.3;
}

export function findOnward(roads: Roads, came: XZ, at: XZ, near: number, far: number, rng: Rng, o: Find): Stop | null {
  const into = o.rough ? null : wayBetween(roads, came, at);
  if (!into) return roads.find(at, near, far, rng, o);
  const u = heading(into.sample(into.length - 25).at, at);
  let probes = 16;
  const onward = (s: Stop) => {
    if (probes <= 0) return false;
    probes--;
    const out = wayBetween(roads, at, s.center);
    return !!out && !doublesBack(into, out) && out.length < far * 1.35 + 60;
  };
  const found = roads.find(at, near, far, rng, { ...o, anchor: undefined, accept: onward });
  if (found) return found;
  const mid = (near + far) / 2, ahead: XZ = [at[0] + u[0] * mid * 0.6, at[1] + u[1] * mid * 0.6];
  probes = 10;
  const more = roads.find(ahead, 0, mid * 0.6, rng, { kinds: o.kinds, homes: o.homes, rough: true, accept: (s) => {
    const d = dist(at, s.center);
    return d > near * 0.7 && (o.avoid ?? []).every((q) => dist(q, s.lane) > 70) && onward(s);
  } });
  if (more) { more.leg = roads.length(at, more.center); return more; }
  return roads.find(at, near, far, rng, o);
}
