import type { Ctx } from '../../../core/types.ts';
import { sight } from '../drive-hooks/reserve.ts';

const OPEN = /parking|canopy|stadium|greenhouse/;

function walled(ctx: Ctx, x: number, y: number, z: number) {
  const c = ctx.camera.position, geo = ctx.geo, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
  if (d < 12) return false;
  for (let t = 3; t < d - 4; t += 1.5) {
    const b = geo.buildingAt(c.x + (dx * t) / d, c.z + (dz * t) / d);
    if (!b || OPEN.test(b.kind) || b.parkingDecks?.length || b.parts?.length) continue;
    const at = c.y + ((y - c.y) * t) / d;
    if (at > b.baseY && at < b.baseY + b.height - 1) return true;
  }
  return false;
}

export function inView(ctx: Ctx) {
  const sees = sight(ctx, 250);
  return (x: number, y: number, z: number) => {
    if (!sees(x, y, z)) return false;
    const c = ctx.camera.position, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1;
    for (const k of [-3, 0, 3]) if (!walled(ctx, x - (dz / d) * k, y + 2, z + (dx / d) * k)) return true;
    return false;
  };
}
