import { SURF, type Surf } from '../../../mesh.ts';

export const FINISH = {
    paint: -9401,
    stain: -9402,
    floor: -9403,
} as const;

export interface Finish { f: Surf; tag: number }

export function stained(c: number) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, k = r - b;
  if (r <= g || g < b || k < r * 0.25 || r * 0.3 + g * 0.59 + b * 0.11 > 140) return false;
  const hue = (g - b) / k;
  return hue > 0.2 && hue < 0.8;
}

export function joinery(s: Surf): Finish | undefined {
  if (s.s === SURF.wood && stained(s.c)) return { f: { c: s.c, s: SURF.plain }, tag: FINISH.stain };
  if (s.s === SURF.wood || s.s === SURF.plain) return { f: { c: s.c, s: SURF.plain }, tag: FINISH.paint };
  return undefined;
}
