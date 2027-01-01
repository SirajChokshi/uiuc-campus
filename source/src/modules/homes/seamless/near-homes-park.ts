import type { Ctx } from '../../../core/types.ts';
import type { Approach } from '../homes-entry/traffic-stop.ts';

export const OVERRUN = 5;
export const PULLED = 0.5;
export const ACROSS = 0.8;

export const WAYPOINT_M = 20;

type World = Pick<Ctx, 'services'>;

export const gettingOut = (ctx: World) => ctx.services.player?.boarding === 'exit';

export function parked(ctx: World, on: Approach | null, x: number, z: number, fx: number, fz: number, queued: boolean, named: boolean) {
  if (named) return true;
  if (ctx.services.world?.parkingStalls?.(x, z, 3)?.some((s) => Math.hypot(s.x - x, s.z - z) < Math.max(s.width, 1.5))) return true;
  if (!on) return false;
  let d = Infinity, s = 0, cos = 1;
  for (let i = 1; i < on.path.length; i++) {
    const [ax, az] = on.path[i - 1], [bx, bz] = on.path[i], l = on.at[i] - on.at[i - 1];
    if (l < 1e-6) continue;
    const ux = (bx - ax) / l, uz = (bz - az) / l, u = Math.max(0, Math.min(l, (x - ax) * ux + (z - az) * uz));
    const k = Math.hypot(x - ax - ux * u, z - az - uz * u);
    if (k < d) { d = k; s = on.at[i - 1] + u; cos = -(ux * fx + uz * fz); }
  }
  if (d > on.half + PULLED || cos < ACROSS) return true;
  return on.kind === 'stop' && !queued && s < on.line - OVERRUN;
}
