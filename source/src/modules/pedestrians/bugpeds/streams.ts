import type { Agent } from '../agent.ts';
import type { Band } from '../corridor.ts';
import { clamp } from '../util.ts';

export const streamPull = (rush: number) => clamp(rush * 2.5, 0, 1);

export function streamHome(a: Agent, b: Band, pull: number) {
  const w = b.hi - b.lo, usual = b.lo + w * a.lane;
  if (pull <= 0 || w <= 1.2 || a.state === 'flee') return usual;
  const k = pull * clamp((w - 1.2) / 1.2, 0, 1) * clamp((b.max - b.min - 2.2) / 1.2, 0, 1);
  const from = Math.min(w, w / 2 + (a.group ? 0.9 : 0.25));
  return usual + (b.lo + from + (w - from) * a.lane - usual) * k;
}

export function streamCost(obs: readonly number[], people: number, o: number, here: number, pull: number) {
  if (pull <= 0) return 0;
  let cost = 0;
  for (let i = 0; i < people; i += 5) if (obs[i + 3] < -0.4 && o < obs[i] && obs[i] - here < 0.9) cost += 1.6 * pull;
  return cost;
}
