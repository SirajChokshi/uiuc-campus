import type { VehicleKind } from '../api.ts';
import { smallKind } from '../entry-hands/small.ts';
import type { Car } from '../vehicle.ts';
import type { Leaf } from './plan.ts';

const KINDS = new Set<VehicleKind>(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);
const LONGEST = 7, HIGHEST = 1.2;
const LOW = 0.55, HIGH = 1.6;
const AHEAD = 0.45, INSET = 0.2;
const REACH = 0.85;

export function fitsCar(v: Car) {
  if (!KINDS.has(v.kind) || v.spec.two || v.trailer || v.spec.l >= LONGEST || v.model?.doorTime || v.model?.doorNotes?.open) return false;
  if (smallKind(v) || /\b(cart|plow)\b/i.test(v.spec.name ?? '')) return false;
  const d = v.cabin?.seats[0], at = d?.at ?? v.seat;
  return !d?.yaw && !d?.rear && Math.abs(at.x) >= 0.2 && at.y <= HIGHEST;
}

export function fitsDoor(v: Car, leaf: Leaf, ground: number) {
  const p = leaf.plan, H = leaf.handle, up = H.y - ground, ahead = p.z1 - H.z;
  if (p.slide || p.row || p.cut?.open || !(Math.abs(p.angle) > 0.3) || p.hz > (p.z0 + p.z1) / 2) return false;
  return up >= LOW && up <= HIGH && ahead > -0.05 && ahead <= AHEAD && v.spec.w / 2 - Math.max(p.x, Math.abs(H.x)) <= INSET;
}

export const inReach = (leaf: Leaf, at: { x: number; z: number }) => Math.hypot(at.x - leaf.handle.x, at.z - leaf.handle.z) <= REACH;
