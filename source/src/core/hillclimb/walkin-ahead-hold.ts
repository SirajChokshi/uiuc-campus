
export const HOLD_FROM = 80;
const held = new WeakSet<object>();

export function holdForHall(ctx: object, on: boolean) { if (on) held.add(ctx); else held.delete(ctx); }
export const waitsForHall = (ctx: object, d: number) => d >= HOLD_FROM && held.has(ctx);
