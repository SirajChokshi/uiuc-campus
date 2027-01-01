import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import type { Plan } from '../plan.ts';
import { setAfter } from './necks-hook.ts';

type Layer = (L: InteriorLayout, P: Plan, b: Building, ents: Entrance[], build: () => Plan) => Plan;
let layer: Layer | null = null, depth = 0;
let outer: [Building, Entrance[]] | null = null;

export function enterPlan(b: Building, ents: Entrance[]) {
  if (!depth++) { outer = [b, ents]; queueMicrotask(() => { depth = 0; outer = null; }); }
}

export function layPassages(L: InteriorLayout, P: Plan, b: Building, ents: Entrance[], build: () => Plan): Plan {
  if (depth > 1 || !layer) { depth = Math.max(0, depth - 1); return P; }
  try { return layer(L, P, b, ents, build); } finally { depth = 0; outer = null; }
}

export const setLayer = (f: Layer) => {
  layer = f;
  setAfter((L, P, build) => (outer ? layPassages(L, P, outer[0], outer[1], build) : P));
};
