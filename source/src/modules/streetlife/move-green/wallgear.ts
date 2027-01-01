import { yawForward, type Geo } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';
import { specOf, type Variant } from '../catalog.ts';
import type { Item } from '../layout.ts';

const DEEP = 0.4;
const PASS = 1.2;
const INTO = 0.3;
const WALKERS = groups(GROUP.prop, GROUP.player);
const WALLS = groups(GROUP.player, GROUP.static);

export function juts(it: Item, v: Variant) {
  const k = specOf(it.kind);
  return !!k.wall && !k.solid && !k.high && v.d >= DEEP && (v.base ?? 0) < 1.2;
}

export function passable(ph: Physics, geo: Pick<Geo, 'buildingAt'>, it: Item, v: Variant) {
  const [fx, fz] = yawForward(it.yaw), ux = -fz, uz = fx, ray = new RAPIER.Ray({ x: 0, y: it.y + 1, z: 0 }, { x: fx, y: 0, z: fz });
  for (const u of [-0.4, 0, 0.4]) {
    ray.origin.x = it.x + fx * v.d + ux * u * v.w; ray.origin.z = it.z + fz * v.d + uz * u * v.w;
    for (const o of [PASS / 2, PASS]) if (geo.buildingAt(ray.origin.x + fx * o, ray.origin.z + fz * o)) return false;
    if (ph.world.castRay(ray, PASS, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WALLS)) return false;
  }
  return true;
}

export function gearBlock(ph: Physics, it: Item, v: Variant) {
  const [fx, fz] = yawForward(it.yaw), d = v.d * 0.9, mid = (d - INTO) / 2;
  const desc = RAPIER.ColliderDesc.cuboid(v.w * 0.45, (v.h + INTO) / 2, (d + INTO) / 2)
    .setTranslation(it.x + fx * mid, it.y + (v.h - INTO) / 2, it.z + fz * mid)
    .setRotation({ x: 0, y: Math.sin(it.yaw / 2), z: 0, w: Math.cos(it.yaw / 2) });
  const c = ph.addStatic(desc, { kind: it.kind, id: `streetlife:${Math.round(it.x * 10)},${Math.round(it.z * 10)}` }, GROUP.prop);
  c.setCollisionGroups(WALKERS);
  return c;
}
