import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { mantleTime } from '../feel/traverse.ts';
import type { Traversal } from '../moves/parkour.ts';

const LOWEST = 1.15, HIGHEST = 2.1;
const ID = { x: 0, y: 0, z: 0, w: 1 }, NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
const knee = new RAPIER.Ball(0.15), torso = new RAPIER.Capsule(0.4, 0.24);

export function ontoCar(ph: Physics, b: Body, dx: number, dz: number, speed: number): Traversal | null {
  const f = b.feet, dir = { x: dx, y: 0, z: dz }, reach = speed > 1 ? 1.1 : 0.6;
  const hit = ph.world.castShape({ x: f.x, y: f.y + 0.8, z: f.z }, ID, dir, knee, 0, reach, false, NO_SENSORS, SOLID, b.collider);
  if (!hit || (hit.collider.collisionGroups() >>> 16) !== GROUP.vehicle) return null;
  const car = ph.tagOf(hit.collider)?.ref as Vehicle | undefined;
  if (car && (car.kind === 'bike' || car.kind === 'scooter' || Math.abs(car.speed) > 0.5 || car.driver !== 'none')) return null;
  const q = hit.collider.rotation();
  if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.95) return null;
  const near = hit.time_of_impact + 0.15, owner = hit.collider.parent()?.handle;
  const at = (d: number, y: number) => ({ x: f.x + dx * d, y, z: f.z + dz * d });
  const top = (d: number) => { const p = at(d, 0); return b.floorAt(p.x, f.y + HIGHEST + 0.3, p.z, HIGHEST, GROUP.vehicle); };
  const first = top(near + 0.12);
  if (!first) return null;
  for (const inset of [0.4, 0.6, 0.8]) {
    const d = near + inset, g = top(d);
    if (!g || g.ny < 0.8 || g.collider.parent()?.handle !== owner) return null;
    const h = g.y - f.y;
    if (h < LOWEST && inset === 0.4 && first.y - f.y < LOWEST) return null;
    if (h > HIGHEST || h < LOWEST - 0.1) return null;
    const to = at(d, g.y);
    if (!b.free(to.x, g.y + 0.02, to.z)) continue;
    const up = ph.world.castShape(at(0, f.y + 1.1), ID, { x: 0, y: 1, z: 0 }, torso, 0, h, false, NO_SENSORS, SOLID, b.collider);
    if (up || ph.world.castShape(at(0, g.y + 0.75), ID, dir, torso, 0, d, false, NO_SENSORS, SOLID, b.collider)) return null;
    return { kind: 'mantle', from: { ...f }, to, dx, dz, near, far: d, length: d, top: g.y, duration: mantleTime(near, h, speed), exit: 0, low: false };
  }
  return null;
}
