
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { whileLaying } from '../climb/exitpick.ts';
import { riseUnderWings } from '../ewperf/cause-seat-wings.ts';
import { faceOf, walkable, walkableKind } from '../ewperf/inwalk-door.ts';
import { stairFlights } from '../furnish.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { clamp, inPoly } from '../geom.ts';
import { footprintOf } from '../layout.ts';
import { Plan, frameFor, groundFloor, type Exit } from '../plan.ts';
import { doorstepFor } from '../threshold.ts';
import { seatsOf } from './exitseat.ts';
import { apply, editable, shapes } from './inline-shape.ts';
import { LEAST, SLIP, TRUE, aimOf, along, fit, gap, local, pairs, setAims, sideOf, widthFor, type Aim } from './inline-slide.ts';

const WORTH = 0.25, GOOD = 0.25;
const TRIES = 12;

export interface InlineOpts {
  pick(P: Plan, e: Entrance): Exit | undefined;
  street?(e: Entrance): Entrance;
  open?(x: number, z: number): boolean;
  serves?(e: Entrance): boolean;
}

const done = new WeakSet<InteriorFloor>();

function drawn(ctx: Ctx | null, b: Building, e: Entrance, o: InlineOpts): Pick<Aim, 'at' | 'n' | 'w'> | null {
  if (!ctx) return { ...aimOf(e), w: e.width ?? 1.4 };
  const B = ctx.services.buildings;
  if (B?.drawnDoor && B.drawsDoor?.(b.id, e) === undefined && B.drawnDoor(b.id, e.at) === undefined) return null;
  learnDoorstep(ctx, b, e, true);
  const to = o.street?.(e) ?? e, at = doorstepFor(to)?.at ?? to.at, f = faceOf(ctx, b, to, at);
  return { at: [f.x, f.z], n: [-f.nx, -f.nz], w: f.width };
}

export function lineUpExits(ctx: Ctx | null, L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, skip: boolean, o: InlineOpts) {
  if (ctx && !skip) riseUnderWings(ctx, L, b, ents, generated, o.pick);
  if (skip || !ents.length || (L.provenance?.status !== 'inferred' && !generated) || !walkableKind(b)) return;
  const f = groundFloor(L), S = f && seatsOf(f);
  if (!S || done.has(f) || f.basement || f.under?.length || (f as { curated?: unknown }).curated || S.was) return;
  done.add(f);
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    if (ctx?.services.heroes?.get?.(b.id) || ctx?.services.landmarks?.get?.(b.id)) return;
    const doors = S.doors.filter((e) => walkable(e) && (o.serves?.(e) ?? true) && !S.kept.some((k) => gap(k.at, e.at) < 6));
    if (!doors.length) return;
    const i = L.floors.indexOf(f), F = frameFor(f, footprintOf(b)), y = (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y;
    const open = o.open ?? (ctx ? (x: number, z: number) => !ctx.geo.buildingsNear(x, z, 0).some((q) => q !== b && q.kind !== 'canopy' && q.baseY + q.height > y + 1 && inPoly(q.polygon, x, z)) : undefined);
    const make = () => new Plan(L, i, b, F, ents, generated, open);
    whileLaying(b, L, () => lineUp(ctx, b, f, doors, S.doors, generated, o, make));
  } catch (err) {
    Object.assign(f, was); setAims(f, []);
    console.warn(`[interiors] could not line up exits in ${b.id}`, err);
  }
}

