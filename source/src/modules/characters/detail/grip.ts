

interface Mapped {
  fit: number; keep: number;
  more: readonly [number, number, number];
  thumb: number;
}
export interface Grip extends Mapped { side: number }

const sides = (m: Mapped): [Grip, Grip] => [{ ...m, side: 0 }, { ...m, side: 1 }];
const FLAT = sides({ fit: -0.55, keep: 0.5, more: [0, 0.04, 0.25], thumb: 0.8 });
const ROUND = sides({ fit: -0.2, keep: 0.5, more: [-0.5, 0.6, 0.4], thumb: 0.4 });

export function heldGrip(h: { item: string; side: number; flat?: unknown; parade?: string }): Grip | null {
  if (h.flat) return null;
  if (h.parade) return h.parade === 'balloon' ? ROUND[h.side ? 1 : 0] : null;
  const k = /phone|book/.test(h.item) ? FLAT : /cup|mug|bottle|drink|coffee/.test(h.item) ? ROUND : null;
  return k ? k[h.side ? 1 : 0] : null;
}
