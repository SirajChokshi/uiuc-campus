import type { XZ } from '../../core/data.ts';
import type { Part } from './casting.ts';
import { dist } from './grid.ts';
import type { Hall, Place, Seat } from './rooms.ts';

export function toKneeholes(parts: Part[], hall: Hall, p: Place, avoid: readonly XZ[] = []) {
  if (!parts.some((q) => q.seat?.knees && q.seat.knees < 0)) return parts;
  const seats = hall.seats(p), used = new Set(parts.map((q) => q.seat));
  for (const q of parts) {
    const s = q.seat;
    if (!s?.knees || s.knees > 0) continue;
    let best: Seat | undefined, d = Infinity;
    for (const o of seats) {
      if (o.knees !== -s.knees || o.taken || o.cramped || used.has(o) || avoid.some((a) => dist(a, o.at) < 1.6) || hall.arrival(o.at, 1.2)) continue;
      const g = dist(o.at, s.at);
      if (g < d) { d = g; best = o; }
    }
    if (!best) continue;
    if (s.taken) { s.taken = false; best.taken = true; }
    used.delete(s); used.add(best);
    Object.assign(q, { at: best.at, yaw: best.yaw, lift: best.lift, seat: best });
  }
  return parts;
}
