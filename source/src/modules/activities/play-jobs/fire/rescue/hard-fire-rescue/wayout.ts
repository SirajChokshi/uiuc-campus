import type { XZ } from '../../../../../../core/data.ts';
import type { CabinSeat, Vehicle } from '../../../../../vehicles/api.ts';
import { local } from '../../../../packs/jobs/roads.ts';
import type { Shift } from '../../../../packs/jobs/shift.ts';
import { gapTo, type Block } from '../path.ts';

const ROOM = 0.25;

export function roomAround(sh: Shift<unknown>, own: Vehicle): (p: XZ) => number {
  const others: Block[] = (sh.S.vehicles?.near?.(own.position.x, own.position.z, 16) ?? [])
    .filter((o) => o !== own && Math.abs(o.position.y - own.position.y) < 3)
    .map((o) => ({ at: [o.position.x, o.position.z], yaw: o.yaw, hw: o.size.x / 2, hl: o.size.z / 2 }));
  return (p) => others.reduce((m, b) => Math.min(m, gapTo(b, p)), Infinity);
}

export function openDoor<W extends { at: XZ }>(seats: readonly CabinSeat[], own: CabinSeat, way: (s: CabinSeat) => W | null, room: (p: XZ) => number): W | null {
  for (const s of [own, ...seats.filter((q) => q !== own && !q.rear)]) {
    const w = way(s);
    if (w && room(w.at) >= ROOM) return w;
  }
  return null;
}

export function stepOut(sh: Shift<unknown>, v: Vehicle, usual: XZ, room: (p: XZ) => number): XZ {
  const open = (p: XZ) => room(p) >= ROOM && !sh.s.sites.blocked(p);
  if (open(usual)) return usual;
  const c: XZ = [v.position.x, v.position.z], w = v.size.x / 2 + 0.6, l = v.size.z / 2 + 0.6;
  const spots: XZ[] = [];
  for (const f of [0.3, -0.8, 1.2]) for (const side of [-1, 1]) spots.push(local(c, v.yaw, f, side * w));
  for (const end of [-1, 1]) for (const r of [0, -0.7, 0.7]) spots.push(local(c, v.yaw, end * l, r));
  const far = (p: XZ) => Math.hypot(p[0] - usual[0], p[1] - usual[1]);
  return spots.filter(open).sort((a, b) => far(a) - far(b))[0] ?? usual;
}
