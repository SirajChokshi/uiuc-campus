

import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout, InteriorsEntrance } from '../api.ts';
import { modelled } from '../climb/prep-exteriors.ts';
import { withShopDoors } from '../climb/shopdoors.ts';
import { seatedLate } from '../climb/stack-late.ts';
import { frontsOf } from '../gameplay/front-doors.ts';
import { clamp, edgeDist, inPoly } from '../geom.ts';
import { entryFloor, groundFloor, type Cut, type Door, type Plan, type Wall } from '../plan.ts';
import { groundSamples } from '../prepare.ts';
import { doorY, doorstepFor } from '../threshold.ts';
import { anyFix, firstOf, fixesFor, safely, type Layout } from '../hillclimb/walkin-rest.ts';
import { panelExit } from './cause-seat-door.ts';
import { headroom, shiftStack } from './cause-seat-stack.ts';
import { UP, climbs, walkable } from './inwalk-door.ts';

const MARGIN = 0.1;
const DEEPEST = 3, FURTHEST = 4;
const BESIDE = 4;
const KERB = 0.2, PANE = 0.7;
const PATIENCE = 2000;
const AIRY = /stadium|parking|canopy|skybridge|grandstand|bleacher|press_box/;
const PAVILIONS = new Set(['osm:way/137475336', 'osm:way/137475334']);

type Height = (x: number, z: number) => number;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export interface Sill { e: Entrance; x: number; z: number; nx: number; nz: number; y: number; drawn: boolean }

export interface Seated {
  by: number;
  top: number;
  low: boolean;
}
type Marked = InteriorFloor & { seated?: Seated };
export const seatedOf = (f: Marked | undefined): Seated | undefined => f?.seated;
export const shiftOf = (f: InteriorFloor) => seatedOf(f)?.by ?? 0;

export function groundOf(ctx: Ctx): Height {
  const W = ctx.services?.world;
  return (x, z) => { const g = ctx.geo.height(x, z), w = W?.groundY?.(x, z); return !fin(w) || w > g + 1.5 ? g : Math.max(g, w); };
}
const surfaceOf = (ctx: Ctx): Height => (x, z) => { const w = ctx.services?.world?.groundY?.(x, z); return fin(w) ? w : ctx.geo.height(x, z); };

export function doorsHere(ctx: Ctx, b: Building, e: Entrance) {
  const B = ctx.services.buildings;
  if (!B?.doorSill) return false;
  const q = b.entrances?.find((o) => o?.at) ?? e;
  if (B.doorSill(b.id, q) !== undefined) return true;
  try { B.drawnDoor?.(b.id, q.at); } catch {   }
  return B.doorSill(b.id, q) !== undefined;
}

export function sillOf(ctx: Ctx, b: Building, e: Entrance, to: Entrance = e): Sill {
  const S = ctx.services, step = doorstepFor(to), at = step?.at ?? to.at;
  let [nx, nz] = yawForward(step?.yaw ?? to.yaw), x = at[0] - nx * 0.5, z = at[1] - nz * 0.5, y: number | undefined;
  const near = (p: XZ, fx: number, fz: number, r: number) => gap(p, at) < r && fx * nx + fz * nz > 0.8;
  try {
    const l = S.buildings?.drawnLeaves?.(b.id, to.at, at);
    if (l && l.leaf !== 'overhead' && fin(l.y)) {
      const [fx, fz] = yawForward(l.yaw);
      if (near(l.at, fx, fz, 3)) { [x, z] = l.at; nx = fx; nz = fz; y = l.y; }
    }
    if (y === undefined) {
      let best = 2.5;
      for (const f of S.signage?.forBuilding?.(b.id) ?? []) {
        if ((f.mode !== 'full' && f.mode !== 'office') || !fin(f.y)) continue;
        const d = f.drawnDoor;
        if (!d?.drawn || !d.at || !fin(d.yaw)) continue;
        const [fx, fz] = yawForward(d.yaw), g = gap(d.at, at);
        if (g < best && near(d.at, fx, fz, 2.5)) { best = g; [x, z] = d.at; nx = fx; nz = fz; y = f.y; }
      }
    }
    if (y === undefined && to === e) {
      const s = S.buildings?.doorSill?.(b.id, e);
      if (s && fin(s.y)) { [x, z] = s.at; [nx, nz] = s.face; y = s.y; }
    }
  } catch {   }
  const g = surfaceOf(ctx)(x + nx * 0.3, z + nz * 0.3), drawn = y !== undefined && Math.abs(y - g) < 4;
  return { e, x, z, nx, nz, y: drawn ? y! : g, drawn };
}

export function choose(lead: number, sides: readonly number[], was: number, lo: number, hi: number) {
  for (const s of sides) {
    if (!climbs(was - s)) continue;
    lo = Math.max(lo, Math.min(was, s - UP + MARGIN));
    hi = Math.min(hi, Math.max(was, s + UP - MARGIN));
  }
  return lo > hi ? was : clamp(lead, lo, hi);
}

interface Ready { b: Building; L: InteriorLayout; generated: boolean; ents: Entrance[] }
interface Host { passage(b: Building, e: Entrance): unknown }

