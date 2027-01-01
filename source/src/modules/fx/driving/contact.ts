import { GROUP, type Physics, type RAPIER, type Tag, type V3 } from '../../../core/physics.ts';

export interface Touch {
  nx: number; nz: number;
  gap: number;
  tag?: Tag;
}
export const HARD = GROUP.static | GROUP.prop | GROUP.vehicle;
const n = { x: 0, y: 0, z: 0 };

export function nearestTouch(ph: Physics, body: RAPIER.RigidBody, reach: number, out: Touch) {
  if (!body.numColliders()) return false;
  const hull = body.collider(0);
  out.gap = reach; out.tag = undefined;
  let found = false;
  ph.world.contactPairsWith(hull, (o) => {
    if (!o || !((o.collisionGroups() >>> 16) & HARD)) return;
    ph.world.contactPair(hull, o, (m, flipped) => {
      const count = m.numContacts();
      for (let i = 0; i < count; i++) {
        const d = m.contactDist(i);
        if (d >= out.gap) continue;
        m.normal(n);
        const l = Math.hypot(n.x, n.z);
        if (Math.abs(n.y) > 0.6 || l < 0.1) return;
        const s = (flipped ? 1 : -1) / l;
        out.gap = d; out.nx = n.x * s; out.nz = n.z * s; out.tag = ph.tagOf(o); found = true;
        return;
      }
    });
  });
  return found;
}

export function stillBeside(ph: Physics, at: V3, t: Touch, reach: number, mask: number = GROUP.static | GROUP.prop, ax = 0, az = 0) {
  const hit = ph.raycast({ x: at.x + ax, y: at.y + 0.6, z: at.z + az }, { x: -t.nx, y: 0, z: -t.nz }, reach, mask);
  return !!hit && hit.normal.x * t.nx + hit.normal.z * t.nz > 0.85;
}

export function obstacleAt(ph: Physics, from: V3, at: V3): Tag | undefined {
  const dx = at.x - from.x, dz = at.z - from.z, l = Math.hypot(dx, dz);
  if (l < 0.1) return undefined;
  return ph.raycast({ x: from.x, y: from.y + 0.6, z: from.z }, { x: dx / l, y: 0, z: dz / l }, l + 1.5, GROUP.static | GROUP.prop)?.tag;
}
