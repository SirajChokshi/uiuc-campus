import type { SurveyItem } from '../../interiors/api.ts';
import type { Seat } from '../rooms.ts';

const seen = new WeakSet<Seat[]>();

export function keepChair(seats: Seat[], items: readonly SurveyItem[]) {
  if (seen.has(seats)) return seats;
  seen.add(seats);
  const chairs = items.filter((i) => i.kind === 'salon_chair');
  if (!chairs.length) return seats;
  const own = seats.find((s) => !s.cramped && !s.taken && chairs.some((i) => Math.hypot(i.at[0] - s.at[0], i.at[1] - s.at[1]) < 0.5));
  if (own) own.cramped = true;
  return seats;
}
