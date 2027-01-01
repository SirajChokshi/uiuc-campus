import type { Home } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';

const doors = new Map<string, [number, number]>();

export function outside(ctx: Ctx, h: Home): [number, number] {
  let o = doors.get(h.id);
  if (o) return o;
  const b = ctx.geo.buildings?.get(h.buildingId);
  let list = b?.entrances ?? [];
  try { if (b) list = ctx.services.buildings?.entrances(b) ?? list; } catch {   }
  const d = list.find((e) => e.main) ?? list[0];
  if (!d) return h.spawn.at;
  const [fx, fz] = yawForward(d.yaw);
  o = [d.at[0] + fx * 2, d.at[1] + fz * 2];
  doors.set(h.id, o);
  return o;
}
