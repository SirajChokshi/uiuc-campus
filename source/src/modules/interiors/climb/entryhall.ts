
import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { recordSeats, type Seats } from '../gen/exitseat.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, frameFor, groundFloor } from '../plan.ts';
import { deepen, shallow, sight } from './entryhall-deep.ts';
import { lobbyInstead } from './entryhall-lobby.ts';
import { gap, off } from './entryhall-shape.ts';
import { sideExit, sideHalls } from './entryhall-side.ts';

const HOMES = /resid|apart|mixed|condo|loft/;
const done = new WeakSet<InteriorFloor>();
const open = (L: InteriorLayout) => L.provenance?.status === 'inferred' && !L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'));

export function entryHalls(b: Building, L: InteriorLayout, ents: Entrance[], generated: boolean, passages: () => Entrance[] = () => []) {
  if (generated || !ents.length || L.floors.length < 2 || b.id === 'osm:way/621872387') return;
  try {
    const f = groundFloor(L);
    if (!f || done.has(f) || f.basement || f.under?.length || f.rooms.length > 120) return;
    done.add(f);
    if (!HOMES.test(`${b.kind} ${L.kind ?? ''}`) || !open(L)) return;
    frontHall(b, L, f, ents, passages);
    sideHalls(b, L, ents, passages);
  } catch (err) { console.warn(`[interiors] could not lay entrance halls in ${b.id}`, err); }
}

function frontHall(b: Building, L: InteriorLayout, f: InteriorFloor, ents: Entrance[], passages: () => Entrance[]) {
  const e = ents.find((q) => q.main);
  if (!e || e.kind || e.door === 'overhead' || !Number.isFinite(e.yaw)) return;
  const kind = (r: InteriorRoom) => normKind(r.kind, L.kind), solid = f.rooms.filter((r) => r.kind !== 'void');
  if (!solid.some((r) => isCirculation(kind(r)) && off(r.polygon, e.at) < 5)) return;
  if (!solid.some((r) => !r.tenant && (kind(r) === 'garage' || kind(r) === 'storage' || isCirculation(kind(r))) && off(r.polygon, e.at) < 9 && off(r.polygon, e.at) > 1)) return;
  if (entryFloor(L, ents, e, b.entrances) !== f) return;
  const kept = passages(), here = ents.filter((q) => Number.isFinite(q.yaw) && !kept.some((k) => gap(k.at, q.at) < 0.05) && entryFloor(L, ents, q, b.entrances) === f);
  if (!here.includes(e)) return;
  const i = L.floors.indexOf(f), frame = frameFor(f, footprintOf(b));
  const owners = new Map(solid.filter((r) => r.tenant).map((r) => [r.id, r.tenant!]));
  const plan = () => {
    const copy: InteriorFloor = { ...f }, M: InteriorLayout = { ...L, floors: L.floors.map((q) => (q === f ? copy : q)) };
    recordSeats(copy, { doors: here, kept, owners, kind: String(L.kind ?? ''), whole: true });
    return new Plan(M, i, b, frame, ents, false);
  };
  const was = { rooms: f.rooms, openings: f.openings };
  let ok = false;
  try {
    const P = plan(), x = sideExit(P, e);
    if (!x || !shallow(P, x)) return;
    const id = deepen(f, P, e, x, here);
    if (!id) return;
    const Q = plan(), y = sideExit(Q, e);
    const lost = (R: Plan) => R.rooms.reduce((s, r) => s + (r.reached ? 0 : r.area), 0);
    ok = !!y && Q.rooms[y.door.a].src.id === id && gap(x.door.at, y.door.at) < 0.6 && (!!y.land || sight(Q, y) >= 4) && lost(Q) <= lost(P) + 2 && Q.links.length >= P.links.length
      && here.every((o) => { if (o === e) return true; const p = sideExit(P, o), q = sideExit(Q, o); return !p || (!!q && P.rooms[p.door.a].src.id === Q.rooms[q.door.a].src.id); });
  } finally { if (!ok) Object.assign(f, was); }
}

export function seatHalls(b: Building, L: InteriorLayout, f: InteriorFloor, ents: Entrance[], generated: boolean, S: Seats) {
  const was = generated || b.id === 'osm:way/621872387' || !open(L) ? undefined : lobbyInstead(b, L, f, ents, S);
  recordSeats(f, was ? { ...S, was } : S);
}
