
export interface Abreast { side: number; back: number; off: number }

const PLACES: readonly (readonly [number, number])[] = [[0.5, 0.6], [0.3, 0.7], [0.65, 0.45]];
export const APART = 0.62;

export function across(turn: number, p: Abreast) {
  return Math.abs(-p.back * Math.sin(turn) - p.side * p.off * Math.cos(turn));
}

export function abreast(turn: number, side: number, fits: (p: Abreast) => boolean): Abreast | null {
  let best: Abreast | null = null, top = -Infinity;
  for (const s of [side, -side]) for (const [i, [back, off]] of PLACES.entries()) {
    const p = { side: s, back, off };
    const nearer = -back * Math.cos(turn) + s * off * Math.sin(turn);
    const gap = Math.min(across(turn, p), across(turn + 0.2, p));
    const score = Math.min(gap, APART + 0.1) - i * 0.04 - (s === side ? 0 : 0.03) - Math.max(0, nearer) * 0.1;
    if (score > top && fits(p)) { top = score; best = p; }
  }
  return best;
}
