
const FULL = 36;
const DOUSE = 6;

const tended = new WeakMap<object, { doused: boolean }>();
const hushed = new WeakSet<object>();

export function tend(v: object) { if (!tended.has(v)) tended.set(v, { doused: false }); }
export function douse(v: object) { tended.set(v, { doused: true }); }
export function neglect(v: object) { if (!tended.get(v)?.doused) tended.delete(v); }
export function rekindle(v: object) { if (doused(v)) tended.delete(v); }
export const doused = (v: object) => tended.get(v)?.doused === true;

export function burnOn(v: object, age: number, dt: number) {
  const t = tended.get(v);
  if (!t) return age + dt;
  if (t.doused) return Math.max(age, FULL) + dt * DOUSE;
  return age <= FULL ? Math.min(FULL, age + dt) : age + dt;
}

export function hush(v: object, on: boolean) { if (on) hushed.add(v); else hushed.delete(v); }
export const isHushed = (v: object) => hushed.has(v);
