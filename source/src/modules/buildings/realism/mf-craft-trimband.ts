import { outside, union } from '../carve.ts';
import type { Wall } from '../model.ts';

type Span = [number, number];

const bare = new WeakMap<Wall, Span[]>();

function mark(w: Wall, s0: number, s1: number) {
  const L = w.e.len, a = s0 <= 0.01 ? 0 : s0 / L, b = s1 >= L - 0.01 ? 1 : s1 / L;
  if (b - a > 1e-4) bare.set(w, union([...(bare.get(w) ?? []), [a, b]], 0));
}

export function dropTrimBand(wall: Wall, s0 = 0, s1 = wall.e.len) {
  const A = wall.arc;
  if (A?.wall !== wall) return mark(wall, s0, s1);
  A.facets.forEach((f, i) => {
    const a = Math.max(s0, A.s[i]), b = Math.min(s1, A.s[i + 1]);
    if (b > a) mark(f, a - A.s[i], b - A.s[i]);
  });
}

export function trimGaps(w: Wall, gaps: Span[] = []): Span[] {
  const l = bare.get(w);
  return l ? [...gaps, ...l] : gaps;
}

export function trimLeft(w: Wall, spans: Span[]): Span[] {
  const l = bare.get(w);
  return l ? spans.flatMap(([a, b]) => outside(a, b, l)) : spans;
}

export const trimCleared = (w: Wall | undefined): Span[] => (w && bare.get(w)) || [];
