
import type { Entrance } from '../../../core/data.ts';
import { cutOf, siteOf, wellFrom } from '../climb/sidegrade-fit.ts';
import { keepWells, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { itemRect } from '../furnish.ts';
import { inRect, inset, overlaps, type Rect } from '../geom.ts';
import { groundFloor, type Exit, type Plan } from '../plan.ts';
import { doorY } from '../threshold.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { guideSteps } from './walkin-fit-steps.ts';
import { LER, liftOver, makeRoom, raisedDoor } from './walkin-rest-ler-room.ts';
import { slide } from './walkin-rest-room1-foyer.ts';
import { followRest, layRest } from './walkin-rest-room1-lay.ts';
import { endFor } from './walkin-rest-room1-well.ts';
import type { RestFix, Staging } from './walkin-rest.ts';

const RISER = 0.18, TREAD = 0.3, LAND = 1.5;
const TALL = 2.2, LEAST = 1.95;
const PASSAGE = 1.2;

const ceilings = new WeakMap<object, number>();
const flights = new WeakMap<Plan, Well>();
const raisedIn = (R: { b: { entrances?: Entrance[] }; ents: Entrance[] }) => raisedDoor(R.ents) ?? raisedDoor(R.b.entrances);

export function flightDown(plan: Plan, exit: Exit, drop: number, others: readonly Well[] = []): Well | null {
  const S = siteOf(plan, exit, drop, [], [], others), cut = cutOf(exit), door = exit.door;
  if (!S || !cut || door.n[1] < 0.99 || drop >= 0) return null;
  const h = -drop, head = Math.min(S.room.h - 0.06, h + TALL);
  if (head - h < LEAST) return null;
  const n = Math.ceil(h / RISER - 1e-6), run = (n - 1) * TREAD, [x, z] = door.at, end = z + LAND + run;
  const west = x - S.run(2, x, z + 0.1, z + 1, 4), east = x + door.w / 2 + 0.12;
  const whole: Rect = { x0: west, x1: east, z0: z, z1: end };
  if (west > x - door.w / 2 || S.run(1, z, west, east, 8) < LAND + run + 0.6) return null;
  if (S.run(1, z, east, east + PASSAGE, 8) < LAND + run + 0.5) return null;
  if (plan.doors.some((q) => q !== door && (q.a === S.room.i || q.b === S.room.i) && inRect(whole, q.at[0], q.at[1], q.w / 2))) return null;
  if (others.some((w) => w.legs.some((l) => overlaps(l, inset(whole, -0.5))))) return null;
  return wellFrom(plan, exit, drop, [{ r: { ...whole, z1: z + LAND }, d: 1, n: 0 }, { r: { ...whole, z0: z + LAND }, d: 1, n }], [x, end + 0.7], TREAD, head);
}

function clearAround(plan: Plan, w: Well) {
  const b = w.box, beside: Rect = { x0: b.x1, x1: b.x1 + PASSAGE + 0.4, z0: b.z0, z1: b.z1 + 1.2 }, foot: Rect = { x0: b.x0, x1: b.x1, z0: b.z1, z1: b.z1 + 1.2 };
  const gone = plan.items.filter((it) => it.room === w.room && (overlaps(itemRect(it), inset(b, -0.2)) || ((overlaps(itemRect(it), beside) || overlaps(itemRect(it), foot)) && it.y < 2)));
  if (gone.length) {
    const out = new Set(gone), g = plan.grid;
    plan.items = plan.items.filter((it) => !out.has(it));
    const freed = gone.filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3 - g.cell));
    for (const r of freed) g.forRect(r, (k) => { if (plan.block[k] === 2) plan.block[k] = 0; });
    for (const it of plan.items) if (it.solid && freed.some((r) => overlaps(inset(r, -0.3), itemRect(it)))) g.forRect(inset(itemRect(it), -0.3), (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) plan.block[k] = 2; });
    const now = plan.flood(plan.starts());
    for (let k = 0; k < now.length; k++) if (plan.reach[k] && plan.free(k)) now[k] = 1;
    plan.reach = now;
  }
  const r = plan.rooms[w.room], shut = new Set<unknown>();
  for (const d of r.windows) {
    const wall = d.wall;
    if (!wall || !inRect(b, d.at[0], d.at[1], 0.4)) continue;
    const t = (d.at[0] - wall.a[0]) * wall.dx + (d.at[1] - wall.a[1]) * wall.dz, c = wall.cuts.find((k) => k.kind === 'window' && t >= k.t0 - 0.01 && t <= k.t1 + 0.01);
    if (!c) continue;
    const sill = -w.drop + 0.8;
    if (c.y0 >= sill) continue;
    if (c.y1 - sill < 0.7) { wall.cuts = wall.cuts.filter((k) => k !== c); shut.add(d); } else { c.y0 = sill; d.h = c.y1 - sill; }
  }
  if (shut.size) { plan.windows = plan.windows.filter((d) => !shut.has(d)); r.windows = r.windows.filter((d) => !shut.has(d)); }
}

