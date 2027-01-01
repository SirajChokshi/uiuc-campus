import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { VehicleCondition } from '../api.ts';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };


export const DAMAGED = 45, CRITICAL = 22;

export function conditionOf(health: number, flooded = false): VehicleCondition {
  if (flooded) return 'flooded';
  if (health <= 0) return 'wrecked';
  if (health < CRITICAL) return 'critical';
  return health < DAMAGED ? 'damaged' : 'ok';
}

export function hurt(health: number, loss: number, rules?: { floor?: number; scale?: number } | null) {
  const scale = Math.max(0, rules?.scale ?? 1), floor = Math.min(health, Math.max(0, rules?.floor ?? 0));
  return Math.min(health, Math.max(floor, health - loss * scale));
}


export interface Candidate {
  x: number; z: number; yaw: number; w: number; l: number;
  seat: number;
  two?: boolean;
  cab?: boolean;
  bias?: number;
}
export interface Seeker { x: number; z: number; fx: number; fz: number; speed: number }

export function gapTo(c: Candidate, x: number, z: number) {
  const dx = x - c.x, dz = z - c.z, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
  return Math.hypot(Math.max(0, Math.abs(lx) - c.w / 2), Math.max(0, Math.abs(lz) - c.l / 2));
}

export const CAB_REACH = 3;

 
export function offerScore(s: Seeker, c: Candidate, held = false, early = 0) {
  const dx = s.x - c.x, dz = s.z - c.z, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, hw = c.w / 2, hl = c.l / 2;
  const qx = clamp(lx, -hw, hw), qz = clamp(lz, -hl, hl);
  const d = Math.hypot(lx - qx, lz - qz);
  const tx = (qx * 0.5 - lx), tz = (qz * 0.5 - lz), wx = tx * cs + tz * sn, wz = -tx * sn + tz * cs, n = Math.hypot(wx, wz) || 1;
  const facing = (wx * s.fx + wz * s.fz) / n;
  const base = c.two ? 1.6 : 2.2;
  if (c.two) return d < base ? d + (c.bias ?? 0) : Infinity;
  const reach = base + (held ? 0.35 : 0) + (s.speed > 2 && facing > 0.75 ? Math.min(1, (s.speed - 2) * 0.25) : 0);
  if (c.cab && Math.abs(lz - c.seat) > CAB_REACH + reach - base + early) return Infinity;
  if (d >= reach + (facing > 0.5 ? early : 0)) return Infinity;
  const door = Math.min(4, Math.abs(lz - c.seat)) * 0.12;
  return d + (1 - facing) * 0.55 + door + (c.bias ?? 0) - (held ? 0.45 : 0);
}


export const TAKE = 2.5;
export const grabbable = (speed: number, held = false, two = false) => Math.abs(speed) <= (two ? (held ? 6.8 : 6) : held ? TAKE + 0.6 : TAKE);

export const CLIMB_IN = 0.5, CLIMB_OUT = 0.6, MAX_BOARDING = 4;

export function doorSwing(t: number, dur: number) {
  if (t <= 0 || t >= dur) return 0;
  const edge = Math.min(0.3, dur * 0.4);
  return ease(Math.min(t, dur - t) / edge);
}


export const BAIL = 8;
export const bailDamage = (speed: number) => (speed < BAIL ? 0 : Math.min(45, Math.round((speed - BAIL + 4) * 1.3)));


export interface Box { x: number; z: number; yaw: number; hw: number; hl: number }

export function overlaps(a: Box, b: Box, pad = 0) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const [ax, az] = yawForward(a.yaw), [bx, bz] = yawForward(b.yaw);
  const A = a.hl + pad, B = a.hw + pad;
  for (const [nx, nz] of [[ax, az], [-az, ax], [bx, bz], [-bz, bx]]) {
    const ra = A * Math.abs(ax * nx + az * nz) + B * Math.abs(-az * nx + ax * nz);
    const rb = b.hl * Math.abs(bx * nx + bz * nz) + b.hw * Math.abs(-bz * nx + bx * nz);
    if (Math.abs(dx * nx + dz * nz) > ra + rb) return false;
  }
  return true;
}

export function along(points: readonly XZ[], seg: number, x: number, z: number, t: number) {
  let i = clamp(seg, 0, points.length - 2), left = Math.abs(t);
  const step = t < 0 ? -1 : 1;
  for (;;) {
    const a = points[i], b = points[i + 1], to = step > 0 ? b : a;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, room = Math.hypot(to[0] - x, to[1] - z);
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    if (left <= room) return { x: x + dx * step * left, z: z + dz * step * left, dx, dz };
    left -= room; [x, z] = to; i += step;
    if (i < 0 || i >= points.length - 1) return null;
  }
}
