
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { seatedOf, type Seated, type Sill } from '../ewperf/cause-seat.ts';
import { DEEP } from '../ewperf/inwalk-door.ts';
import { sendEntries } from '../fix/entries-exits.ts';
import { recordSeats, sameDoor, seatsOf } from '../gen/exitseat.ts';
import { LEAST_CLEAR, LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { inPoly, rectOf } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { groundFloor } from '../plan.ts';

export const STOREY = 2.5;
const SPREAD = 0.2;
const SLAB = 0.3;
const INSIDE = 0.2, TRUST = 0.5;

type Box = [x0: number, z0: number, x1: number, z1: number];
interface Room { id: string; kind: string; name: string; finish: string; ring: XZ[] }
interface Way { at: XZ; a: string; b: string; width: number; kind: 'door' | 'open';   ns?: boolean }

export interface Court {
  doors: XZ[];
  stair: XZ;
  wall: number;
  rooms: Room[];
  ways: Way[];
  windows: [x: number, width: number, room: string][];
}

const box = ([x0, z0, x1, z1]: Box): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const COURTS: Record<string, Court> = {
  'osm:way/1374253572': {
    doors: [[366.2, 78.1], [382.5, 77.8]],
    stair: [374.4, 100.2],
    wall: 81.6,
    rooms: [
      { id: 'court.hall', kind: 'corridor', name: 'Lower level hall', finish: 'corridor', ring: [[364.6, 81.6], [368, 81.6], [368, 88], [380.8, 88], [380.8, 81.6], [384.2, 81.6], [384.2, 90.4], [375.9, 90.4], [375.9, 97.7], [372.9, 97.7], [372.9, 90.4], [364.6, 90.4]] },
      { id: 'court.study', kind: 'study_lounge', name: 'Lower level study area', finish: 'mpal1r', ring: box([368, 81.6, 380.8, 88]) },
      { id: 'court.stacks', kind: 'stacks', name: 'Lower level stacks', finish: 'library', ring: box([364.6, 90.4, 372.9, 97.7]) },
      { id: 'court.store', kind: 'storage', name: 'Library storage', finish: 'service', ring: box([375.9, 90.4, 384.2, 97.7]) },
      { id: 'court.stair', kind: 'stairwell', name: 'Library stair', finish: 'service', ring: box([372.9, 97.7, 375.9, 102.7]) },
    ],
    ways: [
      { at: [374.4, 88], a: 'court.study', b: 'court.hall', width: 3, kind: 'open' },
      { at: [368.8, 90.4], a: 'court.stacks', b: 'court.hall', width: 1.6, kind: 'door' },
      { at: [375.9, 94], a: 'court.store', b: 'court.hall', width: 1.4, kind: 'door', ns: true },
      { at: [374.4, 97.7], a: 'court.stair', b: 'court.hall', width: 1.6, kind: 'door' },
    ],
    windows: [[370.4, 3.6, 'court.study'], [375.6, 3.6, 'court.study']],
  },
};

export const sunkDoors = (c: Court, doors: readonly Sill[], y: number) => doors.filter((d) => d.drawn && !d.e.main && y - d.y > STOREY && c.doors.some((p) => gap(p, d.e.at) < 1));

type Marked = InteriorFloor & { seated?: Seated };
export const isCourtFloor = (c: Court, f: InteriorFloor) => f.level < 0 && f.rooms.some((r) => r.id === c.rooms[0].id);

export function addCourtFloor(c: Court, L: InteriorLayout, doors: readonly Sill[], base: number, ground: (x: number, z: number) => number = () => NaN): InteriorFloor | null {
  const g = groundFloor(L);
  if (!g || L.floors[0] !== g || g.basement || g.level !== 0 || g.under?.length) return null;
  const sunk = sunkDoors(c, doors, base + g.y);
  if (!sunk.length) return null;
  const ys = sunk.map((d) => {
    const q = gap([d.x, d.z], d.e.at) > DEEP ? ground(d.e.at[0] - d.nx * INSIDE, d.e.at[1] - d.nz * INSIDE) : NaN;
    return Math.abs(q - d.y) < TRUST ? q : d.y;
  }), lo = Math.min(...ys), hi = Math.max(...ys), y = (lo + hi) / 2 - base, pitch = g.y - y;
  if (hi - lo > SPREAD || pitch < LEAST_PITCH) return null;
  const link = g.links?.find((l) => l.kind === 'stairs' && gap(l.at, c.stair) < 1);
  const core = link && g.rooms.find((r) => normKind(r.kind, L.kind) === 'stairs' && inPoly(r.polygon, ...link.at));
  if (!link || !core) return null;
  const over = rectOf(g.rooms.flatMap((r) => r.polygon[0])), mine = rectOf(c.rooms.flatMap((r) => r.ring));
  if (mine.x0 < over.x0 || mine.x1 > over.x1 || mine.z0 < over.z0 || mine.z1 > over.z1) return null;

  const rooms: InteriorRoom[] = c.rooms.map((r) => ({ id: r.id, kind: r.kind, name: r.name, polygon: [r.ring.map(([x, z]): XZ => [x, z])] as Polygon, ...(L.finishes?.[r.finish] && { finish: r.finish }) }));
  const exits = sunk.map((d): InteriorOpening => ({ at: [d.e.at[0], c.wall], yaw: d.e.yaw, width: 1.4, kind: 'exit' }));
  const openings: InteriorOpening[] = [...exits, ...c.ways.map((w): InteriorOpening => ({ at: [w.at[0], w.at[1]], yaw: w.ns ? -Math.PI / 2 : 0, width: w.width, kind: w.kind, between: [w.a, w.b] }))];
  const f: Marked = {
    level: -1, y, height: Math.max(LEAST_CLEAR, pitch - SLAB), name: 'Lower level', basement: true, rooms, openings,
    links: [{ ...link, at: [link.at[0], link.at[1]] }],
    stack: { lid: g.y - SLAB, fitted: true },
    seated: { by: 0, top: seatedOf(g)?.top ?? base + g.y, low: true },
  };
  L.floors.unshift(f);
  sendEntries(L, g, sunk.map((d, i) => ({ e: d.e, floor: f, at: exits[i].at })));
  const S = seatsOf(g);
  if (S) recordSeats(g, { ...S, doors: S.doors.filter((e) => !sunk.some((d) => sameDoor(d.e, e))) });
  return f;
}
