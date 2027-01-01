import type { BrawlClip, BrawlMove } from '../../characters/api.ts';
import type { Move } from '../melee/rules.ts';

export const REEL_FOR = 0.7;

export function bystanderReel(clip: BrawlClip, m: Move, yaw: number, sx: number, sz: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const move: BrawlMove = { clip, seconds: REEL_FOR + 0.1, impact: 0.1, reel: [sx * c - sz * s, sx * s + sz * c] };
  return { move, len: REEL_FOR, far: Math.min(0.6, 0.3 + m.push), over: 0.5 };
}
