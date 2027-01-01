
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { holdStand } from '../climb/clearway-stand.ts';
import { addWells } from '../climb/sidegrade.ts';
import { fitWell, hangs } from '../climb/sidegrade-fit.ts';
import { GUARDED, keepWells, pinExits, pinnedExit, wellAt, wellOf, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import { sillOf, sillsOf } from '../ewperf/cause-seat.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import type { Staged } from '../ewperf/inwalk-hold.ts';
import { SILL } from '../ewperf/raised-steps.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { arrival } from '../gen/stairs.ts';
import { itemRect } from '../furnish.ts';
import { inRect, inset, overlaps, rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import type { Exit, Plan } from '../plan.ts';
import { fitSteps, type Around } from './walkin-rest-room1-fit.ts';
import { follow } from './walkin-rest-room1-way.ts';
import { join } from './walkin-rest-room1-well.ts';
import { layWells } from './walkin-rest-run.ts';
import type { Staging } from './walkin-rest.ts';

export interface Want { exit: Exit; drop: number; width: number; door: Entrance; way?: Doorway }
export type Hand = (s: Staging, w: Want, A: Around) => Well | null | undefined;
export interface Wider {
  pair?(s: Staging): Doorway[];
  doors?(s: Staging, first: Doorway[]): Doorway[];
  leave?(s: Staging, d: Doorway): boolean;
  refuse?(s: Staging, w: Want): string | undefined;
  last?(s: Staging, w: Want, A: Around): Well | null | undefined;
  laying?(s: Staging, well: Well): void;
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const bodies = new WeakMap<Plan, Ctx>();

export function allDoors(s: Staging): Doorway[] {
  const { O, R } = s, b = R.b, I = O as unknown as { doors?: Interiors['doors']; drawn?: Interiors['drawn'] };
  const shown = O.shown as Map<{ b: typeof b; e: Entrance; at: { x: number; y: number; z: number } }, () => void> | undefined;
  if (!I.doors?.query || !shown) return s.doors();
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
  const far = [...new Set(I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10))].filter((t) => t.b.id === b.id && !shown.has(t) && !O.passage(b, t.e) && O.site.offers(t) && !O.walled.closed(b, t.e) && !isShut(b.id, t.e));
  if (!far.length) return s.doors();
  I.drawn?.place(far);
  for (const t of far) shown.set(t, () => {});
  try { return s.doors(); } finally { for (const t of far) shown.delete(t); }
}

function outside(s: Staging, d: Doorway) {
  const had = s.laid.get(d.exit);
  if (had) return had.outY;
  const known = sillsOf(s.R.L)?.find((k) => k.e === d.door || gap(k.e.at, d.door.at) < 0.05);
  if (known) return known.y;
  const k = sillOf(s.ctx, s.R.b, d.door, d.e);
  return k.drawn ? k.y : d.out.y;
}

export function* layRest(s: Staging, hand?: Hand, wider?: Wider): Generator<void, void> {
  const { plan, st, f, R, O } = s;
  if (f.under?.length || f.basement || f.level < 0 || R.units.length || st.homes.length || !plan.exits.length || O.heroes.has(R.b.id)) return;
  bodies.set(plan, s.ctx);
  const pairs = () => (wider?.pair ? wider.pair(s) : allDoors(s)), first = pairs(), doors = wider?.doors ? wider.doors(s, first) : first, wants: Want[] = [];
  for (const d of doors) {
    if (wellOf(plan, d.exit) || wants.some((w) => w.exit === d.exit) || wider?.leave?.(s, d)) continue;
    const drop = s.y - outside(s, d);
    if (Math.abs(drop) > SILL) wants.push({ exit: d.exit, drop, width: d.width, door: d.door, way: d });
  }
  if (!wants.length) return;
  const pins: [Entrance, Exit][] = doors.map((d) => [d.door, d.exit]);
  for (const e of R.ents) { const x = e?.at && (pinnedExit(plan, e) ?? O.exitFor(plan, e)); if (x) pins.push([e, x]); }
  pinExits(plan, pins);
  wants.sort((a, b) => +!!b.door.main - +!!a.door.main || Math.abs(b.drop) - Math.abs(a.drop));
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const had = new Set(first.map((d) => d.exit));
  yield;
  for (const w of wants) {
    const A: Around = { stairs: st.stairs, avoid, others: wellsOf(plan) };
    const no = wider?.refuse?.(s, w);
    let got: Well | string | null | undefined = no ?? hand?.(s, w, A);
    if (!got && !s.laid.has(w.exit)) {
      const usual = fitWell(plan, w.exit, w.drop, st.stairs, avoid, A.others, () => Math.abs(w.drop) <= GUARDED, w.width);
      if (typeof usual !== 'string') got = usual;
    }
    got ||= fitSteps(plan, w.exit, w.drop, w.width, A);
    if (typeof got === 'string' && !no && wider?.last) { yield; got = wider.last(s, w, A) || got; }
    if (typeof got === 'string') {
      s.laid.set(w.exit, { outY: s.y - w.drop, inY: s.y, steps: { n: 0, riser: 0, tread: 0 }, kind: 'none', why: got });
      yield;
      continue;
    }
    const back: (() => void)[] = [], undo = snapshot(s, w.exit), well = got;
    wider?.laying?.(s, well);
    const head = { x0: well.top[0] - 0.8, z0: well.top[1] - 0.8, x1: well.top[0] + 0.8, z1: well.top[1] + 0.8 };
    for (const it of plan.items) if (it.room !== well.room && inRect(well.box, it.x, it.z, 4) && !hangs(it)) {
      const r = itemRect(it);
      if (well.legs.some((l) => overlaps(inset(l, -0.25), r)) || (it.solid && overlaps(head, r))) { const was = it.room; back.push(() => { it.room = was; }); it.room = well.room; }
    }
    addWells(plan, [well], { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs });
    const now = new Set(pairs().map((d) => d.exit));
    if ([...had].some((x) => !now.has(x))) {
      undo();
      for (const f of back) f();
      s.laid.set(w.exit, { outY: s.y - w.drop, inY: s.y, steps: { n: 0, riser: 0, tread: 0 }, kind: 'none', why: 'would shut a door' });
    } else {
      keepWells(plan, wellsOf(plan).filter((o) => o !== well));
      layWells(s, [well]);
      for (const o of wellsOf(plan)) if (o !== well && o.room === well.room) join(o, well);
    }
    yield;
  }
  moveOff(plan);
}

function moveOff(plan: Plan) {
  const g = plan.grid, clear = (p: XZ, m: number) => plan.nearest(p[0], p[1], m, (k) => plan.free(k) && !!plan.reach[k] && !wellAt(plan, g.cx(k), g.cz(k), 0.5));
  for (const l of plan.links) {
    const a = arrival(plan, l);
    if (!wellAt(plan, a.at[0], a.at[1], 0.3)) continue;
    const k = clear(a.at, 6);
    if (k >= 0) holdStand(l, [l.spot], plan.pt(k), a.yaw);
  }
  for (const e of plan.exits) {
    if (wellOf(plan, e)) continue;
    for (const key of ['spot', 'land'] as const) {
      const p = e[key];
      if (!p || !wellAt(plan, p[0], p[1], 0.3)) continue;
      const k = clear(p, 5);
      if (k >= 0) e[key] = plan.pt(k);
    }
  }
}

function snapshot(s: Staging, exit: Exit) {
  const { plan, st } = s, wells = [...wellsOf(plan)], items = plan.items, block = plan.block.slice(), reach = plan.reach, npcs = st.laid?.npcs, folk = npcs?.slice() ?? [];
  const exits = plan.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), spots = plan.rooms.map((r) => r.spot), laid = s.laid.get(exit);
  return () => {
    keepWells(plan, wells);
    plan.items = items; plan.block.set(block); plan.reach = reach;
    npcs?.splice(0, npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; if (look) e.look = look; }
    plan.rooms.forEach((r, i) => { r.spot = spots[i]; });
    if (laid) s.laid.set(exit, laid); else s.laid.delete(exit);
  };
}

export function followRest(d: Doorway, st: Staged) {
  const ctx = bodies.get(st.plan);
  if (ctx) follow(d, st.plan, st.y, (ctx.services.player as unknown as { body?: Probe } | undefined)?.body);
}
