import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { letOut } from '../bugseat/dropoff.ts';
import type { Person } from '../packs/roadtrips/trip.ts';
import { canStepOut, climbOn, type LateClimb } from './late.ts';

const posts = new WeakMap<Person, { x: number; z: number; r: number; b: number }>();
const late = new WeakMap<Person, LateClimb>();

const frame = (v: Vehicle, x: number, z: number) => {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z;
  return { r: dx * c - dz * s, b: dx * s + dz * c };
};

export function markPost(f: Person | null, v: Vehicle) {
  if (f) posts.set(f, { x: v.position.x, z: v.position.z, ...frame(v, f.a.position.x, f.a.position.z) });
}

export function keepPost(f: Person, v: Vehicle, blocked: (q: XZ) => boolean) {
  const m = posts.get(f);
  if (!m) return;
  posts.delete(f);
  if (Math.hypot(v.position.x - m.x, v.position.z - m.z) < 2 || !f.a.teleport) return;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  const q: XZ = [v.position.x + m.r * c + m.b * s, v.position.z - m.r * s + m.b * c];
  if (!blocked(q)) f.a.teleport(q, Math.atan2(q[0] - v.position.x, q[1] - v.position.z));
}

export function boardNow(ctx: Ctx | undefined, f: Person, v: Vehicle, every: (tick: (dt: number) => boolean) => void): boolean {
  const k = f.boarding < 90 ? climbOn(ctx, f.a, v, 'companion') : null;
  if (!k) return false;
  f.boarding = -1; f.seated = v;
  late.set(f, k); every(k.tick);
  return true;
}

export function stepOut(ctx: Ctx, f: Person, hold: (v: Vehicle) => void, every: (tick: (dt: number) => boolean) => void): Promise<void> | null {
  late.get(f)?.end();
  const v = f.seated, a = f.a;
  if (!canStepOut(ctx, v) || a.vehicle !== v) return null;
  f.seated = null;
  const tick = letOut(a, hold);
  let t = 0;
  return new Promise((done) => every((dt) => {
    tick(dt); t += dt;
    if (a.vehicle === v && !f.gone && t < 4) return true;
    done(); return false;
  }));
}
