import { GROUP, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../world/api.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';
import { clamp, live, type Body } from './core.ts';

export type Rig = Partial<Pick<Car, 'ctl' | 'chassis' | 'spec' | 'yawRate' | 'rollV'>>;
export const rig = (v: Vehicle) => v as Vehicle & Rig;

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const yawOf = (x: number, z: number) => Math.atan2(-x, -z);
export const toward = (v: number, to: number, d: number) => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));

export const massOf = (v: Vehicle) => rig(v).spec?.mass || (v.body?.isValid() ? v.body.mass() : 0) || 170 * v.size.x * v.size.z;

export function fit(v: Vehicle) {
  const s = rig(v).spec;
  if (s?.two || v.kind === 'bike' || v.kind === 'scooter' || v.trailer || v.articulated) return false;
  return v.size.x > 1.2 && massOf(v) >= 400;
}

export function axles(v: Vehicle) {
  const A = rig(v).spec?.axles;
  return A?.length ? { front: -A[0], rear: A[A.length - 1] } : { front: v.size.z * 0.3, rear: v.size.z * 0.3 };
}

export function steerOf(v: Vehicle): number | null {
  const k = rig(v).ctl;
  if (k && !v.kinematic) return k.steer;
  if (v.kinematic) return null;
  return v.steer === undefined ? null : clamp(v.steer * 6, -1, 1);
}

const q = { x: 0, y: 0, z: 0, w: 1 }, o = { x: 0, y: 0, z: 0 };

export function pose(v: Vehicle, out: Body): Body {
  const rb = live(v);
  out.v = v; out.hw = v.size.x / 2; out.hl = v.size.z / 2;
  if (rb) {
    const p = rb.translation(o); out.x = p.x; out.z = p.z;
    rb.rotation(q);
    const fx = -2 * (q.x * q.z + q.w * q.y), fz = 2 * (q.x * q.x + q.y * q.y) - 1, n = Math.hypot(fx, fz) || 1;
    out.fx = fx / n; out.fz = fz / n;
    const l = rb.linvel(o); out.vx = l.x; out.vz = l.z;
  } else {
    out.x = v.position.x; out.z = v.position.z; out.fx = -Math.sin(v.yaw); out.fz = -Math.cos(v.yaw);
    out.vx = out.fx * v.speed; out.vz = out.fz * v.speed;
  }
  out.speed = Math.hypot(out.vx, out.vz);
  return out;
}

export const upright = (rb: RAPIER.RigidBody) => { rb.rotation(q); return 1 - 2 * (q.x * q.x + q.z * q.z); };

export function drive(v: Vehicle, rb: RAPIER.RigidBody, vx: number, vz: number, w?: number, vy?: number) {
  const c = rig(v).chassis, l = rb.linvel(o);
  o.x = vx; o.z = vz; o.y = vy ?? l.y;
  rb.setLinvel(o, true);
  c?.preVel?.set(o.x, o.y, o.z);
  if (w === undefined) return;
  rb.angvel(o); o.y = w;
  rb.setAngvel(o, true);
  c?.touch?.preSpin?.set(o.x, o.y, o.z);
}

export function plant(v: Vehicle, rb: RAPIER.RigidBody, b: Body, dt: number) {
  rb.rotation(q);
  const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
  if (uy < 0.5) return;
  const c = rig(v).chassis, w = rb.angvel(o), k = Math.min(1, dt * 12);
  const tilt = Math.hypot(ux, uz), pull = tilt > 0.12 ? 10 : 3;
  o.x = w.x + (-uz * pull - w.x) * k; o.z = w.z + (ux * pull - w.z) * k;
  rb.setAngvel(o, false);
  c?.touch?.preSpin?.set(o.x, o.y, o.z);
  const l = rb.linvel(o), most = 0.8 + Math.max(0, (ux * -b.vx + uz * -b.vz) / uy);
  if (l.y > most) { o.y = most; rb.setLinvel(o, false); if (c?.preVel) c.preVel.y = most; }
}

const from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };

export function room(ctx: Ctx, v: Vehicle, x: number, z: number, dx: number, dz: number, far: number, skip?: Vehicle) {
  const P = ctx.physics;
  if (!P?.raycast) return far;
  from.x = x; from.y = v.position.y + 0.8; from.z = z; dir.x = dx; dir.z = dz;
  let gone = 0;
  for (let i = 0; i < 3 && gone < far; i++) {
    const h = P.raycast(from, dir, far - gone, GROUP.static | GROUP.vehicle | GROUP.prop, v.body ?? undefined);
    if (!h) return far;
    const other = h.tag?.kind === 'vehicle' ? (h.tag.ref as Vehicle | undefined) : undefined;
    const soft = h.collider && ctx.services.world?.breakables?.of(h.collider);
    if ((skip && other === skip) || soft || (h.normal && h.normal.y > 0.7)) {
      const on = h.dist + (other ? other.size.z * 0.8 : 0.6);
      gone += on; from.x += dx * on; from.z += dz * on;
      continue;
    }
    return gone + h.dist;
  }
  return far;
}
