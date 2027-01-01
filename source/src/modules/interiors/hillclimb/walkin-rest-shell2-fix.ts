
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { bevelEntries, sinking } from '../climb/sidegrade.ts';
import { pinExits, type Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { moveFloors, seatedOf } from '../ewperf/cause-seat.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import { groundFloor, type Exit } from '../plan.ts';
import type { RestFix, Staging } from './walkin-rest.ts';
import { makeRoom } from './walkin-rest-shell2-rooms.ts';
import { HOUSES, type Sill } from './walkin-rest-shell2-table.ts';
import { carryOver } from './walkin-rest-shell2-way.ts';

type Planned = { R: Ready; f: InteriorFloor; st: Staged; door: Entrance };
interface Walker { kinds?: { exit(h: Planned, e: Entrance): Exit | undefined } }

const NONE = { n: 0, riser: 0, tread: 0 };

export const sillFor = (doors: readonly Sill[], at: XZ) => doors.find(([x, z]) => Math.abs(x - at[0]) < 0.08 && Math.abs(z - at[1]) < 0.08);

function exitsOf(s: Staging): [Entrance, Exit][] {
  const K = (globalThis as { __inwalk?: Walker }).__inwalk?.kinds, out: [Entrance, Exit][] = [];
  for (const e of s.R.ents) {
    if (!e?.at || s.O.floorBehind(s.R, e) !== s.f) continue;
    const x = K ? K.exit({ R: s.R, f: s.f, st: s.st, door: e }, e) : s.O.exitFor(s.plan, e);
    if (x) out.push([e, x]);
  }
  return out;
}

function* lay(s: Staging): Generator<void, void> {
  const H = HOUSES[s.R.b.id], { plan, y, st } = s;
  if (!H || s.f !== groundFloor(s.R.L) || s.R.units.length || st.homes.length) return;
  const pins = exitsOf(s), drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>();
  for (const [e, x] of pins) {
    const q = sillFor(H.doors, e.at);
    if (!q || s.laid.has(x)) continue;
    const rise = y - q[2], a = Math.abs(rise), kind = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
    s.laid.set(x, { outY: q[2], inY: y, steps: NONE, kind });
    if (kind === 'sill') ups.set(x, -rise);
    if (kind === 'none') { drops.set(x, rise); widths.set(x, q[3]); }
  }
  bevelEntries(plan, ups);
  if (!drops.size) return;
  pinExits(plan, pins);
  const left = new Map<Exit, string>();
  const wells: Well[] = yield* sinking(plan, drops, { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs, widths }, left);
  for (const w of wells) {
    const h = { outY: y - w.drop, inY: y, steps: { n: w.n, riser: w.rise, tread: w.tread, width: w.width } };
    s.laid.set(w.exit, { ...h, kind: 'steps' });
    tellDoorHeight(w.exit, h);
  }
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}

const fix: RestFix = {
  only: Object.keys(HOUSES),
  ready({ ctx, b, L, generated, base }) {
    const want = HOUSES[b.id]?.floor, f = L.floors?.length ? groundFloor(L) : undefined;
    if (!f || seatedOf(f) || L.floors.some((q) => q.rooms.some((r) => r.home))) return;
    makeRoom(b.id, f);
    if (want === undefined) return;
    const by = want - (base + f.y);
    if (Math.abs(by) > 0.005) moveFloors(ctx, b, L, generated, by);
  },
  after: lay,
  fitted(d, st) { carryOver(d, st.plan, st.y); },
};
export default fix;
