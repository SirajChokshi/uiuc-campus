
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { recordSeats, type Seats } from '../gen/exitseat.ts';
import { inPoly, polyArea, rArea, rd, rw } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, frameFor, type PRoom } from '../plan.ts';
import { gap, off } from './entryhall-shape.ts';
import { sideExit } from './entryhall-side.ts';

const LEFTOVER = new Set<Kind>(['office', 'storage', 'meeting', 'mechanical']);
const FAR = 45;
const WORKS = /warehouse|workshop|garage|auto|storage|util|agri|farm|barn|greenhouse|industrial|parking|kiosk/;

const breadth = (r: PRoom) => Math.min(rw(r.inner), rd(r.inner));
const lobby = (r: PRoom) => r.kind === 'lobby' && r.reached && r.area >= 40 && !r.src.unit && !r.src.home && breadth(r) >= 4;
const cramped = (r: PRoom) => LEFTOVER.has(r.kind) && !r.src.name && !r.src.tenant && !r.src.unit && !r.src.number && !r.src.verified && !r.src.space
  && r.area < 80 && (breadth(r) < 2.6 || (rArea(r.inner) < r.area * 0.6 && breadth(r) < 4));

export function lobbyInstead(b: Building, L: InteriorLayout, f: InteriorFloor, ents: Entrance[], S: Seats): Map<Entrance, XZ> | undefined {
  try {
    if (!S.whole || S.was || f.rooms.length > 200 || WORKS.test(`${b.kind} ${L.kind ?? ''}`) || L.provenance?.status !== 'inferred') return;
    const e = S.doors.find((q) => q.main);
    if (!e || e.kind || e.door === 'overhead') return;
    const kind = (r: InteriorRoom) => normKind(r.kind, L.kind), solid = f.rooms.filter((r) => r.kind !== 'void');
    const exits = (f.openings ?? []).filter((o) => o?.kind === 'exit' && o.at);
    const halls = solid.filter((r) => kind(r) === 'lobby' && !r.unit && polyArea(r.polygon) >= 40);
    if (!halls.length || solid.some((r) => isCirculation(kind(r)) && off(r.polygon, e.at) < 3)) return;
    if (!solid.some((r) => LEFTOVER.has(kind(r)) && !r.name && !r.tenant && off(r.polygon, e.at) < 5)) return;
    if (!exits.some((o) => gap(o.at, e.at) < FAR && halls.some((r) => off(r.polygon, o.at) < 2))) return;

    const i = L.floors.indexOf(f), frame = frameFor(f, footprintOf(b));
    const plan = (s?: Seats) => {
      const copy: InteriorFloor = { ...f }, M: InteriorLayout = { ...L, floors: L.floors.map((q) => (q === f ? copy : q)) };
      if (s) recordSeats(copy, s);
      return new Plan(M, i, b, frame, ents, false);
    };
    const P = plan(S), x = sideExit(P, e);
    if (!x) return;
    const r = P.rooms[P.roomAt(...(x.land ?? x.spot))] ?? P.rooms[x.door.a];
    if (!cramped(r)) return;
    const deep = (h: PRoom, at: XZ, n: XZ) => { let d = 0; while (d < 10 && inPoly(h.poly, at[0] + n[0] * (d + 0.5), at[1] + n[1] * (d + 0.5))) d += 0.5; return d; };
    const O = plan();
    const cands = O.exits.filter((q) => lobby(O.rooms[q.door.a]) && deep(O.rooms[q.door.a], q.door.at, q.door.n) >= 5)
      .map((q) => ({ q, at: frame.toWorld(q.door.at[0], q.door.at[1]) })).filter((c) => gap(c.at, e.at) < FAR)
      .sort((m, n) => gap(m.at, e.at) - gap(n.at, e.at));
    for (const c of cands.slice(0, 2)) {
      const was = new Map<Entrance, XZ>([[e, c.at]]), Q = plan({ ...S, was }), y = sideExit(Q, e);
      const lost = (R: Plan) => R.rooms.reduce((s, k) => s + (k.reached ? 0 : k.area), 0);
      if (y && lobby(Q.rooms[y.door.a]) && deep(Q.rooms[y.door.a], y.door.at, y.door.n) >= 4 && lost(Q) <= lost(P) + 2 && Q.links.length >= P.links.length) return was;
    }
  } catch (err) { console.warn(`[interiors] could not send the main entrance of ${b.id} to its lobby`, err); }
}
