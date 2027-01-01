
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { addWells } from '../climb/sidegrade.ts';
import { pinExits, pinnedExit, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import type { Probe } from '../ewperf/inwalk-door.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { inset, overlaps } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';
import { layWells } from './walkin-rest-run.ts';
import { PLACES, type Site } from './walkin-rest-room4-sites.ts';
import { follow } from './walkin-rest-room4-way.ts';
import { build, clearAcross, lining, onFloor } from './walkin-rest-room4-well.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const refused = new WeakMap<Plan, Set<Site>>();
const bodies = new WeakMap<Plan, Ctx>();

function exitOf(plan: Plan, s: Site): Exit | undefined {
  return plan.exits.find((x) => gap(x.door.at, s.exit) < 0.3 && [x.out, ...(x.also ?? [])].some((e) => gap(e.at, s.at) < 0.5));
}

function threshold(s: Staging, site: Site, x: Exit): number | undefined {
  const L = s.laid.get(x);
  if (L) return L.outY;
  const known = sillsOf(s.R.L)?.find((k) => gap(k.e.at, site.at) < 0.3);
  if (known) return known.y;
  const e = s.R.ents.find((q) => q?.at && gap(q.at, site.at) < 0.3) ?? x.out;
  return sillOf(s.ctx, s.R.b, e).y;
}

function pin(s: Staging) {
  if (s.R.ents.some((e) => pinnedExit(s.plan, e))) return;
  const list: [Entrance, Exit][] = [];
  for (const e of s.R.ents) { const x = e?.at && s.O.exitFor(s.plan, e); if (x) list.push([e, x]); }
  pinExits(s.plan, list);
}

function lay(s: Staging, site: Site) {
  const { plan } = s, x = exitOf(plan, site);
  if (!x || wellOf(plan, x) || refused.get(plan)?.has(site)) return;
  const out = threshold(s, site, x), drop = out === undefined ? 0 : s.y - out;
  if (!(Math.abs(drop) > SILL) || Math.abs(drop) > 2) return;
  const S = site.shape(plan, x, drop), w = S && build(plan, x, drop, S.main);
  if (!S || !w || !(S.main.slanted ? plan.roomAt(...w.top) >= 0 : onFloor(plan, w))) return;
  let more: Well | null = S.main.slanted ? lining(w) : null;
  if (more && !more.treads.length) more = null;
  if (S.more) {
    const twin: Exit = { ...x, door: { ...x.door, at: [x.door.at[0] + 1e3, x.door.at[1]] } };
    more = build(plan, twin, drop, S.more.shape, true);
    if (!more || !onFloor(plan, more)) return;
    more.cut = { ...more.cut }; more.room = S.more.room; more.lands = false;
  }
  const all = more ? [w, more] : [w];
  if (wellsOf(plan).some((o) => o.legs.some((l) => all.some((q) => q.legs.some((m) => overlaps(inset(l, 0.02), m)))))) return;
  pin(s);
  clearAcross(plan, all);
  layWells(s, [w]);
  if (more) addWells(plan, [more], { stairs: s.st.stairs, ways: s.st.ways, keep: s.st.keep, npcs: s.st.laid?.npcs });
}

const fix: RestFix = {
  only: Object.keys(PLACES),
  seat: (c) => {
    const y = PLACES[c.b.id]?.floor;
    return y !== undefined && y >= c.lo && y <= c.hi + 0.01 ? y : undefined;
  },
  plan: (f) => {
    bodies.set(f.plan, f.ctx);
    for (const site of PLACES[f.R.b.id]?.sites ?? []) {
      const x = site.prepare && exitOf(f.plan, site);
      if (x && !site.prepare!(f.plan, x)) refused.set(f.plan, (refused.get(f.plan) ?? new Set()).add(site));
    }
  },
  after: (s) => {
    if (s.f.basement || s.f.level < 0 || s.st.homes.length) return;
    for (const site of PLACES[s.R.b.id]?.sites ?? []) lay(s, site);
  },
  fitted: (d, st) => follow(d, st, (bodies.get(st.plan)?.services.player as { body?: Probe } | undefined)?.body),
};
export default fix;
