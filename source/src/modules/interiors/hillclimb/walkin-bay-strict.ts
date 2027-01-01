

export interface Box { s0: number; s1: number; y0: number; y1: number }

const PROUD = 0.15;
const SLACK = 0.15;
const PAST = 0.3;
const SHEET = 2.9, BROAD = 3;
const NEAR = 0.8;
const FRAMED = 0.34;
export const CLOSE = 1;
const FILLED = 0.5;

const area = (b: Box) => Math.max(0, b.s1 - b.s0) * Math.max(0, b.y1 - b.y0);
export const sheet = (l: Box) => l.y1 - l.y0 >= SHEET || l.s1 - l.s0 >= BROAD;

export const inside = (l: Box, R: Box) => sheet(l) || (R.s0 - l.s0 <= PAST && l.s1 - R.s1 <= PAST && l.y1 - R.y1 <= PAST);

export function whole(l: Box, b: Box, cut: Box) {
  const w = b.s1 - b.s0, h = b.y1 - b.y0;
  const side = (cut.s0 - b.s0) + (b.s1 - cut.s1), foot = cut.y0 - b.y0, head = b.y1 - cut.y1;
  if (side <= Math.max(0.1, w * SLACK) && foot + head <= Math.max(0.1, h * SLACK)) return true;
  if (!sheet(l) || foot > 0.3) return false;
  return (side <= Math.max(0.1, w * SLACK) || w >= BROAD) && area(cut) > 0.3 * area(b);
}

export const crossed = (framed: number, gap: number) => (gap < -PROUD ? framed > 0.05 : gap < NEAR && framed > FRAMED);
export const crowded = (filled: number) => filled > FILLED;

export interface Judged { l: Box; cut: Box | null }

export function together(list: Judged[], skip: (l: Box) => boolean): Judged[] {
  const bad = list.filter((j) => !j.cut && !skip(j.l));
  return list.filter((j) => j.cut && !bad.some((o) => {
    const over = Math.min(j.l.s1, o.l.s1) - Math.max(j.l.s0, o.l.s0);
    return over > 0.6 * Math.min(j.l.s1 - j.l.s0, o.l.s1 - o.l.s0) && o.l.y1 <= j.l.y0 + 0.15 && j.l.y0 - o.l.y1 < 0.3;
  }));
}
