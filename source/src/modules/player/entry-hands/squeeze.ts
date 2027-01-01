import type { V3 } from '../../../core/physics.ts';
import { clearOfSwing } from '../../characters/animcarin/swing.ts';
import { cabDoor, offCab } from '../../characters/animcarinb/cab.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { standBy } from '../../vehicles/entry-hands/small.ts';
import type { Body } from '../body.ts';

type P2 = { x: number; z: number };

const ROOM = 0.3;
const MOST = 0.8;
const TRIES = [[0.5, 1], [0, 1], [0, 0.75], [0, 0.5]];
const NONE: Readonly<P2> = { x: 0, z: 0 };

export function roomBeside(body: Body, v: Vehicle, seat: P2, d: P2, y: number, world: (p: P2, up: number) => V3): Readonly<P2> {
  const at = { x: seat.x + d.x, z: seat.z + d.z }, room = offCab(v, seat, d, clearOfSwing(v, seat, at));
  const spot = (r: Readonly<P2>, up = 0) => world({ x: at.x + r.x, z: at.z + r.z }, up);
  const free = (w: V3) => body.free(w.x, y, w.z);
  const near = standBy(v, seat, d, (r) => free(spot(r)));
  if (near) return near;
  if (free(spot(room))) return room;
  const leaf = v.doors?.near(seat.x, seat.z);
  if (!leaf || !room.z || cabDoor(v)) return NONE;
  const side = Math.sign(d.x), need = leaf.center.z + leaf.length / 2 - leaf.hinge.z + ROOM;
  const out = (at.x - leaf.hinge.x) * side, back = at.z - leaf.hinge.z, up = y - v.position.y + 1;
  for (const [o, k] of TRIES) {
    const x = Math.abs(room.x) * o, b = Math.min(MOST, Math.sqrt(Math.max(0, need * need - (out + x) ** 2)) - back);
    const r = { x: side * x, z: b * k }, w = spot(r);
    if (free(w) && body.floorAt(w.x, y + 0.6, w.z, 1.2) && body.clearLine(spot(NONE, up), spot(r, up))) return r;
  }
  return NONE;
}
