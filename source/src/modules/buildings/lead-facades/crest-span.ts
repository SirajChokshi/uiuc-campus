
import type { Wall } from '../model.ts';

interface Piece { w: Wall; s0: number; s1: number }

export function crestSpans<T extends Piece>(pieces: T[], min: number): T[] {
  const out: T[] = [], last = new Map<Wall, T>();
  for (const p of [...pieces].sort((a, b) => a.s0 - b.s0)) {
    const k = last.get(p.w);
    if (k && p.s0 - k.s1 < 0.05) { k.s1 = Math.max(k.s1, p.s1); continue; }
    const c = { ...p };
    out.push(c); last.set(p.w, c);
  }
  return out.filter((p) => p.s1 - p.s0 >= min);
}
