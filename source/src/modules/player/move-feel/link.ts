
export interface Spilling {
  bike: object;
  flying: boolean;
  owed: ((scuff: string | null) => void) | null;
}

const spills = new WeakMap<object, Spilling>();

export const spilling = (ctx: object) => spills.get(ctx) ?? null;
export function openSpill(ctx: object, bike: object): Spilling {
  closeSpill(ctx, spills.get(ctx) ?? null, null);
  const s: Spilling = { bike, flying: true, owed: null };
  spills.set(ctx, s);
  return s;
}
export function landSpill(s: Spilling | null, scuff: string | null) {
  if (!s?.flying) return;
  s.flying = false;
  const f = s.owed; s.owed = null;
  f?.(scuff);
}
export function closeSpill(ctx: object, s: Spilling | null, scuff: string | null) {
  if (!s) return;
  landSpill(s, scuff);
  if (spills.get(ctx) === s) spills.delete(ctx);
}
