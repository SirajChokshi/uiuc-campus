import type { XZ } from '../../../core/data.ts';
import type { FloorSurvey } from '../../interiors/api.ts';
import type { AnchorPlace } from '../api.ts';
import { beside, dist, yawTo } from '../grid.ts';
import type { Hall } from '../rooms.ts';

type Spot = NonNullable<AnchorPlace['spot']>;
type Way = FloorSurvey['ways'][number];

const climbs = (w: Way) => !!(w.up || w.down);
const OFF = 1.9, PATCH = 1.5;

export function hidden(s: Spot, ways: readonly Way[]) {
  return ways.some((w) => dist(w.at, s.at) <= w.radius && (climbs(w) || !s.fore));
}

export function stepAside(s: Spot, hall: Hall): Spot {
  const ways = hall.survey.ways.filter((w) => dist(w.at, s.at) < w.radius + 6);
  if (!hidden(s, ways)) return s;
  const W = hall.W, k0 = W.idx(s.at[0], s.at[1]);
  if (!W.open(k0)) return s;
  const room = W.g.room[k0], part = W.part[k0], reach = dist(s.at, s.look);
  const fits = (q: XZ) => ways.every((w) => dist(w.at, q) >= (climbs(w) ? w.radius + 0.5 : Math.min(OFF, w.radius + 0.5)) && dist(w.land ?? w.at, q) > 1);
  const seen = (q: XZ) => W.sight(q, beside(s.look, yawTo(s.look, q), Math.min(0.9, dist(q, s.look))));
  for (const far of [2.4, 3.6]) {
    let best: XZ | null = null, cost = Infinity;
    for (let x = -far; x <= far; x += 0.2) for (let z = -far; z <= far; z += 0.2) {
      const k = W.idx(s.at[0] + x, s.at[1] + z);
      if (!W.open(k) || W.g.room[k] !== room || W.part[k] !== part || W.taken(k)) continue;
      const q = W.at(k), gap = dist(q, s.look);
      if (gap > Math.max(far, reach + 0.6) || gap < 0.8 || !fits(q)) continue;
      const turn = Math.cos(yawTo(s.look, q) - yawTo(s.look, s.at));
      const c = dist(q, s.at) + Math.abs(gap - reach) + (1 - turn) * 1.5 + (W.room(k) < 0.2 ? 0.8 : 0);
      if (c < cost && seen(q)) { cost = c; best = q; }
    }
    if (!best) continue;
    const at = best, shared = ways.some((w) => !climbs(w) && dist(w.at, at) < w.radius + 0.3);
    const out: Spot = { ...s, at, yaw: yawTo(at, s.look) };
    if (shared) {
      out.fore = true;
      out.radius = Math.max(1.1, Math.min(PATCH, ...ways.map((w) => dist(w.land ?? w.at, at) - 0.1)));
    } else delete out.fore;
    return out;
  }
  return s;
}
