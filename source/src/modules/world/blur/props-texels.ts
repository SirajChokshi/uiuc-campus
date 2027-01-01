import { fitTexture } from '../../../core/assets.ts';

export function fitShare(w: number, h: number, share: number, cap: number): [number, number] {
  const long = Math.max(w, h), side = Math.sqrt(w * h);
  if (long <= 2 * side) return fitTexture(w, h, share);
  const k = Math.min(1, share / side, (2 * cap) / long);
  return k > 0.9 ? [w, h] : [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
