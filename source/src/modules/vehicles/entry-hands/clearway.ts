import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { JackView } from '../carin/api.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import { frame } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

type Walker = PlayerService & { wayTo?(): unknown; boarding?: 'enter' | 'exit' | null; climbAt?: number };

const ROOM = 0.25;
const LATE = 0.3;
const LONGEST = 1.6;
const EARLY = 0.04;

export function crossesSwing(p: DoorPlan, x: number, z0: number, farX: number, z: number) {
  const len = p.z1 - p.hz, full = Math.abs(p.angle);
  for (let i = 0; i <= 12; i++) {
    const out = (x + ((farX - x) * i) / 12 - p.hx) * p.side, back = z0 + ((z - z0) * i) / 12 - p.hz;
    if (out < LATE) break;
    const a = Math.min(full, Math.max(0, Math.atan2(out, back))), along = Math.min(len, Math.max(0, out * Math.sin(a) + back * Math.cos(a)));
    if (Math.hypot(out - along * Math.sin(a), back - along * Math.cos(a)) < ROOM) return true;
  }
  return false;
}

const held = new WeakSet<JackView>();

export function stepRound(j: JackView, v: Car, p: DoorPlan, by: V3, farX: number, z: number) {
  if (coverTheftOff()) return false;
  const [x, z0] = frame(v, by.x, by.z);
  if (!(j.ctx.services.player as Walker | undefined)?.wayTo || !crossesSwing(p, x, z0, farX, z)) return false;
  held.add(j);
  return true;
}

export function steppingRound(j: JackView, ctx: Ctx, waited: number): boolean | null {
  if (!held.has(j)) return null;
  const P = ctx.services.player as Walker | undefined;
  return waited < LONGEST && P?.vehicle === j.v && P.boarding === 'enter' && (P.climbAt ?? 0) < -EARLY;
}
