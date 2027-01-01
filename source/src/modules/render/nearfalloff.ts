import { max, type N } from './tsl.ts';

export const KNEE = 3;

export function knee2(range: number, height = Infinity) {
  const h = Math.max(height, 0);
  return Math.min(Math.max(1, range / 3) ** 2 / KNEE, h * h);
}

export function eased(d2: N, k2: N): N {
  const under = max(k2.sub(d2), 0).toVar();
  return d2.add(under.mul(under).div(max(k2.mul(2), 0.01)));
}

export function easedAt(d2: number, k2: number) {
  const under = Math.max(k2 - d2, 0);
  return d2 + (under * under) / Math.max(2 * k2, 0.01);
}
