import type { V3 } from '../../../core/physics.ts';

interface Chaser { readonly position: V3; readonly dist: number; readonly up: boolean; readonly incoming: number }

const NEAR = 3.4;

const level = (me: V3, f: Chaser) => f.up && Math.abs(f.position.y - me.y) < 1.5;

export const threat = <F extends Chaser>(foes: readonly F[], me: V3): F | null => foes.find((f) => f.incoming >= 0 && f.dist < NEAR && level(me, f)) ?? null;

export function rejoin<F extends Chaser>(foes: readonly F[], me: V3, [wx, wz, ws]: readonly [number, number, number], sprint: boolean): F | null {
  if (sprint && ws > 0) return null;
  const t = threat(foes, me);
  if (t) return t;
  let best: F | null = null;
  for (const f of foes) if (f.dist < NEAR && level(me, f) && (!best || f.dist < best.dist)) best = f;
  if (!best) return null;
  const away = ws > 0 ? (wx * (me.x - best.position.x) + wz * (me.z - best.position.z)) / (best.dist || 1) : 0;
  return away > 0 ? null : best;
}
