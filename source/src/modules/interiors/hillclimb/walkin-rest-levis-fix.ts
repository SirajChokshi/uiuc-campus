
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorOpening } from '../api.ts';
import { split, union } from '../fix/foyers-geom.ts';
import { pinsOf, setPins } from '../fix/foyers-pin.ts';
import { inPoly, inRect, inset, overlaps, polyArea, rectOf, rPoly, type Rect } from '../geom.ts';
import { groundFloor, type Plan } from '../plan.ts';
import { followRest, layRest } from './walkin-rest-room1-lay.ts';
import type { Layout, RestFix } from './walkin-rest.ts';

const LEVIS = 'osm:way/175637443';
const WING: Rect = { x0: 526.6, z0: -127.8, x1: 531.6, z1: -115.8 };
const DOORS: { at: XZ; face: number; width: number }[] = [{ at: [531.9, -118], face: 1, width: 1.1 }, { at: [526.6, -122.6], face: -1, width: 1.8 }];
const CORES: Record<string, number> = { elevator: -125.4, stairs: -122.4 };

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inWing = (p: XZ, pad = 0) => inRect(WING, p[0], p[1], pad);
const widened = new WeakSet<InteriorFloor>();

function doorsOf(ents: readonly Entrance[]) {
  const found = DOORS.flatMap((d) => {
    const e = ents.find((q) => q?.at && !q.main && gap(q.at, d.at) < 1 && yawForward(q.yaw)[0] * d.face > 0.9);
    return e ? [{ e, at: [d.face > 0 ? WING.x1 : WING.x0, e.at[1]] as XZ, width: d.width }] : [];
  });
  return found.length === DOORS.length ? found : [];
}

function covers(b: Building) {
  const r = inset(WING, 0.2), corners = rPoly(r)[0];
  return (b.parts ?? []).some((p) => !(p.minHeight > 0.5) && !!p.polygon?.[0] && corners.every(([x, z]) => inPoly(p.polygon, x, z)));
}

export function openWing({ b, L, ents, generated }: Pick<Layout, 'b' | 'L' | 'ents' | 'generated'>) {
  const doors = doorsOf(ents), f = L.floors?.length ? groundFloor(L) : undefined;
  if (generated || !doors.length || !f || f.basement || f.level !== 0 || f.under?.length || !covers(b)) return false;
  const hall = f.rooms.find((r) => r.id === '0.c' && r.kind === 'corridor'), wing = rPoly(WING);
  if (!hall || !inPoly(hall.polygon, WING.x0 + 0.25, WING.z0 + 0.25)) return false;
  if (f.rooms.some((r) => r !== hall && overlaps(rectOf(r.polygon[0]), WING) && split(r.polygon, [wing]).inside.some((p) => polyArea(p) > 0.1))) return false;
  const opens = f.openings ?? [], here = (o: InteriorOpening) => o.kind === 'exit' && inWing(o.at, 1);
  if (doors.every((d) => opens.some((o) => here(o) && gap(o.at, d.at) < 0.5))) return false;
  const pins = pinsOf(f), mine = (e: Entrance) => doors.find((d) => gap(d.e.at, e.at) < 0.05);
  if (pins?.list.some((p) => mine(p.door) || p.also?.some(mine))) return false;
  const joined = union([hall.polygon, wing]);
  if (joined.length !== 1) return false;

  f.rooms = f.rooms.map((r) => (r === hall ? { ...r, polygon: joined[0] } : r));
  f.openings = [...opens.filter((o) => !here(o)), ...doors.map((d): InteriorOpening => ({ kind: 'exit', at: d.at, yaw: d.e.yaw, width: d.width }))];
  if (pins) setPins(f, { ...pins, hold: pins.hold.map((h) => ({ ...h, at: mine(h.door)?.at ?? h.at })), had: [...pins.had, ...doors.map((d) => d.at)] });
  widened.add(f);
  return true;
}

export function placeCores(P: Plan) {
  for (const l of P.links) {
    const z = CORES[l.kind];
    if (z === undefined || P.rooms[l.room]?.src.id !== '0.c' || !inWing(P.frame.toWorld(l.at[0], l.at[1]))) continue;
    const at = P.frame.toLocal(WING.x1 - 1, z), spot = P.spotNear(at[0], at[1], l.room, 1);
    if (spot) { l.at = at; l.spot = spot; }
  }
}

const fix: RestFix = {
  only: [LEVIS],
  ready: (l) => { openWing(l); },
  plan: ({ f, plan }) => { if (widened.has(f)) placeCores(plan); },
  after: (s) => (widened.has(s.f) ? layRest(s) : undefined),
  fitted: (d, st) => { if (widened.has(st.plan.floor)) followRest(d, st); },
};
export default fix;
