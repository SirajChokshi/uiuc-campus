
export const STACK = 1.5;
export const STEP_UP = 0.45;
export const HUNG = 0.05;

export interface Stackable { y: number; h: number; spot: { y: number } }

const top = (r: Stackable) => r.y + Math.max(r.h, 2.2);

export function over(up: Stackable, low: Stackable) {
  const rise = up.y - low.y;
  return rise >= STACK - 1e-6 || (rise > 0.3 && up.spot.y >= top(low) - 1e-6 && up.spot.y - low.y >= STACK);
}
export const stacked = (a: Stackable, b: Stackable) => over(a, b) || over(b, a);

const edge = (up: Stackable, low: Stackable, slack: number) => (up.y - low.y >= STACK - 1e-6 ? up.y - slack : top(low));

export function byHeight<T extends Stackable>(rooms: readonly T[], y: number, slack = STEP_UP): T {
  const first = rooms[0];
  if (!rooms.some((r) => stacked(r, first))) return first;
  const floors = rooms.filter((r) => r === first || stacked(r, first)).sort((a, b) => a.y - b.y);
  let k = 0;
  for (let i = 1; i < floors.length; i++) {
    const low = floors[k];
    if (over(floors[i], low) && y >= edge(floors[i], low, slack) - 1e-6) k = i;
  }
  if (y > top(floors[k])) for (let i = k - 1; i >= 0; i--) if (over(floors[k], floors[i]) && y <= top(floors[i])) { k = i; break; }
  const best = floors[k];
  return rooms.find((r) => !stacked(r, best)) ?? best;
}

export interface Step<P> { at: P; to: P }
export const stepsOf = <P>(s: { steps?: Step<P>[] }): Step<P>[] => s.steps ?? [];
