
import type { Entrance } from '../../../core/data.ts';
import { addWells } from '../climb/sidegrade.ts';
import { bevelsOf, keepBevels, pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { sillOf } from '../ewperf/cause-seat.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { depth } from '../ewperf/inwalk-way.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import type { Exit } from '../plan.ts';
import { fitGarageWell } from './walkin-rest-garage1-well.ts';
import { clearStalls } from './walkin-rest-garages-draw.ts';
import { lowerGarage } from './walkin-rest-garages-lower.ts';
import { fitRamp } from './walkin-rest-garages-ramp.ts';
import { BOARDWALK, PACIFICA, garageRebuilt } from './walkin-rest-garages-seat.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const NONE = { n: 0, riser: 0, tread: 0 };
const AHEAD = 0.35;
const isDrive = (e: Entrance) => e.kind === 'garage' || e.door === 'overhead';

function pin(s: Staging) {
  const pins: [Entrance, Exit][] = [];
  for (const e of s.R.ents) { const x = e?.at && s.O.exitFor(s.plan, e); if (x) pins.push([e, x]); }
  pinExits(s.plan, pins);
}

function level(s: Staging, x: Exit, outY: number, inY: number) {
  s.laid.set(x, { outY, inY, steps: NONE, kind: Math.abs(inY - outY) <= LEVEL ? 'level' : 'sill' });
  tellDoorHeight(x, { outY, inY, steps: NONE });
}

function boardwalk(s: Staging) {
  const { ctx, O, R, plan, y, st } = s;
  const drives = R.ents.filter(isDrive);
  const e = drives.find((q) => O.floorBehind(R, q) === s.f), x = e && O.exitFor(plan, e);
  if (!e || !x || plan.rooms[x.door.a]?.kind !== 'garage') return;
  const outY = sillOf(ctx, R.b, e).y, drop = y - outY;
  if (drop <= SILL) return;
  const low = new Set(plan.exits.filter((q) => q.door.a === x.door.a && isDrive(q.out)));
  pin(s);
  if (!lowerGarage(plan, x, drop, low, st.laid?.npcs)) { s.laid.set(x, { outY, inY: y, steps: NONE, kind: 'none', why: 'garage could not be lowered' }); return; }
  for (const q of low) level(s, q, outY, outY);
}

const walked = (s: Staging, d: Doorway) => s.O.ground(d.out.x + d.out.nx * AHEAD, d.out.z + d.out.nz * AHEAD);

function pacifica(s: Staging) {
  const { plan, y, st } = s, wells: Well[] = [];
  const drives = s.doors().filter((d) => isDrive(d.door) && plan.rooms[d.exit.door.a]?.kind === 'garage' && !wellOf(plan, d.exit));
  if (!drives.length) return;
  pin(s);
  const todo = drives.map((d) => ({ d, outY: walked(s, d) })).sort((p, q) => Math.abs(y - q.outY) - Math.abs(y - p.outY));
  for (const { d, outY } of todo) {
    const drop = y - outY;
    if (Math.abs(drop) <= LEVEL) { level(s, d.exit, outY, y); continue; }
    const r = fitRamp(plan, d.exit, drop, d.width, st.stairs, [...wellsOf(plan), ...wells], -depth(d.in, d.out.x, d.out.z));
    if (typeof r === 'string') {
      const w = fitGarageWell(plan, d.exit, drop, d.width, st.stairs, st.keep, [...wellsOf(plan), ...wells], plan.exits, -depth(d.in, d.out.x, d.out.z));
      if (typeof w === 'string') { s.laid.set(d.exit, { outY, inY: y, steps: NONE, kind: 'none', why: w }); continue; }
      clearStalls(plan, w.room, w.legs);
      wells.push(w);
      const h = { outY, inY: y, steps: { n: w.n, riser: w.rise, tread: w.tread, width: w.width } };
      s.laid.set(d.exit, { ...h, kind: 'steps' });
      tellDoorHeight(d.exit, h);
      continue;
    }
    clearStalls(plan, r.well.room, r.well.legs);
    wells.push(r.well);
    const h = { outY, inY: y, steps: NONE, ramp: { length: r.length, grade: r.grade, width: r.width } };
    s.laid.set(d.exit, { ...h, kind: 'steps' });
    tellDoorHeight(d.exit, h);
  }
  keepBevels(plan, bevelsOf(plan).filter((b) => !wells.some((w) => w.exit === b.exit)));
  if (wells.length) addWells(plan, wells, { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs });
}

const fix: RestFix = {
  only: [BOARDWALK, PACIFICA].filter(garageRebuilt),
  after(s) {
    if (s.f.basement || s.f.level < 0 || s.st.homes.length) return;
    if (s.R.b.id === BOARDWALK) boardwalk(s);
    else if (s.R.b.id === PACIFICA) pacifica(s);
  },
};
export default fix;
