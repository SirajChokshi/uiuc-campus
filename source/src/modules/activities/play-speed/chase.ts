import { clamp } from '../packs/racing/track.ts';

export function chaseRate(own: number, top: number, back: number, share: number) {
  if (back <= 0 || share <= 0) return own;
  return own + Math.max(0, top - own) * share * clamp(back / 3, 0, 1);
}
