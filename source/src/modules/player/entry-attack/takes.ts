import type { BrawlClip, BrawlMove, BrawlPose } from '../../characters/api.ts';

export function keepWay(m: BrawlMove, was: BrawlClip | null | undefined, pose: BrawlPose | null): BrawlMove {
  if (m.clip !== 'stagger' || !was?.startsWith('stagger_') || (m.take && pose?.has?.(m.take)) || !pose?.info(was).recorded) return m;
  return { ...m, clip: was };
}
