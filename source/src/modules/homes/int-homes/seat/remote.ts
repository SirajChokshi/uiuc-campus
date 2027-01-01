import type { Ctx } from '../../../../core/types.ts';
import { watches } from '../../arrival.ts';
import { CHANNELS } from '../../media.ts';

type Placed = Parameters<typeof watches>[0] & { act: string };
interface Set<T> { spots: T[]; watching?: T; channel: number; estate?: unknown }

export function screenFor<T extends Placed>(u: Set<T>, seat: T): T | undefined {
  const sets = u.spots.filter((q) => q.act === 'tv' && (u.estate ? watches(seat, q) : q.room === seat.room));
  if (u.watching && sets.includes(u.watching)) return u.watching;
  const gap = (q: T) => Math.hypot(q.target[0] - seat.target[0], q.target[2] - seat.target[2]);
  return sets.sort((a, b) => gap(a) - gap(b))[0];
}

export function remote<T extends Placed>(ctx: Ctx, u: Set<T>, tv: T, tune: (channel: number) => void) {
  const on = () => (u.estate && u.watching !== tv ? -1 : u.channel);
  return ctx.interactions.add({
    label: () => (on() < 0 ? 'Turn on TV' : 'Change channel'), action: 'vehicle', at: null, priority: 5,
    run: () => tune((on() + 1) % CHANNELS.length),
  });
}
