import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../api.ts';
import type { WayIn } from '../carin/api.ts';
import { keepWay } from '../carin/state.ts';
import { besideDriver } from '../bugseat/passengers.ts';
import type { Car } from '../vehicle.ts';
import { frontTorn } from './torn.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

interface Surveyor { survey?(v: Vehicle, from: V3, over: boolean): unknown }
type Walker = PlayerService & { wayTo?(): Surveyor | null };

const KEEP = 0.25;
let planner: Surveyor | null = null;
let seen: { v: Vehicle; at: number; way: WayIn | null } | null = null;

function find(ctx: Ctx, v: Car): WayIn | null {
  const P = ctx.services.player as Walker | undefined, doors = (planner = P?.wayTo?.() ?? planner);
  const own = (v.cabin?.seats[0]?.at.x ?? v.seat.x) > 0.2 ? 1 : -1;
  const reach = (over: boolean) => !doors?.survey || !!doors.survey(v, P!.position, over);
  if (frontTorn(v, own) && reach(false)) return { side: own, across: false };
  if (frontTorn(v, -own) && doors?.survey && !besideDriver(v) && reach(true)) return { side: -own, across: true };
  return null;
}

export function breach(ctx: Ctx, v: Car, fresh = false): WayIn | null {
  if (coverTheftOff()) return null;
  if (!frontTorn(v, -1) && !frontTorn(v, 1)) return null;
  const now = ctx.time ?? 0;
  if (!fresh && seen?.v === v && now >= seen.at && now - seen.at < KEEP) return seen.way;
  seen = { v, at: now, way: find(ctx, v) };
  return seen.way;
}

export function throughBreach(ctx: Ctx, v: Car, locked: boolean) {
  if (coverTheftOff()) return false;
  const w = locked && v.owner === 'vehicles' && v.driver === 'none' ? breach(ctx, v) : null;
  if (w) keepWay(v, w);
  return false;
}
