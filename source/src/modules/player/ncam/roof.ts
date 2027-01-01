import type { V3 } from '../../../core/physics.ts';

export function overhead(half: V3, c: { translation(): V3 }, feet: number) {
  return half.y < 0.3 && Math.min(half.x, half.z) >= 0.6 && c.translation().y - half.y - feet > 1.8;
}
