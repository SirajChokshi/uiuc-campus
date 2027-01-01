import type { InteriorLayout } from '../api.ts';
import type { Plan } from '../plan.ts';

type Opener = (L: InteriorLayout, p: Plan, again: () => Plan) => Plan;
let opener: Opener | null = null;
export const setOpener = (f: Opener) => { opener = f; };
let after: Opener | null = null;
export const setAfter = (f: Opener) => { after = f; };
let first: Opener | null = null;
export const setFirst = (f: Opener) => { first = f; };
export const openNecks = (L: InteriorLayout, p: Plan, again: () => Plan): Plan => {
  if (first) p = first(L, p, again);
  const q = opener ? opener(L, p, again) : p;
  return after ? after(L, q, again) : q;
};
