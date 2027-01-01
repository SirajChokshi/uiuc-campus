
import type { Entrance } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { bevelEntries, sinking } from '../climb/sidegrade.ts';
import { pinExits, wellsOf } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { doorsHere, moveFloors, seatedOf, sillOf } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { LEVEL, SILL, type Laid } from '../ewperf/raised-steps.ts';
import { groundFloor, type Exit } from '../plan.ts';
import { doorsOn } from './walkin-rest-beside1-doors.ts';
import { BESIDE, measuredAt, type Beside } from './walkin-rest-beside1-table.ts';
import { straightWell } from './walkin-rest-beside1-well.ts';
import type { Layout, RestFix, Staging } from './walkin-rest.ts';

const FURTHEST = 2;
const TRUST = 0.5;
const NONE = { n: 0, riser: 0, tread: 0 };

const street = (f: InteriorFloor) => !f.basement && f.level >= 0 && !f.under?.length;

export function lowerTo({ ctx, host, b, L, generated, base }: Layout, to: number) {
  const f = L.floors?.length ? groundFloor(L) : undefined;
  if (!f || !street(f) || seatedOf(f) || host.homesIn?.has(b.id) || host.editors?.has(b.id)) return;
  if ([...(host.requests?.values() ?? [])].some((r) => r.buildingId === b.id)) return;
  const by = to - (base + f.y);
  if (by < -0.005 && by > -FURTHEST) moveFloors(ctx, b, L, generated, by);
}

function outside(s: Staging, B: Beside | undefined, d: Doorway) {
  const sill = sillOf(s.ctx, d.b, d.door, d.e), known = measuredAt(B, d.door.at);
  if (sill.drawn) return sill.y;
  return known !== undefined && Math.abs(known - sill.y) < TRUST ? known : sill.y;
}

export function* stepsOn(s: Staging, B?: Beside): Generator<void, void> {
  const { ctx, O, R, f, st, plan, y } = s, { b } = R;
  if (!street(f) || R.units?.length || st.homes?.length || s.laid.size || wellsOf(plan).length || !plan.exits?.length) return;
  const first = b.entrances?.[0] ?? R.ents[0];
  if (first) doorsHere(ctx, b, first);
  const found = doorsOn(s), doors = found.all();
  yield;
  const drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>(), left = new Map<Exit, string>();
  for (const d of doors) {
    const outY = outside(s, B, d), rise = y - outY, a = Math.abs(rise), kind: Laid['kind'] = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
    s.laid.set(d.exit, { outY, inY: y, steps: NONE, kind });
    widths.set(d.exit, d.width);
    if (kind === 'sill') ups.set(d.exit, -rise);
    else if (kind === 'none') drops.set(d.exit, rise);
  }
  bevelEntries(plan, ups);
  if (!drops.size) return;
  const pins: [Entrance, Exit][] = [];
  for (const e of [...R.ents, ...found.exits.keys()]) { const x = e?.at && O.exitFor(plan, e); if (x) pins.push([e, x]); }
  pinExits(plan, pins);
  const keeps = () => {
    const now = new Set(found.all().map((d) => d.exit));
    return doors.every((d) => now.has(d.exit));
  };
  const wells = yield* sinking(plan, drops, { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs, widths, keeps }, left);
  for (const w of wells) {
    const L = s.laid.get(w.exit)!;
    L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
    tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
  }
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}

const stairsOf = new WeakMap<object, Staging['st']['stairs']>();

const fix: RestFix = {
  only: Object.keys(BESIDE),
  ready(l) { const B = BESIDE[l.b.id]; if (B) lowerTo(l, B.floor); },
  *after(s) {
    stairsOf.set(s.plan, s.st.stairs);
    yield* stepsOn(s, BESIDE[s.R.b.id]);
  },
  well(u) { return straightWell(u.plan, u.exit, u.drop, u.width, stairsOf.get(u.plan) ?? [], u.others); },
};
export default fix;
