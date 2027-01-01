
export interface Bearing {
  yield: number;
  sore: number;
  side: 0 | 1;
  y: number; s: number; t: number;
  on: object | null;
}

const shown = new Map<object, Bearing>();
const animOf = (ch: object | null | undefined): object | null => (ch as { member?: { anim?: object } } | null | undefined)?.member?.anim ?? null;

export const bearing = (side: 0 | 1): Bearing => ({ yield: 0, sore: 0, side, y: 0, s: 0, t: 0, on: null });

export function bear(ch: object | null | undefined, b: Bearing) {
  const a = animOf(ch);
  if (a === b.on) return;
  unbear(b);
  if (a) { shown.set(a, b); b.on = a; }
}
export function unbear(b: Bearing) {
  if (b.on && shown.get(b.on) === b) shown.delete(b.on);
  b.on = null;
}
export const bearingOf = (a: object) => (shown.size ? shown.get(a) : undefined);
