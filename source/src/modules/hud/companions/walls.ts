import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';

const WALL = /^(building|landmark|hero|wall|interior|interior_floor|interior_wall|storefront|door|garage|ceiling|roof|floor|home|house|shed|tunnel)$/;
const dir: V3 = { x: 0, y: 0, z: 0 }, from: V3 = { x: 0, y: 0, z: 0 };

export function walled(ctx: Ctx, eye: V3, x: number, y: number, z: number): boolean {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, d = Math.hypot(dx, dy, dz);
  if (d < 1.2) return false;
  const ph = ctx.physics;
  if (!ph?.raycast) return mapped(ctx, eye, x, y, z, d);
  dir.x = dx / d; dir.y = dy / d; dir.z = dz / d;
  from.x = eye.x; from.y = eye.y; from.z = eye.z;
  let left = d - 0.4;
  for (let i = 0; i < 4 && left > 0; i++) {
    const hit = ph.raycast(from, dir, left, GROUP.static);
    if (!hit) return false;
    const kind = hit.tag?.kind ?? '';
    if (!kind || WALL.test(kind)) return true;
    const on = hit.dist + 0.3;
    from.x += dir.x * on; from.y += dir.y * on; from.z += dir.z * on;
    left -= on;
  }
  return false;
}

function mapped(ctx: Ctx, eye: V3, x: number, y: number, z: number, d: number) {
  const geo = ctx.geo;
  if (!geo?.buildingAt) return false;
  const a = geo.buildingAt(eye.x, eye.z), b = geo.buildingAt(x, z);
  for (let k = 1.5; k < d - 1; k += 1.5) {
    const t = k / d, q = geo.buildingAt(eye.x + (x - eye.x) * t, eye.z + (z - eye.z) * t);
    if (q && q !== a && q !== b && eye.y + (y - eye.y) * t < (q.baseY ?? 0) + (q.height || 6)) return true;
  }
  return false;
}
