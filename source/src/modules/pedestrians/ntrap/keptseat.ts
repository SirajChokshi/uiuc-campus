import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../benches/api.ts';
import type { Agent } from '../agent.ts';
import type { Slot, Spot } from '../spots.ts';

const ROOM = 0.6;

export function playerSeat(ctx: Ctx): V3 | null {
  const S = ctx.services, seat = S.benches?.seat;
  if (seat) return seat;
  const P = S.player, anim = P?.performing;
  return anim && anim.startsWith('sit') && !S.interiors?.inside ? P.character?.object.position ?? P.position : null;
}

export function kept(seat: V3 | null | undefined, q: Slot) {
  return !!seat && Math.abs(seat.x - q.x) < ROOM && Math.hypot(seat.x - q.x, seat.z - q.z) < ROOM && (q.y === undefined || Math.abs(seat.y - q.y) < 1.5);
}

export function freeSlot(seat: V3 | null | undefined, s: Spot): Slot | undefined {
  if (!seat || Math.abs(seat.x - s.x) > 8 || Math.abs(seat.z - s.z) > 8) return s.slots.find((q) => !q.taken);
  let best: Slot | undefined, far = -1;
  for (const q of s.slots) {
    if (q.taken || kept(seat, q)) continue;
    const d = Math.hypot(seat.x - q.x, seat.z - q.z);
    if (d > far) { far = d; best = q; }
  }
  return best;
}

export interface SeatHost {
  vacant(s: Spot, q: Slot): boolean;
  way(a: Agent, s: Spot, q: Slot): Agent['goal'];
  leave(a: Agent): void;
  rejoin(a: Agent): void;
}

export function yieldSeat(seat: V3 | null | undefined, a: Agent, host: SeatHost) {
  const s = a.spot, q = a.slot;
  if (!s || !q || !kept(seat, q)) return false;
  const free = a.goal?.free;
  q.taken = false;
  const off = (o: Slot) => Math.hypot(seat!.x - o.x, seat!.z - o.z);
  for (const o of s.slots.filter((o) => !o.taken && !kept(seat, o)).sort((m, n) => off(n) - off(m))) {
    const goal = host.vacant(s, o) ? host.way(a, s, o) : null;
    if (goal) { a.slot = o; o.taken = true; a.goal = goal; return true; }
  }
  host.leave(a);
  if (free) a.goal = { x: s.ax, z: s.az, then: 'route', free };
  else { a.goal = null; host.rejoin(a); }
  return true;
}
