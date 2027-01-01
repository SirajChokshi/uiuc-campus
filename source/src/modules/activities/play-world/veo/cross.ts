import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { awaitErrand } from '../../njobs/veohandoff.ts';
import type { PackHost } from '../../packs.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import { calm, toPath } from '../../packs/veo/route.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { offered } from '../hooks.ts';
import { questWorld, type QuestSet, type SetOpts } from '../index.ts';
import { CROSS_KEY, START_KEY, startSet } from './errand.ts';
import { beyond, borrow, fixture, spare } from './keep.ts';

export function startBike(ctx: Ctx, rides: Rides, set: QuestSet, path: Path, ahead = false): Vehicle {
  const vs = ctx.services.vehicles, p0 = path.sample(0).at, yaw = kit.yawTo(p0, path.sample(10).at);
  return borrow(ctx, rides, set, p0, yaw, {
    reach: 18, ahead, lock: ahead,
    place: () => ({ at: [0, 5, 10, 15].map((k) => path.sample(k).at).find((q) => !vs.near(q[0], q[1], 1.5).length) ?? p0, yaw }),
  });
}

export function startFixture(h: PackHost, rides: Rides, path: Path, activity: string, more?: (set: QuestSet, h: PackHost) => void) {
  fixture(h, startSet(path.sample(0).at), activity, (set, q) => { awaitErrand(q, set, startBike(q.ctx, rides, set, path, true)); more?.(set, q); });
}

export const takeStart = (ctx: Ctx, path: Path) => { const w = questWorld(ctx), s = w.find(START_KEY); return s?.held ? s : w.take(startSet(path.sample(0).at)); };
export function mountBike(ctx: Ctx, rides: Rides, path: Path) {
  const set = takeStart(ctx, path), v = startBike(ctx, rides, set, path);
  spare(ctx, rides, set, 1);
  return v;
}

export function courseSet(paths: Path[]): SetOpts {
  const pts: XZ[] = [];
  paths.forEach((p, i) => { const l: XZ[] = []; for (let k = 0; k <= p.length; k += 40) l.push(p.sample(k).at); l.push(p.sample(p.length).at); pts.push(...(i % 2 ? l.reverse() : l)); });
  return { key: CROSS_KEY, area: beyond(pts[0], pts), layout: '1', indoor: false };
}

export function openCourse(ctx: Ctx, paths: Path[]) {
  const w = questWorld(ctx);
  return w.find(CROSS_KEY) ? null : w.take(courseSet(paths));
}

export function calmCourse(h: PackHost, paths: Path[]) {
  takeStart(h.ctx, paths[0]);
  const set = questWorld(h.ctx).take(courseSet(paths));
  for (const p of paths) calm(h.ctx, set, p, h.sites, 0.15, 0.3);
  return set;
}

export function calmAll(ctx: Ctx | undefined) {
  const has = ctx?.services ? offered(ctx) : null;
  return has?.traffic && has.peds ? { traffic: 1, crowd: 1 } : { traffic: 0.15, crowd: 0.3 };
}

export function onward(sites: Sites, at: XZ, yaw: number): Path | null {
  const g = sites.graph('bike');
  if (g.empty) return null;
  let n = g.nearest(at), dx = -Math.sin(yaw), dz = -Math.cos(yaw), len = 0;
  if (dist(g.nodes[n].at, at) > 40) return null;
  const pts: XZ[] = [at, g.nodes[n].at], seen = new Set([n]);
  while (len < 250) {
    const here = g.nodes[n].at;
    let best = -1, top = -0.2;
    for (const e of g.nodes[n].edges) {
      if (seen.has(e.to) || e.len < 0.1) continue;
      const q = g.nodes[e.to].at, k = ((q[0] - here[0]) * dx + (q[1] - here[1]) * dz) / e.len;
      if (k > top) { top = k; best = e.to; }
    }
    if (best < 0) break;
    const q = g.nodes[best].at, d = dist(here, q);
    dx = (q[0] - here[0]) / d; dz = (q[1] - here[1]) / d; len += d;
    pts.push(q); seen.add(best); n = best;
  }
  return len > 40 ? toPath(pts) : null;
}