function lineUp(ctx: Ctx | null, b: Building, f: InteriorFloor, doors: Entrance[], all: Entrance[], generated: boolean, o: InlineOpts, make: () => Plan) {
  const first = make(), pick = (P: Plan, e: Entrance) => o.pick(P, e);
  const W = (P: Plan, p: XZ) => P.frame.toWorld(p[0], p[1]);
  const by = new Map<Exit, { e: Entrance; a: Pick<Aim, 'at' | 'n' | 'w'>; off: number }[]>();
  const users = new Map<Exit, Entrance[]>();
  for (const e of all) { const x = pick(first, e); if (x) users.set(x, [...(users.get(x) ?? []), e]); }
  for (const e of doors) {
    const x = pick(first, e);
    if (!x || first.rooms[x.door.a].src.home) continue;
    const a = drawn(ctx, b, e, o);
    if (!a) continue;
    const l = local(first, a);
    if (!pairs(x.door, l)) continue;
    by.set(x, [...(by.get(x) ?? []), { e, a, off: Math.abs(sideOf(x.door, l.at)) }]);
  }
  let aims: Aim[] = [];
  for (const [x, list] of by) {
    const lead = list.sort((m, n) => +!!n.e.main - +!!m.e.main || m.off - n.off)[0];
    if (lead.off < TRUE) continue;
    aims.push({ e: lead.e, ...lead.a, was: W(first, x.door.at), room: first.rooms[x.door.a].src.id, also: users.get(x)!.filter((e) => e !== lead.e) });
  }
  if (!aims.length) return;
  aims.sort((m, n) => +!!n.e.main - +!!m.e.main);
  setAims(f, aims);
  let P = make();
  const miss = (Q: Plan, a: Aim) => { const x = pick(Q, a.e); return x && Q.rooms[x.door.a].src.id === a.room ? Math.abs(sideOf(x.door, local(Q, a).at)) : Infinity; };

  const roomOf = (Q: Plan, e: Entrance) => { const x = pick(Q, e); return x && Q.rooms[x.door.a].src.id; };
  const steady = (Q: Plan) => all.every((e) => roomOf(Q, e) === roomOf(first, e));
  if (!steady(P)) {
    aims = aims.length > 6 ? [] : aims.filter((a) => { setAims(f, [a]); return steady(make()); });
    setAims(f, aims);
    if (!aims.length) return;
    P = make();
    if (!steady(P)) { setAims(f, []); return; }
  }
  if (generated || f.rooms.length > 250) return;

  let tries = clamp(Math.round(600 / Math.max(1, f.rooms.length)), 3, TRIES);
  const lost = (Q: Plan) => Q.rooms.reduce((s, r) => s + (r.reached ? 0 : r.area), 0);
  for (const a of aims.slice()) {
    const m = miss(P, a);
    if (m < WORTH || m === Infinity || tries <= 0) continue;
    const x = pick(P, a.e)!, r = P.rooms[x.door.a], l = local(P, a);
    if (!editable(r)) continue;
    const want = clamp(widthFor(x.door.w, a.w), 1.3, 2), t = along(x.door.wall, l.at);
    if (fit(x.door.wall.len, t, want, LEAST) && Math.abs(t - along(x.door.wall, x.door.at)) > SLIP && x.door.wall.cuts.every((c) => c.kind === 'window' || c.kind === 'exit')) continue;
    const before = { rooms: f.rooms, openings: f.openings }, held = aims, flights = stairFlights(P).length;
    const tried = new Set<string>();
    const sizes: [number, number][] = [...(want > 1.5 ? [[want, want / 2 + 0.2] as [number, number]] : []), [Math.min(want, 1.3), Math.min(want, 1.3) / 2 + 0.2], [LEAST, LEAST / 2 - 0.02]];
    search: for (const [w, half] of sizes) {
      for (const s of shapes(P, x, l.at, l.n, half)) {
        const key = [...s.values()].map((p) => p[0].map((v) => v.map((c) => c.toFixed(1)).join()).join(';')).join('|');
        if (tried.has(key) || tries <= 0) continue;
        tried.add(key); tries--;
        const deep = (x.door.at[0] - l.at[0]) * l.n[0] + (x.door.at[1] - l.at[1]) * l.n[1], at: XZ = [l.at[0] + l.n[0] * deep, l.at[1] + l.n[1] * deep];
        if (!apply(P, f, s, x, at, w)) continue;
        const next = held.map((q) => (q === a ? { ...a, was: W(P, at), free: true } : q));
        setAims(f, next);
        const Q = make();
        if (miss(Q, a) <= GOOD && steady(Q) && lost(Q) <= lost(P) + 1 && Q.links.length >= P.links.length && stairFlights(Q).length >= flights
          && held.every((q) => q === a || miss(Q, q) <= miss(P, q) + 0.1)) { P = Q; aims = next; break search; }
        Object.assign(f, before); setAims(f, held);
      }
    }
  }
}
