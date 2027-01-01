
import type { Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor } from '../api.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { pinExits, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight, type DoorHeight } from '../ewperf/cause-seat-heights.ts';
import { doorway, faceOf, innerHalf, type Doorway, type Probe } from '../ewperf/inwalk-door.ts';
import type { Owner, Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { LEVEL, SILL } from '../ewperf/raised-steps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import type { Exit, Plan } from '../plan.ts';
import { groundSamples } from '../prepare.ts';
import type { RestFix, Staging } from './walkin-rest.ts';
import { gap } from './walkin-rest-guided2-edit.ts';
import { SITES, twins } from './walkin-rest-guided2-sites.ts';
import { carryOver, guideOver, spare, type Fitter } from './walkin-rest-guided2-way.ts';
import { adopt, fitSteps } from './walkin-rest-guided2-well.ts';
import { layWells } from './walkin-rest-run.ts';

type Planned = { R: Ready; f: InteriorFloor; st: Staged; door: Entrance };
interface Walker {
  ctx: Ctx; O: Owner;
  pair(h: Planned): Doorway[];
  doorHeight(d: Doorway): DoorHeight;
  fitter?: Fitter & { floors?: WeakMap<Doorway, Staged> };
}
const walker = () => (globalThis as { __inwalk?: Walker }).__inwalk;

type Marked = InteriorFloor & { seated?: { by: number; top: number; low: boolean } };
const NONE = { n: 0, riser: 0, tread: 0 };
const done = new WeakSet<InteriorFloor>();
const laid = new WeakMap<Plan, Well[]>();

function doorways(s: Staging, W: Walker): Doorway[] {
  const out = s.doors().slice(), { R, f, st, O } = s;
  for (const e of R.ents) {
    if (!e?.at || O.floorBehind(R, e) !== f || out.some((d) => gap(d.door.at, e.at) < 0.05)) continue;
    for (const d of W.pair({ R, f, st, door: e })) if (!out.some((q) => q.exit === d.exit)) out.push(d);
  }
  return out;
}

function twinned(W: Walker, h: Planned, x: Exit, list: Doorway[]): Doorway[] {
  const b = h.R.b, { plan, y } = h.st, front = frontsOf(W.ctx, W.O, b)?.find((q) => q.both && gap(q.e.at, x.out.at) < 0.05);
  const first = W.O.exitFor(plan, x.out);
  if (!front || !first || first === x) return list;
  const shell = new Shell(plan);
  const make = (e: Entrance, exit: Exit) => { const inn = innerHalf(plan, exit, y, shell); return inn && doorway(b, e, front.e, exit, faceOf(W.ctx, b, e, e.at), inn, W.O.ground(e.at[0], e.at[1])); };
  const own = list.find((d) => d.e === front.e) ?? make(front.e, first), other = make(front.to, x);
  if (!own || !other) return list;
  for (const d of [own, other]) W.fitter?.floors?.set(d, h.st);
  return [own, other, ...list.filter((d) => d !== own && d.exit !== first && d.exit !== x && d.e !== front.to)];
}

function* lay(s: Staging): Generator<void, void> {
  const W = walker(), site = SITES[s.R.b.id], { plan, y, st } = s;
  if (!W || W.O !== s.O || !site || !plan.exits.length) return;
  if (site.twin) offerFronts(s.ctx, s.O, site.twin[0], site.twin[1]);
  const doors = doorways(s, W);
  yield;
  const used = new Set(doors.map((d) => d.exit)), mine: Well[] = [];
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const todo: { d: Doorway; outY: number; drop: number }[] = [];
  for (const d of doors) {
    const L = s.laid.get(d.exit);
    if (wellOf(plan, d.exit) || site.skip?.some((p) => gap(p, d.door.at) < 0.3)) continue;
    const outY = L && L.kind === 'none' ? L.outY : W.doorHeight(d).outY, drop = y - outY, a = Math.abs(drop);
    if (a > SILL) { todo.push({ d, outY, drop }); continue; }
    if (!L) {
      const h = { outY, inY: y, steps: NONE };
      s.laid.set(d.exit, { ...h, kind: a <= LEVEL ? 'level' : 'sill' });
      tellDoorHeight(d.exit, h);
    }
  }
  if (!todo.length) return;
  const pins: [Entrance, Exit][] = [];
  for (const e of s.R.ents) { const x = e?.at && s.O.exitFor(plan, e); if (x) pins.push([e, x]); }
  for (const d of doors) if (d.exit !== twins.get(plan)) pins.push([d.door, d.exit]);
  pinExits(plan, pins);
  todo.sort((p, q) => +!!q.d.door.main - +!!p.d.door.main || Math.abs(q.drop) - Math.abs(p.drop));
  for (const { d, outY, drop } of todo) {
    const w = fitSteps(plan, d.exit, drop, d.width, { stairs: st.stairs, avoid, others: [...wellsOf(plan), ...mine], used });
    if (typeof w === 'string') s.laid.set(d.exit, { outY, inY: y, steps: NONE, kind: 'none', why: w });
    else mine.push(w);
    yield;
  }
  if (!mine.length) return;
  const back = adopt(plan, mine);
  layWells(s, mine);
  back();
  laid.set(plan, mine);
}

const fix: RestFix = {
  only: Object.keys(SITES),
  ready(l) {
    const site = SITES[l.b.id], F = l.L.floors as Marked[];
    if (!site || !F.length || done.has(F[0])) return;
    for (const f of F) done.add(f);
    if (site.floor) {
      const { level, y } = site.floor, f = F.find((q) => q.level === level), was = f?.seated, by = f && was ? y - (l.base + f.y) : 0;
      if (f && was && Math.abs(by) > 0.005 && Math.abs(by) < 3) {
        let top = was.top;
        for (const [x, z] of groundSamples(f.rooms.map((r) => r.polygon))) top = Math.max(top, l.ctx.geo.height(x, z));
        f.y += by;
        f.seated = { by: was.by + by, top, low: was.low || (by < 0 && l.base + f.y < top + 3.2) };
      }
    }
    if (site.layout) for (const f of F) site.layout(f);
  },
  plan(f) { SITES[f.R.b.id]?.plan?.(f); },
  after: lay,
  paired(h, doors) {
    const W = walker(), x = twins.get(h.st.plan), mine = laid.get(h.st.plan);
    if (mine) spare(W?.fitter, h.st, mine);
    return W && x ? twinned(W, h, x, doors) : undefined;
  },
  fitted(d, st) {
    const w = laid.get(st.plan)?.find((q) => q.exit === d.exit);
    if (!w) return;
    if (d.way.guide) { if (!d.way.guide.in.floor) guideOver(d, st.plan, w, st.y); }
    else { const body = (walker()?.ctx.services.player as unknown as { body?: Probe } | undefined)?.body; if (body) carryOver(d, st.plan, w, body); }
  },
};
export default fix;