const doorsOf = new WeakMap<InteriorLayout, Sill[]>();
export const sillsOf = (L: InteriorLayout) => doorsOf.get(L);

function movable(ctx: Ctx, { b, L, ents }: Ready) {
  const S = ctx.services;
  if (!S?.buildings?.doorSill || !ents.length || !L.floors?.length || b.landmark || PAVILIONS.has(b.id) || AIRY.test(`${b.kind} ${L.kind ?? ''}`) || b.kind === 'arena' || L.provenance?.status === 'fixture') return false;
  if (ents.some((e) => doorY(e) !== undefined) || seatedOf(L.floors[0])) return false;
  if (S.heroes?.get?.(b.id) || S.landmarks?.get?.(b.id) || modelled(ctx.assets?.entries, b.id)) return false;
  return !L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'));
}

function seat(ctx: Ctx, host: Host, { b, L, generated, ents }: Ready, squeeze: boolean) {
  const all = withShopDoors(b.id, ents).filter((e: InteriorsEntrance) => walkable(e) && !host.passage(b, e));
  if (!all.length) return true;
  const first = all.find((e) => e.main) ?? all[0];
  const floorOf = (e: Entrance) => (generated ? groundFloor(L) : entryFloor(L, ents, e, b.entrances));
  const floor = floorOf(first);
  if (floor.basement || floor.level < 0 || floor.under?.length) return true;
  if (!doorsHere(ctx, b, first)) return false;
  const moved = (ctx.services.buildings?.drawsDoor ? frontsOf(ctx, host, b) : undefined)?.filter((q) => !q.both) ?? [];
  const doors = all.filter((e) => floorOf(e) === floor).map((e) => sillOf(ctx, b, e, moved.find((q) => gap(q.e.at, e.at) < 0.05)?.to ?? e));
  const lead = doors.find((d) => d.e === first)!;
  doorsOf.set(L, doors);

  const base = fin(b.baseY) ? b.baseY : 0, was = base + floor.y, ground = groundOf(ctx);
  const rooms = floor.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]);
  let top = -Infinity;
  for (const [x, z] of groundSamples(rooms.map((r) => r.polygon))) top = Math.max(top, ground(x, z));
  if (!fin(top)) return true;
  const beside = (e: Entrance) => rooms.some((r) => inPoly(r.polygon, e.at[0], e.at[1]) || edgeDist(r.polygon, e.at[0], e.at[1]) < BESIDE);
  const sides = doors.filter((d) => d !== lead && beside(d.e)).map((d) => d.y);
  const lo = Math.min(was, Math.max(top - DEEPEST, was - FURTHEST));
  const hi = lead.y > was ? was + Math.min(FURTHEST, headroom(L, generated, squeeze)) : was;
  const usual = choose(lead.y, sides, was, lo, hi), more = fixesFor(b.id);
  const want = (more.length && firstOf(more, (f) => f.seat?.({ ctx, host: host as never, b, L, generated, ents, base, floor, lead, doors, was, want: usual, lo, hi, top }))) || usual, by = Math.abs(want - was) < 0.005 ? 0 : want - was;
  const took = by ? shiftStack(L, generated, by) : null;
  for (const f of L.floors as Marked[]) f.seated = { by: took?.get(f.level) ?? 0, top, low: by < 0 && base + f.y < top + 3.2 };
  return true;
}

interface Owed { host: Host; R: Ready; used: boolean }
const owed = new WeakMap<InteriorLayout, Owed>();
const late = new WeakSet<Building>();

export function seatFloors(ctx: Ctx, host: object, R: Ready, skip: boolean) {
  if (skip) return;
  restSeat(ctx, host, R, false);
}

export function seatOrRest(ctx: Ctx, host: object, R: Ready, skip: boolean) {
  if (skip) restSeat(ctx, host, R, true);
  else seatFloors(ctx, host, R, false);
}

function restSeat(ctx: Ctx, host: object, R: Ready, skip: boolean) {
  const more = anyFix() && !ctx.config?.capture ? fixesFor(R.b.id) : [], l: Layout | null = more.length ? { ctx, host: host as never, ...R, base: fin(R.b.baseY) ? R.b.baseY : 0 } : null;
  const admitted = !!l && !seatedOf(R.L.floors?.[0]) && !!R.L.floors?.length && !!firstOf(more, (f) => f.admit?.(l) || undefined);
  if (!skip || admitted) try {
    if ((admitted || movable(ctx, R)) && !seat(ctx, host as Host, R, true)) owed.set(R.L, { host: host as Host, R, used: false });
  } catch (err) { console.warn(`[interiors] could not seat the floors of ${R.b.id}`, err); }
  if (l) for (const f of more) safely(() => f.layout?.({ ...l, skipped: skip }));
}

export function restLayout(ctx: Ctx, host: object, R: Ready) {
  if (!anyFix() || ctx.config?.capture) return;
  const l: Layout = { ctx, host: host as never, ...R, base: fin(R.b.baseY) ? R.b.baseY : 0 };
  for (const f of fixesFor(R.b.id)) safely(() => f.ready?.(l));
}

