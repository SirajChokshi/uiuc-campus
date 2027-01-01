import type { Fleet, LiveBus } from '../fleet.ts';
import type { Stop } from '../network.ts';

const sent = new WeakMap<LiveBus, Stop>();

export const sentAway = (b: LiveBus, i: number) => { const s = sent.get(b); return s !== undefined && s === b.pattern.calls[i]?.stop; };

export const recall = (b: LiveBus) => { sent.delete(b); };

export function makeWay(fleet: Fleet, old: LiveBus, i: number, next: LiveBus | null, j: number, now: number) {
  const c = old.pattern.calls[i];
  if (!next || next === old || !c || next.pattern.calls[j]?.stop !== c.stop || !fleet.buses.includes(old)) return;
  const here = old.trip.i === i;
  if (!here && !old.ahead().includes(i)) return;
  old.pinned = false;
  sent.set(old, c.stop);
  if (here && old.trip.dwelling) { old.dwell = Math.min(old.dwell, 0.5); return; }
  if (!fleet.seen(old.x, old.z, old.half)) { old.trip.holdUntil = now + 30; fleet.drop(old); return; }
  if (here && old.decided === i && old.serve && old.toCall(i) > (old.v * old.v) / 7 + 3) old.serve = false;
}
