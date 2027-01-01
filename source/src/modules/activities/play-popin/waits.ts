import type { Ctx } from '../../../core/types.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { curbside } from '../nmission/curbside.ts';
import type { Roads, Stop } from '../packs/jobs/roads.ts';
import type { Activity } from '../plan.ts';
import type { Kerb } from './realstart.ts';

export function waits(ctx: Ctx, roads: Roads, kind: VehicleKind, s: Stop): Kerb | null {
  if (ctx.services.player?.vehicle?.kind === kind) return null;
  try { return curbside(ctx, roads.sites, { dynamic: true } as Activity, { vehicle: { kind, at: s.lane, yaw: s.yaw, seat: true }, steps: [], reward: 0 }); } catch { return null; }
}
