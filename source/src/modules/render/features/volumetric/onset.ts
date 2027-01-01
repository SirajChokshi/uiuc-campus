import { luminance } from '../../atmosphere.ts';
import { smooth } from '../../weather.ts';
import type { Medium } from './medium.ts';

export const REST = 4e-5;

export function shaftOnset(m: Pick<Medium, 'beam' | 'shaft' | 'risen'>): number {
  const now = luminance(m.beam) * m.shaft;
  if (now <= REST) return 0;
  const full = now / Math.max(m.risen, 1e-3);
  return smooth(REST, Math.min(5 * REST, Math.max(2 * REST, 0.5 * full)), now);
}
