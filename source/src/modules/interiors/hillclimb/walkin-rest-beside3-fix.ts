
import { moveFloors, seatedOf } from '../ewperf/cause-seat.ts';
import { groundFloor } from '../plan.ts';
import { layBeside } from './walkin-rest-beside3-steps.ts';
import { FLOORS } from './walkin-rest-beside3-table.ts';
import type { RestFix } from './walkin-rest.ts';

const MOST = 3;

const fix: RestFix = {
  only: Object.keys(FLOORS),
  ready({ ctx, b, L, generated, base }) {
    if (!L.floors?.length) return;
    const want = FLOORS[b.id], f = groundFloor(L);
    if (want === null) return;
    const by = want - (base + f.y);
    if (f.basement || seatedOf(f) || !(Math.abs(by) > 0.005 && Math.abs(by) < MOST)) return;
    moveFloors(ctx, b, L, generated, by);
  },
  after: layBeside,
};
export default fix;
