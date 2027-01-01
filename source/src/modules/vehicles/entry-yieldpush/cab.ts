import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';

export type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;

const HIGH = 1.4;

export interface Cab {
  v: Car; leaf: Leaf; side: number;
  seat: { x: number; y: number; z: number };
  panel: number; flank: number;
  z0: number; z1: number;
  floor: number; roof: number;
  line: number;
  high: boolean;
}

export function rescueCab(ctx: Ctx | undefined, v: Vehicle | null | undefined): v is Car {
  if (!v || (v.kind !== 'firetruck' && v.kind !== 'ambulance')) return false;
  const A = ctx?.services?.activities;
  if (v.owner === 'activities' || A?.active || A?.holdsTravel) return false;
  return hasCab(v as Car);
}

interface Shift { ride?: Vehicle; closing?: boolean; arrived?: boolean; spraying?: boolean; warping?: boolean; s?: { live?: boolean } }
type Jobs = { active?: { id?: string } | null; holdsTravel?: boolean; run?: { session?: { data?: { shift?: Shift } } | null } | null };

export function fireShift(ctx: Ctx | undefined, v: Vehicle): Shift | null {
  const A = ctx?.services?.activities as Jobs | undefined;
  if (A?.active?.id !== 'jobs-fire') return null;
  const sh = A.run?.session?.data?.shift;
  return sh && sh.ride === v ? sh : null;
}

export function ownCab(ctx: Ctx | undefined, v: Vehicle | null | undefined): v is Car {
  if (rescueCab(ctx, v)) return true;
  if (!v || v.kind !== 'firetruck') return false;
  const A = ctx?.services?.activities;
  if (!A?.active && !A?.holdsTravel) return hasCab(v as Car);
  const sh = fireShift(ctx, v);
  return !!sh && !sh.closing && !sh.warping && sh.s?.live !== false && hasCab(v as Car);
}

function hasCab(c: Car) {
  if (!c.spec || c.spec.two || c.trailer || c.depth || c.flooded || typeof c.doors?.of !== 'function') return false;
  const s = c.cabin?.seats[0];
  return !!s && !s.yaw && !s.rear && Math.abs(s.at.x) >= 0.2 && s.at.y > 0.85 && s.at.y < 2.1 && s.door?.own !== false;
}

export function cabOn(v: Car, side: number): Cab | null {
  const seats = v.cabin?.seats, d = seats?.[0];
  if (!d || !side) return null;
  const s = seats!.find((q) => !q.rear && !q.yaw && q.at.x * side > 0.2 && Math.abs(q.at.z - d.at.z) < 0.4);
  if (!s || s.door?.own === false || !v.doorHinged?.[side > 0 ? 'right' : 'left']) return null;
  const leaf = v.doors.of(s.at), p = leaf?.plan;
  if (!leaf || !p || p.slide || p.row || p.side !== side || Math.abs(p.seat[2] - s.at.z) > 0.6) return null;
  const high = s.at.y >= HIGH, floor = s.at.y - (high ? 0.38 : 0.33);
  let line = s.at.z - (high ? 0.15 : 0.1);
  const axle = v.spec.axles?.[0], r = (v.spec.r ?? 0.4) + 0.12;
  if (axle !== undefined && Math.abs(line - axle) < r) line = line < axle ? axle - r : axle + r;
  line = Math.min(p.z1 - 0.3, Math.max(p.z0 + 0.32, line));
  return { v, leaf, side, seat: { x: s.at.x, y: s.at.y, z: s.at.z }, panel: p.x, flank: Math.max(p.x, Math.min(v.spec.w / 2, p.x + 0.35)), z0: p.z0, z1: p.z1, floor, roof: s.at.y + 0.95, line, high };
}

export const climbTime = (c: Cab, up: boolean) => (c.high ? (up ? 1.5 : 1.4) : up ? 1.25 : 1.15);
