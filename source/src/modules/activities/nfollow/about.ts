import type { XZ } from '../../../core/data.ts';

export const doubledBack = (hx: number, hz: number, ux: number, uz: number) => hx * ux + hz * uz < -0.5;

export function sideAfter(flip: number, side: number, hx: number, hz: number, me: XZ, self: XZ) {
  const right = (self[0] - me[0]) * -hz + (self[1] - me[1]) * hx;
  if (Math.abs(right) < 0.5) return -flip;
  return right * side > 0 ? 1 : -1;
}
