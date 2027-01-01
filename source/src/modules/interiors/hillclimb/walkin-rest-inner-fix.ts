import type { XZ } from '../../../core/data.ts';
import { sillsOf, type Sill } from '../ewperf/cause-seat.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { slideSideDoors } from './walkin-rest-inner-doors.ts';
import type { RestFix } from './walkin-rest.ts';

export const PASSAGES: Record<string, { at: XZ; from: number; width: number }> = {
  'osm:way/137480108': { at: [146.5, 700.0], from: 3.3, width: 1.4 },
  'osm:way/563118962': { at: [-1328.8, 1492.4], from: 2.7, width: 1.1 },
};

export const LIFTS: Record<string, number> = {
  'osm:way/597408597': 0.04,
};

export const KERBED: Record<string, XZ[]> = {
  'osm:way/1553406485': [[-1474.9, 2340.1], [-1475.1, 2361.9]],
  'overture:-1442_2579': [[-1440.1, 2584.1]],
};

const near = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;

export function groundSills(sills: Sill[], at: XZ[], y: number, ground: (x: number, z: number) => number) {
  for (const s of sills) {
    if (!at.some((p) => near(p, s.e.at))) continue;
    const g = ground(s.x + s.nx * 0.35, s.z + s.nz * 0.35);
    if (Number.isFinite(g) && s.y - g > SILL && Math.abs(y - g) <= SILL) s.y = g;
  }
}

const fix: RestFix = {
  only: [...Object.keys(PASSAGES), ...Object.keys(LIFTS), ...Object.keys(KERBED)],
  seat(c) {
    const by = LIFTS[c.b.id];
    return by === undefined ? undefined : c.want + by;
  },
  plan({ R, O, f, plan, y }) {
    const p = PASSAGES[R.b.id];
    if (!p) return;
    const s = sillsOf(R.L)?.find((q) => near(q.e.at, p.at)), e = s?.e ?? R.ents.find((q) => near(q.at, p.at));
    if (!e || O.floorBehind(R, e) !== f || (s && Math.abs(y - s.y) <= SILL)) return;
    const exit = O.exitFor(plan, e);
    if (exit) slideSideDoors(plan, exit, p.from, p.width);
  },
  before({ R, O, y }) {
    const at = KERBED[R.b.id], sills = at && sillsOf(R.L);
    if (sills) groundSills(sills, at, y, (x, z) => O.ground(x, z));
  },
};
export default fix;
