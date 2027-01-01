import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { mantleExit, mantleTime, vaultExit } from '../feel/traverse.ts';
import { clamp, ease } from '../jumpb/arc.ts';
import type { Traversal } from '../moves/parkour.ts';
import type { Climber } from '../moves/climber.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 }, NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
const CARS = new Set<string>(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);
const HOOD = 1.4, ROOF = 2.1, WIDEST = 2.6;
const knee = new RAPIER.Ball(0.15), torso = new RAPIER.Capsule(0.3, 0.22), DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 };

export function carAhead(ph: Physics, self: RAPIER.Collider, f: V3, dx: number, dz: number, far: number) {
  const hit = ph.world.castShape({ x: f.x, y: f.y + 0.7, z: f.z }, ID, { x: dx, y: 0, z: dz }, knee, 0, far, false, NO_SENSORS, SOLID, self);
  if (!hit || (hit.collider.collisionGroups() >>> 16) !== GROUP.vehicle) return null;
  const car = ph.tagOf(hit.collider)?.ref as Vehicle | undefined;
  if (!car || !CARS.has(car.kind) || Math.abs(car.speed) > 0.5 || car.driver !== 'none') return null;
  const q = hit.collider.rotation();
  if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.95) return null;
  return { car, near: hit.time_of_impact + 0.15, owner: hit.collider.parent()?.handle };
}

export function overCar(ph: Physics, b: Body, dx: number, dz: number, speed: number, safe: (p: V3) => boolean = () => true): Traversal | null {
  const f = b.feet, found = carAhead(ph, b.collider, f, dx, dz, 1.6);
  if (!found) return null;
  const { car, owner } = found;
  let rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
  const side = rx * dx + rz * dz;
  if (Math.abs(side) < 0.6) return null;
  if (side < 0) { rx = -rx; rz = -rz; }
  const again = carAhead(ph, b.collider, f, rx, rz, 1.9);
  if (!again || again.car !== car) return null;
  const near = again.near, dir = { x: rx, y: 0, z: rz };
  const at = (d: number, y: number): V3 => ({ x: f.x + rx * d, y, z: f.z + rz * d });
  const clear = (o: V3, d: V3, len: number) => !ph.world.castShape(o, ID, d, torso, 0, Math.max(0.01, len), false, NO_SENSORS, SOLID, b.collider);
  const topAt = (d: number) => { const p = at(d, 0), g = b.floorAt(p.x, f.y + ROOF + 0.4, p.z, ROOF + 0.2, GROUP.vehicle); return g && g.collider.parent()?.handle === owner ? g.y : null; };
  let top = topAt(near + 0.3);
  if (top === null) return null;
  let far = near + 0.3;
  for (let d = near + 0.5; d <= near + WIDEST + 0.2; d += 0.2) {
    const y = topAt(d);
    if (y === null) break;
    top = Math.max(top, y); far = d;
  }
  const h = top - f.y, run = clamp(speed, 0, 7.5), from = { x: f.x, y: f.y, z: f.z };
  if (h < 0.6 || h > ROOF || !clear({ x: f.x, y: f.y + 1.1, z: f.z }, UP, h - 0.3)) return null;

  if (h <= HOOD && far - near <= WIDEST) {
    const d = far + 0.75, p = at(d, 0), g = b.floorAt(p.x, top, p.z, h + 0.8);
    if (g && g.ny > 0.8 && !g.collider.parent() && Math.abs(g.y - f.y) < 0.6 && b.free(p.x, g.y + 0.02, p.z)
      && clear(at(0, top + 0.62), dir, d) && clear(at(d, top + 0.62), DOWN, top + 0.62 - (g.y + 0.7))) {
      const to = at(d, g.y);
      if (safe(to)) return { kind: 'vault', from, to, dx: rx, dz: rz, near, far, length: d, top, duration: clamp(0.3 + d * 0.12 - 0.06 * ease(4, 7.5, run), 0.55, 0.75), exit: vaultExit(run), low: false };
    }
  }
  const d = near + 0.6, p = at(d, 0), g = b.floorAt(p.x, f.y + ROOF + 0.4, p.z, ROOF + 0.2, GROUP.vehicle);
  if (!g || g.ny < 0.8 || g.collider.parent()?.handle !== owner || !b.free(p.x, g.y + 0.02, p.z) || !clear(at(0, g.y + 0.7), dir, d)) return null;
  return { kind: 'mantle', from, to: at(d, g.y), dx: rx, dz: rz, near, far: d, length: d, top: g.y, duration: mantleTime(near, g.y - f.y, run), exit: mantleExit(g.y - f.y, run), low: g.y - f.y < 1 };
}

interface Inner { safe?(p: V3): boolean }

const TAKE = 1.0;

export function crossCars(climber: Climber, ph: Physics, allowed: () => boolean = () => true) {
  const start = climber.start.bind(climber), follow = climber.follow.bind(climber), awaits = climber.awaits.bind(climber);
  const inner = climber as unknown as Inner, safe = (p: V3) => inner.safe?.(p) ?? true;
  const take = (m: Traversal) => { climber.move = m; climber.t = 0; return m; };
  const across = (car: Vehicle, dx: number, dz: number) => Math.abs(Math.cos(car.yaw) * dx - Math.sin(car.yaw) * dz) >= 0.6;

  climber.start = (b, dx, dz, speed, air, onlyVault = false) => {
    if (!air && !onlyVault && speed > 0 && allowed()) {
      const a = carAhead(ph, b.collider, b.feet, dx, dz, 1.4);
      if (a && across(a.car, dx, dz) && climber.permitted(b)) {
        if (a.near > TAKE + 0.25 && speed > 2.5) return null;
        const m = overCar(ph, b, dx, dz, speed, safe);
        if (m) return take(m);
      }
    }
    return start(b, dx, dz, speed, air, onlyVault);
  };
  climber.awaits = (b, dx, dz, far) => {
    if (awaits(b, dx, dz, far)) return true;
    const a = allowed() ? carAhead(ph, b.collider, b.feet, dx, dz, Math.min(far, 4.5)) : null;
    return !!a && across(a.car, dx, dz) && climber.permitted(b);
  };
  climber.follow = (b, from, dx, dz, speed, aimed = true) => {
    const m = follow(b, from, dx, dz, speed, aimed);
    if (m || from === null || !allowed()) return m;
    const up = b.feet.y - from;
    if (up < -0.3 || up > 1.2) return null;
    const feet = { x: b.feet.x, y: b.feet.y, z: b.feet.z };
    b.feet.y = from;
    let c: Traversal | null = null;
    try {
      const a = carAhead(ph, b.collider, b.feet, dx, dz, TAKE);
      if (a && climber.permitted(b)) c = overCar(ph, b, dx, dz, Math.max(speed, 2.5), safe);
    } finally { b.feet.y = feet.y; }
    if (!c) return null;
    c.from = feet;
    return take(c);
  };
}
