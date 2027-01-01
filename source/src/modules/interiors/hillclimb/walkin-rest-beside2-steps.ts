
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { bevelEntries, sinking } from '../climb/sidegrade.ts';
import { pinExits } from '../climb/sidegrade-well.ts';
import { doorsHere, sillOf } from '../ewperf/cause-seat.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { faceOf, innerHalf, walkable, type Face } from '../ewperf/inwalk-door.ts';
import type { Owner } from '../ewperf/inwalk-hold.ts';
import { LEVEL, SILL, type Laid } from '../ewperf/raised-steps.ts';
import { isShut, mayBeShut } from '../fix/access-garagedoors.ts';
import { backSpots } from '../fix/onward-each.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Interiors } from '../index.ts';
import type { Exit } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { doorstepFor } from '../threshold.ts';
import type { Threshold } from './walkin-api.ts';
import { exitBehind, hostsIn, leadsIn, shutOn } from './walkin-kinds-rules.ts';
import { knownAt, type Choice, type Known } from './walkin-rest-beside2-table.ts';
import type { Staging } from './walkin-rest.ts';

type Host = { doors: Interiors['doors']; drawn?: Interiors['drawn'] };
const NONE = { n: 0, riser: 0, tread: 0 };
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function streetDoors(ctx: Ctx, owner: object, b: Building): { e: Entrance; door: Entrance; at: XZ }[] {
  const O = owner as Owner, I = owner as Host;
  if (!I.doors?.query || !b.polygon?.[0]) return [];
  const fronts = frontsOf(ctx, owner, b) ?? [];
  for (const k of fronts) offerFronts(ctx, owner, k.e.at[0], k.e.at[1]);
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
  const list = [...new Set<Threshold>(I.doors.query(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 10))]
    .filter((t) => t.b.id === b.id && walkable(t.e) && O.site.offers(t) && !O.walled.closed(b, t.e) && !O.passage(b, t.e) && leadsIn(O.site, b.id, t.e));
  I.drawn?.place(list);
  return list.map((t) => ({ e: t.e, door: fronts.find((k) => k.to === t.e)?.e ?? t.e, at: [t.at.x, t.at.z] as XZ }));
}

export function drawnAt(ctx: Ctx, b: Building, e: Entrance, at: XZ): Face {
  const face = faceOf(ctx, b, e, at);
  if (face.y !== undefined || doorstepFor(e)) return face;
  try {
    const l = ctx.services.buildings?.drawnLeaves?.(b.id, e.at, at);
    if (l && fin(l.y) && gap(l.at, at) < 3) { const [nx, nz] = yawForward(l.yaw); return { x: l.at[0], z: l.at[1], nx, nz, width: Math.min(l.width, 2.4), y: l.y }; }
  } catch {   }
  return face;
}

export function thresholdOf(ctx: Ctx, b: Building, e: Entrance, door: Entrance, at: XZ, known?: Known, face = drawnAt(ctx, b, e, at)) {
  const s = sillOf(ctx, b, door, e);
  if (s.drawn) return s.y;
  if (fin(face.y) && Math.abs(face.y - s.y) < 4) return face.y;
  return known ? known[2] : s.y;
}

function waysBack(s: Staging): XZ[] {
  const out: XZ[] = [], { plan } = s;
  for (const spec of hostsIn(s.O.heroes, s.R.b.id)) {
    if (!spec.partial) continue;
    const hops = spec.hops.filter((k) => k.leave && nearestFloor(s.R.L, k.to.level) === plan.floor);
    for (const at of backSpots(plan, s.R.L, hops, undefined, spec, () => undefined).values()) out.push(plan.frame.toLocal(...at));
  }
  return out;
}

export function* layBeside(s: Staging, C: Choice): Generator<void, void> {
  const { ctx, O, R, f, plan, y, st } = s, b = R.b;
  if (f.under?.length || f.basement || f.level < 0 || R.units.length || st.homes.length || !plan.exits.length || s.laid.size) return;
  const first = b.entrances?.[0] ?? R.ents[0];
  if (first) doorsHere(ctx, b, first);
  const shut = O.walled.exits(b, plan, (e) => st.ways.some((w) => w.exit === e));
  const pins: [Entrance, Exit][] = [], drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>();
  const rank = (k: Known | undefined) => (k ? C.doors.indexOf(k) : C.doors.length);
  const list = streetDoors(ctx, O, b).map((d) => ({ ...d, k: knownAt(C.doors, d.door.at) ?? knownAt(C.doors, d.e.at) }));
  list.sort((p, q) => rank(p.k) - rank(q.k));
  const ground = (x: number, z: number) => O.ground(x, z);
  for (const { e, door, at, k } of list) {
    if (!walkable(door) || isShut(b.id, door) || shutOn(b.id, door) || O.passage(b, door) || mayBeShut(R.L, door) || O.site.closed(b.id, door) || O.floorBehind(R, door) !== f) continue;
    const x = exitBehind(O.site, O.heroes, b.id, st, door, O.exitFor(plan, door), ground);
    if (!x) continue;
    pins.push([door, x]);
    if (s.laid.has(x) || shut.has(x) || st.ways.some((w) => w.exit === x)) continue;
    learnDoorstep(ctx, b, e);
    const face = drawnAt(ctx, b, e, at), inside = plan.frame.toWorld(x.door.at[0], x.door.at[1]);
    if (!k && gap(inside, [face.x, face.z]) > 6) continue;
    const outY = thresholdOf(ctx, b, e, door, at, k, face), rise = y - outY, a = Math.abs(rise);
    const kind = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
    s.laid.set(x, { outY, inY: y, steps: NONE, kind });
    if (kind === 'sill') ups.set(x, -rise);
    else if (kind === 'none') { drops.set(x, rise); widths.set(x, Math.max(0.9, Math.min(face.width, x.door.w))); }
  }
  yield;
  bevelEntries(plan, ups);
  if (!drops.size) return;
  for (const e of R.ents) { const x = e?.at && O.exitFor(plan, e); if (x && !pins.some(([q]) => gap(q.at, e.at) < 0.05)) pins.push([e, x]); }
  pinExits(plan, pins);
  const shell = new Shell(plan), open = [...s.laid.keys()].filter((x) => innerHalf(plan, x, y, shell));
  const keeps = () => {
    const now = O.walled.exits(b, plan, (e) => st.ways.some((w) => w.exit === e)), S = new Shell(plan);
    return open.every((x) => !now.has(x) && !!innerHalf(plan, x, y, S));
  };
  const left = new Map<Exit, string>();
  const wells = yield* sinking(plan, drops, { stairs: st.stairs, ways: st.ways, keep: [...st.keep, ...waysBack(s)], npcs: st.laid?.npcs, widths, keeps }, left);
  for (const w of wells) {
    const L = s.laid.get(w.exit) as Laid;
    L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
    tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
  }
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}
