import type { DoorUse } from '../dooranim/api.ts';

const REACH = 0.2;
const WIDE_IN = 0.16, WIDE_OUT = 0.2;
const SHUT = 0.36;
const QUICK = 1;

interface Climber { boarding?: 'enter' | 'exit' | null; climbAt?: number; climbLength?: number }

export function leadDoor(P: Climber, use: DoorUse): DoorUse {
  const len = P.climbLength, follow = use.progress;
  if (!len || len < QUICK || !follow || P.climbAt === undefined) return use;
  const entering = use.entering !== false, lead = entering ? REACH / len : 0;
  return {
    ...use,
    keys: [-lead, entering ? WIDE_IN : WIDE_OUT, 1, 1 + SHUT / len],
    progress: () => {
      const u = follow(), at = P.climbAt;
      if (entering && u < 1 && at !== undefined && at < 0 && P.boarding === 'enter') return Math.max(-1, at / len);
      return u;
    },
  };
}
