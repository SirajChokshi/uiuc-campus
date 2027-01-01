import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

type P3 = { x: number; y: number; z: number };

export function watched(ctx: Ctx, p: P3, far = 45) {
  const cam = ctx.camera, e = cam?.matrixWorldInverse?.elements, k = cam?.projectionMatrix?.elements[0];
  if (!e || !k) return false;
  const y = p.y + 1, cx = e[0] * p.x + e[4] * y + e[8] * p.z + e[12], cz = -(e[2] * p.x + e[6] * y + e[10] * p.z + e[14]);
  const d = Math.hypot(cx, cz);
  if (d > far) return false;
  return d < 4 || (cz > -1 && Math.abs(cx * k) < cz * 1.2 + 2);
}

export const parked = (ctx: Ctx, v: Vehicle, top = 1.5) => Math.abs(v.speed) <= top && !!ctx.services.vehicles?.all.includes(v);

export const carWatched = (ctx: Ctx, v: Vehicle) => (v === ctx.services.player?.vehicle && !!ctx.camera?.matrixWorldInverse) || watched(ctx, v.position);
