import type { Packed } from '../scene.ts';

export function casterBreaks(p: Packed): Set<number> | undefined {
  if (!p.clipped) return undefined;
  const at = new Set<number>();
  for (const r of p.clipped.runs) { at.add(r.start); at.add(r.end); }
  for (const [, a, b] of p.spans) { at.add(a); at.add(b); }
  return at;
}
