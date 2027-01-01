import type { Bumper } from '../../bugdrive/bumper.ts';
import type { Model } from '../../model.ts';
import type { Blow } from '../api.ts';

export function shedsBumper(m: Model, c: Bumper) {
  const { low, high } = c.band, tall = high - low;
  if (m.spec.h > 1.85 && tall > 0.25) return false;
  if (low > 0.36 && tall > 0.3) return false;
  return tall * c.size[0] < 0.76;
}

export function squaresHood(b: Pick<Blow, 'x' | 'nz' | 'spread'>, hw: number) {
  return Math.abs(b.nz) > 0.6 && Math.abs(b.x) - Math.min(b.spread, 1) * 0.5 < hw * 0.4;
}
