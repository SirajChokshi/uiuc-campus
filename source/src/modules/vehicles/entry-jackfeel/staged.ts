import type { Object3D } from 'three/webgpu';
import type { Vehicle } from '../api.ts';
import { truckClimbOf, type TruckClimb } from '../entry-choose/truck.ts';
import { takeover, type Takeover } from '../entry-strain/takeover.ts';
import { crewsNow, mineNow, type Ascent, type Crew, type Mine } from '../entry-yieldpush/climb.ts';
import { STEPS } from '../entry-yieldpush/cues.ts';

type P2 = { x: number; z: number };

export function takeoverAt(v: Vehicle): Takeover | null {
  const q = takeover();
  return q && (q.v as Vehicle) === v && !q.left && !q.over ? q : null;
}

export function ascentAt(v: Vehicle): Mine | null {
  const m = mineNow();
  return m && (m.cab.v as Vehicle) === v ? m : null;
}

export function crewAt(v: Vehicle): Crew | null {
  const all = crewsNow();
  for (let i = 0; i < all.length; i++) { const c = all[i]; if (c.first && (c.cab.v as Vehicle) === v && c.d.climb === c.k) return c; }
  return null;
}

export function truckStepsAt(v: Vehicle, body: Object3D | undefined): TruckClimb | null {
  const c = body ? truckClimbOf(body) : null;
  return c && c.v === v ? c : null;
}

export const ascent = (m: Ascent, crossed: boolean) => (crossed && !m.up ? Math.min(1, Math.max(0, m.u / STEPS)) : m.u);
export const crewAscent = (c: Crew) => ascent(c, c.home.x !== c.cab.seat.x);

export interface Pair { away: P2; wait: P2 }

export function pairAt(v: Vehicle): Pair | null {
  const q = takeoverAt(v);
  if (q) return { away: q.land, wait: q.post };
  const c = crewAt(v);
  return c?.wait ? { away: c.stand, wait: c.wait } : null;
}
