
import { moveFloors, seatedOf } from '../ewperf/cause-seat.ts';
import { groundFloor } from '../plan.ts';
import { layBeside } from './walkin-rest-beside2-steps.ts';
import { TABLE } from './walkin-rest-beside2-table.ts';
import type { Layout, RestFix } from './walkin-rest.ts';

const FURTHEST = 4;

function seat({ ctx, host, b, L, generated, base }: Layout) {
  const C = TABLE[b.id];
  if (!C || !L.floors?.length || seatedOf(L.floors[0]) || host.homesIn?.has(b.id)) return;
  if (L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'))) return;
  const f = groundFloor(L);
  if (f.basement || f.level < 0 || f.under?.length) return;
  const by = C.y - (base + f.y);
  if (Math.abs(by) > FURTHEST) return;
  moveFloors(ctx, b, L, generated, Math.abs(by) < 0.005 ? 0 : by);
}

const fix: RestFix = {
  only: Object.keys(TABLE),
  layout: seat,
  after(s) {
    const C = TABLE[s.R.b.id];
    if (C && s.f === groundFloor(s.R.L)) return layBeside(s, C);
  },
};
export default fix;