export function moveFloors(ctx: Ctx, b: Building, L: InteriorLayout, generated: boolean, by: number) {
  const base = fin(b.baseY) ? b.baseY : 0, ground = groundOf(ctx), F = L.floors as Marked[];
  let top = seatedOf(F[0])?.top ?? -Infinity;
  if (!fin(top)) for (const f of F) if (!f.basement) { for (const [x, z] of groundSamples(f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]).map((r) => r.polygon))) top = Math.max(top, ground(x, z)); break; }
  const took = shiftStack(L, generated, by);
  for (const f of F) { const all = (f.seated?.by ?? 0) + (took.get(f.level) ?? 0); f.seated = { by: all, top, low: all < 0 && base + f.y < top + 3.2 }; }
}

export function keepSeat(from: InteriorLayout, to: InteriorLayout) {
  if (from === to) return;
  const o = owed.get(from), d = doorsOf.get(from);
  if (o) { owed.delete(from); owed.set(to, { ...o, R: { ...o.R, L: to } }); }
  if (d) doorsOf.set(to, d);
}

const settle = (ctx: Ctx, o: Owed) => {
  try {
    if (!seat(ctx, o.host, o.R, false)) return false;
  } catch (err) { console.warn(`[interiors] could not seat the floors of ${o.R.b.id}`, err); }
  owed.delete(o.R.L);
  seatedLate(o.R.L);
  return true;
};

export function staleSeat(ctx: Ctx, L: InteriorLayout) {
  const o = owed.get(L);
  if (!o) return false;
  if (!o.used) { settle(ctx, o); return false; }
  return doorsHere(ctx, o.R.b, o.R.ents[0]);
}

export function awaitSeat(ctx: Ctx, L: InteriorLayout): Promise<void> | undefined {
  const o = owed.get(L);
  if (!o || o.used || settle(ctx, o)) return undefined;
  if (late.has(o.R.b)) { o.used = true; return undefined; }
  return (async () => {
    for (const until = performance.now() + PATIENCE; performance.now() < until;) {
      await new Promise((r) => setTimeout(r, 50));
      if (!owed.has(L) || o.used || settle(ctx, o)) return;
    }
    o.used = true; late.add(o.R.b);
  })();
}

const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const outer = (w: Wall) => (w.left < 0) !== (w.right < 0);

function groundBefore(plan: Plan, ground: Height, w: Wall, c: Cut, y: number) {
  const sg = w.left >= 0 ? 1 : -1, ox = w.dz * sg, oz = -w.dx * sg, n = Math.max(1, Math.ceil((c.t1 - c.t0) / 1.5));
  let high = -Infinity;
  for (let i = 0; i <= n; i++) for (const o of [0.5, 1.2, 2.5]) {
    const s = c.t0 + ((c.t1 - c.t0) * i) / n, p = plan.frame.toWorld(w.a[0] + w.dx * s + ox * o, w.a[1] + w.dz * s + oz * o);
    high = Math.max(high, ground(p[0], p[1]) - y);
  }
  return high;
}

export function raiseSills(plan: Plan, y: number, ground: Height) {
  const S = seatedOf(plan.floor);
  if (!S?.low || y > S.top + 1) return;
  for (const w of plan.walls) {
    if (!outer(w)) continue;
    for (const c of w.cuts) {
      if (c.kind !== 'exit') continue;
      const high = groundBefore(plan, ground, w, c, y);
      if (high < 0.3) continue;
      const top = Math.max(1.1, Math.ceil((high + KERB) * 10) / 10);
      panelExit(c, c.y1 - 0.16 - top < 0.5 ? c.y1 - 0.06 : top);
    }
  }
  const gone = new Set<Door>(), shut = new Set<Cut>();
  for (const d of new Set([...plan.windows, ...plan.rooms.flatMap((r) => r.windows)])) {
    const w = d.wall;
    if (d.b >= 0 || !w || !outer(w)) continue;
    const t = along(w, d.at), c = w.cuts.find((k) => k.kind === 'window' && t >= k.t0 - 0.01 && t <= k.t1 + 0.01);
    if (!c) continue;
    const high = groundBefore(plan, ground, w, c, y);
    if (high + KERB <= c.y0) continue;
    const y0 = Math.ceil((high + KERB) * 10) / 10;
    if (c.y1 - y0 < PANE) { gone.add(d); shut.add(c); continue; }
    c.y0 = y0; d.h = c.y1 - y0;
  }
  if (!gone.size) return;
  for (const w of new Set([...gone].map((d) => d.wall))) w.cuts = w.cuts.filter((c) => !shut.has(c));
  plan.windows = plan.windows.filter((d) => !gone.has(d));
  for (const r of plan.rooms) if (r.windows.some((d) => gone.has(d))) r.windows = r.windows.filter((d) => !gone.has(d));
}

export function seatWindows(ctx: Ctx, plan: Plan, y: number) {
  if (!seatedOf(plan.floor)?.low) return;
  try { raiseSills(plan, y, groundOf(ctx)); } catch (err) { console.warn('[interiors] could not raise window sills', err); }
}
