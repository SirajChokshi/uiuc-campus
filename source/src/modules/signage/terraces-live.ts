import type { Bounds } from '../../core/data.ts';
import type { RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { Filled } from './terraces.ts';
import '../heroes/api.ts';
import '../landmarks/api.ts';

const TALL = 1.5;

export function modelShells(ctx: Ctx): Filled | undefined {
  const { landmarks, heroes } = ctx.services, ph = ctx.physics;
  const ids = new Set<string>();
  for (const l of landmarks?.list ?? []) if (l.buildingId) for (const id of [l.buildingId, ...(landmarks!.buildings?.(l.key) ?? [])]) ids.add(id);
  for (const h of heroes?.clearance?.sites ?? []) if (h.buildingId) ids.add(h.buildingId);
  for (const h of heroes?.list ?? []) if (h.ownsCollision) for (const id of h.spec.buildings ?? []) ids.add(id);
  if (!ph || (!ids.size && !landmarks?.list.length)) return undefined;
  const shells: { c: RAPIER.Collider; b: Bounds }[] = [];
  ph.world.forEachCollider((c) => {
    const t = ph.tagOf(c);
    if (!(t?.kind === 'landmark' || (t?.kind === 'building' && t.id && ids.has(t.id))) || !c.isEnabled()) return;
    const v = c.vertices?.();
    if (!v?.length) return;
    const o = c.translation(), b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i] + o.x, z = v[i + 2] + o.z;
      if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x; if (z < b.minZ) b.minZ = z; if (z > b.maxZ) b.maxZ = z;
    }
    shells.push({ c, b });
  });
  if (!shells.length) return undefined;
  const ray = new ph.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  return (x, z, yaw, hw, hd, lo, hi) => {
    const r = Math.hypot(hw, hd);
    let box: RAPIER.Cuboid | undefined;
    for (const { c, b } of shells) {
      if (x < b.minX - r || x > b.maxX + r || z < b.minZ - r || z > b.maxZ + r) continue;
      box ??= new ph.R.Cuboid(hw, (hi - lo) / 2, hd);
      if (c.intersectsShape(box, { x, y: (lo + hi) / 2, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })) return true;
      Object.assign(ray.origin, { x, y: hi + TALL, z });
      if (c.castRay(ray, TALL, true) >= 0) return true;
    }
    return false;
  };
}
