import type { Entrance } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { sinking } from '../climb/sidegrade.ts';
import { keepWells, pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Exit } from '../plan.ts';
import { layWells } from './walkin-rest-run.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const GARAGES = new Set(['osm:way/406509774', 'osm:way/402079664']);

function apron(s: Staging, e: Entrance) {
  const q = sillsOf(s.R.L)?.find((k) => k.e === e) ?? sillOf(s.ctx, s.R.b, e);
  const [nx, nz] = q.drawn ? [q.nx, q.nz] : yawForward(e.yaw);
  return s.O.ground(q.x + nx * 0.35, q.z + nz * 0.35);
}

function* garages(s: Staging): Generator<void, void> {
  const { plan, st, O, R } = s, by = new Map<Exit, Entrance[]>();
  for (const e of R.ents) {
    if (e.kind !== 'garage' || O.floorBehind(R, e) !== s.f) continue;
    const x = O.exitFor(plan, e);
    if (x && !s.laid.has(x) && !wellOf(plan, x)) by.set(x, [...(by.get(x) ?? []), e]);
  }
  if (!by.size) return;
  const drops = new Map<Exit, number>(), widths = new Map<Exit, number>();
  for (const [x, es] of by) {
    const y = es.reduce((t, e) => t + apron(s, e), 0) / es.length, drop = s.y - y;
    if (Math.abs(drop) > 0.1 && Math.abs(drop) < 1.5) { drops.set(x, drop); widths.set(x, x.door.w); }
  }
  if (!drops.size) return;
  pinExits(plan, R.ents.flatMap((e): [Entrance, Exit][] => { const x = O.exitFor(plan, e); return x ? [[e, x]] : []; }));
  const had = [...wellsOf(plan)];
  const made: Well[] = yield* sinking(plan, drops, { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs, widths });
  if (!made.length) return;
  keepWells(plan, had);
  layWells(s, made);
}

const fix: RestFix = {
  only: [...GARAGES],
  after: (s) => garages(s),
  paired(h, doors: Doorway[]) {
    for (const d of doors) {
      const w = wellOf(h.st.plan, d.exit);
      if (!w || d.door.kind !== 'garage') continue;
      const steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
      tellDoorHeight(d, { outY: h.st.y - w.drop, inY: h.st.y, steps });
    }
  },
};
export default fix;
