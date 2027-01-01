import * as THREE from 'three/webgpu';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';

const LOOKS = [400, 120, 60];
const AGAIN = 3;
const BUDGET = 40;
const INSET = 0.25, LOW = 0.5;
const MASK = groups(GROUP.all, GROUP.static | GROUP.prop);
const DOWN = { x: 0, y: -1, z: 0 };
const at = new THREE.Vector3();

export function lodged(ph: Physics, v: Pick<Car, 'position' | 'object' | 'spec'>) {
  const s = v.spec, q = v.object.quaternion, top = Math.max(LOW + 0.4, Math.min(s.h - 0.2, 1.8));
  const hw = Math.max(0.2, s.w / 2 - INSET), hl = Math.max(0.4, s.l / 2 - INSET);
  at.set(0, (LOW + top) / 2, 0).applyQuaternion(q).add(v.position);
  if (ph.world.intersectionWithShape(at, q, new RAPIER.Cuboid(hw, (top - LOW) / 2, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, MASK)) return true;
  for (const k of [-0.6, 0, 0.6]) {
    at.set(0, top, k * hl).applyQuaternion(q).add(v.position);
    if (ph.raycast(at, DOWN, top - LOW, GROUP.static)) return true;
  }
  return false;
}

interface Seen { n: number; at: number }
const seen = new WeakMap<Car, Seen>();

export function clearLodged(ctx: Ctx, parked: ReadonlyMap<string, Car>, taken: Set<string>, remove: (v: Car) => void, kept: (v: Car) => boolean) {
  const p = ctx.services.player?.position;
  if (!p || ctx.services.interiors?.inside) return;
  let left = BUDGET;
  for (const [id, v] of parked) {
    if (v.spec.two || v.chassis || v.sheltered) continue;
    let s = seen.get(v);
    if (!s) seen.set(v, (s = { n: 0, at: 0 }));
    if (s.n > LOOKS.length) continue;
    if (s.n === LOOKS.length) {
      if (ctx.time - s.at < AGAIN) continue;
      s.n++;
    } else {
      const d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
      if (d > LOOKS[s.n]) continue;
      while (s.n < LOOKS.length && d <= LOOKS[s.n]) s.n++;
      s.at = ctx.time;
    }
    if (lodged(ctx.physics, v) && !kept(v)) { taken.add(id); remove(v); }
    if (--left <= 0) return;
  }
}
