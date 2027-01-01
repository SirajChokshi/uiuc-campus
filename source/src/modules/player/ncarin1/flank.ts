import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

const R = 0.27, SKIN = 0.03;
const ID = { x: 0, y: 0, z: 0, w: 1 }, NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const SOLID = groups(GROUP.player, GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
const CARS = groups(GROUP.player, GROUP.vehicle);
const torso = new RAPIER.Capsule(0.35, R), near = new RAPIER.Ball(R + 0.1);
const MID = 0.95;

const cast = (ph: Physics, b: Body, x: number, y: number, z: number, dx: number, dz: number, len: number) =>
  ph.world.castShape({ x, y: y + MID, z }, ID, { x: dx, y: 0, z: dz }, torso, 0, len + SKIN, false, NO_SENSORS, SOLID, b.collider);

export function slideAlong(ph: Physics, b: Body, from: V3, vx: number, vz: number, dt: number) {
  const dx = vx * dt, dz = vz * dt, want = Math.hypot(dx, dz), f = b.feet;
  if (want < 0.004) return;
  const got = Math.hypot(f.x - from.x, f.z - from.z), rose = f.y - from.y > 0.02;
  if (got > want * 0.3 && !rose) return;
  if (!ph.world.intersectionWithShape({ x: from.x, y: from.y + 0.8, z: from.z }, ID, near, NO_SENSORS, CARS, b.collider)) return;
  if (rose && (!b.floor || (b.floor.isValid() && (b.floor.collisionGroups() >>> 16) === GROUP.vehicle))) {
    const g = b.floorAt(f.x, f.y + 0.1, f.z, 0.8, GROUP.ground | GROUP.static);
    if (g && f.y - g.y > 0.02 && Math.abs(g.y - from.y) < 0.1) { f.y = g.y; b.grounded = true; b.floor = g.collider; b.vel.y = 0; b.rigid.setNextKinematicTranslation({ x: f.x, y: f.y + 0.91, z: f.z }); }
    if (got > want * 0.3) return;
  }
  if (!b.grounded) return;
  const ux = dx / want, uz = dz / want;
  const hit = cast(ph, b, from.x, from.y, from.z, ux, uz, want + 0.05);
  let mx: number, mz: number;
  if (!hit) { mx = dx; mz = dz; }
  else {
    if ((hit.collider.collisionGroups() >>> 16) !== GROUP.vehicle) return;
    const n = Math.hypot(hit.normal1.x, hit.normal1.z);
    if (n < 0.3) return;
    const nx = hit.normal1.x / n, nz = hit.normal1.z / n, into = Math.min(0, ux * nx + uz * nz);
    const tx = ux - nx * into, tz = uz - nz * into, k = Math.hypot(tx, tz);
    if (k < 0.2) return;
    const len = want * Math.sqrt(k), sx = tx / k + nx * 0.05, sz = tz / k + nz * 0.05, sl = Math.hypot(sx, sz);
    const h2 = cast(ph, b, from.x, from.y, from.z, sx / sl, sz / sl, len), go = h2 ? Math.max(0, h2.time_of_impact - SKIN) : len;
    mx = (sx / sl) * go; mz = (sz / sl) * go;
  }
  if (Math.hypot(mx, mz) <= got + 0.002) return;
  const g = b.floorAt(from.x + mx, from.y + 0.3, from.z + mz, 0.6, GROUP.ground | GROUP.static);
  if (!g) return;
  f.x = from.x + mx; f.z = from.z + mz; f.y = Math.abs(g.y - from.y) < 0.15 ? g.y : from.y;
  b.rigid.setNextKinematicTranslation({ x: f.x, y: f.y + 0.91, z: f.z });
}
