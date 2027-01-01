
import type { Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { bevelEntries } from '../climb/sidegrade.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { pinExits, wellOf } from '../climb/sidegrade-well.ts';
import { panelExit, panelOf } from '../ewperf/cause-seat-door.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { moveFloors, seatedOf } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import { groundFloor, type Exit } from '../plan.ts';
import { clearEastPassage, faceSidePortal, sendUp } from './walkin-rest-shell5-layout.ts';
import { rampRow, type Row } from './walkin-rest-shell5-ramp.ts';
import { layFlights } from './walkin-rest-shell5-steps.ts';
import { BARN, CHURCH, OBSERVATORY, SEATS, sillAt } from './walkin-rest-shell5-table.ts';
import { overSteps } from './walkin-rest-shell5-way.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const NONE = { n: 0, riser: 0, tread: 0 };
const MOST = SILL - 0.001;
let world: Ctx | undefined;

function doorsOf(s: Staging) {
  const { O, R, f, plan } = s, seat = SEATS[R.b.id], out = new Map<Exit, { y: number; width: number; turn?: boolean }>(), pins: [Entrance, Exit][] = [];
  for (const q of seat.doors) {
    const e = R.ents.find((k) => k?.at && sillAt(seat, k.at) === q);
    if (!e || O.floorBehind(R, e) !== f) continue;
    const x = O.exitFor(plan, e);
    if (!x || s.st.ways.some((w) => w.exit === x)) continue;
    pins.push([e, x]);
    if (!out.has(x)) out.set(x, { y: q.y, width: Math.min(q.width, x.door.w), turn: q.turn });
  }
  return { out, pins };
}

const fix: RestFix = {
  only: Object.keys(SEATS),

  layout(l) {
    world = l.ctx;
    const seat = SEATS[l.b.id], g = l.L.floors?.length ? groundFloor(l.L) : undefined;
    if (!g || seatedOf(g)) return;
    if (l.b.id === BARN && !l.generated) sendUp(l, seat);
    if (l.b.id === OBSERVATORY && !l.generated) clearEastPassage(l.L);
    if (l.b.id === CHURCH && !l.generated) faceSidePortal(g);
    moveFloors(l.ctx, l.b, l.L, l.generated, seat.y - (l.base + g.y));
  },

  plan({ O, R, f, plan }) {
    const seat = SEATS[R.b.id];
    for (const e of R.ents) {
      if (!e?.at || !sillAt(seat, e.at) || O.floorBehind(R, e) !== f) continue;
      const x = O.exitFor(plan, e), c = x && cutOf(x);
      if (c && panelOf(c)) panelExit(c, 0);
    }
  },

  *after(s) {
    const { plan, y, st, O, R } = s, { out, pins } = doorsOf(s);
    if (!out.size) return;
    const drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>(), left = new Map<Exit, string>(), turn = new Set<Exit>();
    for (const [x, q] of out) {
      const rise = y - q.y, a = Math.abs(rise), kind = a <= LEVEL ? 'level' : a <= MOST ? 'sill' : 'none';
      s.laid.set(x, { outY: q.y, inY: y, steps: NONE, kind });
      tellDoorHeight(x, { outY: q.y, inY: y });
      widths.set(x, q.width);
      if (q.turn) turn.add(x);
      if (kind === 'none') drops.set(x, rise); else if (kind === 'sill') ups.set(x, -rise);
    }
    bevelEntries(plan, ups);
    if (!drops.size) return;
    for (const e of R.ents) { const x = e?.at && O.exitFor(plan, e); if (x && !pins.some(([k]) => k === e)) pins.push([e, x]); }
    pinExits(plan, pins);
    const before = s.doors().map((d) => d.e);
    const keeps = () => { const now = new Set(s.doors().map((d) => d.e)); return before.every((e) => now.has(e)); };
    const wells = yield* layFlights(s, drops, widths, keeps, left, turn);
    for (const w of wells) {
      const L = s.laid.get(w.exit)!;
      L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
      tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
    }
    for (const [x, why] of left) s.laid.get(x)!.why = why;
  },

  fitted(d, st) {
    if (wellOf(st.plan, d.exit)) overSteps(d, st.plan, st.y);
  },
};

export const audit = (row: Row, at: { d: Doorway }) => (world && row.building === OBSERVATORY ? rampRow(row, at, world) : undefined);

export default fix;
