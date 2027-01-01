import { boxesOf, slotOf, type Box, type Fixture } from '../fixtures.ts';

const APART = 0.6;
const TALL = 1.3;

const lo = (b: Box, i: number) => b.c[i] - b.s[i] / 2, hi = (b: Box, i: number) => b.c[i] + b.s[i] / 2;
const gap = (a: Box, b: Box) => Math.max(0, ...[0, 2].map((i) => Math.max(lo(a, i) - hi(b, i), lo(b, i) - hi(a, i))));

function join(a: Box, b: Box): Box {
  const l = [0, 1, 2].map((i) => Math.min(lo(a, i), lo(b, i))), h = [0, 1, 2].map((i) => Math.max(hi(a, i), hi(b, i)));
  return { c: [(l[0] + h[0]) / 2, (l[1] + h[1]) / 2, (l[2] + h[2]) / 2], s: [h[0] - l[0], h[1] - l[1], h[2] - l[2]] };
}

export function solidOf(fx: Fixture): Box[] {
  const boxes = boxesOf(fx);
  if (boxes.length < 2 || slotOf(fx.type) !== 'seating' || boxes.some((b) => hi(b, 1) > TALL)) return boxes;
  const out: Box[] = [];
  for (const b of boxes) {
    let m = b;
    for (let i = 0; i < out.length; i++) if (gap(m, out[i]) < APART) { m = join(m, out[i]); out.splice(i, 1); i = -1; }
    out.push(m);
  }
  return out;
}
