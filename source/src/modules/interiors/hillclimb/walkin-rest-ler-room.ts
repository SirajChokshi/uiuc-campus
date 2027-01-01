
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { headroom, shiftStack } from '../ewperf/cause-seat-stack.ts';
import { inPoly } from '../geom.ts';
import { clearHeight, groundFloor } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { give } from './walkin-rest-room1-foyer.ts';

export const LER = 'osm:way/562607689';
const DOOR: XZ = [-381.2, 192.6];
const RAISED = 7;
export const OVER = 2.4, SLAB = 0.25;
const EAST = -380.9, WIDER = -378.2;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const raisedDoor = (ents: readonly Entrance[] | undefined) => ents?.find((e) => e?.at && gap(e.at, DOOR) < 1 && (doorY(e) ?? -Infinity) >= RAISED);

export function liftOver(L: InteriorLayout, generated: boolean, high: number) {
  const f = groundFloor(L), i = L.floors.indexOf(f), next = L.floors.slice(i + 1).find((q) => !q.basement && q.y > f.y);
  const want = high + OVER;
  if (!next) return Math.max(clearHeight(L, i, generated), Math.min(want, (f.stack?.lid ?? Infinity) - f.y));
  const by = f.y + want + SLAB - next.y;
  if (by > 0.005) {
    const upper = { ...L, floors: L.floors.slice(L.floors.indexOf(next)) }, go = Math.min(by, headroom(upper, generated));
    if (go > 0.005) shiftStack(upper, generated, go);
  }
  return Math.min(want, next.y - f.y - SLAB);
}

const roomAt = (f: InteriorFloor, [x, z]: XZ) => f.rooms.find((r) => r.polygon?.[0] && inPoly(r.polygon, x, z));

function moveDoor(f: InteriorFloor, hall: string, id: string, at: XZ, yaw: number, width: number) {
  const mine = (o: InteriorFloor['openings'][number]) => o.kind !== 'window' && o.kind !== 'exit' && !!o.between?.includes(hall) && !!o.between.includes(id);
  f.openings = [...f.openings.filter((o) => !mine(o)), { at, yaw, width, kind: 'door', between: [hall, id] }];
}

export function makeRoom(f: InteriorFloor) {
  const hall = roomAt(f, [-382.4, 195]), meeting = roomAt(f, [-386, 194.8]), suite = roomAt(f, [-378, 197]), office = roomAt(f, [-389, 197.6]);
  if (!hall || !meeting || !suite || hall === meeting || hall === suite || roomAt(f, [EAST + 0.3, 198]) !== suite) return false;
  if (!give(f, [EAST - 0.05, 194.4], [WIDER, 200.2], [-382.4, 195])) return false;
  moveDoor(f, hall.id, suite.id, [WIDER, 198.8], -Math.PI / 2, 1.6);
  moveDoor(f, hall.id, meeting.id, [-385.65, 196.6], Math.PI, 1.5);
  if (office && office !== hall && office !== meeting) moveDoor(f, hall.id, office.id, [-387.4, 197.6], -Math.PI / 2, 1.3);
  return true;
}
