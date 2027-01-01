
const REACH = 3;

export function pulledUp(left: number, before: number, now: number) {
  return left <= 0.02 || (left <= REACH && Math.min(before, now) < 0.03);
}
