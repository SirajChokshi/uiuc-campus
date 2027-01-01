
import type { Entrance } from '../../../core/data.ts';
import { pinExits, pinnedExit, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { doorsHere } from '../ewperf/cause-seat.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import type { Exit } from '../plan.ts';
import type { RestFix, Staging } from './walkin-rest.ts';
import { layWells } from './walkin-rest-run.ts';
import { waysIn } from './walkin-rest-guided1-doors.ts';
import { stepsFor, type Ground } from './walkin-rest-guided1-steps.ts';
import { SITES } from './walkin-rest-guided1-sites.ts';
import { overSteps } from './walkin-rest-guided1-way.ts';

export function* mend(s: Staging): Generator<void, void> {
  const { ctx, R, plan, y, st, f } = s, first = R.b.entrances?.[0] ?? R.ents[0], site = SITES[R.b.id];
  if (!first || !plan.exits?.length || f.under?.length || R.units.length || st.homes.length || !ctx.services?.buildings?.drawnLeaves) return;
  if (ctx.services.buildings.doorSill && !doorsHere(ctx, R.b, first)) return;
  const pins: [Entrance, Exit][] = [];
  const ways = waysIn(s, (x, sill) => !wellOf(plan, x) && Math.abs(y - sill) > SILL - 0.03, pins);
  ways.sort((p, q) => Math.abs(y - q.outY) - Math.abs(y - p.outY));
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep], wells: Well[] = [];
  for (const w of ways) {
    const drop = y - (site?.ground?.(w, s) ?? w.outY);
    if (Math.abs(drop) <= SILL) continue;
    yield;
    const G: Ground = { plan, stairs: st.stairs, avoid, others: [...wellsOf(plan), ...wells] };
    const got = stepsFor(G, w.exit, drop, w.width);
    if (typeof got === 'string') { if (!s.laid.has(w.exit)) s.laid.set(w.exit, { outY: w.outY, inY: y, steps: { n: 0, riser: 0, tread: 0 }, kind: 'none', why: got }); }
    else wells.push(got);
  }
  if (!wells.length) return;
  for (const e of R.ents) { const x = e?.at && s.O.exitFor(plan, e); if (x) pins.push([e, x]); }
  pinExits(plan, pins.map(([e, x]) => [e, pinnedExit(plan, e) ?? x]));
  layWells(s, wells);
}

const held = new WeakMap<object, Exit[]>();

const fix: RestFix = {
  only: Object.keys(SITES),
  seat: (c) => SITES[c.b.id]?.seat?.(c),
  layout: (l) => { if (!l.skipped) SITES[l.b.id]?.layout?.(l); },
  ready: (l) => SITES[l.b.id]?.ready?.(l),
  before(s) { if (SITES[s.R.b.id]?.shared) { held.set(s.plan, s.plan.exits); s.plan.exits = []; } },
  after(s) {
    const was = held.get(s.plan);
    if (!was) return mend(s);
    s.plan.exits = was; held.delete(s.plan);
  },
  fitted: overSteps,
};
export default fix;
