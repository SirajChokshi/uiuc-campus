import type { Open, WalkIn } from './walkin-api.ts';

const AT = 5;

export function atDoor(w: WalkIn, h: Open, d: number) {
  const c = w.now;
  return c && !c.inside ? c.door.hero === h : d < AT;
}
