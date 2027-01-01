
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist, Path, type Obstacles, type RoadGraph } from '../nav.ts';
import { onMission } from '../people-soak/mission.ts';

export const ROOM = 9, AWAY = 30;

interface Walker { position: { x: number; z: number }; path: Path | null; s: number; goal: XZ; barred: boolean; repath: number; timer: number }
interface Ground { walks: RoadGraph; obs: Pick<Obstacles, 'clear' | 'free'> }

export function busy(ctx: Ctx) {
  const S = ctx.services;
  return onMission(S.activities) && !((S.police?.level ?? 0) > 0);
}

function intrudes(c: Walker, p: { x: number; z: number }) {
  const path = c.path;
  if (!path || c.s >= path.len - 0.4) return true;
  const d0 = dist(c.position.x, c.position.z, p.x, p.z);
  for (let s = c.s + 2; s < Math.min(path.len, c.s + 16) + 2; s += 2) {
    const q = path.at(s), d = dist(q.x, q.z, p.x, p.z);
    if (d < Math.min(ROOM - 2, d0 - 0.5) || (s > path.len && d < ROOM)) return true;
  }
  return false;
}

export function aside(G: Ground, x: number, z: number, px: number, pz: number): XZ[] | null {
  const a0 = Math.atan2(z - pz, x - px), from = G.walks.snap(x, z, 12);
  for (const t of [0, 0.6, -0.6, 1.2, -1.2]) {
    const tx = px + Math.cos(a0 + t) * AWAY, tz = pz + Math.sin(a0 + t) * AWAY;
    const to = from && G.walks.snap(tx, tz, 15, (e) => G.walks.comp(e) === G.walks.comp(from.edge));
    if (from && to && dist(to.x, to.z, px, pz) > ROOM + 8 && G.obs.clear(x, z, from.x, from.z, 0.35)) {
      const way = G.walks.route(from, to);
      if (way.length > 1) {
        const pts: XZ[] = [[x, z], ...way], path = new Path(pts), q = path.at(Math.min(8, path.len));
        if (path.len < 70 && dist(q.x, q.z, px, pz) > dist(x, z, px, pz)) return pts;
      }
    }
  }
  for (const r of [18, 10]) for (const t of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
    const tx = x + Math.cos(a0 + t) * r, tz = z + Math.sin(a0 + t) * r;
    if (dist(tx, tz, px, pz) > ROOM + 2 && G.obs.free(tx, tz, 0.5) && G.obs.clear(x, z, tx, tz, 0.4, true)) return [[x, z], [tx, tz]];
  }
  return null;
}

export function berth(ctx: Ctx, c: Walker, p: { x: number; z: number }, dp: number, G: Ground): number {
  if (dp > ROOM + 6 || !busy(ctx)) return -1;
  const going = !!c.path && c.s < c.path.len - 0.4;
  if (c.repath <= 0) {
    c.repath = 0.8;
    if ((going || dp < ROOM) && intrudes(c, p)) {
      const pts = aside(G, c.position.x, c.position.z, p.x, p.z);
      if (pts) { c.path = new Path(pts); c.s = 0; c.goal = pts[pts.length - 1]; c.barred = false; return 1.6; }
      if (dp < ROOM) c.path = null;
      c.repath = 2;
    }
  }
  if (c.path && c.s < c.path.len - 0.4) return 1.6;
  return dp < ROOM ? 0 : -1;
}