export function endOnLanding(d: Doorway, st: Staged, w: Well) {
  if (!d.way.guide) return;
  const { plan, y } = st, all = [...wellsOf(plan)];
  keepWells(plan, all.map((q) => (q === w ? { ...w, run: 0 } : q)));
  try { guideSteps(d, plan, y); } finally { keepWells(plan, all); }
  d.way.m = { ...d.way.m, y: y - w.drop };
}

interface Walker { O: unknown; pair(h: { R: Ready; f: Staging['f']; st: Staged; door: Entrance }): Doorway[] }

function withRaised(s: Staging, e: Entrance) {
  const W = (globalThis as { __inwalk?: Walker }).__inwalk;
  return () => {
    const list = s.doors();
    if (list.some((d) => raisedDoor([d.door, d.e])) || !W || W.O !== s.O) return list;
    const d = W.pair({ R: s.R, f: s.f, st: s.st, door: e }).find((q) => raisedDoor([q.door, q.e]));
    return d && !list.some((q) => q.exit === d.exit) ? [...list, d] : list;
  };
}

const fix: RestFix = {
  only: [LER],
  layout({ b, L, ents, generated, base }) {
    const e = raisedDoor(ents) ?? raisedDoor(b.entrances);
    if (!e || !L.floors?.length) return;
    const f = groundFloor(L);
    liftOver(L, generated, doorY(e)! - (base + f.y));
  },
  ready({ b, L, ents, generated, base }) {
    const e = raisedDoor(ents) ?? raisedDoor(b.entrances);
    if (!e || !L.floors?.length) return;
    const f = groundFloor(L);
    ceilings.set(f, liftOver(L, generated, doorY(e)! - (base + f.y)));
    makeRoom(f);
  },
  plan({ O, R, f, plan }) {
    const e = raisedIn(R), ceil = ceilings.get(f);
    if (!e || ceil === undefined) return;
    const x = O.exitFor(plan, e), r = x && plan.rooms[x.door.a];
    if (!x || !r) return;
    r.h = Math.max(r.h, ceil);
    const wide = Math.min(1.8, e.width ?? 1.8);
    if (x.door.w < wide) slide(plan, x, plan.frame.toWorld(x.door.at[0], x.door.at[1]), wide);
  },
  *after(s) {
    const e = raisedIn(s.R);
    if (!e || s.f !== groundFloor(s.R.L)) return;
    const { plan } = s, x = s.O.exitFor(plan, e);
    let mine: Well | null = null;
    yield* layRest({ ...s, doors: withRaised(s, e) }, (_, q, A) => {
      if (q.exit !== x) return null;
      mine = flightDown(plan, q.exit, q.drop, A.others);
      if (mine) clearAround(plan, mine);
      return mine;
    });
    const w = x && wellOf(plan, x);
    if (w && w === mine) flights.set(plan, w);
  },
  fitted(d, st) {
    if (!raisedDoor([d.door, d.e]) && !flights.has(st.plan)) return;
    const w = wellOf(st.plan, d.exit);
    if (!w) return;
    if (endFor(w)) followRest(d, st); else if (w === flights.get(st.plan)) endOnLanding(d, st, w);
  },
};
export default fix;
