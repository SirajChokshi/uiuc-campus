import { isDrivable } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { Terrain } from '../drivers/scenery.ts';
import type { Verge } from './around.ts';

const PAVED = new Set(['asphalt', 'concrete', 'pavers', 'sidewalk']);
const o = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };

export function vergeCheck(ctx: Ctx): Verge {
  let land: Terrain | undefined;
  return (ax, az, bx, bz, y) => {
    const W = ctx.services.world, d = Math.hypot(bx - ax, bz - az);
    if (!W || d < 0.1 || !Number.isFinite(y)) return 1;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, ux = (bx - ax) / d, uz = (bz - az) / d;
    const away = (x: number, z: number) => {
      const t = Math.max(0, Math.min(d, (x - ax) * ux + (z - az) * uz));
      return Math.hypot(x - ax - ux * t, z - az - uz * t);
    };
    land ??= new Terrain(ctx.geo, ctx.data.areas ?? []);
    let paved = true;
    for (let i = 0; i <= 4; i++) {
      const x = ax + ((bx - ax) * i) / 4, z = az + ((bz - az) * i) / 4, g = W.groundY(x, z, y), kind = W.surfaceAt(x, z, g);
      if (Math.abs(g - y) > 0.6 || land.solid(x, z)) return 0;
      paved &&= PAVED.has(kind);
    }
    for (const h of ctx.geo.roadsNear(mx, mz, 10)) if ((isDrivable(h.road) || h.road.kind === 'rail') && h.dist < h.road.width / 2 + 0.3) return 0;
    for (const p of W.propsNear?.(mx, mz, d / 2 + 2) ?? []) if (!/manhole|marking/.test(p.kind) && away(p.x, p.z) < (p.radius ?? 0.3) + 0.3) return 0;
    for (const t of ctx.services.nature?.treesNear?.(mx, mz, d / 2 + 1) ?? []) if (away(t.x, t.z) < 0.6) return 0;
    dir.x = ux; dir.z = uz;
    for (const side of [-0.2, 0.2]) {
      o.x = ax - uz * side; o.y = y + 0.6; o.z = az + ux * side;
      const h = ctx.physics.raycast(o, dir, d, GROUP.static | GROUP.prop);
      if (h && Math.abs(h.normal.y) < 0.6) return 0;
    }
    return paved ? 2 : 1;
  };
}
